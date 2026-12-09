import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { unstable_noStore as noStore } from "next/cache";
import prisma from "@/lib/db/prisma";
import { getAuthorizedOrganization } from "@/lib/org-access";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ReviewMatchActions } from "@/components/review/review-match-actions";
import { formatCurrency, formatDeadline } from "@/lib/utils";
import { AlertTriangle, Copy, FlaskConical } from "lucide-react";

export const dynamic = "force-dynamic";

const DECISION_LABELS: Record<string, string> = {
  NEW: "New",
  APPROVED: "Saved / Tracking",
  REJECTED: "Ignored",
  SAVED_FOR_LATER: "Saved for Later",
  NEEDS_RESEARCH: "Needs Research",
};

const ELIGIBILITY_LABELS: Record<string, string> = {
  ELIGIBLE: "Eligible",
  NOT_ELIGIBLE: "Not Eligible",
  UNKNOWN_NEEDS_VERIFICATION: "Needs Verification",
};

const CAN_APPLY_NEXT_STEP: Record<string, string> = {
  YES: "Ready to start an application.",
  LIKELY: "Likely eligible — verify with the official source before starting an application.",
  NO: "Not eligible to apply directly — consider a vendor/partner route if available.",
  UNKNOWN: "Eligibility unknown — research before deciding.",
};

export default async function ReviewInboxPage() {
  noStore();

  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");

  const organizationId = session.user.organizationId;
  if (!organizationId) {
    return (
      <div className="p-8">
        <Card>
          <p className="text-sm text-gray-600">
            Select or set up an organization to see its Daily Review Inbox.
          </p>
        </Card>
      </div>
    );
  }

  const org = await getAuthorizedOrganization(session.user.id, organizationId);
  if (!org) redirect("/dashboard");

  const matches = await prisma.grantOrgMatch.findMany({
    where: { organizationId },
    include: {
      opportunity: {
        select: {
          id: true,
          title: true,
          funder: true,
          description: true,
          eligibility: true,
          category: true,
          focusAreas: true,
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

  const mainMatches = matches.filter((m) => m.scoreConfidence !== "INSUFFICIENT");
  const researchQueue = matches.filter((m) => m.scoreConfidence === "INSUFFICIENT");

  function MatchCard({ match, dimmed }: { match: typeof matches[0]; dimmed?: boolean }) {
    const opp = match.opportunity;
    const award =
      opp.fundingAmount ??
      (opp.awardMin != null || opp.awardMax != null
        ? `${opp.awardMin != null ? formatCurrency(opp.awardMin) : "?"} – ${opp.awardMax != null ? formatCurrency(opp.awardMax) : "?"}`
        : "Not stated");

    const hasDescription = opp.description && opp.description.trim().length > 0;
    const hasEligibility = opp.eligibility && opp.eligibility.trim().length > 0;

    return (
      <Card key={match.id} className={!opp.isActive || dimmed ? "opacity-70" : undefined}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-gray-900">{opp.title}</h2>
              {!opp.isActive && <Badge variant="neutral" size="sm">Closed</Badge>}
              {opp.duplicateOfId && (
                <Badge variant="warning" size="sm" className="gap-1">
                  <Copy size={11} /> Possible duplicate
                </Badge>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              {opp.funder || "Agency not stated"}
              {opp.category ? ` · ${opp.category}` : ""}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-lg font-bold text-brand-700">
              {match.matchScore != null ? `${match.matchScore}/10` : "N/A"}
            </p>
            <p className="text-[10px] text-gray-400 uppercase tracking-wide">{match.scoreConfidence}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-2">
          <Badge variant={match.eligibilityStatus === "NOT_ELIGIBLE" ? "danger" : match.eligibilityStatus === "ELIGIBLE" ? "success" : "warning"} size="sm">
            {ELIGIBILITY_LABELS[match.eligibilityStatus] ?? match.eligibilityStatus}
          </Badge>
          <Badge variant="neutral" size="sm">{DECISION_LABELS[match.reviewDecision] ?? match.reviewDecision}</Badge>
          {match.couldBeVendorPartner && <Badge variant="info" size="sm">Possible vendor/partner route</Badge>}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-gray-600">
          <p>Deadline: {opp.isRolling ? "Rolling" : formatDeadline(opp.deadline) ?? "Not stated"}</p>
          <p>Estimated award: {award}</p>
        </div>

        {hasDescription && (
          <p className="mt-2 text-xs text-gray-600 leading-relaxed line-clamp-3">{opp.description}</p>
        )}

        {hasEligibility && (
          <p className="mt-1 text-xs text-gray-500">
            <span className="font-medium">Eligible applicants:</span> {opp.eligibility}
          </p>
        )}

        <p className="mt-3 text-xs text-gray-700 leading-relaxed">{match.fitRationale}</p>

        {match.informationGaps.length > 0 && (
          <div className="mt-2 flex items-start gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded px-2 py-1.5">
            <AlertTriangle size={12} className="shrink-0 mt-0.5" />
            <span>Missing/uncertain: {match.informationGaps.join("; ")}</span>
          </div>
        )}

        <p className="mt-2 text-xs font-medium text-gray-800">
          Recommended next step: {CAN_APPLY_NEXT_STEP[match.canApplyDirectly] ?? "Research further."}
        </p>

        <ReviewMatchActions matchId={match.id} />
      </Card>
    );
  }

  return (
    <div className="p-8 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-gray-900">Daily Review Inbox</h1>
        <p className="text-sm text-gray-500 mt-1">
          Grant Agent Engine matches for <span className="font-medium">{org.name}</span>. Automated scouting
          only discovers, scores, and prepares opportunities — nothing here submits an application.
          Switch organizations from the sidebar to review matches for a different workspace.
        </p>
      </div>

      {matches.length === 0 && (
        <Card>
          <p className="text-sm text-gray-600">
            No matches yet. Use &ldquo;Run Scout Now&rdquo; to search Grants.gov and score opportunities for
            this organization.
          </p>
        </Card>
      )}

      {mainMatches.length > 0 && (
        <div className="space-y-4">
          {mainMatches.map((match) => (
            <MatchCard key={match.id} match={match} />
          ))}
        </div>
      )}

      {researchQueue.length > 0 && (
        <div className="mt-10">
          <div className="flex items-center gap-2 mb-3">
            <FlaskConical size={16} className="text-gray-400" />
            <h2 className="text-sm font-semibold text-gray-700">Research Queue</h2>
            <span className="text-xs text-gray-400">({researchQueue.length})</span>
          </div>
          <p className="text-xs text-gray-500 mb-4">
            These records were returned by search but lack a full description, funder name, or award details.
            They are not scored as personalized matches. Research the official source before deciding.
          </p>
          <div className="space-y-4">
            {researchQueue.map((match) => (
              <MatchCard key={match.id} match={match} dimmed />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
