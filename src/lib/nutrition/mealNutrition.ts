import type { RecipeContractV1 } from "../../contracts/recipe.v1";
import type { UkCatalogItem } from "../../data/cofidUkCatalog";
import type { UkSupermarketId } from "../costing/uk-supermarkets";
import { type PerPortionMacroSummary, calculateHouseholdRecipeBreakdown } from "./splitPanMath";

type Catalog = Readonly<Record<string, UkCatalogItem>>;

/** Average for one portion, across the portions that person had. */
export interface PersonAverage {
  portions: number;
  proteinGrams: number;
  fibreGrams: number;
  saturatesGrams: number;
  saltGrams: number;
}

export interface LoggedMeal {
  recipeId: string;
  portions: number;
  supermarket: UkSupermarketId;
}

/** Averages for each person, because in Split-Pan meals the two plates are different food. */
export function averageByPerson(
  meals: readonly LoggedMeal[],
  recipesById: ReadonlyMap<string, RecipeContractV1>,
  catalog: Catalog,
): { andrei: PersonAverage | null; partner: PersonAverage | null } {
  const newTotal = () => ({ portions: 0, protein: 0, fibre: 0, saturates: 0, salt: 0 });
  const andrei = newTotal();
  const partner = newTotal();
  const add = (total: typeof andrei, plate: PerPortionMacroSummary, portions: number) => {
    total.portions += portions;
    total.protein += plate.proteinGrams * portions;
    total.fibre += plate.fibreGrams * portions;
    total.saturates += plate.saturatesGrams * portions;
    total.salt += plate.saltGrams * portions;
  };

  for (const meal of meals) {
    const recipe = recipesById.get(meal.recipeId);
    if (!recipe) continue;
    const calc = calculateHouseholdRecipeBreakdown(recipe, catalog, meal.portions, meal.supermarket);
    if (calc.partnerVeganPerPortion) {
      add(andrei, calc.primaryPerPortion, meal.portions / 2);
      add(partner, calc.partnerVeganPerPortion, meal.portions / 2);
    } else {
      add(recipe.dinersMode === "partner_vegan" ? partner : andrei, calc.primaryPerPortion, meal.portions);
    }
  }

  const average = (total: typeof andrei): PersonAverage | null =>
    total.portions === 0
      ? null
      : {
          portions: total.portions,
          proteinGrams: Math.round(total.protein / total.portions),
          fibreGrams: +(total.fibre / total.portions).toFixed(1),
          saturatesGrams: +(total.saturates / total.portions).toFixed(1),
          saltGrams: +(total.salt / total.portions).toFixed(1),
        };
  return { andrei: average(andrei), partner: average(partner) };
}

export function countPlants(
  meals: readonly LoggedMeal[],
  recipesById: ReadonlyMap<string, RecipeContractV1>,
  catalog: Catalog,
): number {
  const plants = new Set<string>();
  for (const { recipeId } of meals) {
    for (const { cofidId } of recipesById.get(recipeId)?.ingredients ?? []) {
      const tag = catalog[cofidId]?.plantSpeciesTag;
      if (tag) plants.add(tag);
    }
  }
  return plants.size;
}

/** Below about a quarter of the NHS 30g a day, one simple addition makes a real difference. */
const LOW_FIBRE_GRAMS = 7.5;

/** All vegan, so any of them can go in the shared base. The first whose partner ingredient is present wins. */
const FIBRE_BOOSTS = [
  { cofidId: "black_beans", text: "a tin of black beans", grams: 240, goesWith: ["chipotle_paste"] },
  {
    cofidId: "edamame",
    text: "200g of frozen edamame",
    grams: 200,
    goesWith: ["soy_sauce", "gochujang", "sesame_oil", "white_miso", "shiitake_glaze", "udon"],
  },
  {
    cofidId: "red_lentils",
    text: "100g of red lentils, with extra water",
    grams: 100,
    goesWith: ["chopped_toms", "passata", "coconut_milk"],
  },
  { cofidId: "chickpeas", text: "a tin of chickpeas", grams: 240, goesWith: [] },
] as const;

/** One practical idea for a low-fibre recipe, or null when it doesn't need one. */
export function suggestFibreBoost(
  recipe: Pick<RecipeContractV1, "ingredients">,
  plates: readonly PerPortionMacroSummary[],
  portions: number,
  catalog: Catalog,
): string | null {
  if (portions <= 0 || !plates.some((p) => p.fibreGrams < LOW_FIBRE_GRAMS)) return null;
  const inRecipe = new Set(recipe.ingredients.map((i) => i.cofidId));
  const boost = FIBRE_BOOSTS.find(
    (b) => !inRecipe.has(b.cofidId) && (b.goesWith.length === 0 || b.goesWith.some((id) => inRecipe.has(id))),
  );
  const fibrePer100g = boost && catalog[boost.cofidId]?.fibrePer100g;
  if (!boost || !fibrePer100g) return null;
  const extra = (fibrePer100g * boost.grams) / 100 / portions;
  return `Add ${boost.text} for about ${extra.toFixed(0)}g more fibre a portion.`;
}
