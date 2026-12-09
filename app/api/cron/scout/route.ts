/**
 * GET /api/cron/scout — scheduled Grant Scout trigger
 *
 * Protected ONLY by `Authorization: Bearer <CRON_SECRET>`. No query-string secret
 * is ever accepted. The secret itself is never logged — only a boolean match
 * result. Missing/misconfigured/mismatched secret returns 401.
 *
 * Safely no-ops (and reports why) when there is no enabled GrantScoutSchedule row
 * or no GrantSource approved for automatic scouting — schedules are off by default
 * and this route never overrides that.
 */
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { runScoutAgent, ScoutRunInProgressError } from "@/lib/agents/scout-agent";
import { resolveScheduledScope, shouldRunScheduledFetch, verifyCronSecret } from "@/lib/agents/scout-schedule";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const authorized = verifyCronSecret(req.headers.get("authorization"), process.env.CRON_SECRET);
  if (!authorized) {
    // Never log the header value or the configured secret.
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const schedules = await prisma.grantScoutSchedule.findMany({
    select: { isEnabled: true, organizationIds: true },
  });
  const scheduledScope = resolveScheduledScope(schedules);

  const grantsGovSource = await prisma.grantSource.findFirst({
    where: { name: "Grants.gov" },
    select: { isActive: true, isApprovedForAutoScout: true, fetcherKey: true },
  });

  const gate = shouldRunScheduledFetch(scheduledScope, grantsGovSource);
  if (!gate.run) {
    return NextResponse.json({ success: true, skipped: true, reason: gate.reason });
  }

  const scope =
    scheduledScope.type === "ALL_ACTIVE_ORGANIZATIONS"
      ? { type: "ALL_ACTIVE_ORGANIZATIONS" as const }
      : { type: "SPECIFIC_ORGANIZATIONS" as const, organizationIds: (scheduledScope as { organizationIds: string[] }).organizationIds };

  try {
    const result = await runScoutAgent({ triggeredBy: "SCHEDULE", scope });
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof ScoutRunInProgressError) {
      return NextResponse.json({ success: true, skipped: true, reason: "A scout run was already in progress." });
    }
    console.error("[cron/scout] error:", error);
    return NextResponse.json({ error: "The scheduled scout run failed to complete." }, { status: 500 });
  }
}
