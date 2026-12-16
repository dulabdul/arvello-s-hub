import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const url = process.env.DIRECT_URL;
if (!url || !process.env.DATABASE_URL) throw new Error("Database URLs missing");
const db = new PrismaClient({datasourceUrl:url,log:[]});

async function fingerprint() {
  const schema = await db.$transaction(async tx => {
    await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
    return tx.$queryRaw`
      SELECT table_name AS relation, column_name AS item,
             concat_ws(':',udt_name,is_nullable,column_default,datetime_precision,numeric_precision,numeric_scale) AS definition
        FROM information_schema.columns WHERE table_schema=current_schema()
      UNION ALL
      SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname=current_schema()
      UNION ALL
      SELECT conrelid::regclass::text,conname,pg_get_constraintdef(oid) FROM pg_constraint
        WHERE connamespace=current_schema()::regnamespace
      UNION ALL
      SELECT typname,enumlabel,enumsortorder::text FROM pg_enum JOIN pg_type ON enumtypid=pg_type.oid
        WHERE typnamespace=current_schema()::regnamespace
      ORDER BY 1,2,3`;
  },{isolationLevel:"RepeatableRead"});
  const hash = createHash("sha256").update(JSON.stringify(schema)).digest("hex");
  if(process.argv.includes("--check")) {
    if(hash !== process.env.REVIEWED_SCHEMA_SHA256) throw new Error("Schema differs from approved pre-migration snapshot");
  } else console.log(hash);
}
fingerprint().catch(()=>{console.error("Schema check failed. Stop deployment.");process.exitCode=1;}).finally(()=>db.$disconnect());
