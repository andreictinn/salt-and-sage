import { type Client, createClient } from "@libsql/client";
import type { RecipeContractV1 } from "../contracts/recipe.v1";
import type { HouseholdRecipeRecord } from "../data/seedRecipes";
import type { CookLogEntry, ShopItemStatus, StudioPrefs } from "../lib/storage/localDb";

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
  meta?: Partial<
    Pick<
      HouseholdRecipeRecord,
      | "saved"
      | "tier"
      | "partnerVerdict"
      | "rankOrder"
      | "timesCooked"
      | "lastCookedAt"
      | "tweaks"
      | "lastFeel"
    >
  >,
): Promise<void> {
  await db.execute({
    sql: `
      INSERT INTO recipes (
        id, schema_version, title, cuisine, diners_mode, payload_json,
        personal_tweaks_json, saved, tier, partner_verdict, rank_order,
        times_cooked, last_cooked_at, last_post_meal_feel, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        cuisine = excluded.cuisine,
        diners_mode = excluded.diners_mode,
        payload_json = excluded.payload_json,
        personal_tweaks_json = CASE WHEN ? THEN excluded.personal_tweaks_json ELSE recipes.personal_tweaks_json END,
        saved = CASE WHEN ? THEN excluded.saved ELSE recipes.saved END,
        tier = CASE WHEN ? THEN excluded.tier ELSE recipes.tier END,
        partner_verdict = CASE WHEN ? THEN excluded.partner_verdict ELSE recipes.partner_verdict END,
        rank_order = CASE WHEN ? THEN excluded.rank_order ELSE recipes.rank_order END,
        times_cooked = CASE WHEN ? THEN excluded.times_cooked ELSE recipes.times_cooked END,
        last_cooked_at = CASE WHEN ? THEN excluded.last_cooked_at ELSE recipes.last_cooked_at END,
        last_post_meal_feel = CASE WHEN ? THEN excluded.last_post_meal_feel ELSE recipes.last_post_meal_feel END,
        updated_at = excluded.updated_at
    `,
    args: [
      recipe.id,
      recipe.schemaVersion,
      recipe.title,
      recipe.cuisine,
      recipe.dinersMode,
      JSON.stringify(recipe),
      JSON.stringify(meta?.tweaks ?? []),
      meta?.saved ? 1 : 0,
      meta?.tier ?? null,
      meta?.partnerVerdict ?? null,
      meta?.rankOrder ?? null,
      meta?.timesCooked ?? 0,
      meta?.lastCookedAt ?? null,
      meta?.lastFeel ?? null,
      nowEpochMs,
      meta?.tweaks !== undefined ? 1 : 0,
      meta?.saved !== undefined ? 1 : 0,
      meta?.tier !== undefined ? 1 : 0,
      meta?.partnerVerdict !== undefined ? 1 : 0,
      meta?.rankOrder !== undefined ? 1 : 0,
      meta?.timesCooked !== undefined ? 1 : 0,
      meta?.lastCookedAt !== undefined ? 1 : 0,
      meta?.lastFeel !== undefined ? 1 : 0,
    ],
  });
}

export async function upsertCookLog(db: Client, log: CookLogEntry): Promise<void> {
  await db.execute({
    sql: `
      INSERT INTO cook_logs (
        id, recipe_id, diners_mode, cooked_at, portions_made,
        supermarket_used, estimated_portion_cost_gbp, selected_chips_json,
        partner_verdict, post_meal_feel
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        portions_made = excluded.portions_made,
        supermarket_used = excluded.supermarket_used,
        estimated_portion_cost_gbp = excluded.estimated_portion_cost_gbp,
        partner_verdict = excluded.partner_verdict,
        post_meal_feel = excluded.post_meal_feel
    `,
    args: [
      log.id,
      log.recipeId,
      log.dinersMode,
      log.cookedAt,
      log.portions,
      log.supermarket,
      log.portionGbp,
      JSON.stringify([]),
      log.partnerVerdict,
      log.feel,
    ],
  });
}

export async function upsertHouseholdSettings(
  db: Client,
  prefs: StudioPrefs,
  nowEpochMs: number = Date.now(),
): Promise<void> {
  await db.execute({
    sql: `
      INSERT INTO household_settings (
        id, kitchen_name, chef_avatar, theme_id, card_density,
        pinned_widgets_json, preferred_supermarket, updated_at
      )
      VALUES ('default_household', ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        kitchen_name = excluded.kitchen_name,
        chef_avatar = excluded.chef_avatar,
        theme_id = excluded.theme_id,
        card_density = excluded.card_density,
        pinned_widgets_json = excluded.pinned_widgets_json,
        preferred_supermarket = excluded.preferred_supermarket,
        updated_at = excluded.updated_at
    `,
    args: [
      prefs.kitchenName,
      prefs.chefAvatar,
      prefs.themeId,
      prefs.cardDensity,
      JSON.stringify(prefs.pinnedWidgets),
      prefs.supermarket,
      nowEpochMs,
    ],
  });
}

