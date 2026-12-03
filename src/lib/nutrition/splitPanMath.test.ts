import { describe, expect, it } from "vitest";
import { UK_COFID_CATALOG } from "../../data/cofidUkCatalog";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import {
  adaptIngredientForDiners,
  calculateSupermarketCosts,
  calculateTakeawaySavingsGbp,
  containsBannedSeafoodProtein,
} from "../costing/uk-supermarkets";
import { validateRecipePokaYoke } from "../validators/recipeGate";
import { calculateHouseholdRecipeBreakdown } from "./splitPanMath";

describe("Split-Pan Household Nutrition, Costing & Seed Integrity", () => {
  it("validates 100% of SEED_HOUSEHOLD_RECIPES through the Poka-Yoke gate", () => {
    const knownCofidIds = new Set(Object.keys(UK_COFID_CATALOG));
    const ownedEquipment = new Set([
      "air_fryer",
      "rice_cooker",
      "cast_iron",
      "slow_cooker",
      "instant_pot",
      "blender",
    ]);

    for (const item of SEED_HOUSEHOLD_RECIPES) {
      const result = validateRecipePokaYoke(item.contract, {
        knownCofidIds,
        ownedEquipment,
        cooldownTitles: [],
      });
      expect(result, `Failed recipe: ${item.contract.title}`).toEqual({
        valid: true,
        errors: [],
      });
    }
  });

  it("computes distinct Andrei (Omnivore) and Partner (Vegan) macros in Split-Pan mode", () => {
    const found = SEED_HOUSEHOLD_RECIPES.find((r) => r.contract.id === "r_split_harissa");
    expect(found).toBeDefined();
    if (!found) return;

    const asdaCalc = calculateHouseholdRecipeBreakdown(found.contract, UK_COFID_CATALOG, 4, "ASDA");
    const aldiCalc = calculateHouseholdRecipeBreakdown(found.contract, UK_COFID_CATALOG, 4, "ALDI");

    expect(asdaCalc.partnerVeganPerPortion).not.toBeNull();
    expect(asdaCalc.primaryPerPortion.proteinGrams).toBeGreaterThan(30);
    expect(asdaCalc.partnerVeganPerPortion?.proteinGrams).toBeGreaterThan(24);
    expect(aldiCalc.proRataPortionCostGbp).toBeLessThan(asdaCalc.proRataPortionCostGbp);
  });

  it("deducts Have-at-Home pack prices accurately from supermarket till spend", () => {
    const summary = calculateSupermarketCosts(
      [
        {
          ingredientId: "chicken_thigh",
          gramsNeeded: 600,
          asdaPackGrams: 600,
          asdaPackPriceGbp: 4.0,
          haveAtHome: false,
        },
        {
          ingredientId: "olive_oil",
          gramsNeeded: 15,
          asdaPackGrams: 500,
          asdaPackPriceGbp: 4.5,
          haveAtHome: true,
        },
      ],
      4,
      "ASDA",
    );

    expect(summary.fullBasketPacksGbp).toBe(8.5);
    expect(summary.haveAtHomeSavedGbp).toBe(4.5);
    expect(summary.remainingTillSpendGbp).toBe(4.0);
    expect(calculateTakeawaySavingsGbp(4, 4.0, 8.5)).toBe(30.0);
  });

  it("enforces contextual seafood protein ban vs fermented sauce rules", () => {
    expect(containsBannedSeafoodProtein("Pan-seared Scottish salmon fillets")).toBe(true);
    expect(containsBannedSeafoodProtein("King prawns")).toBe(true);
    expect(containsBannedSeafoodProtein("Thai red curry paste with shrimp paste")).toBe(false);
    expect(containsBannedSeafoodProtein("2 tbsp Thai fish sauce")).toBe(false);

    // Solo Andrei keeps fish sauce; Shared/Partner swaps fish sauce to soy + lime
    expect(adaptIngredientForDiners("Thai fish sauce", "just_me").wasSubstituted).toBe(false);
    expect(adaptIngredientForDiners("Thai fish sauce", "both_of_us")).toMatchObject({
      wasSubstituted: true,
      cleanName: "reduced-salt soy sauce + squeeze of fresh lime",
    });
  });
});
