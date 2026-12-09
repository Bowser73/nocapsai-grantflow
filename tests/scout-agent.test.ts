import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  resolveScoutScope,
  shouldRejectConcurrentRun,
  computeDedupeKey,
  resolveCanonicalOpportunity,
  evaluateExpiryTransitions,
  mergeGrantOrgMatchUpdate,
  isMaterialRescoreChange,
  type ScopableOrganization,
} from "../lib/agents/scout-agent";
import type { OrgMatchResult } from "../lib/grant-matching";

function freshMatchResult(overrides: Partial<OrgMatchResult> = {}): OrgMatchResult {
  return {
    matchScore: 7,
    scoreConfidence: "NORMAL",
    canApplyDirectly: "YES",
    couldBeVendorPartner: false,
    eligibilityStatus: "ELIGIBLE",
    fitRationale: "Matched because of strong overlap.",
    informationGaps: [],
    isExpired: false,
    ...overrides,
  };
}

// ── Manual scope: only the selected organization ─────────────────────────────────

test("manual scout scope evaluates only the selected organization", () => {
  const orgs: ScopableOrganization[] = [
    { id: "org-a", profileStatus: "ACTIVE" },
    { id: "org-b", profileStatus: "ACTIVE" },
  ];
  const { organizationIds } = resolveScoutScope({ type: "SINGLE_ORGANIZATION", organizationId: "org-a" }, orgs);
  assert.deepEqual(organizationIds, ["org-a"]);
});

test("pending/archived organizations are never scouted, even when explicitly selected", () => {
  const orgs: ScopableOrganization[] = [{ id: "org-a", profileStatus: "PENDING_OWNER_CONFIRMATION" }];
  const { organizationIds, skippedReason } = resolveScoutScope({ type: "SINGLE_ORGANIZATION", organizationId: "org-a" }, orgs);
  assert.deepEqual(organizationIds, []);
  assert.ok(skippedReason);
});

test("pending/archived organizations are excluded from an ALL_ACTIVE_ORGANIZATIONS scan", () => {
  const orgs: ScopableOrganization[] = [
    { id: "org-a", profileStatus: "ACTIVE" },
    { id: "org-b", profileStatus: "ARCHIVED" },
    { id: "org-c", profileStatus: "PENDING_OWNER_CONFIRMATION" },
  ];
  const { organizationIds } = resolveScoutScope({ type: "ALL_ACTIVE_ORGANIZATIONS" }, orgs);
  assert.deepEqual(organizationIds, ["org-a"]);
});

test("SPECIFIC_ORGANIZATIONS scope (scheduled) filters to active orgs within the given set", () => {
  const orgs: ScopableOrganization[] = [
    { id: "org-a", profileStatus: "ACTIVE" },
    { id: "org-b", profileStatus: "ARCHIVED" },
  ];
  const { organizationIds } = resolveScoutScope({ type: "SPECIFIC_ORGANIZATIONS", organizationIds: ["org-a", "org-b"] }, orgs);
  assert.deepEqual(organizationIds, ["org-a"]);
});

// ── Concurrency protection ────────────────────────────────────────────────────────

test("a fresh RUNNING scout run rejects a new concurrent run", () => {
  const now = new Date();
  const decision = shouldRejectConcurrentRun({ id: "run-1", status: "RUNNING", startedAt: new Date(now.getTime() - 5 * 60 * 1000) }, now);
  assert.equal(decision.action, "REJECT_IN_PROGRESS");
});

test("a stale (>30min) RUNNING run is marked failed and a new run proceeds", () => {
  const now = new Date();
  const decision = shouldRejectConcurrentRun({ id: "run-1", status: "RUNNING", startedAt: new Date(now.getTime() - 45 * 60 * 1000) }, now);
  assert.equal(decision.action, "MARK_STALE_AND_PROCEED");
});

test("no existing run, or a completed run, always proceeds", () => {
  const now = new Date();
  assert.equal(shouldRejectConcurrentRun(null, now).action, "PROCEED");
  assert.equal(shouldRejectConcurrentRun({ id: "run-1", status: "COMPLETED", startedAt: now }, now).action, "PROCEED");
});

// ── Human review decisions always outrank automation ─────────────────────────────

test("automated re-score update payload never includes reviewDecision/reviewedById/reviewedAt", () => {
  const payload = mergeGrantOrgMatchUpdate(freshMatchResult({ matchScore: 9 }), "run-123");
  assert.equal("reviewDecision" in payload, false);
  assert.equal("reviewedById" in payload, false);
  assert.equal("reviewedAt" in payload, false);
  // Confirms it DOES still update the automated fields.
  assert.equal(payload.matchScore, 9);
  assert.equal(payload.scoutRunId, "run-123");
});