export interface PulledHouseholdSnapshot {
  recipes: Array<{
    contract: RecipeContractV1;
    saved: boolean;
    tier: HouseholdRecipeRecord["tier"];
    partnerVerdict: HouseholdRecipeRecord["partnerVerdict"];
    rankOrder: number | null;
    timesCooked: number;
    lastCookedAt: number | null;
    tweaks: string[];
    lastFeel: string | null;
  }>;
  shoppingStates: Array<{ ingredientKey: string; status: ShopItemStatus }>;
  cookLogs: CookLogEntry[];
  studioPrefs: Partial<StudioPrefs> | null;
  pulledAt: number;
}

export async function pullHouseholdState(db: Client): Promise<PulledHouseholdSnapshot> {
  const [recipesRes, shopRes, logsRes, settingsRes] = await Promise.all([
    db.execute(
      "SELECT payload_json, personal_tweaks_json, saved, tier, partner_verdict, rank_order, times_cooked, last_cooked_at, last_post_meal_feel FROM recipes ORDER BY updated_at DESC",
    ),
    db.execute("SELECT ingredient_key, status FROM shopping_list_state"),
    db.execute(
      "SELECT id, recipe_id, diners_mode, cooked_at, portions_made, supermarket_used, estimated_portion_cost_gbp, partner_verdict, post_meal_feel FROM cook_logs ORDER BY cooked_at DESC LIMIT 200",
    ),
    db.execute(
      "SELECT kitchen_name, chef_avatar, theme_id, card_density, pinned_widgets_json, preferred_supermarket FROM household_settings WHERE id = 'default_household' LIMIT 1",
    ),
  ]);

  const recipes = recipesRes.rows.flatMap((row) => {
    try {
      const contract = JSON.parse(String(row.payload_json)) as RecipeContractV1;
      const tweaks = JSON.parse(String(row.personal_tweaks_json ?? "[]")) as string[];
      return [
        {
          contract,
          saved: Number(row.saved) === 1,
          tier: (row.tier ? String(row.tier) : null) as HouseholdRecipeRecord["tier"],
          partnerVerdict: (row.partner_verdict
            ? String(row.partner_verdict)
            : null) as HouseholdRecipeRecord["partnerVerdict"],
          rankOrder: row.rank_order !== null && row.rank_order !== undefined ? Number(row.rank_order) : null,
          timesCooked: Number(row.times_cooked ?? 0),
          lastCookedAt:
            row.last_cooked_at !== null && row.last_cooked_at !== undefined
              ? Number(row.last_cooked_at)
              : null,
          tweaks: Array.isArray(tweaks) ? tweaks : [],
          lastFeel: row.last_post_meal_feel ? String(row.last_post_meal_feel) : null,
        },
      ];
    } catch {
      return [];
    }
  });

  const shoppingStates = shopRes.rows.map((row) => ({
    ingredientKey: String(row.ingredient_key),
    status: String(row.status) as ShopItemStatus,
  }));

  const cookLogs: CookLogEntry[] = logsRes.rows.map((row) => {
    const cookedAt = Number(row.cooked_at);
    return {
      id: String(row.id),
      recipeId: String(row.recipe_id),
      cookedAt,
      dateLabel: new Date(cookedAt).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
      }),
      portions: Number(row.portions_made),
      dinersMode: String(row.diners_mode) as CookLogEntry["dinersMode"],
      supermarket: String(row.supermarket_used) as CookLogEntry["supermarket"],
      portionGbp: Number(row.estimated_portion_cost_gbp),
      partnerVerdict: (row.partner_verdict
        ? String(row.partner_verdict)
        : "both_loved") as CookLogEntry["partnerVerdict"],
      feel: row.post_meal_feel ? String(row.post_meal_feel) : "Energised & Sharp",
    };
  });

  const sRow = settingsRes.rows[0];
  let studioPrefs: Partial<StudioPrefs> | null = null;
  if (sRow) {
    try {
      studioPrefs = {
        kitchenName: String(sRow.kitchen_name),
        chefAvatar: String(sRow.chef_avatar),
        themeId: String(sRow.theme_id) as StudioPrefs["themeId"],
        cardDensity: String(sRow.card_density) as StudioPrefs["cardDensity"],
        pinnedWidgets: JSON.parse(String(sRow.pinned_widgets_json ?? "[]")) as string[],
        supermarket: String(sRow.preferred_supermarket) as StudioPrefs["supermarket"],
      };
    } catch {
      studioPrefs = null;
    }
  }

  return {
    recipes,
    shoppingStates,
    cookLogs,
    studioPrefs,
    pulledAt: Date.now(),
  };
}

export async function getCooldownTitlesSince(db: Client, cutoffEpochMs: number): Promise<string[]> {
  const res = await db.execute({
    sql: "SELECT title FROM recipes WHERE last_cooked_at IS NOT NULL AND last_cooked_at >= ?",
    args: [cutoffEpochMs],
  });
  return res.rows.map((r) => String(r.title));
}
