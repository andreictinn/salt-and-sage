import type { RecipeContractV1 } from "../../contracts/recipe.v1";

/**
 * UK guidance (GOV.UK / Food Standards Scotland): chill within 1-2 hours and eat within 48 hours.
 * Cooked rice: chill within 1 hour, eat within 24 hours, never reheat twice.
 */
const HOUR_MS = 60 * 60 * 1000;
const LEFTOVER_LIMIT_MS = 48 * HOUR_MS;
const RICE_LIMIT_MS = 24 * HOUR_MS;
const RICE_IDS: ReadonlySet<string> = new Set(["jasmine_rice", "basmati_rice"]);
/** Stops showing a finished meal's plan a day after its last portion should have gone. */
const SHOW_FOR_MS = LEFTOVER_LIMIT_MS + 24 * HOUR_MS;

export interface FridgeMeal {
  /** 1 = the day after cooking, 2 = the day after that. */
  day: 1 | 2;
  portions: number;
  rice: "use_cooked" | "cook_fresh" | null;
  /** Null when the meal hasn't been cooked yet. */
  eatBy: number | null;
}

export interface LeftoverPlan {
  hasRice: boolean;
  fridge: FridgeMeal[];
  /** Portions that can't safely wait in the fridge. */
  toFreeze: number;
  freezesWell: boolean;
  /** For dishes that don't freeze well: how many portions to cook so nothing needs freezing. */
  cookInstead: number | null;
}

type LeftoverRecipe = Pick<RecipeContractV1, "ingredients" | "freezerFriendly" | "dinersMode">;

export function defaultPeopleEating(recipe: Pick<RecipeContractV1, "dinersMode">): number {
  return recipe.dinersMode === "both_of_us" ? 2 : 1;
}

/**
 * Works everything out from the ingredients and cooking time, and ignores the recipe's own saved
 * `fridgeLifeDays`, because older recipes were written for 3-4 days.
 */
export function planLeftovers(input: {
  recipe: LeftoverRecipe;
  portions: number;
  /** People eating at each meal. */
  people: number;
  /** Portions eaten straight after cooking. */
  eatenNow: number;
  cookedAt: number | null;
}): LeftoverPlan {
  const { recipe, people, cookedAt } = input;
  const hasRice = recipe.ingredients.some((i) => RICE_IDS.has(i.cofidId));
  let left = Math.max(0, input.portions - input.eatenNow);
  const fridge: FridgeMeal[] = [];
  for (const day of [1, 2] as const) {
    const portions = Math.min(left, people);
    if (portions === 0) break;
    left -= portions;
    const usesCookedRice = hasRice && day === 1;
    fridge.push({
      day,
      portions,
      rice: usesCookedRice ? "use_cooked" : hasRice ? "cook_fresh" : null,
      eatBy: cookedAt === null ? null : cookedAt + (usesCookedRice ? RICE_LIMIT_MS : LEFTOVER_LIMIT_MS),
    });
  }
  return {
    hasRice,
    fridge,
    toFreeze: left,
    freezesWell: recipe.freezerFriendly,
    cookInstead: left > 0 && !recipe.freezerFriendly ? input.portions - left : null,
  };
}

/** Whole calendar days from `fromMs` to `toMs`, safe across clock changes. */
function calendarDays(fromMs: number, toMs: number): number {
  const from = new Date(fromMs);
  const to = new Date(toMs);
  return Math.round(
    (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
      Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
      (24 * HOUR_MS),
  );
}

export function describeFridgeDay(meal: FridgeMeal, cookedAt: number | null, now: number): string {
  if (cookedAt === null) return meal.day === 1 ? "Tomorrow" : "Day 2";
  if (meal.eatBy !== null && now > meal.eatBy) return "Too late to eat";
  const daysAway = meal.day - calendarDays(cookedAt, now);
  if (daysAway <= 0) return "Today";
  return daysAway === 1 ? "Tomorrow" : "Day 2";
}

export function wasCookedToday(cookedAt: number, now: number): boolean {
  return calendarDays(cookedAt, now) <= 0;
}

export function isLeftoverPlanCurrent(cookedAt: number, now: number): boolean {
  return now - cookedAt < SHOW_FOR_MS;
}

export function formatEatBy(eatBy: number): string {
  return new Date(eatBy).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });
}

/** The local date and time in the form a datetime-local input uses. */
export function toDateTimeInput(ms: number): string {
  const local = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** Null for an empty, unreadable or future time. */
export function parseEarlierCookTime(value: string, now: number): number | null {
  const ms = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(ms) && ms <= now ? ms : null;
}
