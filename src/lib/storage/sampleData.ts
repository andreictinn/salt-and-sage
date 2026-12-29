import type { HouseholdRecipeRecord } from "../../data/seedRecipes";
import type { CookLogEntry } from "./localDb";

/**
 * Versions up to 0.2.0 shipped three made-up cooked meals and three made-up ratings, which were
 * saved on the device and in Turso as if they were real. These helpers remove them from old data.
 */
const SAMPLE_LOG_IDS: ReadonlySet<string> = new Set(["log_1", "log_2", "log_3"]);

const SAMPLE_RATINGS: Readonly<Record<string, { timesCooked: number; tweak: string }>> = {
  r_split_harissa: { timesCooked: 2, tweak: "Tearing tofu into craggy chunks makes it super crispy" },
  r_vegan_gochujang_udon: {
    timesCooked: 3,
    tweak: "Crumbling tofu like mince gives unreal texture for both of us",
  },
  r_solo_gochujang_beef: { timesCooked: 4, tweak: "Make 1.5x sauce next time" },
};

export function removeSampleLogs(logs: readonly CookLogEntry[]): CookLogEntry[] {
  return logs.filter((log) => !SAMPLE_LOG_IDS.has(log.id));
}

/**
 * Every real cook adds one log and one to timesCooked, so a sample rating shows up as exactly the
 * sample count more than the real logs. That makes this safe to run on every load and pull.
 */
export function removeSampleRatings(
  recipes: readonly HouseholdRecipeRecord[],
  logs: readonly CookLogEntry[],
): HouseholdRecipeRecord[] {
  const realLogs = removeSampleLogs(logs);
  return recipes.map((rec) => {
    const sample = SAMPLE_RATINGS[rec.contract.id];
    if (!sample) return rec;
    const realCooks = realLogs.filter((log) => log.recipeId === rec.contract.id).length;
    if (rec.timesCooked - realCooks !== sample.timesCooked) return rec;

    const tweaks = rec.tweaks.filter((t) => t !== sample.tweak);
    if (realCooks > 0) {
      // The rating, verdict and date come from the latest real meal, so they stay.
      return { ...rec, timesCooked: realCooks, tweaks };
    }
    return {
      ...rec,
      saved: false,
      tier: null,
      partnerVerdict: null,
      rankOrder: null,
      timesCooked: 0,
      lastCookedAt: null,
      tweaks,
      lastFeel: null,
    };
  });
}
