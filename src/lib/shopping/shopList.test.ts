import { describe, expect, it } from "vitest";
import { UK_COFID_CATALOG } from "../../data/cofidUkCatalog";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import type { ShopItemStatus } from "../storage/localDb";
import { AISLE_ORDER, getItemsToClearForNewShop, getTicksToClearForRecipe, groupByAisle } from "./shopList";

describe("groupByAisle", () => {
  it("lists each aisle once, in walking order, without losing items", () => {
    const items = Object.values(UK_COFID_CATALOG);
    const groups = groupByAisle(items);
    expect(groups.map((g) => g.aisle)).toEqual(AISLE_ORDER);
    expect(groups.flatMap((g) => g.items)).toHaveLength(items.length);
  });

  it("keeps items from an unknown aisle at the end", () => {
    const groups = groupByAisle([{ aisle: "Bakery" }, { aisle: "Fresh Produce" }]);
    expect(groups.map((g) => g.aisle)).toEqual(["Fresh Produce", "Bakery"]);
  });
});

describe("clearing last week's shop", () => {
  const status: Record<string, ShopItemStatus> = {
    chickpeas: "in_trolley",
    spinach: "in_trolley",
    chicken_thigh: "have_at_home",
    olive_oil: "have_at_home",
    lime: "need",
  };

  it("clears only the added recipe's trolley ticks", () => {
    const recipe = {
      ingredients: ["chickpeas", "olive_oil", "lime"].map((cofidId) => ({
        cofidId,
        ukIngredientName: cofidId,
        rawWeightGrams: 100,
        ukPackSizeHint: "1 pack",
        role: "shared_base" as const,
      })),
    };
    expect(getTicksToClearForRecipe(status, recipe)).toEqual(["chickpeas"]);
  });

  it("clears trolley ticks and fresh items at home, but keeps cupboard staples", () => {
    expect(getItemsToClearForNewShop(status, UK_COFID_CATALOG).sort()).toEqual([
      "chicken_thigh",
      "chickpeas",
      "spinach",
    ]);
  });

  it("leaves nothing ticked after a full shop, whichever recipe is planned next", () => {
    const allTicked = Object.fromEntries(
      Object.keys(UK_COFID_CATALOG).map((id) => [id, "in_trolley" as const]),
    );
    for (const { contract } of SEED_HOUSEHOLD_RECIPES) {
      const cleared = new Set(getTicksToClearForRecipe(allTicked, contract));
      expect(contract.ingredients.every((i) => cleared.has(i.cofidId))).toBe(true);
    }
  });
});
