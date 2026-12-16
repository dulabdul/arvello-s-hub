import { existsSync } from "node:fs";
import nextEnv from "@next/env";

if (process.argv.includes("--migration") && process.env.GITHUB_ACTIONS === "true" &&
    process.env.GITHUB_REF === "refs/heads/main" && process.env.REVIEWED_SCHEMA_SHA256?.match(/^[a-f0-9]{64}$/)) {
  process.exit(0);
}

if (process.argv.includes("--migration")) {
  if (existsSync(".env")) process.loadEnvFile(".env");
} else {
  nextEnv.loadEnvConfig(process.cwd(),true);
}
for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
  let valid = false;
  try {
    const url = new URL(process.env[key] ?? "");
    valid = ["postgres:", "postgresql:"].includes(url.protocol) &&
      ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) &&
      !url.searchParams.has("host") && !url.searchParams.has("hostaddr");
  } catch { valid = false; }
  if (!valid) {
    console.error("Gunakan PostgreSQL lokal untuk " + key + ". Lihat README.md.");
    process.exit(1);
  }
}
