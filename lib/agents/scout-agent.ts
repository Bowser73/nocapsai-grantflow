/**
 * GrantFlow AI — Grant Agent Engine: Scout & Matching Orchestrator
 *
 * Discovers, deduplicates, scores, and records candidate grant opportunities per
 * organization. This module NEVER creates, updates, or reads GrantApplication or
 * GrantSubmission — scouting only discovers/scores/prepares GrantOrgMatch rows.
 * Human approval is always required before anything is submitted anywhere else in
 * the app; nothing here changes that.
 *
 * DB-touching orchestration is kept thin. The actual decisions (concurrency guard,
 * scope resolution, merge/preserve logic, dedupe canonicalization, expiry
 * transition) are pure, exported functions below so they can be unit tested without
 * a live database connection.
 */
import prisma from "@/lib/db/prisma";
import { runSearchAgent } from "@/lib/agents/search-agent";
import { normalizeDuplicateKey } from "@/lib/opportunity-import";
import {
  scoreOpportunityForOrganization,
  type MatchOpportunityInput,
  type MatchOrganizationInput,
  type OrgMatchResult,
} from "@/lib/grant-matching";

// ── Scope resolution (pure) ──────────────────────────────────────────────────────

export type ScoutScope =
  | { type: "SINGLE_ORGANIZATION"; organizationId: string }
  | { type: "ALL_ACTIVE_ORGANIZATIONS" }
  | { type: "SPECIFIC_ORGANIZATIONS"; organizationIds: string[] };

export interface ScopableOrganization {
  id: string;
  profileStatus: string; // "ACTIVE" | "PENDING_OWNER_CONFIRMATION" | "ARCHIVED"
}

/**
 * Decides which organization ids will actually be evaluated for a given scope.
 * `PENDING_OWNER_CONFIRMATION` and `ARCHIVED` organizations are NEVER scouted,
 * regardless of scope — matches the schema's own "never auto-scouted while
 * pending" rule for Organization.profileStatus.
 */
export function resolveScoutScope(
  scope: ScoutScope,
  allOrganizations: ScopableOrganization[]
): { organizationIds: string[]; skippedReason?: string } {
  const activeIds = new Set(allOrganizations.filter((o) => o.profileStatus === "ACTIVE").map((o) => o.id));

  if (scope.type === "SINGLE_ORGANIZATION") {
    if (activeIds.has(scope.organizationId)) {
      return { organizationIds: [scope.organizationId] };
    }
    return {
      organizationIds: [],
      skippedReason: "The selected organization is not active (pending confirmation or archived); scouting was skipped for it.",
    };
  }

  if (scope.type === "SPECIFIC_ORGANIZATIONS") {
    const organizationIds = scope.organizationIds.filter((id) => activeIds.has(id));
    return organizationIds.length > 0
      ? { organizationIds }
      : { organizationIds: [], skippedReason: "None of the scheduled organizations are currently active." };
  }

  // ALL_ACTIVE_ORGANIZATIONS
  return { organizationIds: Array.from(activeIds) };
}

// ── Concurrency guard (pure) ─────────────────────────────────────────────────────

export interface ExistingRunLike {
  id: string;
  status: string; // GrantScoutRunStatus
  startedAt: Date;
}

const STALE_RUN_WINDOW_MS = 30 * 60 * 1000; // 30 minutes

export type ConcurrencyDecision =
  | { action: "PROCEED" }
  | { action: "REJECT_IN_PROGRESS"; existingRunId: string }
  | { action: "MARK_STALE_AND_PROCEED"; staleRunId: string };

/**
 * Decides what to do about a currently-RUNNING GrantScoutRun row, if any. A fresh
 * running run blocks a new one (concurrency protection); a run stuck RUNNING for
 * more than 30 minutes is treated as crashed and is marked FAILED so a new run can
 * proceed.
 */
export function shouldRejectConcurrentRun(
  existingRun: ExistingRunLike | null,
  now: Date
): ConcurrencyDecision {
  if (!existingRun || existingRun.status !== "RUNNING") {
    return { action: "PROCEED" };
  }
  const age = now.getTime() - existingRun.startedAt.getTime();
  if (age < STALE_RUN_WINDOW_MS) {
    return { action: "REJECT_IN_PROGRESS", existingRunId: existingRun.id };
  }
  return { action: "MARK_STALE_AND_PROCEED", staleRunId: existingRun.id };
}

