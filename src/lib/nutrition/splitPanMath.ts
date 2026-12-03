import type { RecipeContractV1 } from "../../contracts/recipe.v1";
import type { UkCatalogItem } from "../../data/cofidUkCatalog";
import { UK_SUPERMARKETS, type UkSupermarketId } from "../costing/uk-supermarkets";

export interface PerPortionMacroSummary {
  kcal: number;
  proteinGrams: number;
  carbsGrams: number;
  sugarsGrams: number;
  fatGrams: number;
  saturatesGrams: number;
  fibreGrams: number;
  saltGrams: number;
}

export interface HouseholdRecipeBreakdown {
  /** Primary/Omnivore per-portion macros (or Vegan macros if recipe is partner_vegan) */
  primaryPerPortion: PerPortionMacroSummary;
  /** Populated in 'both_of_us' Split-Pan mode so both partners see exact per-portion macros */
  partnerVeganPerPortion: PerPortionMacroSummary | null;
  proRataPortionCostGbp: number;
  fullPacksCostGbp: number;
  uniquePlants: string[];
}

function emptyAccum() {
  return { kcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, saturates: 0, fibre: 0, salt: 0 };
}

function addIngredientToAccum(acc: ReturnType<typeof emptyAccum>, item: UkCatalogItem, grams: number): void {
  const f = grams / 100;
  acc.kcal += item.kcalPer100g * f;
  acc.protein += item.proteinPer100g * f;
  acc.carbs += item.carbsPer100g * f;
  acc.sugars += item.sugarsPer100g * f;
  acc.fat += item.fatPer100g * f;
  acc.saturates += item.saturatesPer100g * f;
  acc.fibre += item.fibrePer100g * f;
  acc.salt += item.saltGramsPer100g * f;
}

function divideAccum(acc: ReturnType<typeof emptyAccum>, portions: number): PerPortionMacroSummary {
  const p = Math.max(1, portions);
  return {
    kcal: Math.round(acc.kcal / p),
    proteinGrams: Math.round(acc.protein / p),
    carbsGrams: Math.round(acc.carbs / p),
    sugarsGrams: +(acc.sugars / p).toFixed(1),
    fatGrams: +(acc.fat / p).toFixed(1),
    saturatesGrams: +(acc.saturates / p).toFixed(1),
    fibreGrams: +(acc.fibre / p).toFixed(1),
    saltGrams: +(acc.salt / p).toFixed(2),
  };
}

/**
 * Deterministic Split-Pan UK CoFID + ASDA/Supermarket Calculator.
 * In 'both_of_us' mode, shared_base ingredients divide across all targetPortions,
 * while omnivore_split and vegan_split ingredients divide across each partner's half (targetPortions / 2).
 */
export function calculateHouseholdRecipeBreakdown(
  recipe: RecipeContractV1,
  catalog: Readonly<Record<string, UkCatalogItem>>,
  targetPortions: number = recipe.defaultPortions,
  supermarket: UkSupermarketId = "ASDA",
): HouseholdRecipeBreakdown {
  const portions = Math.max(1, targetPortions);
  const scale = portions / Math.max(1, recipe.defaultPortions);
  const storeMult = UK_SUPERMARKETS[supermarket]?.asdaMultiplier ?? 1.0;

  const sharedAcc = emptyAccum();
  const omniSplitAcc = emptyAccum();
  const veganSplitAcc = emptyAccum();
  const plants = new Set<string>();

  let proRataGbp = 0;
  let fullPacksGbp = 0;

  for (const ing of recipe.ingredients) {
    const item = catalog[ing.cofidId];
    if (!item) continue;

    const scaledGrams = ing.rawWeightGrams * scale;
    const storePackPrice = item.asdaPackPriceGbp * storeMult;
    proRataGbp += (scaledGrams / item.asdaPackGrams) * storePackPrice;
    fullPacksGbp += Math.max(1, Math.ceil(scaledGrams / item.asdaPackGrams)) * storePackPrice;

    if (item.plantSpeciesTag) {
      plants.add(item.plantSpeciesTag);
    }

    if (ing.role === "omnivore_split") {
      addIngredientToAccum(omniSplitAcc, item, scaledGrams);
    } else if (ing.role === "vegan_split") {
      addIngredientToAccum(veganSplitAcc, item, scaledGrams);
    } else {
      addIngredientToAccum(sharedAcc, item, scaledGrams);
    }
  }

  const basePerPortion = divideAccum(sharedAcc, portions);

  if (recipe.dinersMode === "both_of_us") {
    const halfPortions = Math.max(1, portions / 2);
    const omniExtra = divideAccum(omniSplitAcc, halfPortions);
    const veganExtra = divideAccum(veganSplitAcc, halfPortions);

    const merge = (a: PerPortionMacroSummary, b: PerPortionMacroSummary): PerPortionMacroSummary => ({
      kcal: a.kcal + b.kcal,
      proteinGrams: a.proteinGrams + b.proteinGrams,
      carbsGrams: a.carbsGrams + b.carbsGrams,
      sugarsGrams: +(a.sugarsGrams + b.sugarsGrams).toFixed(1),
      fatGrams: +(a.fatGrams + b.fatGrams).toFixed(1),
      saturatesGrams: +(a.saturatesGrams + b.saturatesGrams).toFixed(1),
      fibreGrams: +(a.fibreGrams + b.fibreGrams).toFixed(1),
      saltGrams: +(a.saltGrams + b.saltGrams).toFixed(2),
    });

    return {
      primaryPerPortion: merge(basePerPortion, omniExtra),
      partnerVeganPerPortion: merge(basePerPortion, veganExtra),
      proRataPortionCostGbp: +(proRataGbp / portions).toFixed(2),
      fullPacksCostGbp: +fullPacksGbp.toFixed(2),
      uniquePlants: Array.from(plants),
    };
  }

  return {
    primaryPerPortion: basePerPortion,
    partnerVeganPerPortion: null,
    proRataPortionCostGbp: +(proRataGbp / portions).toFixed(2),
    fullPacksCostGbp: +fullPacksGbp.toFixed(2),
    uniquePlants: Array.from(plants),
  };
}
