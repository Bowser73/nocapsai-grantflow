import test from "node:test";
import assert from "node:assert/strict";
import { verifyCronSecret, resolveScheduledScope, shouldRunScheduledFetch } from "../lib/agents/scout-schedule";
import { isAuthorizedForOrganization } from "../lib/org-access";

// ── Cron authentication: Bearer-only, exact match ─────────────────────────────────

test("cron request with correct Bearer secret is authorized", () => {
  assert.equal(verifyCronSecret("Bearer super-secret-value", "super-secret-value"), true);
});

test("cron request without correct Bearer secret is rejected (missing header)", () => {
  assert.equal(verifyCronSecret(null, "super-secret-value"), false);
  assert.equal(verifyCronSecret(undefined, "super-secret-value"), false);
});

test("cron request with mismatched secret is rejected", () => {
  assert.equal(verifyCronSecret("Bearer wrong-value", "super-secret-value"), false);
});

test("cron request is rejected when CRON_SECRET is not configured server-side", () => {
  assert.equal(verifyCronSecret("Bearer anything", undefined), false);
  assert.equal(verifyCronSecret("Bearer anything", ""), false);
});

test("cron secret is never accepted via a non-Bearer scheme or malformed header", () => {
  assert.equal(verifyCronSecret("super-secret-value", "super-secret-value"), false, "raw value without Bearer prefix must fail");
  assert.equal(verifyCronSecret("Basic super-secret-value", "super-secret-value"), false);
});

// ── GrantScoutSchedule is NOT a singleton — union across enabled rows ─────────────

test("no enabled schedule rows means scheduling is off", () => {
  const scope = resolveScheduledScope([{ isEnabled: false, organizationIds: [] }]);
  assert.equal(scope.type, "NONE");
});

test("zero schedule rows at all also means scheduling is off", () => {
  const scope = resolveScheduledScope([]);
  assert.equal(scope.type, "NONE");
});

test("an enabled schedule with empty organizationIds means all active organizations", () => {
  const scope = resolveScheduledScope([{ isEnabled: true, organizationIds: [] }]);
  assert.equal(scope.type, "ALL_ACTIVE_ORGANIZATIONS");
});

test("multiple enabled schedules with specific organizationIds are unioned", () => {
  const scope = resolveScheduledScope([
    { isEnabled: true, organizationIds: ["org-a"] },
    { isEnabled: true, organizationIds: ["org-b", "org-a"] },
    { isEnabled: false, organizationIds: ["org-c"] },
  ]);
  assert.equal(scope.type, "SPECIFIC_ORGANIZATIONS");
  if (scope.type === "SPECIFIC_ORGANIZATIONS") {
    assert.deepEqual([...scope.organizationIds].sort(), ["org-a", "org-b"]);
  }
});

// ── Disabled schedule / unapproved source performs no scouting ───────────────────

test("disabled schedule performs no scouting regardless of source approval", () => {
  const scope = resolveScheduledScope([{ isEnabled: false, organizationIds: [] }]);
  const gate = shouldRunScheduledFetch(scope, { isActive: true, isApprovedForAutoScout: true, fetcherKey: "GRANTS_GOV" });
  assert.equal(gate.run, false);
});

test("enabled schedule but unapproved GrantSource still performs no scouting", () => {
  const scope = resolveScheduledScope([{ isEnabled: true, organizationIds: [] }]);
  const gate = shouldRunScheduledFetch(scope, { isActive: true, isApprovedForAutoScout: false, fetcherKey: "GRANTS_GOV" });
  assert.equal(gate.run, false);
});

test("enabled schedule with no configured source performs no scouting", () => {
  const scope = resolveScheduledScope([{ isEnabled: true, organizationIds: [] }]);
  const gate = shouldRunScheduledFetch(scope, null);
  assert.equal(gate.run, false);
});

test("enabled schedule with an approved, active, implemented source is allowed to run", () => {
  const scope = resolveScheduledScope([{ isEnabled: true, organizationIds: [] }]);
  const gate = shouldRunScheduledFetch(scope, { isActive: true, isApprovedForAutoScout: true, fetcherKey: "GRANTS_GOV" });
  assert.equal(gate.run, true);
});

// ── Organization access authorization ─────────────────────────────────────────────

test("unauthorized organization access is rejected", () => {
  assert.equal(isAuthorizedForOrganization(["org-a", "org-b"], "org-z"), false);
});

test("authorized organization access is accepted", () => {
  assert.equal(isAuthorizedForOrganization(["org-a", "org-b"], "org-a"), true);
});
