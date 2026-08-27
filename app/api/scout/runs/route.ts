/**
 * GET /api/scout/runs — recent GrantScoutRun history
 *
 * LIMITATION (documented, not hidden): GrantScoutRun has no direct
 * organization-scoping column in the Prisma schema — a run is a single global
 * Grants.gov sweep that fans out to many organizations via GrantOrgMatch. Because
 * there is no reliable way to scope a run to "organizations this user can access"
 * without an extra join, non-privileged users receive only a SAFE SUMMARY (id,
 * status, timestamps, and aggregate totals — no errorMessage, no sourceResults,
 * no triggeredBy detail beyond MANUAL/SCHEDULE). OWNER/ADMIN receive full detail.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PRIVILEGED_ROLES = new Set(["OWNER", "ADMIN"]);
const RUN_HISTORY_LIMIT = 20;

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const runs = await prisma.grantScoutRun.findMany({
    orderBy: { startedAt: "desc" },
    take: RUN_HISTORY_LIMIT,
  });

  const isPrivileged = PRIVILEGED_ROLES.has(session.user.role ?? "");

  const data = runs.map((run) => {
    const safeSummary = {
      id: run.id,
      status: run.status,
      startedAt: run.startedAt,
      completedAt: run.completedAt,
      totalFound: run.totalFound,
      totalNew: run.totalNew,
      totalDuplicates: run.totalDuplicates,
      triggeredBy: run.triggeredBy.startsWith("MANUAL:") ? "MANUAL" : run.triggeredBy,
    };
    if (!isPrivileged) return safeSummary;
    return {
      ...safeSummary,
      triggeredBy: run.triggeredBy,
      sourcesQueried: run.sourcesQueried,
      sourceResults: run.sourceResults,
      errorMessage: run.errorMessage,
    };
  });

  return NextResponse.json({
    success: true,
    data,
    scopeLimitation: isPrivileged
      ? undefined
      : "Run history is shown as a safe summary because GrantScoutRun is not organization-scoped in the schema.",
  });
}
