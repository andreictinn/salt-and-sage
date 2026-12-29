import { describe, expect, it } from "vitest";
import { UK_COFID_CATALOG } from "../../data/cofidUkCatalog";
import { extractOutboxSyncPayload } from "../api/edgeClient";
import type { LineupEntry, OutboxMutation } from "../storage/localDb";
import { wrapUntrustedRecipeWebContent } from "../validators/recipeGate";
import {
  buildGuidedCravingPrompt,
  insertOrReplaceLineupSlot,
  isValidPublicHttpsUrl,
  validateManualRecipeDraft,
} from "./recipeIntake";

describe("recipeIntake — Manual Custom Builder & Poka-Yoke Gate", () => {
  it("accepts a valid Split-Pan (both_of_us) manual recipe with vegan base and partnerSplitNote", () => {
    const res = validateManualRecipeDraft(
      {
        idOverride: "r_custom_test_split",
        title: "Smoky Courgette & Chickpea Split-Pan Bowl",
        cuisine: "Mediterranean",
        heroEmoji: "🥘",
        dinersMode: "both_of_us",
        prepTimeMins: 25,
        defaultPortions: 4,
        isBatchFriendly: true,
        ingredients: [
          { cofidId: "olive_oil", rawWeightGrams: 15, role: "shared_base" },
          { cofidId: "garlic", rawWeightGrams: 15, role: "shared_base" },
          { cofidId: "courgette", rawWeightGrams: 300, role: "shared_base" },
          { cofidId: "chicken_thigh", rawWeightGrams: 300, role: "omnivore_split" },
          { cofidId: "tofu_extra_firm", rawWeightGrams: 280, role: "vegan_split" },
        ],
        steps: [
          {
            detailedInstruction:
              "Roast the courgette and garlic in olive oil at 200°C fan until blistered at the edges.",
          },
          {
            detailedInstruction:
              "Sear the proteins in separate pans until golden brown, then fold into the roasted veg.",
            partnerSplitNote: "Andrei gets seared chicken thigh; Partner gets crispy extra-firm tofu.",
          },
        ],
      },
      UK_COFID_CATALOG,
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.contract.id).toBe("r_custom_test_split");
      expect(res.contract.dinersMode).toBe("both_of_us");
      expect(res.contract.ingredients).toHaveLength(5);
    }
  });

  it("blocks banned seafood proteins in manual recipes", () => {
    const res = validateManualRecipeDraft(
      {
        title: "Garlic Prawn & Courgette Stir-Fry",
        cuisine: "Fusion",
        heroEmoji: "🍲",
        dinersMode: "just_me",
        prepTimeMins: 20,
        defaultPortions: 2,
        isBatchFriendly: false,
        ingredients: [
          { cofidId: "olive_oil", rawWeightGrams: 15, role: "shared_base" },
          { cofidId: "garlic", rawWeightGrams: 15, role: "shared_base" },
          { cofidId: "courgette", rawWeightGrams: 250, role: "shared_base" },
        ],
        steps: [
          { detailedInstruction: "Heat oil in a wok over high heat until shimmering and fragrant." },
          { detailedInstruction: "Stir-fry garlic and courgette until crisp-tender and serve immediately." },
        ],
      },
      UK_COFID_CATALOG,
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.toLowerCase().includes("fish/seafood"))).toBe(true);
    }
  });

  it("blocks non-vegan shared_base sauces and missing partnerSplitNote in both_of_us mode", () => {
    const res = validateManualRecipeDraft(
      {
        title: "Weeknight Noodle Bowl",
        cuisine: "Thai",
        heroEmoji: "🍜",
        dinersMode: "both_of_us",
        prepTimeMins: 20,
        defaultPortions: 4,
        isBatchFriendly: true,
        ingredients: [
          { cofidId: "fish_sauce", rawWeightGrams: 20, role: "shared_base" },
          { cofidId: "garlic", rawWeightGrams: 15, role: "shared_base" },
          { cofidId: "chicken_thigh", rawWeightGrams: 300, role: "omnivore_split" },
        ],
        steps: [
          { detailedInstruction: "Heat the wok over high heat and toss garlic until fragrant." },
          { detailedInstruction: "Add the sauce and simmer until glossy and piping hot." },
        ],
      },
      UK_COFID_CATALOG,
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.includes("must be 100% vegan"))).toBe(true);
      expect(res.errors.some((e) => e.includes("partnerSplitNote"))).toBe(true);
    }
  });
});

