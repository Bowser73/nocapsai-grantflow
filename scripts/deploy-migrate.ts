/** Build-time schema gate. Production is read-only; only an empty isolated
 * preview database may be initialized. Production migrations are reviewed separately.
 */
import { PrismaClient } from "@prisma/client";
import { execFileSync } from "node:child_process";
import { databaseUrl } from "../lib/runtime/preview";

async function main() {
  // Vercel sets VERCEL_ENV to "preview" or "development" for non-production builds.
  // Preview initializes only its separate database. Production validates read-only.
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === "preview") {
    const url = databaseUrl(process.env)!;
    const preview = new PrismaClient({ datasources: { db: { url } } });
    try {
      const tables = await preview.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
      if (Number(tables[0].count) === 0) {
        // Only initialize an empty, independently provisioned preview database.
        // No reset, no production connection, and no accept-data-loss option.
        execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], {
          env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
        });
        console.log("[deploy-migrate] Initialized empty isolated preview database.");
      } else console.log("[deploy-migrate] Existing isolated preview schema preserved.");
    } finally { await preview.$disconnect(); }
    return;
  }
  if (vercelEnv !== "production") {
    console.log(
      `[deploy-migrate] VERCEL_ENV=${vercelEnv} - skipping migrations (production only).`
    );
    return;
  }

  if (!process.env.DATABASE_URL) {
    console.error(
      "[deploy-migrate] DATABASE_URL is not set. Refusing to build: the app would " +
        "deploy against a database whose schema has not been checked."
    );
    process.exit(1);
  }

  // Production schema was independently checked before this release. Deployments
  // validate it read-only; schema changes require a separate reviewed migration.
  execFileSync(process.execPath, ["--import", "tsx", "scripts/release-preflight.ts"], {
    env: process.env, stdio: "inherit",
  });

}

main().catch((err) => {
  console.error("[deploy-migrate] failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
