/**
 * POST /api/scout/matches/[matchId]/decision
 *
 * The ONLY code path that sets a human review decision on a GrantOrgMatch. A human
 * decision always outranks automated recommendations — lib/agents/scout-agent.ts
 * never writes reviewDecision/reviewedById/reviewedAt on an existing match.
 *
 * Body: { reviewDecision?: "APPROVED"|"REJECTED"|"SAVED_FOR_LATER"|"NEEDS_RESEARCH",
 *         eligibilityStatus?: "NOT_ELIGIBLE"|"ELIGIBLE"|"UNKNOWN_NEEDS_VERIFICATION",
 *         note?: string }
 *
 * This route (and everything downstream of it) NEVER submits a grant application —
 * it only records a review decision on the match itself.
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db/prisma";
import { getAuthorizedOrganization } from "@/lib/org-access";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const decisionSchema = z.object({
  reviewDecision: z.enum(["APPROVED", "REJECTED", "SAVED_FOR_LATER", "NEEDS_RESEARCH"]).optional(),
  eligibilityStatus: z.enum(["NOT_ELIGIBLE", "ELIGIBLE", "UNKNOWN_NEEDS_VERIFICATION"]).optional(),
  note: z.string().max(2000).optional(),
});

export async function POST(req: NextRequest, props: { params: Promise<{ matchId: string }> }) {
  const params = await props.params;
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  if (!parsed.data.reviewDecision && !parsed.data.eligibilityStatus) {
    return NextResponse.json({ error: "Provide reviewDecision and/or eligibilityStatus." }, { status: 400 });
  }

  const match = await prisma.grantOrgMatch.findUnique({ where: { id: params.matchId } });
  if (!match) {
    return NextResponse.json({ error: "Match not found." }, { status: 404 });
  }

  const org = await getAuthorizedOrganization(session.user.id, match.organizationId);
  if (!org) {
    return NextResponse.json({ error: "Organization not found or not accessible." }, { status: 403 });
  }

  const updated = await prisma.grantOrgMatch.update({
    where: { id: match.id },
    data: {
      ...(parsed.data.reviewDecision ? { reviewDecision: parsed.data.reviewDecision, reviewedById: session.user.id, reviewedAt: new Date() } : {}),
      ...(parsed.data.eligibilityStatus ? { eligibilityStatus: parsed.data.eligibilityStatus } : {}),
    },
  });

  if (parsed.data.reviewDecision) {
    await prisma.grantMatchDecisionLog.create({
      data: {
        matchId: match.id,
        fromDecision: match.reviewDecision,
        toDecision: parsed.data.reviewDecision,
        note: parsed.data.note ?? null,
        changedById: session.user.id,
      },
    });
  }

  return NextResponse.json({ success: true, data: updated });
}