export class ScoutRunInProgressError extends Error {
  constructor(public readonly existingRunId: string) {
    super("A grant scout run is already in progress.");
    this.name = "ScoutRunInProgressError";
  }
}

// ── Duplicate canonicalization (pure) ────────────────────────────────────────────

export interface DedupeCandidate {
  id: string;
  title: string;
  funder: string;
  createdAt: Date;
  duplicateOfId: string | null;
}

export function computeDedupeKey(title: string, funder: string): string {
  return `${normalizeDuplicateKey(title)}::${normalizeDuplicateKey(funder)}`;
}

/**
 * Given all opportunities sharing one dedupe key, deterministically picks the
 * canonical (oldest, or already-canonical) record and returns which of the others
 * should be marked as duplicates of it. Never proposes deleting any row.
 */
export function resolveCanonicalOpportunity(
  candidates: DedupeCandidate[]
): { canonicalId: string; duplicateIds: string[] } {
  if (candidates.length === 0) throw new Error("resolveCanonicalOpportunity requires at least one candidate.");
  const alreadyCanonical = candidates.find((c) => c.duplicateOfId === null && candidates.some((o) => o.duplicateOfId === c.id));
  const canonical =
    alreadyCanonical ??
    [...candidates].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
  const duplicateIds = candidates.filter((c) => c.id !== canonical.id).map((c) => c.id);
  return { canonicalId: canonical.id, duplicateIds };
}

// ── Expiry transition (pure) ─────────────────────────────────────────────────────

export interface ExpirableOpportunity {
  id: string;
  deadline: Date | null;
  isRolling: boolean;
  isActive: boolean;
}

export interface ExpiryTransition {
  opportunityId: string;
  /** Always false→... never proposes re-activating; only ever closes. */
  setInactive: boolean;
  matchRationaleNote: string;
}

/**
 * Decides which currently-active opportunities have newly expired (deadline passed,
 * not rolling) and therefore need to be surfaced as closed. This NEVER deletes a
 * GrantOpportunity or any GrantOrgMatch row, and never touches reviewDecision —
 * it only flips GrantOpportunity.isActive and appends an explanatory note wherever
 * the caller applies it to existing matches.
 */
export function evaluateExpiryTransitions(
  opportunities: ExpirableOpportunity[],
  now: Date
): ExpiryTransition[] {
  return opportunities
    .filter((o) => o.isActive && !o.isRolling && o.deadline && o.deadline.getTime() < now.getTime())
    .map((o) => ({
      opportunityId: o.id,
      setInactive: true,
      matchRationaleNote: "This opportunity's deadline has passed since it was last scored; it is now closed. Prior review history is preserved.",
    }));
}

// ── Human-decision-preserving merge (pure) ───────────────────────────────────────

export interface ExistingGrantOrgMatchLike {
  matchScore: number | null;
  scoreConfidence: string;
  canApplyDirectly: string;
  eligibilityStatus: string;
  reviewDecision: string | null;
}

/**
 * Builds the Prisma `update` payload for an existing GrantOrgMatch from a fresh
 * automated scoring result. CRITICAL: this payload must NEVER include
 * `reviewDecision`, `reviewedById`, or `reviewedAt` — those are exclusively set by
 * a human via the review-decision API. Automated re-scoring always outranks nothing;
 * a human decision always outranks automated recommendations.
 *
 * When a human has set a reviewDecision, eligibilityStatus is also preserved so
 * that a "Mark Not Eligible" action is not silently undone by an automated rescore.
 */
export function mergeGrantOrgMatchUpdate(
  fresh: OrgMatchResult,
  scoutRunId: string,
  existing?: { reviewDecision: string | null },
) {
  const preserveHumanEligibility = existing?.reviewDecision != null;
  const payload = {
    matchScore: fresh.matchScore,
    scoreConfidence: fresh.scoreConfidence,
    canApplyDirectly: fresh.canApplyDirectly,
    couldBeVendorPartner: fresh.couldBeVendorPartner,
    ...(preserveHumanEligibility ? {} : { eligibilityStatus: fresh.eligibilityStatus }),
    fitRationale: fresh.fitRationale,
    informationGaps: fresh.informationGaps,
    scoutRunId,
    evaluatedAt: new Date(),
  };
  // Defensive guarantee (also verified by a unit test): these keys must never appear.
  const forbiddenKeys = ["reviewDecision", "reviewedById", "reviewedAt"];
  for (const key of forbiddenKeys) {
    if (key in payload) throw new Error(`mergeGrantOrgMatchUpdate must never include "${key}"`);
  }
  return payload;
}

