/**
 * POST /api/scout/run — "Run Scout Now"
 *
 * Defaults to the caller's currently selected/active organization ONLY (not every
 * organization in the system). Requires authentication and OWNER/ADMIN role, since
 * scouting consumes external API quota and writes many rows. Never submits any
 * application — scouting only discovers/scores/prepares GrantOrgMatch rows.
 *
 * A system-wide "Scout All Organizations" admin action is intentionally NOT
 * implemented here; scheduled runs (app/api/cron/scout) may cover multiple
 * organizations instead.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAuthorizedOrganization } from "@/lib/org-access";
import { runScoutAgent, ScoutRunInProgressError } from "@/lib/agents/scout-agent";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const PRIVILEGED_ROLES = new Set(["OWNER", "ADMIN"]);

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!PRIVILEGED_ROLES.has(session.user.role ?? "")) {
    return NextResponse.json({ error: "Only organization owners/admins can run the grant scout." }, { status: 403 });
  }

  let body: { organizationId?: string } = {};
  try {
    body = await req.json();
  } catch {
    // Empty body is fine — default to the session's active organization below.
  }

  const organizationId = body.organizationId || session.user.organizationId;
  if (!organizationId) {
    return NextResponse.json({ error: "No organization selected. Select an organization before running the scout." }, { status: 400 });
  }

  const org = await getAuthorizedOrganization(session.user.id, organizationId);
  if (!org) {
    return NextResponse.json({ error: "Organization not found or not accessible." }, { status: 403 });
  }

  try {
    const result = await runScoutAgent({
      triggeredBy: `MANUAL:${session.user.id}`,
      scope: { type: "SINGLE_ORGANIZATION", organizationId },
    });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof ScoutRunInProgressError) {
      return NextResponse.json(
        { error: "A grant scout run is already in progress.", runId: error.existingRunId },
        { status: 409 }
      );
    }
    console.error("[scout/run] error:", error);
    return NextResponse.json({ error: "The grant scout run failed to complete." }, { status: 500 });
  }
}
