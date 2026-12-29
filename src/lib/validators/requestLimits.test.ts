import { describe, expect, it, vi } from "vitest";
import { BodyError, readJsonBody } from "../../../functions/api/_body";
import { RecipeContractV1Schema } from "../../contracts/recipe.v1";
import { UK_COFID_CATALOG } from "../../data/cofidUkCatalog";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import { splitUsableRecipes } from "../storage/quarantine";
import { HOUSEHOLD_OWNED_EQUIPMENT, validateRecipePokaYoke } from "./recipeGate";

const post = (body: string) => new Request("https://example.com", { method: "POST", body });

describe("Request limits", () => {
  it("reads normal requests and refuses oversized or broken ones", async () => {
    expect(await readJsonBody(post('{"a":"é"}'), 100)).toEqual({ a: "é" });
    await expect(readJsonBody(post(`{"a":"${"x".repeat(200)}"}`), 100)).rejects.toMatchObject({
      status: 413,
    });
    for (const bad of ["", "null", "[]", "{"]) {
      await expect(readJsonBody(post(bad), 100)).rejects.toBeInstanceOf(BodyError);
    }
  });

  it("rejects a recipe with a huge list before the schema check sees it", () => {
    const seed = SEED_HOUSEHOLD_RECIPES[0];
    if (!seed) throw new Error("no seed recipes");
    const huge = { ...seed.contract, ingredients: new Array(5000).fill({}) };
    const parse = vi.spyOn(RecipeContractV1Schema, "safeParse");
    const gate = { catalog: UK_COFID_CATALOG, ownedEquipment: HOUSEHOLD_OWNED_EQUIPMENT, cooldownTitles: [] };
    expect(validateRecipePokaYoke(huge, gate).valid).toBe(false);
    expect(splitUsableRecipes([{ contract: huge }]).setAside).toHaveLength(1);
    expect(parse.mock.calls.filter(([candidate]) => candidate === huge)).toEqual([]);
    parse.mockRestore();
  });
});
