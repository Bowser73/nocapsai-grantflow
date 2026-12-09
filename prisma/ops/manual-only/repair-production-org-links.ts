import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({ log: ["error"] });

const TARGET_USER_ID = "cmq11qu6600004kgkatc0iwx4";
const PRIOR_CREATOR_ID = "cmp6x36uv0000vwvf6hzxu2jz";
const NOCAPSAI_ORG_ID = "cmq82kfr00001bf15wzvbzv6w";
const TWIZTED_ORG_ID = "demo-org-001";

async function main() {
  const result = await prisma.$transaction(async (tx) => {
    const before = await tx.organization.findMany({
      where: { id: { in: [NOCAPSAI_ORG_ID, TWIZTED_ORG_ID] } },
      select: { id: true, name: true, createdByUserId: true },
      orderBy: { id: "asc" },
    });

    const guardsPass =
      before.length === 2 &&
      before.some(
        (org) =>
          org.id === NOCAPSAI_ORG_ID &&
          org.name === "NoCapsAI LLC" &&
          org.createdByUserId === PRIOR_CREATOR_ID
      ) &&
      before.some(
        (org) =>
          org.id === TWIZTED_ORG_ID &&
          org.name === "Twizted Journeys Inc." &&
          org.createdByUserId === PRIOR_CREATOR_ID
      );

    if (!guardsPass) {
      throw new Error(
        "Guard failed: current organization records do not match the audited preconditions. No changes made."
      );
    }

    const changed = await tx.$executeRawUnsafe(`
      UPDATE "Organization"
      SET "createdByUserId" = '${TARGET_USER_ID}'
      WHERE id IN ('${NOCAPSAI_ORG_ID}', '${TWIZTED_ORG_ID}')
        AND name IN ('NoCapsAI LLC', 'Twizted Journeys Inc.')
        AND "createdByUserId" = '${PRIOR_CREATOR_ID}'
    `);

    if (changed !== 2) {
      throw new Error(
        `Guard failed: expected to update exactly 2 organizations, updated ${changed}. Rolled back.`
      );
    }

    const after = await tx.organization.findMany({
      where: { id: { in: [NOCAPSAI_ORG_ID, TWIZTED_ORG_ID] } },
      select: { id: true, name: true, createdByUserId: true },
      orderBy: { id: "asc" },
    });

    return { changed, before, after };
  });

  console.log(JSON.stringify(result, null, 2));
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