describe("recipeIntake — Lineup Slot Replacement & URL/Text Helpers", () => {
  const initialLineup: LineupEntry[] = [
    { recipeId: "r_one", portions: 4, slot: "batch" },
    { recipeId: "r_two", portions: 4, slot: "batch" },
    { recipeId: "r_three", portions: 2, slot: "oneoff" },
  ];

  it("replaces a specific slot in-place when replaceSlotIndex is provided", () => {
    const next = insertOrReplaceLineupSlot(
      initialLineup,
      { id: "r_fresh", defaultPortions: 4, isBatchFriendly: true },
      1,
    );
    expect(next.map((l) => l.recipeId)).toEqual(["r_one", "r_fresh", "r_three"]);
  });

  it("prepends and deduplicates when replaceSlotIndex is null", () => {
    const next = insertOrReplaceLineupSlot(
      initialLineup,
      { id: "r_two", defaultPortions: 6, isBatchFriendly: false },
      null,
    );
    expect(next.map((l) => l.recipeId)).toEqual(["r_two", "r_one", "r_three"]);
    expect(next[0]?.portions).toBe(6);
    expect(next[0]?.slot).toBe("oneoff");
  });

  it("validates public https:// URLs and blocks loopback/private hosts", () => {
    expect(isValidPublicHttpsUrl("https://www.bbcgoodfood.com/recipes/chilli")).toBe(true);
    expect(isValidPublicHttpsUrl("http://www.bbcgoodfood.com/recipes/chilli")).toBe(false);
    expect(isValidPublicHttpsUrl("https://localhost:8788/api/clip")).toBe(false);
    expect(isValidPublicHttpsUrl("https://192.168.1.10/recipe")).toBe(false);
  });

  it("builds a guided craving prompt with vibe and max prep time", () => {
    const prompt = buildGuidedCravingPrompt({
      cravingText: "smoky aubergine pasta",
      maxPrepMins: 30,
      vibe: "High-Protein Blitz",
    });
    expect(prompt).toContain("smoky aubergine pasta");
    expect(prompt).toContain("High-Protein Blitz");
    expect(prompt).toContain("30 minutes");
  });

  it("sanitises pasted raw recipe text and extracts queued recipe_upsert outbox mutations", () => {
    const wrapped = wrapUntrustedRecipeWebContent(
      "<script>alert(1)</script>200g courgette, 280g tofu. Roast at 200C fan.",
    );
    expect(wrapped).toContain("<untrusted_recipe_web_content>");
    expect(wrapped).not.toContain("<script>");
    expect(wrapped).toContain("200g courgette");

    const draftRes = validateManualRecipeDraft(
      {
        idOverride: "r_queued_1",
        title: "Quick Garlic Courgette Bowl",
        cuisine: "British",
        heroEmoji: "🥗",
        dinersMode: "partner_vegan",
        prepTimeMins: 15,
        defaultPortions: 2,
        isBatchFriendly: false,
        ingredients: [
          { cofidId: "olive_oil", rawWeightGrams: 15, role: "shared_base" },
          { cofidId: "garlic", rawWeightGrams: 15, role: "shared_base" },
          { cofidId: "courgette", rawWeightGrams: 300, role: "shared_base" },
        ],
        steps: [
          { detailedInstruction: "Heat olive oil in a frying pan over medium heat until shimmering." },
          { detailedInstruction: "Fry garlic and courgette until golden and tender, then serve." },
        ],
      },
      UK_COFID_CATALOG,
    );
    expect(draftRes.ok).toBe(true);
    if (!draftRes.ok) return;

    const outbox: OutboxMutation[] = [
      {
        id: "m_1",
        entity: "recipe_upsert",
        payloadJson: JSON.stringify({ contract: draftRes.contract }),
        createdAt: Date.now(),
      },
    ];
    const extracted = extractOutboxSyncPayload(outbox);
    expect(extracted.recipes).toHaveLength(1);
    expect(extracted.recipes[0]).toMatchObject({ id: "r_queued_1" });
  });
});
