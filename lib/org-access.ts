/**
 * GrantFlow AI — Organization Access Authorization
 *
 * Reuses the exact same access rule already used by the profile switcher
 * (app/api/profile/switch/route.ts) and the sidebar org list (lib/user-orgs.ts):
 * a user may act on an organization they are a member of OR that they created.
 *
 * The DB-touching lookup (getAccessibleOrganizationIds) and the pure decision
 * (isAuthorizedForOrganization) are kept separate so the authorization decision
 * itself can be unit tested without a database connection.
 */
import { getUserOrgs } from "@/lib/user-orgs";

/** Pure predicate: does this set of accessible org ids include the requested one? */
export function isAuthorizedForOrganization(
  accessibleOrgIds: string[],
  organizationId: string
): boolean {
  return accessibleOrgIds.includes(organizationId);
}

/**
 * Fetches the organizations a user may access and returns the one matching
 * `organizationId`, or `null` if the user is not authorized for it (never throws
 * for authorization failures — callers should return 403/404, not leak details).
 */
export async function getAuthorizedOrganization(userId: string, organizationId: string) {
  const orgs = await getUserOrgs(userId);
  const authorized = isAuthorizedForOrganization(
    orgs.map((o) => o.id),
    organizationId
  );
  if (!authorized) return null;
  return orgs.find((o) => o.id === organizationId) ?? null;
}