test("a human reviewDecision is unaffected by an automated re-score in a simulated round-trip", () => {
  const existingMatchInDb = {
    id: "match-1",
    reviewDecision: "APPROVED", // human previously approved this match
    matchScore: 5,
    scoreConfidence: "NORMAL",
    canApplyDirectly: "LIKELY",
    eligibilityStatus: "UNKNOWN_NEEDS_VERIFICATION",
  };
  const fresh = freshMatchResult({ matchScore: 9, canApplyDirectly: "YES", eligibilityStatus: "ELIGIBLE" });
  const updatePayload = mergeGrantOrgMatchUpdate(fresh, "run-2");
  const simulatedRowAfterUpdate = { ...existingMatchInDb, ...updatePayload };
  assert.equal(simulatedRowAfterUpdate.reviewDecision, "APPROVED", "human decision must survive the automated update");
  assert.equal(simulatedRowAfterUpdate.matchScore, 9, "automated score should still refresh");
});

test("material rescore change detection fires on score drift and eligibility changes", () => {
  const existing = { matchScore: 4, scoreConfidence: "NORMAL", canApplyDirectly: "UNKNOWN", eligibilityStatus: "UNKNOWN_NEEDS_VERIFICATION", reviewDecision: null };
  const unchanged = freshMatchResult({ matchScore: 4, scoreConfidence: "NORMAL", canApplyDirectly: "UNKNOWN", eligibilityStatus: "UNKNOWN_NEEDS_VERIFICATION" });
  assert.equal(isMaterialRescoreChange(existing, unchanged), false);
  assert.equal(isMaterialRescoreChange(existing, { ...unchanged, matchScore: 7 }), true);
  assert.equal(isMaterialRescoreChange(existing, { ...unchanged, eligibilityStatus: "NOT_ELIGIBLE" }), true);
});

// ── Duplicate canonicalization ────────────────────────────────────────────────────

test("computeDedupeKey normalizes title/funder for cross-source comparison", () => {
  const a = computeDedupeKey("Community Grants Program", "Example Foundation");
  const b = computeDedupeKey("community grants program", "EXAMPLE FOUNDATION");
  assert.equal(a, b);
});

test("resolveCanonicalOpportunity picks the oldest record and flags the rest as duplicates (no deletion)", () => {
  const older = { id: "opp-old", title: "Grant", funder: "Funder", createdAt: new Date(2024, 0, 1), duplicateOfId: null };
  const newer = { id: "opp-new", title: "Grant", funder: "Funder", createdAt: new Date(2024, 5, 1), duplicateOfId: null };
  const { canonicalId, duplicateIds } = resolveCanonicalOpportunity([newer, older]);
  assert.equal(canonicalId, "opp-old");
  assert.deepEqual(duplicateIds, ["opp-new"]);
});

// ── Expiry transitions preserve history ───────────────────────────────────────────

test("expired existing opportunities are surfaced (isActive flip proposed) without deleting anything", () => {
  const now = new Date();
  const opportunities = [
    { id: "opp-1", deadline: new Date(now.getTime() - 86400000), isRolling: false, isActive: true },
    { id: "opp-2", deadline: new Date(now.getTime() + 86400000), isRolling: false, isActive: true },
    { id: "opp-3", deadline: new Date(now.getTime() - 86400000), isRolling: true, isActive: true },
  ];
  const transitions = evaluateExpiryTransitions(opportunities, now);
  assert.equal(transitions.length, 1);
  assert.equal(transitions[0].opportunityId, "opp-1");
  assert.equal(transitions[0].setInactive, true);
  assert.match(transitions[0].matchRationaleNote, /preserved/i);
});

// ── Static safety guard: scouting never touches submission/application state ─────

test("scout-agent.ts never calls the GrantSubmission/GrantApplication Prisma delegates", () => {
  // Strip comments first: the module's doc comments legitimately reference
  // GrantSubmission/GrantApplication by name to document that they are never
  // touched. This checks actual code for the Prisma client accessor calls
  // (prisma.grantSubmission.*, prisma.grantApplication.*), not prose.
  const source = readFileSync(join(__dirname, "..", "lib", "agents", "scout-agent.ts"), "utf-8");
  const codeOnly = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(codeOnly, /prisma\.grantSubmission/);
  assert.doesNotMatch(codeOnly, /prisma\.grantApplication/);
});
