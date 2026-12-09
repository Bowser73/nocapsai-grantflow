/**
 * GrantFlow AI — Scout Scheduling Helpers
 *
 * Pure, synchronous, no Prisma/network. The cron route and scout-agent call these
 * with already-fetched rows so the decision logic is fully unit-testable without a
 * live database (Neon must not be touched by this work).
 *
 * IMPORTANT: `GrantScoutSchedule` has no `@unique` constraint in prisma/schema.prisma
 * beyond its `id` primary key, so it is NOT a singleton — there can be zero, one, or
 * many rows. Scheduling logic must union across every `isEnabled: true` row rather
 * than assuming exactly one schedule exists.
 */

export interface ScoutScheduleRow {
  isEnabled: boolean;
  organizationIds: string[];
}

export interface ScoutSourceRow {
  isActive: boolean;
  isApprovedForAutoScout: boolean;
  fetcherKey: string | null;
}

export type ScheduledScope =
  | { type: "NONE"; reason: string }
  | { type: "ALL_ACTIVE_ORGANIZATIONS" }
  | { type: "SPECIFIC_ORGANIZATIONS"; organizationIds: string[] };

/**
 * Unions the effective organization scope across all enabled schedule rows.
 * An enabled row with an empty `organizationIds` array means "all active
 * organizations" for that row. If no row is enabled, scheduling is off.
 */
export function resolveScheduledScope(schedules: ScoutScheduleRow[]): ScheduledScope {
  const enabled = schedules.filter((s) => s.isEnabled);
  if (enabled.length === 0) {
    return { type: "NONE", reason: "No GrantScoutSchedule row is enabled." };
  }
  if (enabled.some((s) => s.organizationIds.length === 0)) {
    return { type: "ALL_ACTIVE_ORGANIZATIONS" };
  }
  const organizationIds = Array.from(new Set(enabled.flatMap((s) => s.organizationIds)));
  return { type: "SPECIFIC_ORGANIZATIONS", organizationIds };
}

/**
 * Gate for the *scheduled/automatic* fetch path only. Manual "Run Scout Now" does
 * not use this gate — it is a deliberate human action and always allowed (subject to
 * its own authentication/authorization/role checks).
 */
export function shouldRunScheduledFetch(
  scope: ScheduledScope,
  source: ScoutSourceRow | null
): { run: boolean; reason: string } {
  if (scope.type === "NONE") {
    return { run: false, reason: scope.reason };
  }
  if (!source) {
    return { run: false, reason: "No Grants.gov GrantSource row is configured." };
  }
  if (!source.isActive) {
    return { run: false, reason: "The Grants.gov GrantSource is not active." };
  }
  if (!source.isApprovedForAutoScout) {
    return { run: false, reason: "The Grants.gov GrantSource is not approved for automatic scouting (isApprovedForAutoScout=false)." };
  }
  if (source.fetcherKey !== "GRANTS_GOV") {
    return { run: false, reason: `No implemented fetcher for key "${source.fetcherKey ?? "null"}".` };
  }
  return { run: true, reason: "Schedule enabled and source approved for auto-scout." };
}

/**
 * Verifies the cron request's Authorization header against CRON_SECRET.
 * Bearer-token only — no query-string secret is ever accepted. Never logs the
 * secret or the presented header value; only returns a boolean.
 */
export function verifyCronSecret(
  authorizationHeader: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  if (!expectedSecret) return false;
  if (!authorizationHeader) return false;
  const match = /^Bearer\s+(.+)$/.exec(authorizationHeader.trim());
  if (!match) return false;
  const presented = match[1].trim();
  return timingSafeEqual(presented, expectedSecret);
}

/** Constant-time string comparison to avoid leaking secret length/content via timing. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
