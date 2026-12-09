import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ log: ["error"] });

const TARGET_USER_ID = "cmq11qu6600004kgkatc0iwx4";
const TARGET_EMAIL = "njwhitt@nocapsai.com";
const NOCAPSAI_ORG_ID = "cmq82kfr00001bf15wzvbzv6w";
const TWIZTED_ORG_ID = "demo-org-001";

async function main() {
  const user = await prisma.user.findUnique({
    where: { email: TARGET_EMAIL },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      organizationId: true,
      organization: { select: { id: true, name: true } },
      createdAt: true,
      updatedAt: true,
    },
  });

  const organizations = await prisma.organization.findMany({
    where: { id: { in: [NOCAPSAI_ORG_ID, TWIZTED_ORG_ID] } },
    select: {
      id: true,
      name: true,
      createdByUserId: true,
      profileCompleteness: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          users: true,
          applications: true,
          documents: true,
          searchQueries: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });

  const currentlyVisibleToUser = await prisma.organization.findMany({
    where: {
      OR: [
        { users: { some: { id: TARGET_USER_ID } } },
        { createdByUserId: TARGET_USER_ID },
      ],
    },
    select: {
      id: true,
      name: true,
      orgType: true,
      createdByUserId: true,
      _count: {
        select: {
          users: true,
          applications: true,
          documents: true,
          searchQueries: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });

  const nocapsNameMatches = await prisma.organization.findMany({
    where: { name: { contains: "nocaps", mode: "insensitive" } },
    select: {
      id: true,
      name: true,
      createdByUserId: true,
      profileCompleteness: true,
      _count: {
        select: {
          users: true,
          applications: true,
          documents: true,
          searchQueries: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });

  const visibleIfActiveOrgId = (activeOrgId: string) =>
    organizations
      .filter((org) => org.id === activeOrgId || org.createdByUserId === TARGET_USER_ID)
      .map((org) => ({ id: org.id, name: org.name }));

  const totalCounts = {
    users: await prisma.user.count(),
    organizations: await prisma.organization.count(),
    applications: await prisma.grantApplication.count(),
    documents: await prisma.organizationDocument.count(),
    opportunities: await prisma.grantOpportunity.count(),
    searchQueries: await prisma.grantSearchQuery.count(),
  };

  console.log(
    JSON.stringify(
      {
        user: user && {
          ...user,
          createdAt: user.createdAt.toISOString(),
          updatedAt: user.updatedAt.toISOString(),
        },
        organizations: organizations.map((org) => ({
          ...org,
          createdAt: org.createdAt.toISOString(),
          updatedAt: org.updatedAt.toISOString(),
        })),
        currentlyVisibleToUser,
        visibleIfNoCapsIsActive: visibleIfActiveOrgId(NOCAPSAI_ORG_ID),
        visibleIfTwiztedIsActive: visibleIfActiveOrgId(TWIZTED_ORG_ID),
        nocapsNameContainsCount: nocapsNameMatches.length,
        nocapsNameMatches,
        totalCounts,
      },
      null,
      2
    )
  );
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
