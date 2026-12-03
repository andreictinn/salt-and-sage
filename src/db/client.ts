import { type Client, createClient } from "@libsql/client";
import type { RecipeContractV1 } from "../contracts/recipe.v1";

export interface TursoEnv {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN?: string;
}

export function createTursoClient(env: TursoEnv): Client {
  return createClient({
    url: env.TURSO_DATABASE_URL,
    ...(env.TURSO_AUTH_TOKEN ? { authToken: env.TURSO_AUTH_TOKEN } : {}),
  });
}

/**
 * Thin, parameterised SQLite queries (Zero ORM churn).
 */
export async function upsertValidatedRecipe(
  db: Client,
  recipe: RecipeContractV1,
  nowEpochMs: number = Date.now(),
): Promise<void> {
  await db.execute({
    sql: `
      INSERT INTO recipes (id, schema_version, title, cuisine, diners_mode, payload_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        cuisine = excluded.cuisine,
        diners_mode = excluded.diners_mode,
        payload_json = excluded.payload_json,
        updated_at = excluded.updated_at
    `,
    args: [
      recipe.id,
      recipe.schemaVersion,
      recipe.title,
      recipe.cuisine,
      recipe.dinersMode,
      JSON.stringify(recipe),
      nowEpochMs,
    ],
  });
}

export async function getCooldownTitlesSince(db: Client, cutoffEpochMs: number): Promise<string[]> {
  const res = await db.execute({
    sql: "SELECT title FROM recipes WHERE last_cooked_at IS NOT NULL AND last_cooked_at >= ?",
    args: [cutoffEpochMs],
  });
  return res.rows.map((r) => String(r.title));
}
