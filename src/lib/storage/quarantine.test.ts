import { describe, expect, it } from "vitest";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import { buildBackupFromStorage } from "./backup";
import { type KvStore, type StateEntry, loadPersistedHouseholdState } from "./localDb";
import { splitUsableMeals, splitUsableRecipes } from "./quarantine";

const good = SEED_HOUSEHOLD_RECIPES[0];
if (!good) throw new Error("no seed recipes");
const broken = { ...good, contract: { ...good.contract, id: "r_broken", title: "Broken Stew", steps: null } };
const meal = {
  id: "log_1000",
  recipeId: good.contract.id,
  cookedAt: 1000,
  dateLabel: "1 Jan",
  portions: 2,
  dinersMode: "just_me",
  supermarket: "ALDI",
  portionGbp: 1,
  partnerVerdict: "solo_only",
  feel: "Good",
};

function storeWith(state: unknown): KvStore & { rows: Map<string, StateEntry> } {
  const key = "household_state_v2";
  const rows = new Map([[key, { key, valueJson: JSON.stringify(state), updatedAt: 1 }]]);
  return {
    rows,
    get: async (k) => rows.get(k),
    put: async (row) => rows.set(row.key, row),
    delete: async (k) => rows.delete(k),
  };
}

describe("Setting bad records aside", () => {
  it("accepts every recipe the app ships with, unchanged", () => {
    const { usable, setAside } = splitUsableRecipes(SEED_HOUSEHOLD_RECIPES);
    expect(setAside).toEqual([]);
    expect(usable).toEqual(SEED_HOUSEHOLD_RECIPES);
  });

  it("opens the app with the good recipes and names the bad one", async () => {
    const store = storeWith({
      recipes: [good, broken, null],
      cookLogs: [meal, { ...meal, supermarket: "?" }],
    });
    const loaded = await loadPersistedHouseholdState(store);
    if (loaded.status !== "loaded") throw new Error(loaded.status);
    expect(loaded.state.recipes?.map((r) => r.contract.id)).toEqual([good.contract.id]);
    expect(loaded.state.cookLogs).toHaveLength(1);
    expect(loaded.setAside.map((q) => q.label)).toEqual([
      "Broken Stew",
      "Untitled recipe",
      "Meal from 1 Jan",
    ]);
  });

  it("stores set-aside records before the next save can drop them, and exports them", async () => {
    const store = storeWith({ recipes: [good, broken] });
    await loadPersistedHouseholdState(store);
    await loadPersistedHouseholdState(store);
    expect(JSON.parse(store.rows.get("quarantined_items")?.valueJson ?? "[]")).toHaveLength(1);
    expect(await buildBackupFromStorage(store, async () => [])).toContain("Broken Stew");
  });

  it("refuses to open rather than lose a bad record it couldn't store", async () => {
    const store = storeWith({ recipes: [good, broken] });
    store.put = async () => {
      throw new Error("disk full");
    };
    expect((await loadPersistedHouseholdState(store)).status).toBe("failed");
  });

  it("keeps a recipe whose rating is damaged", () => {
    const { usable } = splitUsableRecipes([
      { contract: good.contract, tier: "Z", timesCooked: "x", tweaks: 3 },
    ]);
    expect(usable[0]).toMatchObject({ tier: null, timesCooked: 0, tweaks: [] });
  });

  it("sets aside meals without a usable date", () => {
    expect(splitUsableMeals([{ ...meal, cookedAt: "soon" }]).setAside).toHaveLength(1);
  });
});