/** True when a re-score is different enough from the prior match to warrant a
 *  system-authored GrantMatchDecisionLog entry (score/eligibility drift, not a
 *  human decision change). */
export function isMaterialRescoreChange(
  existing: ExistingGrantOrgMatchLike,
  fresh: OrgMatchResult
): boolean {
  const scoreDelta = Math.abs((existing.matchScore ?? 0) - (fresh.matchScore ?? 0));
  return (
    scoreDelta >= 2 ||
    existing.eligibilityStatus !== fresh.eligibilityStatus ||
    existing.canApplyDirectly !== fresh.canApplyDirectly ||
    existing.scoreConfidence !== fresh.scoreConfidence
  );
}

export function buildRescoreLogNote(existing: ExistingGrantOrgMatchLike, fresh: OrgMatchResult): string {
  return (
    `Automated re-scan updated this match (score ${existing.matchScore ?? "n/a"} -> ${fresh.matchScore ?? "n/a"}, ` +
    `eligibility ${existing.eligibilityStatus} -> ${fresh.eligibilityStatus}, ` +
    `confidence ${existing.scoreConfidence} -> ${fresh.scoreConfidence}). ` +
    `The human review decision on this match, if any, was not changed.`
  );
}

// ── Mapping helpers ───────────────────────────────────────────────────────────────

function toOpportunityInput(opp: {
  title: string;
  funder: string;
  description: string;
  category: string;
  focusAreas: string[];
  eligibility: string | null;
  applicantTypeRequired: string | null;
  orgTypesAllowed: string[];
  locationRestriction: string | null;
  locationStates: string[];
  awardMin: number | null;
  awardMax: number | null;
  deadline: Date | null;
  isRolling: boolean;
  matchRequirement: string | null;
  samUeiRequirement: string | null;
  submissionMethod: string;
  sourceUrl: string;
  applicationUrl: string | null;
}): MatchOpportunityInput {
  return { ...opp };
}

function toOrganizationInput(org: {
  name: string;
  orgType: string;
  state: string | null;
  geographicArea: string | null;
  missionStatement: string | null;
  programsServices: string | null;
  targetPopulation: string | null;
  annualBudget: number | null;
  profileCompleteness: number;
}): MatchOrganizationInput {
  return { ...org };
}

// ── Main orchestrator ─────────────────────────────────────────────────────────────

export interface RunScoutAgentParams {
  triggeredBy: string; // "MANUAL:<userId>" | "SCHEDULE"
  scope: ScoutScope;
  /** Optional search keyword; defaults to a broad sweep like the manual search UI. */
  query?: string;
}

export interface RunScoutAgentResult {
  runId: string;
  status: "COMPLETED" | "FAILED" | "PARTIAL";
  totalFound: number;
  totalNew: number;
  totalDuplicates: number;
  organizationsEvaluated: number;
  matchesCreated: number;
  matchesUpdated: number;
  matchesMarkedExpired: number;
  skippedReason?: string;
}

