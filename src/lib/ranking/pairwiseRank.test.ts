import { describe, expect, it } from "vitest";
import { type HouseholdRecipeRecord, SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import {
  advanceDuelSession,
  applyRankedInsertion,
  createDuelSession,
  getCurrentDuelOpponentId,
  sortRankedRecipes,
} from "./pairwiseRank";

/** Built-in recipes with test ratings: two S-Tier and one A-Tier, the rest unrated. */
const TEST_RATINGS: Record<string, Pick<HouseholdRecipeRecord, "tier" | "rankOrder">> = {
  r_vegan_gochujang_udon: { tier: "S", rankOrder: 1 },
  r_split_harissa: { tier: "S", rankOrder: 2 },
  r_solo_gochujang_beef: { tier: "A", rankOrder: 3 },
};
const RANKED_RECIPES: readonly HouseholdRecipeRecord[] = SEED_HOUSEHOLD_RECIPES.map((r) => {
  const rating = TEST_RATINGS[r.contract.id];
  return rating ? { ...r, ...rating, saved: true } : r;
});

describe("Beli-style Pairwise Rank Duel", () => {
  it("converges to #1 in S-Tier when candidate beats every S-Tier opponent", () => {
    const candidate = RANKED_RECIPES.find((r) => !r.saved);
    expect(candidate).toBeDefined();
    if (!candidate) return;

    let session = createDuelSession(candidate.contract.id, "S", RANKED_RECIPES);
    expect(session.tierOpponentIds.length).toBeGreaterThan(0);

    let guard = 0;
    while (getCurrentDuelOpponentId(session) !== null && guard < 10) {
      session = advanceDuelSession(session, "candidate");
      guard += 1;
    }

    expect(session.low).toBe(0);
    const { updatedRecipes, assignedOverallRank } = applyRankedInsertion(
      RANKED_RECIPES,
      candidate.contract.id,
      "S",
      session.low,
    );

    expect(assignedOverallRank).toBe(1);
    const sorted = sortRankedRecipes(updatedRecipes);
    expect(sorted[0]?.contract.id).toBe(candidate.contract.id);
    // Contiguous 1..N rankOrder across all saved recipes
    expect(sorted.map((r) => r.rankOrder)).toEqual(sorted.map((_, idx) => idx + 1));
  });

  it("places candidate at the bottom of S-Tier (above A-Tier) when losing all S-Tier duels", () => {
    const candidate = RANKED_RECIPES.find((r) => !r.saved);
    expect(candidate).toBeDefined();
    if (!candidate) return;

    let session = createDuelSession(candidate.contract.id, "S", RANKED_RECIPES);
    const initialSTierCount = session.tierOpponentIds.length;

    while (getCurrentDuelOpponentId(session) !== null) {
      session = advanceDuelSession(session, "opponent");
    }

    expect(session.low).toBe(initialSTierCount);
    const { updatedRecipes, assignedOverallRank } = applyRankedInsertion(
      RANKED_RECIPES,
      candidate.contract.id,
      "S",
      session.low,
    );

    expect(assignedOverallRank).toBe(initialSTierCount + 1);
    const sorted = sortRankedRecipes(updatedRecipes);
    expect(sorted[initialSTierCount]?.contract.id).toBe(candidate.contract.id);
  });

  it("excludes the candidate from opponents when re-ranking an already-saved recipe", () => {
    const savedDish = RANKED_RECIPES.find((r) => r.saved && r.tier === "S");
    expect(savedDish).toBeDefined();
    if (!savedDish) return;

    const session = createDuelSession(savedDish.contract.id, "S", RANKED_RECIPES);
    expect(session.tierOpponentIds).not.toContain(savedDish.contract.id);
  });
});
