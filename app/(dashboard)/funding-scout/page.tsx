import { auth } from "@/auth";
import { redirect } from "next/navigation";
import prisma from "@/lib/db/prisma";
import { isDatabaseConnectionError } from "@/lib/db/errors";
import { Topbar } from "@/components/ui/topbar";
import { PrivateFundingSearch } from "@/components/search/private-funding-search";
import { FundingScoutView } from "@/components/funding-scout/funding-scout-view";
import type { OrgProfileSnapshot } from "@/lib/funding-scout";
import { AlertTriangle, Radar } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Funding Scout" };

async function getFundingScoutOrganization(organizationId: string) {
  return prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      name: true,
      orgType: true,
      missionStatement: true,
      programsServices: true,
      targetPopulation: true,
      geographicArea: true,
      city: true,
      state: true,
      annualBudget: true,
      profileCompleteness: true,
      pastGrantsNarrative: true,
    },
  });
}

function DatabaseUnavailableState({ userName }: { userName?: string }) {
  return (
    <div>
      <Topbar title="Funding Scout" userName={userName} />
      <div className="p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
            <div>
              <h2 className="text-sm font-semibold text-amber-900">
                Database connection unavailable
              </h2>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-amber-800">
                Funding Scout is running, but it cannot load your organization profile
                because the configured database is unavailable. Check the database
                connection settings or network access, then refresh this page.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function FundingScoutPage() {
  const session = await auth();
  if (!session?.user) redirect("/auth/login");

  // Load org profile
  let org: OrgProfileSnapshot | null = null;

  if (session.user.organizationId) {
    let dbOrg: Awaited<ReturnType<typeof getFundingScoutOrganization>>;

    try {
      dbOrg = await getFundingScoutOrganization(session.user.organizationId);
    } catch (error) {
      if (isDatabaseConnectionError(error)) {
        console.error(
          "[FundingScoutPage] Database unavailable while loading organization profile:",
          error instanceof Error ? error.message : String(error)
        );
        return (
          <DatabaseUnavailableState userName={session.user.name ?? undefined} />
        );
      }
      throw error;
    }

    if (dbOrg) {
      org = {
        name: dbOrg.name,
        orgType: dbOrg.orgType as string,
        missionStatement: dbOrg.missionStatement,
        programsServices: dbOrg.programsServices,
        targetPopulation: dbOrg.targetPopulation,
        geographicArea: dbOrg.geographicArea,
        city: dbOrg.city,
        state: dbOrg.state,
        annualBudget: dbOrg.annualBudget,
        profileCompleteness: dbOrg.profileCompleteness,
        pastGrantsNarrative: dbOrg.pastGrantsNarrative,
      };
    }
  }

  return (
    <div>
      <Topbar title="Funding Scout" userName={session.user.name ?? undefined} />

      {org ? (
        <>
          <div className="p-6"><PrivateFundingSearch initialApplicant={org.orgType ?? ""} initialState={org.state ?? ""} /></div>
          <FundingScoutView org={org} />
        </>
      ) : (
        /* ── No org profile yet ─────────────────────────────────────────── */
        <div className="p-6 max-w-2xl mx-auto">
          <div className="flex flex-col items-center text-center py-16 gap-4">
            <div className="w-14 h-14 rounded-full bg-brand-50 flex items-center justify-center">
              <Radar className="w-7 h-7 text-brand-500" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-gray-900 mb-1">
                Set up your organization profile first
              </h2>
              <p className="text-sm text-gray-500 leading-relaxed max-w-md">
                Funding Scout analyzes your mission statement, programs, location, and target
                population to generate a tailored grant strategy. Complete your profile to
                get started.
              </p>
            </div>
            <Link href="/profile">
              <Button size="lg" icon={<Radar size={17} />}>
                Go to Organization Profile
              </Button>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
