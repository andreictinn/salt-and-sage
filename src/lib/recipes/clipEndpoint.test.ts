import { afterEach, describe, expect, it, vi } from "vitest";
import { RecipeContractV1Schema } from "../../contracts/recipe.v1";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";

const saved = vi.hoisted(() => vi.fn());
const generated = vi.hoisted(() => vi.fn());
vi.mock("../../db/client", () => ({
  createTursoClient: () => ({}),
  getCooldownTitlesSince: async () => [],
  upsertValidatedRecipe: saved,
}));
vi.mock("../ai/client", () => ({ generateValidatedRecipe: generated }));

import { onRequestPost } from "../../../functions/api/clip";

const contract = SEED_HOUSEHOLD_RECIPES[0]?.contract;
if (!contract) throw new Error("no seed recipes");

function clip(body: unknown) {
  return onRequestPost({
    request: new Request("https://example.com/api/clip", {
      method: "POST",
      headers: { "X-Household-Token": "t" },
      body: JSON.stringify(body),
    }),
    env: { HOUSEHOLD_SYNC_TOKEN: "t", GEMINI_API_KEY: "k", TURSO_DATABASE_URL: "libsql:test" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  saved.mockClear();
  generated.mockReset();
});

describe("Clip endpoint", () => {
  it("reads recipe data first, reports changes and saves nothing", async () => {
    const ld = {
      "@type": "Recipe",
      name: "Pot",
      recipeIngredient: ["200g lentils", "1 fig"],
      recipeInstructions: "Cook.",
    };
    const html = `<script type="application/ld+json">${JSON.stringify(ld)}</script>${"<p>Story.</p>".repeat(2000)}`;
    vi.stubGlobal("fetch", async () => new Response(html, { headers: { "content-type": "text/html" } }));
    const cofidId = contract.ingredients[0]?.cofidId;
    generated.mockResolvedValue({
      ...contract,
      importNotes: [{ line: 1, original: "", cofidId, change: "" }],
    });

    const res = await clip({ url: "https://example.com/pot" });
    const json = (await res.json()) as {
      recipe: Record<string, unknown>;
      ingredients: Array<{ status: string }>;
    };
    expect(res.status).toBe(200);
    expect(generated.mock.calls[0]?.[0].userPayloadJson).toContain("[1] 200g lentils");
    expect(json).toMatchObject({ fromRecipeData: true, recipe: { sourceUrl: "https://example.com/pot" } });
    expect(json.ingredients.map((i) => i.status)).toEqual(["matched", "unchecked"]);
    expect(json.recipe).not.toHaveProperty("importNotes");
    expect(json.recipe.id).not.toBe(contract.id);
    expect(saved).not.toHaveBeenCalled();
  });

  it("returns a recipe the app and sync will accept, however the address was typed", async () => {
    vi.stubGlobal("fetch", async () => new Response("<p>200g lentils</p>"));
    generated.mockResolvedValue(contract);
    const json = (await (await clip({ url: "HTTPS://Example.com/pot" })).json()) as { recipe: unknown };
    expect(RecipeContractV1Schema.safeParse(json.recipe).success).toBe(true);
  });

  it("falls back to the page text when there is no recipe data", async () => {
    vi.stubGlobal("fetch", async () => new Response("<p>200g lentils, cook gently</p>"));
    generated.mockResolvedValue(contract);
    const res = await clip({ url: "https://example.com/pot" });
    expect(await res.json()).toMatchObject({ fromRecipeData: false });
    expect(generated.mock.calls[0]?.[0].userPayloadJson).toContain("200g lentils, cook gently");
  });
});
