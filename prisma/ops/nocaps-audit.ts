/**
 * TEMPORARY read-only re-audit of NoCapsAI records. No writes.
 * Run: npx tsx _nocaps_audit.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ log: ["error"] });

const DEMO_EMAIL = "demo@grantflow.ai";

const FIELDS = {
  id: true,
  name: true,
  orgType: true,
  ein: true,
  website: true,
  email: true,
  missionStatement: true,
  visionStatement: true,
  programsServices: true,
  geographicArea: true,
  targetPopulation: true,
  city: true,
  state: true,
  zip: true,
  annualBudget: true,
  fiscalYearEnd: true,
  hasAudit: true,
  profileCompleteness: true,
  createdByUserId: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { users: true, applications: true, documents: true, searchQueries: true } },
} as const;

function summarize(o: any) {
  return {
    id: o.id,
    name: o.name,
    orgType: o.orgType,
    ein: o.ein,
    website: o.website,
    email: o.email,
    missionStatementPresent: Boolean(o.missionStatement),
    visionStatementPresent: Boolean(o.visionStatement),
    programsServicesPresent: Boolean(o.programsServices),
    geographicArea: o.geographicArea,
    targetPopulationPresent: Boolean(o.targetPopulation),
    city: o.city,
    state: o.state,
    zip: o.zip,
    annualBudget: o.annualBudget,
    fiscalYearEnd: o.fiscalYearEnd,
    hasAudit: o.hasAudit,
    profileCompleteness: o.profileCompleteness,
    createdByUserId: o.createdByUserId,
    linkedUserCount: o._count.users,
    documentsCount: o._count.documents,
    applicationsCount: o._count.applications,
    searchQueriesCount: o._count.searchQueries,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  };
}

async function main() {
  const demo = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: { id: true, email: true, organizationId: true, organization: { select: { id: true, name: true } } },
  });
  console.log("DEMO USER:", JSON.stringify(demo));

  // Sweep every org whose name contains "nocaps" (case-insensitive) so we catch all NoCaps records.
  const nocaps = await prisma.organization.findMany({
    where: { name: { contains: "nocaps", mode: "insensitive" } },
    select: FIELDS,
    orderBy: { createdAt: "asc" },
  });

  console.log(`\n=== NoCaps RECORDS (${nocaps.length}) ===`);
  for (const o of nocaps) {
    console.log(JSON.stringify(summarize(o), null, 2));
  }

  const completed = nocaps.filter((o) => o.profileCompleteness === 100);
  console.log(`\n100%-COMPLETE NoCaps RECORDS: ${completed.length}`);
  for (const o of completed) {
    console.log(`   -> ${o.id} | "${o.name}" | active=${o.id === demo?.organizationId}`);
  }

  const twizted = await prisma.organization.findMany({
    where: { name: { contains: "twizted", mode: "insensitive" } },
    select: FIELDS,
    orderBy: { createdAt: "asc" },
  });

  console.log(`\n=== TWIZTED RECORDS (${twizted.length}) ===`);
  for (const o of twizted) {
    console.log(JSON.stringify(summarize(o), null, 2));
  }
}

main()
  .catch((e) => {
    console.error("Audit failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
