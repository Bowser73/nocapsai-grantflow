import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { Topbar } from "@/components/ui/topbar";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatDate } from "@/lib/utils";
import prisma from "@/lib/db/prisma";
import {
  Search,
  ExternalLink,
  ArrowRight,
  Info,
  Zap,
  ShieldCheck,
  AlertTriangle,
  PlusCircle,
} from "lucide-react";
import Link from "next/link";
import { GrantSearchBox } from "@/components/search/grant-search-box";
import { topicRelevance } from "@/lib/search/relevance";
import { PrivateFundingSearch } from "@/components/search/private-funding-search";
import { OfficialUrlImporter } from "@/components/opportunities/official-url-importer";

export const metadata = { title: "Grant Search" };

export default async function SearchPage(props: {
  searchParams: Promise<{ q?: string; live?: string; ids?: string; applicant?: string; offset?: string; total?: string }>;
}) {
  const searchParams = await props.searchParams;
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  const organization = session.user.organizationId ? await prisma.organization.findUnique({
    where: { id: session.user.organizationId }, select: { orgType: true, state: true },
  }) : null;
  const query = searchParams.q ?? "";
  const showedLive = searchParams.live === "1";
  const liveIds = (searchParams.ids ?? "")
    .split(",")
    .filter((id) => /^\d+$/.test(id))
    .slice(0, 25);

  // Preserve meaningful topics, including short terms such as AI and arts.
  const filler = new Set([
    "find",
    "search",
    "show",
    "grants",
    "grant",
    "funding",
    "for",
    "in",
    "of",
    "the",
    "a",
    "an",
    "and",
    "with",
    "to",
    "my",
  ]);
  const queryWords = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const searchTerms = queryWords.filter((word) => !filler.has(word));

  const grants = await prisma.grantOpportunity.findMany({
    where: {
      isActive: true,
      ...(showedLive
        ? { externalId: { in: liveIds } }
        : searchTerms.length > 0
          ? {
              AND: searchTerms.map((term) => ({
                OR: [
                  { title: { contains: term, mode: "insensitive" } },
                  { funder: { contains: term, mode: "insensitive" } },
                  { description: { contains: term, mode: "insensitive" } },
                  { category: { contains: term, mode: "insensitive" } },
                ],
              })),
            }
          : { id: { in: [] } }),
    },
    orderBy: [{ matchScore: "desc" }, { updatedAt: "desc" }],
    take: 40,
    select: {
      id: true,
      title: true,
      funder: true,
      description: true,
      category: true,
      awardMin: true,
      awardMax: true,
      deadline: true,
      matchScore: true,
      dataQuality: true,
      sourceUrl: true,
      verificationStatus: true,
      eligibility: true,
    },
  });

  grants.sort((a, b) => topicRelevance(b, query).score - topicRelevance(a, query).score);

  const verificationLabels: Record<string, string> = {
    UNVERIFIED: "Unverified",
    OFFICIAL_SOURCE_RETRIEVED: "Official source retrieved",
    NEEDS_MANUAL_REVIEW: "Needs manual review",
    VERIFIED_BY_USER: "Verified by user",
    CLOSED: "Closed",
    ARCHIVED: "Archived",
  };

  return (
    <div>
      <Topbar title="Grant Search" userName={session.user.name ?? undefined} />
      <div className="p-6 max-w-5xl mx-auto space-y-5">
        <GrantSearchBox key={`${query}:${searchParams.applicant}:${searchParams.offset}`} initialQuery={query} initialApplicant={searchParams.applicant ?? organization?.orgType ?? ""} live={showedLive} offset={Math.max(0, Number(searchParams.offset) || 0)} total={Math.max(0, Number(searchParams.total) || 0)} />

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-green-800">
              <ShieldCheck size={14} />
              Grants.gov
            </div>
            <p className="mt-1 text-xs text-green-700">
              Search federal grants, press Enter, or choose a topic to retrieve current federal listings.
            </p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-800">
              <Info size={14} />
              Saved Library
            </div>
            <p className="mt-1 text-xs text-blue-700">
              Search saved library checks records already retrieved or imported.
            </p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
              <AlertTriangle size={14} />
              Local / Private
            </div>
            <p className="mt-1 text-xs text-amber-700">
              Community and private grants usually require website verification.
            </p>
          </div>
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-800">
              <PlusCircle size={14} />
              Imported / Manual
            </div>
            <p className="mt-1 text-xs text-gray-600">
              Save verified pages with source status and extraction warnings.
            </p>
          </div>
        </div>

        <PrivateFundingSearch initialApplicant={organization?.orgType} initialState={organization?.state ?? ""} />
        <OfficialUrlImporter />

        {/* Live search confirmation banner */}
        {showedLive && (
          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-md px-4 py-3 text-sm text-amber-800">
            <Zap size={15} className="shrink-0 text-amber-500" />
            <span>
              Showing records returned by your <strong>Grants.gov</strong>{" "}
              search (25 per page; use Next results for more). These are keyword results, not
              confirmed eligibility or personalized recommendations.
            </span>
          </div>
        )}

        {/* Data quality notice */}
        <div className="flex items-start gap-2 bg-blue-50 border border-blue-100 rounded-md px-4 py-3 text-sm text-blue-800">
          <Info size={15} className="shrink-0 mt-0.5 text-blue-500" />
          <span>
            Use the official source to check current terms. Grant data labeled{" "}
            <strong>Uncertain</strong> was unavailable at time of fetch — always
            verify deadlines and eligibility at the source before applying.
          </span>
        </div>

        {/* Results */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700">
              {query ? `Results for "${query}"` : "Search for funding"}
              <span className="text-gray-400 font-normal ml-2">
                {query ? `${grants.length} shown` : "Choose a topic above"}
              </span>
            </h2>
          </div>

          {grants.map((grant) => {
            const isLive = grant.sourceUrl.includes("grants.gov");
            return (
              <Card key={grant.id} hover className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <Badge variant="neutral">{grant.category}</Badge>
                      {isLive && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                          <Zap size={10} />
                          Federal source
                        </span>
                      )}
                      {grant.dataQuality === "UNCERTAIN" && (
                        <Badge variant="warning">Uncertain data</Badge>
                      )}
                      <Badge
                        variant={
                          grant.verificationStatus === "VERIFIED_BY_USER"
                            ? "success"
                            : "warning"
                        }
                      >
                        {verificationLabels[grant.verificationStatus] ??
                          grant.verificationStatus}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-semibold text-gray-900 mb-0.5">
                      {grant.title}
                    </h3>
                    <p className="text-xs text-gray-500 mb-2">{grant.funder}</p>
                    <p className="text-xs text-brand-700 mb-1">{topicRelevance(grant, query).reason}</p>
                    <p className="text-sm text-gray-600 line-clamp-2">
                      {grant.description}
                    </p>
                    {grant.eligibility && <p className="text-xs text-gray-600 mt-2">Applicants: {grant.eligibility}</p>}
                  </div>

                  <div className="shrink-0 text-right space-y-1">
                    {(grant.awardMin != null || grant.awardMax != null) && (
                      <div>
                        <p className="text-xs text-gray-400">Award</p>
                        <p className="text-sm font-semibold text-gray-800">
                          {grant.awardMin != null && grant.awardMax != null
                            ? `${formatCurrency(grant.awardMin)} – ${formatCurrency(grant.awardMax)}`
                            : formatCurrency(
                                (grant.awardMax ?? grant.awardMin)!,
                              )}
                        </p>
                      </div>
                    )}
                    {grant.deadline && (
                      <div>
                        <p className="text-xs text-gray-400">Deadline</p>
                        <p className="text-sm font-semibold text-gray-800">
                          {formatDate(grant.deadline)}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                  <a
                    href={grant.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-brand-600 transition-colors"
                  >
                    <ExternalLink size={12} />
                    {isLive ? "View on Grants.gov" : "View source"}
                  </a>
                  <Link href={`/grants/${grant.id}`}>
                    <Button
                      size="sm"
                      variant="secondary"
                      iconRight={<ArrowRight size={13} />}
                    >
                      View Details
                    </Button>
                  </Link>
                </div>
              </Card>
            );
          })}

          {grants.length === 0 && !!query && (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 px-6 py-8 text-gray-600">
              <Search size={32} className="mx-auto mb-3 opacity-40" />
              <p className="text-sm font-semibold text-center">
                {showedLive
                  ? "No active federal results to display for this search"
                  : "No saved grants matched this search"}
              </p>
              <p className="text-xs mt-1 text-center text-gray-500">
                {query
                  ? `${showedLive ? "Federal keyword results" : "Saved library results"} for "${query}".`
                  : "GrantFlow searched your saved opportunity library."}
              </p>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-md border border-white bg-white px-3 py-2">
                  <p className="font-semibold text-gray-700">
                    What was searched
                  </p>
                  <p className="mt-1 text-gray-500">
                    Saved GrantFlow opportunities. Grants.gov only if you
                    clicked Search federal grants.
                  </p>
                </div>
                <div className="rounded-md border border-white bg-white px-3 py-2">
                  <p className="font-semibold text-gray-700">
                    What may be missing
                  </p>
                  <p className="mt-1 text-gray-500">
                    Local community foundations, corporate foundations, and
                    private funders often are not listed on Grants.gov.
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link href="/funding-scout">
                  <Button size="sm" variant="secondary">
                    Open Recommended Sources
                  </Button>
                </Link>
                <Link href="/opportunities/new">
                  <Button size="sm" variant="secondary">
                    Add Opportunity Manually
                  </Button>
                </Link>
                <Button size="sm" variant="ghost">
                  Paste an Official URL Above
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
