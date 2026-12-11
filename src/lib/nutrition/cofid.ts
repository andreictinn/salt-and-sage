export interface CofidItem {
  id: string;
  ukName: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  sugarsPer100g: number;
  fatPer100g: number;
  saturatesPer100g: number;
  fibrePer100g: number;
  saltGramsPer100g: number;
  plantSpeciesTag?: string | null;
}

export interface RecipeIngredientRef {
  cofidId: string;
  grams: number;
}

export interface UkPerPortionNutrition {
  kcal: number;
  proteinGrams: number;
  carbsGrams: number;
  sugarsGrams: number;
  fatGrams: number;
  saturatesGrams: number;
  fibreGrams: number;
  saltGrams: number;
  uniquePlants: string[];
}

/**
 * Deterministic UK CoFID + Open Food Facts UK per-portion macro calculator.
 * Avoids LLM calorie/fat hallucinations by computing strictly from raw edible gram weights.
 */
export function calculateUkNutritionPerPortion(
  ingredients: RecipeIngredientRef[],
  cofidLookup: Record<string, CofidItem>,
  defaultPortions: number,
  targetPortions: number = defaultPortions,
): UkPerPortionNutrition {
  const scale = targetPortions / Math.max(1, defaultPortions);
  const totals = {
    kcal: 0,
    protein: 0,
    carbs: 0,
    sugars: 0,
    fat: 0,
    saturates: 0,
    fibre: 0,
    salt: 0,
  };
  const plants = new Set<string>();

  for (const ing of ingredients) {
    const item = cofidLookup[ing.cofidId];
    if (!item) continue;
    const scaledGrams = ing.grams * scale;
    const factor = scaledGrams / 100;

    totals.kcal += item.kcalPer100g * factor;
    totals.protein += item.proteinPer100g * factor;
    totals.carbs += item.carbsPer100g * factor;
    totals.sugars += item.sugarsPer100g * factor;
    totals.fat += item.fatPer100g * factor;
    totals.saturates += item.saturatesPer100g * factor;
    totals.fibre += item.fibrePer100g * factor;
    totals.salt += item.saltGramsPer100g * factor;

    if (item.plantSpeciesTag) {
      plants.add(item.plantSpeciesTag);
    }
  }

  const p = Math.max(1, targetPortions);
  return {
    kcal: Math.round(totals.kcal / p),
    proteinGrams: Math.round(totals.protein / p),
    carbsGrams: Math.round(totals.carbs / p),
    sugarsGrams: +(totals.sugars / p).toFixed(1),
    fatGrams: +(totals.fat / p).toFixed(1),
    saturatesGrams: +(totals.saturates / p).toFixed(1),
    fibreGrams: +(totals.fibre / p).toFixed(1),
    saltGrams: +(totals.salt / p).toFixed(2),
    uniquePlants: Array.from(plants),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function getDaysAgo(epochMs: number | null | undefined, nowMs: number = Date.now()): number | null {
  if (epochMs === null || epochMs === undefined || !Number.isFinite(epochMs)) return null;
  return Math.max(0, Math.floor((nowMs - epochMs) / DAY_MS));
}

export function getCooldownStatus(
  lastCookedAtMs: number | null | undefined,
  nowMs: number = Date.now(),
): { locked: boolean; daysRemaining: number; daysAgo: number | null } {
  const daysAgo = getDaysAgo(lastCookedAtMs, nowMs);
  if (daysAgo === null || daysAgo >= 30) {
    return { locked: false, daysRemaining: 0, daysAgo };
  }
  return { locked: true, daysRemaining: 30 - daysAgo, daysAgo };
}

/**
 * Enforces strict >= 30-day cooldown before a previously cooked dish can be re-suggested.
 */
export function isLockedByThirtyDayCooldown(
  lastCookedAt: Date | null | undefined,
  now: Date = new Date(),
): { locked: boolean; daysRemaining: number } {
  const status = getCooldownStatus(lastCookedAt?.getTime(), now.getTime());
  return { locked: status.locked, daysRemaining: status.daysRemaining };
}
