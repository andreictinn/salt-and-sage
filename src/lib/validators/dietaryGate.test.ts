import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { onRequestPost } from "../../../functions/api/sync";
import type { RecipeContractV1 } from "../../contracts/recipe.v1";
import { UK_COFID_CATALOG } from "../../data/cofidUkCatalog";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import { createTursoClient, pullHouseholdState } from "../../db/client";
import { HOUSEHOLD_OWNED_EQUIPMENT, getDietaryErrors, validateRecipePokaYoke } from "./recipeGate";

const CTX = {
  catalog: UK_COFID_CATALOG,
  ownedEquipment: HOUSEHOLD_OWNED_EQUIPMENT,
  cooldownTitles: [],
};

type Ingredient = RecipeContractV1["ingredients"][number];

function ingredient(cofidId: string, name?: string, role: Ingredient["role"] = "shared_base"): Ingredient {
  return {
    cofidId,
    ukIngredientName: name ?? UK_COFID_CATALOG[cofidId]?.ukName ?? cofidId,
    rawWeightGrams: 100,
    ukPackSizeHint: "1 pack",
    role,
  };
}

function recipe(
  dinersMode: RecipeContractV1["dinersMode"],
  extra: Ingredient,
  overrides: Partial<RecipeContractV1> = {},
): RecipeContractV1 {
  return {
    schemaVersion: "1.0",
    id: "r_test",
    title: "Weeknight Test Bowl",
    cuisine: "Test",
    heroEmoji: "🍲",
    cravingTags: [],
    dinersMode,
    sourceType: "ai_generated",
    isBatchFriendly: true,
    fridgeLifeDays: 3,
    freezerFriendly: true,
    batchKeepSeparateNote: "Pack lime wedges separately.",
    reheatInstructions: "Reheat until piping hot.",
    prepTimeMins: 20,
    defaultPortions: 2,
    equipment: [],
    ingredients: [ingredient("garlic"), ingredient("spinach"), extra],
    miseEnPlace: ["Chop all the vegetables.", "Weigh out everything else."],
    steps: [
      {
        detailedInstruction: "Fry everything gently until hot through.",
        quickRecap: "Fry until hot.",
        heatAndPanCue: "Medium hob",
        sensoryDonenessCue: "Piping hot",
        partnerSplitNote: "Serve each half separately.",
        timerSeconds: 0,
      },
      {
        detailedInstruction: "Divide between two warm bowls and serve.",
        quickRecap: "Serve in bowls.",
        heatAndPanCue: "Off the heat",
        sensoryDonenessCue: "Steaming",
        timerSeconds: 0,
      },
    ],
    ...overrides,
  };
}

function withStep(instruction: string): RecipeContractV1 {
  const base = recipe("partner_vegan", ingredient("chickpeas"));
  return {
    ...base,
    steps: base.steps.map((s, i) => (i === 0 ? { ...s, detailedInstruction: instruction } : s)),
  };
}

const isValid = (r: RecipeContractV1) => validateRecipePokaYoke(r, CTX).valid;

describe("Vegan rules", () => {
  it.each(Object.values(UK_COFID_CATALOG).map((i) => [i.id, i.isVegan] as const))(
    "treats catalogue item %s by its isVegan label (%s) in vegan and shared recipes",
    (id, isVegan) => {
      expect(isValid(recipe("partner_vegan", ingredient(id)))).toBe(isVegan);
      expect(isValid(recipe("both_of_us", ingredient(id)))).toBe(isVegan);
      expect(isValid(recipe("both_of_us", ingredient(id, undefined, "vegan_split")))).toBe(isVegan);
      expect(isValid(recipe("both_of_us", ingredient(id, undefined, "omnivore_split")))).toBe(true);
      expect(isValid(recipe("just_me", ingredient(id)))).toBe(true);
    },
  );

  it("trusts the catalogue label over a misleading ingredient name", () => {
    expect(isValid(recipe("partner_vegan", ingredient("chicken_thigh", "Tofu pieces")))).toBe(false);
  });

  it.each([
    "Eggs",
    "Parmesan",
    "Ghee",
    "Ham",
    "Sausages",
    "Duck breast",
    "Gelatine",
    "Anchovy paste",
    "Honey",
  ])("blocks %s even when mapped to a vegan catalogue item", (name) => {
    expect(isValid(recipe("partner_vegan", ingredient("chickpeas", name)))).toBe(false);
  });

  it.each([
    "Butter beans",
    "Vegan mince",
    "Soya mince",
    "Oat milk",
    "Coconut cream",
    "Vegan cream cheese",
    "Plant-based chicken pieces",
    "Butternut squash",
    "Beef tomatoes",
  ])("allows vegan ingredient %s", (name) => {
    expect(isValid(recipe("partner_vegan", ingredient("chickpeas", name)))).toBe(true);
  });

  it.each(["Vegan mince and butter", "Oat milk or double cream", "Peanut butter chicken"])(
    "does not let a vegan phrase hide the rest of %s",
    (name) => {
      expect(isValid(recipe("partner_vegan", ingredient("chickpeas", name)))).toBe(false);
    },
  );

  it.each([
    "Stir in a knob of butter and season well.",
    "Top each bowl with a fried egg and serve.",
    "Finish with grated cheese and black pepper.",
    "Marinate the tofu in buttermilk overnight.",
    "Fry the smoked lardons until crisp.",
    "Finish with a splash of cream and serve.",
    "Season with fish-sauce and lime juice.",
  ])("blocks non-vegan extras hidden in the steps: %s", (step) => {
    expect(isValid(withStep(step))).toBe(false);
  });

  it.each([
    "Mince the garlic, then fry in olive oil until golden.",
    "Whisk the coconut milk until smooth and creamy.",
    "Fry the paste in the thick cream from the coconut milk tin.",
    "Fish out the bay leaf before serving.",
    "Use Henderson's Relish instead of Worcestershire sauce.",
    "Roast until honey-coloured, with no butter needed.",
  ])("allows ordinary vegan step wording: %s", (step) => {
    expect(isValid(withStep(step))).toBe(true);
  });
});

