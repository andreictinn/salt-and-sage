import { UK_COFID_CATALOG } from "../../src/data/cofidUkCatalog";
import { createTursoClient, upsertValidatedRecipe } from "../../src/db/client";
import { validateRecipePokaYoke } from "../../src/lib/validators/recipeGate";
import { type EdgeEnv, handleCorsPreflight, verifyHouseholdToken, withCors } from "./_auth";

interface SyncPostBody {
  recipes?: unknown[];
  shoppingStates?: Array<{ ingredientKey: string; status: "need" | "have_at_home" | "in_trolley" }>;
}

export async function onRequestOptions(context: { request: Request }): Promise<Response> {
  return handleCorsPreflight(context.request);
}

export async function onRequestPost(context: {
  request: Request;
  env: EdgeEnv;
}): Promise<Response> {
  const authErr = verifyHouseholdToken(context.request, context.env);
  if (authErr) return withCors(authErr, context.request);

  if (!context.env.TURSO_DATABASE_URL) {
    return withCors(
      Response.json({ error: "TURSO_DATABASE_URL not configured" }, { status: 503 }),
      context.request,
    );
  }

  const db = createTursoClient({
    TURSO_DATABASE_URL: context.env.TURSO_DATABASE_URL,
    ...(context.env.TURSO_AUTH_TOKEN ? { TURSO_AUTH_TOKEN: context.env.TURSO_AUTH_TOKEN } : {}),
  });

  const body = (await context.request.json()) as SyncPostBody;
  const now = Date.now();

  if (body.recipes) {
    for (const candidate of body.recipes) {
      const check = validateRecipePokaYoke(candidate, {
        knownCofidIds: new Set(Object.keys(UK_COFID_CATALOG)),
        ownedEquipment: new Set([
          "air_fryer",
          "rice_cooker",
          "cast_iron",
          "slow_cooker",
          "instant_pot",
          "blender",
        ]),
        cooldownTitles: [],
      });
      if (!check.valid) {
        return withCors(Response.json({ error: check.errors }, { status: 422 }), context.request);
      }
      await upsertValidatedRecipe(db, candidate as Parameters<typeof upsertValidatedRecipe>[1], now);
    }
  }

  if (body.shoppingStates) {
    for (const st of body.shoppingStates) {
      await db.execute({
        sql: `
          INSERT INTO shopping_list_state (ingredient_key, status, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(ingredient_key) DO UPDATE SET
            status = excluded.status,
            updated_at = excluded.updated_at
        `,
        args: [st.ingredientKey, st.status, now],
      });
    }
  }

  return withCors(Response.json({ ok: true, syncedAt: now }), context.request);
}
