/**
 * Schedules the app's jobs in Supabase (pg_cron calls the app through pg_net). Run it again after changing
 * CRON_SECRET or the app's address. Without --apply it only shows what is scheduled.
 *
 *   node scripts/supabase-schedule.mjs [--apply]
 */
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";

if (existsSync(".env")) process.loadEnvFile(".env");
const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
const secret = process.env.CRON_SECRET?.trim() ?? "";
const db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL, log: [] });

const call = (path) => `
  SELECT net.http_post(
    url := '${appUrl}${path}',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'arvello_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  )`;

const JOBS = {
  // 08.05 to 21.05 in Jakarta.
  "arvello-reminders": ["5 1-14 * * *", call("/api/cron/reminders")],
  // Email goes out when it is sent from the app. This only picks up messages waiting for another try.
  "arvello-deliveries": ["*/5 * * * *", `${call("/api/cron/deliveries")}
  WHERE EXISTS (
    SELECT 1 FROM public."EmailDelivery"
     WHERE (status = 'PENDING' AND "nextAttemptAt" <= now() AT TIME ZONE 'UTC')
        OR (status = 'CLAIMED' AND "leaseUntil" <= now() AT TIME ZONE 'UTC')
  )`],
  "arvello-cron-log": ["17 20 * * *", "DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days'"],
};

async function apply() {
  if (!/^https:\/\/[a-z0-9.-]+$/.test(appUrl)) throw new Error("NEXT_PUBLIC_APP_URL harus alamat https publik.");
  if (secret.length < 16) throw new Error("CRON_SECRET belum diisi atau terlalu pendek.");
  await db.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_cron");
  await db.$executeRawUnsafe("CREATE EXTENSION IF NOT EXISTS pg_net");
  await db.$transaction(async (tx) => {
    const [saved] = await tx.$queryRaw`SELECT id FROM vault.secrets WHERE name = 'arvello_cron_secret'`;
    if (saved) await tx.$queryRaw`SELECT vault.update_secret(${saved.id}::uuid, ${secret})::text`;
    else await tx.$queryRaw`SELECT vault.create_secret(${secret}, 'arvello_cron_secret', 'Arvello Hub: pg_cron ke /api/cron')::text`;
    for (const [name, [schedule, command]] of Object.entries(JOBS)) {
      await tx.$queryRaw`SELECT cron.schedule(${name}, ${schedule}, ${command})`;
    }
  });
}

async function show() {
  const [{ installed }] = await db.$queryRaw`SELECT to_regclass('cron.job') IS NOT NULL AS installed`;
  if (!installed) return console.log("Belum ada jadwal.");
  console.table(await db.$queryRaw`
    SELECT j.jobname::text, j.schedule, j.active, r.status::text AS last_status, r.end_time::text AS last_run
      FROM cron.job j
      LEFT JOIN LATERAL (SELECT status, end_time FROM cron.job_run_details d WHERE d.jobid = j.jobid ORDER BY runid DESC LIMIT 1) r ON true
     ORDER BY 1`);
}

try {
  if (process.argv.includes("--apply")) await apply();
  await show();
} catch (error) {
  console.error("Gagal:", String(error?.message ?? error).split("\n").pop().slice(0, 300).replaceAll(secret || "\0", "***"));
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
