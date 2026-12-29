import { describe, expect, it } from "vitest";
import { type HouseholdRecipeRecord, SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import type { CookLogEntry } from "./localDb";
import { removeSampleLogs, removeSampleRatings } from "./sampleData";

const SAMPLE_TWEAK = "Tearing tofu into craggy chunks makes it super crispy";

function log(id: string, recipeId = "r_split_harissa"): CookLogEntry {
  return {
    id,
    recipeId,
    cookedAt: 1_000,
    dateLabel: "",
    portions: 4,
    dinersMode: "both_of_us",
    supermarket: "ASDA",
    portionGbp: 1.5,
    partnerVerdict: "both_loved",
    feel: "Energised & Sharp",
  };
}

function harissa(overrides: Partial<HouseholdRecipeRecord> = {}): HouseholdRecipeRecord {
  const seed = SEED_HOUSEHOLD_RECIPES.find((r) => r.contract.id === "r_split_harissa");
  if (!seed) throw new Error("Missing seed recipe");
  return {
    ...seed,
    saved: true,
    tier: "S",
    partnerVerdict: "both_loved",
    rankOrder: 2,
    timesCooked: 2,
    lastCookedAt: 500,
    tweaks: [SAMPLE_TWEAK],
    lastFeel: "Energised & Sharp",
    ...overrides,
  };
}

describe("Sample data removal", () => {
  it("ships no made-up ratings in the built-in recipes", () => {
    for (const r of SEED_HOUSEHOLD_RECIPES) {
      expect([r.saved, r.tier, r.timesCooked, r.lastCookedAt, r.tweaks]).toEqual([false, null, 0, null, []]);
    }
  });

  it("removes only the sample meals", () => {
    const logs = [log("log_1"), log("log_2"), log("log_3"), log("log_1798563343883")];
    expect(removeSampleLogs(logs).map((l) => l.id)).toEqual(["log_1798563343883"]);
  });

  it("clears a rating nobody really gave", () => {
    const [cleaned] = removeSampleRatings([harissa()], [log("log_3")]);
    expect(cleaned).toMatchObject({
      saved: false,
      tier: null,
      timesCooked: 0,
      lastCookedAt: null,
      tweaks: [],
    });
  });

  it("keeps the real rating, date and tweak when the dish was really cooked", () => {
    const real = harissa({
      tier: "B",
      timesCooked: 3,
      lastCookedAt: 9_000,
      tweaks: [SAMPLE_TWEAK, "More lime"],
    });
    const [cleaned] = removeSampleRatings([real], [log("log_3"), log("log_9000")]);
    expect(cleaned).toMatchObject({
      saved: true,
      tier: "B",
      timesCooked: 1,
      lastCookedAt: 9_000,
      tweaks: ["More lime"],
    });
  });

  it("changes nothing when run again, however often the dish is cooked afterwards", () => {
    let [rec] = removeSampleRatings([harissa({ timesCooked: 3 })], [log("log_9000")]);
    const logs = [log("log_9000")];
    for (let cooks = 2; cooks <= 6; cooks++) {
      if (!rec) throw new Error("Missing recipe");
      rec = { ...rec, timesCooked: rec.timesCooked + 1 };
      logs.push(log(`log_900${cooks}`));
      expect(removeSampleRatings([rec], logs)).toEqual([rec]);
    }
  });

  it("leaves other recipes alone", () => {
    const other = { ...harissa(), contract: { ...harissa().contract, id: "r_custom_1" } };
    expect(removeSampleRatings([other], [])).toEqual([other]);
  });
});
