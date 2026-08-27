/**
 * GET /api/scout/matches?organizationId=...&reviewDecision=...
 *
 * Returns GrantOrgMatch rows (joined with their GrantOpportunity) for ONE
 * organization the caller is authorized to access — verified via the same
 * access rule used everywhere else in the app (member OR creator).
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import prisma from "@/lib/db/prisma";
import { getAuthorizedOrganization } from "@/lib/org-access";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const VALID_DECISIONS = new Set(["NEW", "APPROVED", "REJECTED", "SAVED_FOR_LATER", "NEEDS_RESEARCH"]);

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const organizationId = searchParams.get("organizationId") || session.user.organizationId;
  if (!organizationId) {
    return NextResponse.json({ error: "organizationId is required." }, { status: 400 });
  }

  const org = await getAuthorizedOrganization(session.user.id, organizationId);
  if (!org) {
    return NextResponse.json({ error: "Organization not found or not accessible." }, { status: 403 });
  }

  const reviewDecisionParam = searchParams.get("reviewDecision");
  const reviewDecision =
    reviewDecisionParam && VALID_DECISIONS.has(reviewDecisionParam) ? reviewDecisionParam : undefined;

  const matches = await prisma.grantOrgMatch.findMany({
    where: {
      organizationId,
      ...(reviewDecision ? { reviewDecision: reviewDecision as never } : {}),
    },
    include: {
      opportunity: {
        select: {
          id: true,
          title: true,
          funder: true,
          deadline: true,
          isRolling: true,
          isActive: true,
          awardMin: true,
          awardMax: true,
          fundingAmount: true,
          sourceUrl: true,
          applicationUrl: true,
          duplicateOfId: true,
        },
      },
    },
    orderBy: [{ matchScore: "desc" }, { evaluatedAt: "desc" }],
    take: 100,
  });

  return NextResponse.json({ success: true, organization: org, data: matches });
}