describe("Seafood ban", () => {
  it.each([
    "Mussels",
    "Clams",
    "Scallops",
    "Sardines",
    "Anchovies",
    "Anchovy fillets",
    "Fish fillets",
    "Shrimp",
  ])("blocks %s in every mode", (name) => {
    expect(isValid(recipe("just_me", ingredient("chickpeas", name)))).toBe(false);
  });

  it.each([
    "Oyster sauce",
    "Thai curry paste (with shrimp)",
    "Shrimp-paste curry paste",
    "Worcestershire sauce (contains anchovies)",
  ])("still allows %s for just_me only", (name) => {
    expect(isValid(recipe("just_me", ingredient("chickpeas", name)))).toBe(true);
  });

  it("allows oyster mushrooms in vegan recipes", () => {
    expect(isValid(recipe("partner_vegan", ingredient("mushrooms", "Oyster mushrooms")))).toBe(true);
  });
});

describe("Equipment", () => {
  it.each(["hob", "fan_oven", "microwave", "wok", "Air Fryer", "oven"])("accepts owned %s", (item) => {
    expect(isValid(recipe("just_me", ingredient("chickpeas"), { equipment: [item] }))).toBe(true);
  });

  it("still rejects equipment the household does not own", () => {
    expect(isValid(recipe("just_me", ingredient("chickpeas"), { equipment: ["sous_vide"] }))).toBe(false);
  });
});

describe("Already-saved recipes", () => {
  it("raises no dietary errors for any built-in recipe", () => {
    for (const { contract } of SEED_HOUSEHOLD_RECIPES) {
      expect(getDietaryErrors(contract, UK_COFID_CATALOG), contract.title).toEqual([]);
    }
  });

  it("lets an old recipe that breaks the food rules sync without blocking the others", async () => {
    const url = pathToFileURL(join(mkdtempSync(join(tmpdir(), "salt-sage-")), "test.db")).href;
    const db = createTursoClient({ TURSO_DATABASE_URL: url });
    await db.executeMultiple(readFileSync("src/db/schema.sql", "utf8"));

    const unsafe = recipe("partner_vegan", ingredient("eggs"), { id: "r_old" });
    const safe = recipe("partner_vegan", ingredient("chickpeas"), { id: "r_ok" });
    expect(getDietaryErrors(unsafe, UK_COFID_CATALOG)).not.toEqual([]);

    const post = (recipes: unknown[]) =>
      onRequestPost({
        request: new Request("https://example.test/api/sync", {
          method: "POST",
          headers: { "X-Household-Token": "test" },
          body: JSON.stringify({ recipes }),
        }),
        env: { HOUSEHOLD_SYNC_TOKEN: "test", TURSO_DATABASE_URL: url },
      });

    expect((await post([unsafe, safe])).status).toBe(200);
    const saved = (await pullHouseholdState(db)).recipes.map((r) => r.contract.id);
    expect(saved.sort()).toEqual(["r_ok", "r_old"]);

    // Broken data is still refused.
    const broken = recipe("partner_vegan", ingredient("not_a_real_item"), { id: "r_broken" });
    expect((await post([broken])).status).toBe(422);
    db.close();
  });
});
