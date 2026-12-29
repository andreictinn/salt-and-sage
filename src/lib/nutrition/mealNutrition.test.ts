import { describe, expect, it } from "vitest";
import { UK_COFID_CATALOG } from "../../data/cofidUkCatalog";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import { averageByPerson, countPlants, suggestFibreBoost } from "./mealNutrition";
import { calculateHouseholdRecipeBreakdown } from "./splitPanMath";

const byId = new Map(SEED_HOUSEHOLD_RECIPES.map((r) => [r.contract.id, r.contract]));
const meal = (recipeId: string, portions = 4) => ({ recipeId, portions, supermarket: "ASDA" as const });
const get = (id: string) => {
  const recipe = byId.get(id);
  if (!recipe) throw new Error(id);
  return recipe;
};
const plate = (fibreGrams: number) => ({
  kcal: 0,
  proteinGrams: 0,
  carbsGrams: 0,
  sugarsGrams: 0,
  fatGrams: 0,
  saturatesGrams: 0,
  fibreGrams,
  saltGrams: 0,
});

describe("Nutrition for each person", () => {
  it("shows both plates of a Split-Pan meal, with half the portions each", () => {
    const calc = calculateHouseholdRecipeBreakdown(get("r_split_harissa"), UK_COFID_CATALOG, 4, "ASDA");
    const { andrei, partner } = averageByPerson([meal("r_split_harissa")], byId, UK_COFID_CATALOG);
    expect(andrei).toMatchObject({ portions: 2, fibreGrams: calc.primaryPerPortion.fibreGrams });
    expect(partner).toMatchObject({ portions: 2, fibreGrams: calc.partnerVeganPerPortion?.fibreGrams });
    expect(partner?.saturatesGrams).not.toBe(andrei?.saturatesGrams);
  });

  it("gives solo and vegan meals to the person who ate them", () => {
    const solo = averageByPerson([meal("r_solo_thai_red")], byId, UK_COFID_CATALOG);
    expect(solo.andrei?.portions).toBe(4);
    expect(solo.partner).toBeNull();
    const vegan = averageByPerson([meal("r_vegan_harissa_chickpea")], byId, UK_COFID_CATALOG);
    expect(vegan.andrei).toBeNull();
    expect(vegan.partner?.fibreGrams).toBeGreaterThan(0);
  });

  it("counts each plant once and ignores deleted recipes", () => {
    const once = countPlants([meal("r_solo_thai_red")], byId, UK_COFID_CATALOG);
    const repeated = [meal("r_solo_thai_red"), meal("r_solo_thai_red"), meal("gone")];
    expect(once).toBeGreaterThan(3);
    expect(countPlants(repeated, byId, UK_COFID_CATALOG)).toBe(once);
  });
});

describe("Fibre suggestion", () => {
  const suggest = (ids: string[], fibre: number) =>
    suggestFibreBoost(
      {
        ingredients: ids.map((cofidId) => ({
          cofidId,
          ukIngredientName: cofidId,
          rawWeightGrams: 1,
          ukPackSizeHint: "x",
          role: "shared_base" as const,
        })),
      },
      [plate(fibre)],
      4,
      UK_COFID_CATALOG,
    );

  it("suits the dish and doesn't suggest what's already in it", () => {
    expect(suggest(["chopped_toms"], 3)).toBe(
      "Add 100g of red lentils, with extra water for about 2g more fibre a portion.",
    );
    expect(suggest(["soy_sauce"], 3)).toContain("edamame");
    expect(suggest(["olive_oil"], 3)).toContain("tin of chickpeas");
    expect(suggest(["chopped_toms", "red_lentils"], 3)).toContain("chickpeas");
    expect(suggest(["chickpeas"], 3)).toBeNull();
  });

  it("says nothing when the recipe already has plenty", () => {
    expect(suggest(["chopped_toms"], 9)).toBeNull();
  });
});