export async function runScoutAgent(params: RunScoutAgentParams): Promise<RunScoutAgentResult> {
  const now = new Date();

  // ── Concurrency guard ──
  const existingRun = await prisma.grantScoutRun.findFirst({
    where: { status: "RUNNING" },
    orderBy: { startedAt: "desc" },
  });
  const decision = shouldRejectConcurrentRun(
    existingRun ? { id: existingRun.id, status: existingRun.status, startedAt: existingRun.startedAt } : null,
    now
  );
  if (decision.action === "REJECT_IN_PROGRESS") {
    throw new ScoutRunInProgressError(decision.existingRunId);
  }
  if (decision.action === "MARK_STALE_AND_PROCEED") {
    await prisma.grantScoutRun.update({
      where: { id: decision.staleRunId },
      data: {
        status: "FAILED",
        errorMessage: "Superseded: run exceeded the 30-minute safety window and was marked failed automatically.",
        completedAt: now,
      },
    });
  }

  const run = await prisma.grantScoutRun.create({
    data: { status: "RUNNING", triggeredBy: params.triggeredBy, startedAt: now },
  });

  let matchesCreated = 0;
  let matchesUpdated = 0;
  let matchesMarkedExpired = 0;
  let totalNew = 0;
  let totalDuplicates = 0;
  let searchResultsCount = 0;

  try {
    // ── 1. Expiry sweep across ALL previously-known active opportunities ──
    const activeOpportunities = await prisma.grantOpportunity.findMany({
      where: { isActive: true },
      select: { id: true, deadline: true, isRolling: true, isActive: true },
    });
    const expiryTransitions = evaluateExpiryTransitions(activeOpportunities, now);
    for (const transition of expiryTransitions) {
      await prisma.grantOpportunity.update({
        where: { id: transition.opportunityId },
        data: { isActive: false },
      });
      const matchesForOpportunity = await prisma.grantOrgMatch.findMany({
        where: { opportunityId: transition.opportunityId },
      });
      for (const match of matchesForOpportunity) {
        await prisma.grantOrgMatch.update({
          where: { id: match.id },
          data: {
            fitRationale: `${match.fitRationale ?? ""}\n\n${transition.matchRationaleNote}`.trim(),
            informationGaps: Array.from(new Set([...(match.informationGaps ?? []), "opportunity deadline has passed since last scored"])),
            evaluatedAt: now,
            // reviewDecision/reviewedById/reviewedAt intentionally untouched.
          },
        });
        matchesMarkedExpired += 1;
      }
    }

    // ── 2. Search Grants.gov via the existing, untouched search agent ──
    const searchResult = await runSearchAgent({
      organizationId:
        params.scope.type === "SINGLE_ORGANIZATION" ? params.scope.organizationId : "SYSTEM_SCOUT",
      query: params.query ?? "",
    });
    searchResultsCount = searchResult.opportunities.length;
    const externalIds = searchResult.opportunities.map((o) => o.id).filter(Boolean);

    const upsertedOpportunities = externalIds.length
      ? await prisma.grantOpportunity.findMany({ where: { externalId: { in: externalIds } } })
      : [];
    totalNew = upsertedOpportunities.filter((o) => o.createdAt.getTime() >= run.startedAt.getTime()).length;

    // ── 3. Duplicate canonicalization (title+funder based, additive to externalId dedup) ──
    const byDedupeKey = new Map<string, typeof upsertedOpportunities>();
    for (const opp of upsertedOpportunities) {
      const key = opp.dedupeKey ?? computeDedupeKey(opp.title, opp.funder);
      const bucket = byDedupeKey.get(key) ?? [];
      bucket.push(opp);
      byDedupeKey.set(key, bucket);
    }
    const canonicalIds = new Set<string>();
    for (const [key, bucket] of Array.from(byDedupeKey.entries())) {
      if (bucket.length === 1) {
        canonicalIds.add(bucket[0].id);
        if (!bucket[0].dedupeKey) {
          await prisma.grantOpportunity.update({ where: { id: bucket[0].id }, data: { dedupeKey: key } });
        }
        continue;
      }
      const { canonicalId, duplicateIds } = resolveCanonicalOpportunity(
        bucket.map((o) => ({ id: o.id, title: o.title, funder: o.funder, createdAt: o.createdAt, duplicateOfId: o.duplicateOfId }))
      );
      canonicalIds.add(canonicalId);
      totalDuplicates += duplicateIds.length;
      for (const dupId of duplicateIds) {
        await prisma.grantOpportunity.update({
          where: { id: dupId },
          data: { dedupeKey: key, duplicateOfId: canonicalId },
        });
      }
      await prisma.grantOpportunity.update({ where: { id: canonicalId }, data: { dedupeKey: key } });
    }

    // Matchable = canonical (not a duplicate of another) AND still active (not expired-on-arrival).
    const matchableOpportunities = upsertedOpportunities.filter(
      (o) => canonicalIds.has(o.id) && o.isActive
    );

    // ── 4. Resolve organization scope ──
    const allOrganizations = await prisma.organization.findMany({
      select: { id: true, profileStatus: true },
    });
    const { organizationIds, skippedReason } = resolveScoutScope(params.scope, allOrganizations);

    if (organizationIds.length > 0 && matchableOpportunities.length > 0) {
      const organizations = await prisma.organization.findMany({
        where: { id: { in: organizationIds } },
      });

      for (const org of organizations) {
        const orgInput = toOrganizationInput({
          name: org.name,
          orgType: org.orgType,
          state: org.state,
          geographicArea: org.geographicArea,
          missionStatement: org.missionStatement,
          programsServices: org.programsServices,
          targetPopulation: org.targetPopulation,
          annualBudget: org.annualBudget,
          profileCompleteness: org.profileCompleteness,
        });

        for (const opp of matchableOpportunities) {
          const oppInput = toOpportunityInput({
            title: opp.title,
            funder: opp.funder,
            description: opp.description,
            category: opp.category,
            focusAreas: opp.focusAreas,
            eligibility: opp.eligibility,
            applicantTypeRequired: opp.applicantTypeRequired,
            orgTypesAllowed: opp.orgTypesAllowed,
            locationRestriction: opp.locationRestriction,
            locationStates: opp.locationStates,
            awardMin: opp.awardMin,
            awardMax: opp.awardMax,
            deadline: opp.deadline,
            isRolling: opp.isRolling,
            matchRequirement: opp.matchRequirement,
            samUeiRequirement: opp.samUeiRequirement,
            submissionMethod: opp.submissionMethod,
            sourceUrl: opp.sourceUrl,
            applicationUrl: opp.applicationUrl,
          });

          const fresh = scoreOpportunityForOrganization(oppInput, orgInput);

          const existingMatch = await prisma.grantOrgMatch.findUnique({
            where: { opportunityId_organizationId: { opportunityId: opp.id, organizationId: org.id } },
          });

          if (!existingMatch) {
            await prisma.grantOrgMatch.create({
              data: {
                opportunityId: opp.id,
                organizationId: org.id,
                matchScore: fresh.matchScore,
                scoreConfidence: fresh.scoreConfidence,
                canApplyDirectly: fresh.canApplyDirectly,
                couldBeVendorPartner: fresh.couldBeVendorPartner,
                eligibilityStatus: fresh.eligibilityStatus,
                fitRationale: fresh.fitRationale,
                informationGaps: fresh.informationGaps,
                scoutRunId: run.id,
                reviewDecision: "NEW",
              },
            });
            matchesCreated += 1;
          } else {
            const updatePayload = mergeGrantOrgMatchUpdate(fresh, run.id, existingMatch);
            await prisma.grantOrgMatch.update({ where: { id: existingMatch.id }, data: updatePayload });
            matchesUpdated += 1;

            if (isMaterialRescoreChange(existingMatch, fresh)) {
              await prisma.grantMatchDecisionLog.create({
                data: {
                  matchId: existingMatch.id,
                  fromDecision: existingMatch.reviewDecision,
                  toDecision: existingMatch.reviewDecision, // human decision is unchanged by automation
                  note: buildRescoreLogNote(existingMatch, fresh),
                  changedById: null, // null = system-generated, never attributed to a human
                },
              });
            }
          }
        }
      }
    }

    const sourceResults = [
      {
        name: "Grants.gov",
        status: "searched",
        found: searchResultsCount,
        new: totalNew,
        duplicates: totalDuplicates,
      },
    ];

    await prisma.grantScoutRun.update({
      where: { id: run.id },
      data: {
        status: "COMPLETED",
        sourcesQueried: ["grants.gov"],
        sourceResults,
        totalFound: searchResultsCount,
        totalNew,
        totalDuplicates,
        completedAt: new Date(),
      },
    });

    return {
      runId: run.id,
      status: "COMPLETED",
      totalFound: searchResultsCount,
      totalNew,
      totalDuplicates,
      organizationsEvaluated: organizationIds.length,
      matchesCreated,
      matchesUpdated,
      matchesMarkedExpired,
      skippedReason,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await prisma.grantScoutRun.update({
      where: { id: run.id },
      data: { status: "FAILED", errorMessage: message, completedAt: new Date() },
    });
    return {
      runId: run.id,
      status: "FAILED",
      totalFound: searchResultsCount,
      totalNew,
      totalDuplicates,
      organizationsEvaluated: 0,
      matchesCreated,
      matchesUpdated,
      matchesMarkedExpired,
      skippedReason: message,
    };
  }
}
