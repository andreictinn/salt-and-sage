import type { RecipeContractV1 } from "../../src/contracts/recipe.v1";
import { UK_COFID_CATALOG } from "../../src/data/cofidUkCatalog";
import type { HouseholdRecipeRecord } from "../../src/data/seedRecipes";
import {
  createTursoClient,
  pullHouseholdState,
  upsertCookLog,
  upsertHouseholdSettings,
  upsertValidatedRecipe,
} from "../../src/db/client";
import type { CookLogEntry, ShopItemStatus, StudioPrefs } from "../../src/lib/storage/localDb";
import { HOUSEHOLD_OWNED_EQUIPMENT, validateRecipePokaYoke } from "../../src/lib/validators/recipeGate";
import { type EdgeEnv, handleCorsPreflight, verifyHouseholdToken, withCors } from "./_auth";
import { BodyError, readJsonBody } from "./_body";

/** Room for several hundred recipes and years of cooked meals. */
const MAX_SYNC_BYTES = 4_000_000;

interface SyncRecipeInput {
  contract: RecipeContractV1;
  saved?: boolean;
  tier?: HouseholdRecipeRecord["tier"];
  partnerVerdict?: HouseholdRecipeRecord["partnerVerdict"];
  rankOrder?: number | null;
  timesCooked?: number;
  lastCookedAt?: number | null;
  tweaks?: string[];
  lastFeel?: string | null;
}

interface SyncPostBody {
  recipes?: Array<RecipeContractV1 | SyncRecipeInput>;
  shoppingStates?: Array<{ ingredientKey: string; status: ShopItemStatus }>;
  cookLogs?: CookLogEntry[];
  studioPrefs?: StudioPrefs;
}

export async function onRequestOptions(context: { request: Request }): Promise<Response> {
  return handleCorsPreflight(context.request);
}

export async function onRequestGet(context: {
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

  try {
    const db = createTursoClient({
      TURSO_DATABASE_URL: context.env.TURSO_DATABASE_URL,
      ...(context.env.TURSO_AUTH_TOKEN ? { TURSO_AUTH_TOKEN: context.env.TURSO_AUTH_TOKEN } : {}),
    });
    const snapshot = await pullHouseholdState(db);
    return withCors(Response.json({ ok: true, ...snapshot }), context.request);
  } catch (err) {
    return withCors(
      Response.json(
        { error: err instanceof Error ? err.message : "Failed to pull household state." },
        { status: 500 },
      ),
      context.request,
    );
  }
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

  try {
    const db = createTursoClient({
      TURSO_DATABASE_URL: context.env.TURSO_DATABASE_URL,
      ...(context.env.TURSO_AUTH_TOKEN ? { TURSO_AUTH_TOKEN: context.env.TURSO_AUTH_TOKEN } : {}),
    });

    const body = await readJsonBody<SyncPostBody>(context.request, MAX_SYNC_BYTES);
    const now = Date.now();

    if (body.recipes) {
      for (const item of body.recipes) {
        const isWrapped = typeof item === "object" && item !== null && "contract" in item;
        const contract = isWrapped ? (item as SyncRecipeInput).contract : item;
        const meta = isWrapped ? (item as SyncRecipeInput) : undefined;
        const check = validateRecipePokaYoke(contract, {
          catalog: UK_COFID_CATALOG,
          ownedEquipment: HOUSEHOLD_OWNED_EQUIPMENT,
          cooldownTitles: [],
          skipDietary: true,
        });
        if (!check.valid) {
          return withCors(Response.json({ error: check.errors }, { status: 422 }), context.request);
        }
        await upsertValidatedRecipe(db, contract as RecipeContractV1, now, meta);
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

    if (body.cookLogs) {
      for (const log of body.cookLogs) {
        await upsertCookLog(db, log);
      }
    }

    if (body.studioPrefs) {
      await upsertHouseholdSettings(db, body.studioPrefs, now);
    }

    return withCors(Response.json({ ok: true, syncedAt: now }), context.request);
  } catch (err) {
    if (err instanceof BodyError) {
      return withCors(Response.json({ error: err.message }, { status: err.status }), context.request);
    }
    return withCors(
      Response.json(
        { error: err instanceof Error ? err.message : "Failed to sync household state." },
        { status: 500 },
      ),
      context.request,
    );
  }
}
