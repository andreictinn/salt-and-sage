import { describe, expect, it } from "vitest";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import {
  CLIP_RECIPE_PROMPT_MD,
  GENERATE_RECIPE_PROMPT_MD,
  HOUSEHOLD_PROFILE_MD,
} from "../../generated/prompts";
import { readLeftoverChoice, saveLeftoverChoice } from "./leftoverChoices";
import {
  describeFridgeDay,
  isLeftoverPlanCurrent,
  parseEarlierCookTime,
  planLeftovers,
  toDateTimeInput,
  wasCookedToday,
} from "./leftovers";

const HOUR = 60 * 60 * 1000;
const COOKED = new Date(2026, 5, 7, 19, 0).getTime();

const recipe = (cofidIds: string[], freezerFriendly = true) => ({
  ingredients: cofidIds.map((cofidId) => ({
    cofidId,
    ukIngredientName: cofidId,
    rawWeightGrams: 100,
    ukPackSizeHint: "pack",
    role: "shared_base" as const,
  })),
  freezerFriendly,
  dinersMode: "just_me" as const,
});
const base = { portions: 4, people: 1, eatenNow: 0, cookedAt: COOKED };

describe("Leftovers plan", () => {
  it("splits four stored portions of curry and rice: 1 tomorrow, 1 on day 2 with fresh rice, freeze 2", () => {
    const plan = planLeftovers({ ...base, recipe: recipe(["chicken_thigh", "jasmine_rice"]) });
    expect(plan.fridge).toEqual([
      { day: 1, portions: 1, rice: "use_cooked", eatBy: COOKED + 24 * HOUR },
      { day: 2, portions: 1, rice: "cook_fresh", eatBy: COOKED + 48 * HOUR },
    ]);
    expect(plan.toFreeze).toBe(2);
    expect(plan.cookInstead).toBeNull();
  });

  it("never keeps anything in the fridge past 48 hours, or cooked rice past 24", () => {
    for (const { contract } of SEED_HOUSEHOLD_RECIPES) {
      for (const portions of [1, 2, 4, 6, 12]) {
        for (const people of [1, 2]) {
          const plan = planLeftovers({ recipe: contract, portions, people, eatenNow: 0, cookedAt: COOKED });
          for (const meal of plan.fridge) {
            const limit = meal.rice === "use_cooked" ? 24 : 48;
            expect(meal.eatBy).toBeLessThanOrEqual(COOKED + limit * HOUR);
          }
          expect(plan.fridge.reduce((sum, m) => sum + m.portions, plan.toFreeze)).toBe(portions);
        }
      }
    }
  });

  it("counts who is eating and what was eaten straight away", () => {
    const plan = planLeftovers({ ...base, recipe: recipe(["tofu_extra_firm"]), people: 2, eatenNow: 2 });
    expect(plan.fridge.map((m) => m.portions)).toEqual([2]);
    expect(plan.toFreeze).toBe(0);
  });

  it("suggests cooking fewer portions when a dish doesn't freeze well", () => {
    const plan = planLeftovers({ ...base, recipe: recipe(["udon"], false), portions: 6 });
    expect(plan).toMatchObject({ toFreeze: 4, freezesWell: false, cookInstead: 2 });
  });

  it("names the right day as time passes, and says when it's too late", () => {
    const [first, second] = planLeftovers({ ...base, recipe: recipe(["basmati_rice"]) }).fridge;
    if (!first || !second) throw new Error("expected two fridge meals");
    expect(describeFridgeDay(first, COOKED, COOKED)).toBe("Tomorrow");
    expect(describeFridgeDay(first, COOKED, COOKED + 14 * HOUR)).toBe("Today");
    expect(describeFridgeDay(second, COOKED, COOKED + 14 * HOUR)).toBe("Tomorrow");
    expect(describeFridgeDay(first, COOKED, COOKED + 25 * HOUR)).toBe("Too late to eat");
    expect(describeFridgeDay(second, COOKED, COOKED + 49 * HOUR)).toBe("Too late to eat");
    expect(describeFridgeDay(second, null, COOKED)).toBe("Day 2");
  });

  it("knows when freezing day has passed and when to stop showing the plan", () => {
    expect(wasCookedToday(COOKED, COOKED + HOUR)).toBe(true);
    expect(wasCookedToday(COOKED, COOKED + 6 * HOUR)).toBe(false);
    expect(isLeftoverPlanCurrent(COOKED, COOKED + 71 * HOUR)).toBe(true);
    expect(isLeftoverPlanCurrent(COOKED, COOKED + 73 * HOUR)).toBe(false);
  });

  it("counts from when it was cooked, not when it was logged the next morning", () => {
    const loggedAt = COOKED + 14 * HOUR;
    const cookedAt = parseEarlierCookTime(toDateTimeInput(COOKED), loggedAt);
    const [first] = planLeftovers({ ...base, recipe: recipe(["basmati_rice"]), cookedAt }).fridge;
    expect(first?.eatBy).toBe(COOKED + 24 * HOUR);
  });

  it("rejects cooking times that are empty or in the future", () => {
    expect(parseEarlierCookTime("", COOKED)).toBeNull();
    expect(parseEarlierCookTime(toDateTimeInput(COOKED + HOUR), COOKED)).toBeNull();
  });

  it("remembers each meal's choices, ignoring unreadable ones", () => {
    let saved: string | null = null;
    const storage = {
      getItem: () => saved,
      setItem: (_: string, v: string) => {
        saved = v;
      },
    };
    saveLeftoverChoice("log_1", { people: 2, eatenNow: 0 }, storage);
    saveLeftoverChoice("log_2", { people: 1, eatenNow: 1 }, storage);
    expect(readLeftoverChoice("log_1", storage)).toEqual({ people: 2, eatenNow: 0 });
    expect(readLeftoverChoice("log_3", storage)).toBeNull();
    saved = "{bad";
    expect(readLeftoverChoice("log_1", storage)).toBeNull();
  });

  it("asks the AI for two days chilled, not three or four", () => {
    expect(HOUSEHOLD_PROFILE_MD).not.toMatch(/3.4 days/);
    expect(HOUSEHOLD_PROFILE_MD).toMatch(/2 days/);
    for (const prompt of [GENERATE_RECIPE_PROMPT_MD, CLIP_RECIPE_PROMPT_MD]) {
      expect(prompt).toMatch(/fridgeLifeDays/);
      expect(prompt).toMatch(/steaming hot all the way through/);
    }
  });
});
