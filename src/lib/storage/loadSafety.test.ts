import { describe, expect, it } from "vitest";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import { buildBackupFromStorage, importBackup, parseBackup } from "./backup";
import {
  type KvStore,
  type PersistedHouseholdState,
  loadPersistedHouseholdState,
  readLastGoodCopy,
  readSetAside,
  restoreLastGoodCopy,
  saveLastGoodCopy,
  savePersistedHouseholdState,
  storeSetAside,
} from "./localDb";

type Row = { key: string; valueJson: string; updatedAt: number };

function memoryStore(rows: Row[] = []): KvStore & { rows: Map<string, Row> } {
  const map = new Map(rows.map((r) => [r.key, r]));
  return {
    rows: map,
    get: async (key) => map.get(key),
    put: async (row) => {
      map.set(row.key, row);
    },
    delete: async (key) => {
      map.delete(key);
    },
  };
}

const brokenStore: KvStore = {
  get: async () => {
    throw new Error("disk read error");
  },
  put: async () => {
    throw new Error("disk full");
  },
  delete: async () => {
    throw new Error("disk error");
  },
};

const STATE: PersistedHouseholdState = {
  recipes: [...SEED_HOUSEHOLD_RECIPES],
  lineup: [],
  cookLogs: [],
  shopStatus: { garlic: "need" },
  customShopExtras: [],
  miseChecked: {},
  studioPrefs: {
    themeId: "ms_editorial",
    customAccentHex: null,
    cornerStyle: "soft",
    kitchenName: "Test Kitchen",
    chefAvatar: "🌿",
    cardDensity: "rich",
    supermarket: "ALDI",
    pinnedWidgets: [],
  },
};

describe("Loading saved data safely", () => {
  it("tells an empty device apart from a failed read", async () => {
    expect((await loadPersistedHouseholdState(memoryStore())).status).toBe("empty");
    expect((await loadPersistedHouseholdState(brokenStore)).status).toBe("failed");
  });

  it("treats unreadable saved data as failed, and leaves it untouched", async () => {
    for (const valueJson of ["{not json", "null", "[]", '{"recipes":"oops"}']) {
      const store = memoryStore([{ key: "household_state_v2", valueJson, updatedAt: 1 }]);
      expect((await loadPersistedHouseholdState(store)).status).toBe("failed");
      expect(store.rows.get("household_state_v2")?.valueJson).toBe(valueJson);
    }
  });

  it("round-trips saved data and reports whether a save worked", async () => {
    const store = memoryStore();
    expect(await savePersistedHouseholdState(STATE, store)).toBe(true);
    const loaded = await loadPersistedHouseholdState(store);
    expect(loaded.status).toBe("loaded");
    if (loaded.status === "loaded") expect(loaded.state.studioPrefs?.kitchenName).toBe("Test Kitchen");
    expect(await savePersistedHouseholdState(STATE, brokenStore)).toBe(false);
  });

  it("restores the last good copy and keeps the unreadable data aside", async () => {
    const store = memoryStore();
    await savePersistedHouseholdState(STATE, store);
    const loaded = await loadPersistedHouseholdState(store);
    if (loaded.status !== "loaded") throw new Error("expected loaded");
    await saveLastGoodCopy(loaded.rawJson, store);
    store.rows.set("household_state_v2", { key: "household_state_v2", valueJson: "{bad", updatedAt: 2 });

    expect(await readLastGoodCopy(store)).not.toBeNull();
    expect(await restoreLastGoodCopy(store)).toBe(true);
    expect((await loadPersistedHouseholdState(store)).status).toBe("loaded");
    expect(store.rows.get("household_state_unreadable")?.valueJson).toBe("{bad");
  });
});

describe("Backup file", () => {
  it("round-trips through export and import", async () => {
    const store = memoryStore();
    await savePersistedHouseholdState(STATE, store);
    const parsed = parseBackup(await buildBackupFromStorage(store, async () => []));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(JSON.parse(parsed.stateJson)).toEqual(JSON.parse(JSON.stringify(STATE)));
  });

  it("never contains connection settings, even if they end up in saved data", async () => {
    const store = memoryStore();
    const leaky = {
      ...STATE,
      syncToken: "SECRET",
      studioPrefs: { ...STATE.studioPrefs, syncToken: "SECRET" },
    };
    await savePersistedHouseholdState(leaky as PersistedHouseholdState, store);
    expect(await buildBackupFromStorage(store, async () => [])).not.toContain("SECRET");
  });

  it("still exports data the app can't read", async () => {
    const store = memoryStore([{ key: "household_state_v2", valueJson: "{bad", updatedAt: 1 }]);
    expect(await buildBackupFromStorage(store, async () => [])).toContain("{bad");
  });

  it("contains the newest meal even when saving is failing", async () => {
    const meal = { id: "log_9", recipeId: "r" } as PersistedHouseholdState["cookLogs"][number];
    const live = { ...STATE, cookLogs: [meal] };
    expect(await savePersistedHouseholdState(live, brokenStore)).toBe(false);
    const parsed = parseBackup(await buildBackupFromStorage(brokenStore, async () => [], live));
    expect(parsed).toMatchObject({ ok: true, mealCount: 1 });
  });

  it("brings set-aside items back on import", async () => {
    const setAside = [{ kind: "recipe" as const, label: "Broken Stew", reason: "x", raw: { a: 1 } }];
    const from = memoryStore();
    await savePersistedHouseholdState(STATE, from);
    await storeSetAside(setAside, from);
    const parsed = parseBackup(await buildBackupFromStorage(from, async () => []));
    if (!parsed.ok) throw new Error(parsed.error);
    const to = memoryStore();
    expect(await importBackup(parsed, to)).toBe(true);
    expect(await readSetAside(to)).toEqual(setAside);
  });

  it("refuses files that aren't a Salt & Sage backup", () => {
    for (const text of ["nope", "{}", JSON.stringify({ app: "salt-and-sage", backupVersion: 1 })]) {
      expect(parseBackup(text).ok).toBe(false);
    }
  });
});
