import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@libsql/client";

function loadDevVars(filePath) {
  try {
    const raw = readFileSync(filePath, "utf8");
    const vars = {};
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed
        .slice(eq + 1)
        .trim()
        .replace(/^["']|["']$/g, "");
      if (key && val) vars[key] = val;
    }
    return vars;
  } catch {
    return {};
  }
}

const devVars = loadDevVars(resolve(process.cwd(), ".dev.vars"));
const url = process.env.TURSO_DATABASE_URL || devVars.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN || devVars.TURSO_AUTH_TOKEN;

if (!url) {
  console.error("Missing TURSO_DATABASE_URL (set in environment or .dev.vars).");
  process.exit(1);
}

const schemaSql = readFileSync(resolve(process.cwd(), "src/db/schema.sql"), "utf8");
const client = createClient(authToken ? { url, authToken } : { url });

await client.executeMultiple(schemaSql);
console.log("Applied src/db/schema.sql to Turso successfully.");
