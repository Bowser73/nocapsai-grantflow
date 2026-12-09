/** Read-only production schema check. Does not migrate, seed, or modify records. */
import { Prisma, PrismaClient } from '@prisma/client';

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL securely in the authorized deployment environment. Do not paste credentials into chat or reports.');
  const client = new PrismaClient();
  try {
    const findings = await client.$transaction(async tx => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const columns = await tx.$queryRaw<Array<{table_name:string;column_name:string}>>`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`;
      const present = new Set(columns.map(c => `${c.table_name}.${c.column_name}`));
      const missing:string[] = [];
      for (const model of Prisma.dmmf.datamodel.models) {
        for (const field of model.fields.filter(f => f.kind !== 'object')) {
          const key = `${model.dbName ?? model.name}.${field.dbName ?? field.name}`;
          if (!present.has(key)) missing.push(key);
        }
      }
      const enums = await tx.$queryRaw<Array<{typname:string;enumlabel:string}>>`SELECT t.typname, e.enumlabel FROM pg_type t JOIN pg_enum e ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'public'`;
      const enumValues = new Set(enums.map(e => `${e.typname}.${e.enumlabel}`));
      for (const type of Prisma.dmmf.datamodel.enums) {
        for (const value of type.values) {
          const key = `${type.dbName ?? type.name}.${value.dbName ?? value.name}`;
          if (!enumValues.has(key)) missing.push(`enum ${key}`);
        }
      }
      return missing;
    }, {timeout:15000});
    if (findings.length) {
      console.error('BLOCKED: required schema fields/enum values are missing. Review migrations before deployment.');
      console.error(findings.join('\n'));
      process.exitCode=1;
    } else console.log('PASS: required tables, columns and enum values exist. No data was changed. This does not validate backups, indexes or full data compatibility.');
  } finally { await client.$disconnect(); }
}
main().catch(() => { console.error('Schema preflight could not complete. Verify authorized connection and permissions; no migration was attempted.'); process.exitCode=1; });
