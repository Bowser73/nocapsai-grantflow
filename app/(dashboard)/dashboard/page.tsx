import { auth } from "@/auth";
import { redirect } from "next/navigation";
import prisma from "@/lib/db/prisma";
import { isDatabaseConnectionError } from "@/lib/db/errors";
import { Topbar } from "@/components/ui/topbar";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatCurrency, formatDeadline, getDeadlineUrgency } from "@/lib/utils";
import { cn } from "@/lib/utils";
import {
  FOR_PROFIT_APPLICANT_WARNING,
  GRANT_DASHBOARD_LANE_LABELS,
  GRANT_ELIGIBILITY_LABELS,
  GRANT_STAGE_LABELS,
  getGrantDashboardLane,
  shouldWarnForProfitApplicant,
  type GrantDashboardLane,
} from "@/lib/grant-workflows";
import {
  Search,
  TrendingUp,
  Clock,
  Award,
  AlertTriangle,
  Plus,
  ArrowRight,
  Building2,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import type { ApplicationStatus } from "@prisma/client";

export const metadata = { title: "Dashboard" };

function DatabaseUnavailableState({ userName }: { userName?: string }) {
  return (
    <div>
      <Topbar title="Dashboard" userName={userName} />
      <div className="p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <h2 className="text-sm font-semibold text-amber-900">
                Database connection unavailable
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-amber-800">
                GrantFlow AI is running, but it cannot reach the configured database right now.
                Check the database connection settings or network access, then refresh this page.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

async function getDashboardData(orgId: string) {
  return Promise.all([
    prisma.organization.findUnique({
      where: { id: orgId },
      select: { name: true, profileCompleteness: true },
    }),
    prisma.grantApplication.findMany({
      where: { organizationId: orgId },
      include: {
        opportunity: { select: { title: true, funder: true } },
      },
      orderBy: { deadline: "asc" },
      take: 10,
    }),
    prisma.grantApplication.aggregate({
      where: {
        organizationId: orgId,
        requestedAmount: { not: null },
        status: { notIn: ["DENIED", "CLOSED"] },
      },
      _sum: { requestedAmount: true },
    }),
    prisma.grantOpportunity.findMany({
      where: { isActive: true },
      select: {
        id: true,
        title: true,
        funder: true,
        deadline: true,
        awardMax: true,
        fundingAmount: true,
        eligibilityTag: true,
        applicantOrganization: true,
        applicantTypeRequired: true,
        nocapsCanApplyDirectly: true,
        nocapsCanParticipateAsPartner: true,
        partnerClientName: true,
        applicationStatus: true,
        nextAction: true,
        riskNotes: true,
      },
      orderBy: [{ deadline: "asc" }, { updatedAt: "desc" }],
      take: 40,
    }),
  ]);
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.organizationId) {
    // No org yet — prompt to create one
    return (
      <div className="p-6">
        <Topbar title="Dashboard" userName={session?.user?.name ?? undefined} />
        <div className="flex flex-col items-center justify-center mt-24 text-center">
          <div className="w-16 h-16 bg-brand-100 rounded-2xl flex items-center justify-center mb-4">
            <Building2 className="w-8 h-8 text-brand-600" />
          </div>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Set up your organization</h2>
          <p className="text-sm text-gray-500 max-w-sm mb-6">
            Link your account to your organization so GrantFlow AI can find and personalize grants for you.
          </p>
          <Link href="/onboarding">
            <Button icon={<Plus size={16} />}>Set Up Organization</Button>
          </Link>
        </div>
      </div>
    );
  }

  const orgId = session.user.organizationId;

  // Load dashboard data
  let dashboardData: Awaited<ReturnType<typeof getDashboardData>>;

  try {
    dashboardData = await getDashboardData(orgId);
  } catch (error) {
    if (isDatabaseConnectionError(error)) {
      console.error(
        "[DashboardPage] Database unavailable while loading dashboard:",
        error instanceof Error ? error.message : String(error)
      );
      return (
        <DatabaseUnavailableState userName={session.user.name ?? undefined} />
      );
    }
    throw error;
  }

  const [org, applications, totalFunding, opportunities] = dashboardData;

  // Status counts
  const statusCounts: Partial<Record<ApplicationStatus, number>> = {};
  for (const app of applications) {
    statusCounts[app.status] = (statusCounts[app.status] ?? 0) + 1;
  }

  const upcomingDeadlines = applications.filter(
    (a) => a.deadline && getDeadlineUrgency(a.deadline) !== "normal" && getDeadlineUrgency(a.deadline) !== "none"
  );

  const activeGrants = applications.filter(
    (a) => !["DENIED", "CLOSED"].includes(a.status)
  ).length;

  const laneOrder: GrantDashboardLane[] = ["nocaps", "twizted", "dads", "partnerOnly", "watchlist"];
  const opportunityLanes = new Map<GrantDashboardLane, typeof opportunities>();
  for (const lane of laneOrder) opportunityLanes.set(lane, []);
  for (const opportunity of opportunities) {
    const lane = getGrantDashboardLane(opportunity);
    opportunityLanes.get(lane)?.push(opportunity);
  }

  const stats = [
    {
      label: "Active Grants",
      value: activeGrants,
      icon: TrendingUp,
      color: "text-brand-600",
      bg: "bg-brand-50",
    },
    {
      label: "Potential Funding",
      value: formatCurrency(totalFunding._sum.requestedAmount ?? 0),
      icon: Award,
      color: "text-green-600",
      bg: "bg-green-50",
    },
    {
      label: "Upcoming Deadlines",
      value: upcomingDeadlines.length,
      icon: Clock,
      color: "text-amber-600",
      bg: "bg-amber-50",
    },
    {
      label: "Needs Attention",
      value: (statusCounts["NEEDS_REVIEW"] ?? 0) + (statusCounts["FOLLOW_UP_NEEDED"] ?? 0),
      icon: AlertTriangle,
      color: "text-red-600",
      bg: "bg-red-50",
    },
  ];

  return (
    <div>
      <Topbar
        title={`Welcome back${session.user.name ? `, ${session.user.name.split(" ")[0]}` : ""}`}
        userName={session.user.name ?? undefined}
        actions={
          <Link href="/search">
            <Button size="sm" icon={<Search size={14} />}>
              Find Grants
            </Button>
          </Link>
        }
      />

      <div className="p-6 space-y-6">
        {/* Profile completeness warning */}
        {org && org.profileCompleteness < 80 && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AlertTriangle size={16} className="text-amber-500 shrink-0" />
              <div>
                <p className="text-sm font-medium text-amber-800">
                  Your organization profile is {org.profileCompleteness}% complete
                </p>
                <p className="text-xs text-amber-600 mt-0.5">
                  A complete profile helps GrantFlow AI find better-matching grants.
                </p>
              </div>
            </div>
            <Link href="/profile">
              <Button variant="secondary" size="sm" iconRight={<ArrowRight size={14} />}>
                Complete Profile
              </Button>
            </Link>
          </div>
        )}

        {/* Stats row */}
        <div className="grid grid-cols-4 gap-4">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <Card key={stat.label} className="flex items-center gap-4">
                <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", stat.bg)}>
                  <Icon size={20} className={stat.color} />
                </div>
                <div>
                  <p className="text-2xl font-bold text-gray-900">{stat.value}</p>
                  <p className="text-xs text-gray-500 mt-0.5">{stat.label}</p>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Grant workflow lanes */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Grant Workflows</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Direct organization grants are separated from partner/client opportunities.
              </p>
            </div>
            <Link href="/opportunities/new">
              <Button size="sm" variant="secondary" icon={<Plus size={14} />}>
                Add Opportunity
              </Button>
            </Link>
          </div>

          <div className="grid grid-cols-5 gap-3">
            {laneOrder.map((lane) => {
              const laneItems = opportunityLanes.get(lane) ?? [];
              return (
                <Card key={lane} className="p-3 min-h-[220px]">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-xs font-bold text-gray-700 leading-tight">
                      {GRANT_DASHBOARD_LANE_LABELS[lane]}
                    </h3>
                    <span className="text-xs font-semibold bg-gray-100 text-gray-500 px-2 py-0.5 rounded-full">
                      {laneItems.length}
                    </span>
                  </div>

                  {laneItems.length === 0 ? (
                    <p className="text-xs text-gray-400">No opportunities in this lane.</p>
                  ) : (
                    <div className="space-y-2">
                      {laneItems.slice(0, 4).map((opportunity) => {
                        const warnForProfit = shouldWarnForProfitApplicant(opportunity);
                        return (
                          <Link
                            key={opportunity.id}
                            href={`/grants/${opportunity.id}`}
                            className="block rounded-md border border-gray-100 bg-gray-50 p-2 hover:bg-white hover:border-brand-100 transition-colors"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-gray-900 line-clamp-2">
                                {opportunity.title}
                              </p>
                              {warnForProfit && (
                                <ShieldAlert size={13} className="text-amber-600 shrink-0 mt-0.5" />
                              )}
                            </div>
                            <p className="text-[11px] text-gray-500 truncate mt-0.5">
                              {opportunity.funder}
                            </p>
                            <div className="flex flex-wrap items-center gap-1 mt-2">
                              <span className="text-[10px] font-medium rounded-full bg-white border border-gray-200 text-gray-600 px-1.5 py-0.5">
                                {GRANT_STAGE_LABELS[opportunity.applicationStatus]}
                              </span>
                              <span className="text-[10px] font-medium rounded-full bg-white border border-gray-200 text-gray-600 px-1.5 py-0.5">
                                {GRANT_ELIGIBILITY_LABELS[opportunity.eligibilityTag]}
                              </span>
                            </div>
                            <div className="mt-2 space-y-1 text-[11px] text-gray-500">
                              <p className="truncate">
                                Applicant: {opportunity.applicantOrganization || opportunity.partnerClientName || "Not assigned"}
                              </p>
                              {(opportunity.fundingAmount || opportunity.awardMax) && (
                                <p className="truncate">
                                  Funding: {opportunity.fundingAmount ?? formatCurrency(opportunity.awardMax)}
                                </p>
                              )}
                              {opportunity.deadline && (
                                <p>Deadline: {formatDeadline(opportunity.deadline)}</p>
                              )}
                              {opportunity.nextAction && (
                                <p className="line-clamp-2">Next: {opportunity.nextAction}</p>
                              )}
                            </div>
                            {warnForProfit && (
                              <p className="mt-2 text-[10px] leading-snug text-amber-800 bg-amber-50 border border-amber-100 rounded px-2 py-1">
                                {FOR_PROFIT_APPLICANT_WARNING}
                              </p>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </section>

        {/* Main content: recent grants + deadlines */}
        <div className="grid grid-cols-3 gap-6">
          {/* Recent applications */}
          <div className="col-span-2">
            <Card padding="none">
              <CardHeader className="px-5 pt-4 pb-0">
                <CardTitle>Recent Applications</CardTitle>
                <Link href="/tracker" className="text-xs text-brand-600 hover:underline font-medium flex items-center gap-1">
                  View all <ArrowRight size={12} />
                </Link>
              </CardHeader>

              {applications.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-center">
                  <Search size={32} className="text-gray-300 mb-3" />
                  <p className="text-sm text-gray-500">No applications yet</p>
                  <p className="text-xs text-gray-400 mt-1 mb-4">Search for grants to get started</p>
                  <Link href="/search">
                    <Button size="sm" icon={<Search size={14} />}>Find Grants</Button>
                  </Link>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {applications.slice(0, 6).map((app) => {
                    const urgency = getDeadlineUrgency(app.deadline);
                    return (
                      <Link
                        key={app.id}
                        href={`/grants/${app.id}`}
                        className="flex items-center gap-4 px-5 py-3.5 hover:bg-gray-50 transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">
                            {app.opportunity.title}
                          </p>
                          <p className="text-xs text-gray-500 truncate mt-0.5">
                            {app.opportunity.funder}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          {app.deadline && (
                            <span className={cn(
                              "text-xs font-medium",
                              urgency === "overdue" && "text-red-600",
                              urgency === "urgent" && "text-amber-600",
                              urgency === "soon" && "text-amber-500",
                              urgency === "normal" && "text-gray-400",
                            )}>
                              {formatDeadline(app.deadline)}
                            </span>
                          )}
                          <StatusBadge status={app.status} />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          {/* Right column */}
          <div className="space-y-4">
            {/* Profile completeness */}
            <Card>
              <CardHeader className="mb-3">
                <CardTitle>Profile Strength</CardTitle>
                <Link href="/profile" className="text-xs text-brand-600 hover:underline">Edit</Link>
              </CardHeader>
              <Progress value={org?.profileCompleteness ?? 0} label="Completeness" />
              <p className="text-xs text-gray-500 mt-2">
                {(org?.profileCompleteness ?? 0) < 80
                  ? "Complete your profile to improve grant matching accuracy."
                  : "Great! Your profile is well-filled."}
              </p>
            </Card>

            {/* Grant status breakdown */}
            <Card>
              <CardTitle className="mb-3">Status Breakdown</CardTitle>
              {applications.length === 0 ? (
                <p className="text-xs text-gray-400">No applications yet</p>
              ) : (
                <div className="space-y-2">
                  {(Object.entries(statusCounts) as [ApplicationStatus, number][]).map(([status, count]) => (
                    <div key={status} className="flex items-center justify-between text-sm">
                      <StatusBadge status={status} />
                      <span className="font-semibold text-gray-700">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
