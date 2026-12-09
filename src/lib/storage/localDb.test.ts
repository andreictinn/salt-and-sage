import { describe, expect, it } from "vitest";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import { mergeSeedRecipes } from "./localDb";

describe("Local Dexie Seed Merge", () => {
  it("preserves user modifications while appending newly shipped seed recipes", () => {
    const firstSeed = SEED_HOUSEHOLD_RECIPES[0];
    expect(firstSeed).toBeDefined();
    if (!firstSeed) return;

    const modifiedFirst = {
      ...firstSeed,
      timesCooked: 9,
      tweaks: ["Extra fresh lime"],
    };

    const merged = mergeSeedRecipes([modifiedFirst], SEED_HOUSEHOLD_RECIPES);
    expect(merged.length).toBe(SEED_HOUSEHOLD_RECIPES.length);
    const found = merged.find((r) => r.contract.id === firstSeed.contract.id);
    expect(found?.timesCooked).toBe(9);
    expect(found?.tweaks).toEqual(["Extra fresh lime"]);
  });

  it("falls back to full seed list when persisted list is empty", () => {
    const merged = mergeSeedRecipes([], SEED_HOUSEHOLD_RECIPES);
    expect(merged.length).toBe(SEED_HOUSEHOLD_RECIPES.length);
  });
});
