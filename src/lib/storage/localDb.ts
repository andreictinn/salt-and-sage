import Dexie, { type Table } from "dexie";
import type { DinersMode } from "../../contracts/recipe.v1";
import type { HouseholdRecipeRecord } from "../../data/seedRecipes";
import type { UkSupermarketId } from "../costing/uk-supermarkets";
import {
  type QuarantinedItem,
  keepUsableLineup,
  mergeSetAside,
  splitUsableMeals,
  splitUsableRecipes,
} from "./quarantine";

export type StudioThemeId =
  | "manchester_botanical"
  | "terracotta_bistro"
  | "midnight_izakaya"
  | "street_food_pop"
  | "ms_editorial";

export type ShopItemStatus = "need" | "have_at_home" | "in_trolley";
export type CornerStyle = "sharp" | "soft" | "pill";

export interface LineupEntry {
  recipeId: string;
  portions: number;
  slot: "batch" | "oneoff";
}

export interface CookLogEntry {
  id: string;
  recipeId: string;
  cookedAt: number;
  dateLabel: string;
  portions: number;
  dinersMode: DinersMode;
  supermarket: UkSupermarketId;
  portionGbp: number;
  partnerVerdict: "both_loved" | "partner_liked" | "solo_only";
  feel: string;
}

export interface CustomShopExtra {
  id: string;
  name: string;
  aisle: string;
  priceGbp: number;
  status: ShopItemStatus;
}

export interface StudioPrefs {
  themeId: StudioThemeId;
  customAccentHex: string | null;
  cornerStyle: CornerStyle;
  kitchenName: string;
  chefAvatar: string;
  cardDensity: "rich" | "compact";
  supermarket: UkSupermarketId;
  pinnedWidgets: string[];
}

export interface PersistedHouseholdState {
  recipes: HouseholdRecipeRecord[];
  lineup: LineupEntry[];
  cookLogs: CookLogEntry[];
  shopStatus: Record<string, ShopItemStatus>;
  customShopExtras: CustomShopExtra[];
  miseChecked: Record<string, boolean>;
  studioPrefs: StudioPrefs;
}

export interface OutboxMutation {
  id: string;
  entity: "shopping_status" | "cook_log" | "recipe_upsert" | "studio_prefs";
  payloadJson: string;
  createdAt: number;
}

export interface StateEntry {
  key: string;
  valueJson: string;
  updatedAt: number;
}

/** The few storage calls saving and loading need, so tests can simulate a failing device. */
export interface KvStore {
  get(key: string): Promise<StateEntry | undefined>;
  put(row: StateEntry): Promise<unknown>;
  delete(key: string): Promise<unknown>;
}

/** "empty" (new device) and "failed" (data may still be there) must never be confused: see App hydration. */
export type LoadResult =
  | { status: "empty" }
  | { status: "failed"; reason: string }
  | {
      status: "loaded";
      state: Partial<PersistedHouseholdState>;
      rawJson: string;
      setAside: QuarantinedItem[];
    };

const STATE_SNAPSHOT_KEY = "household_state_v2";
const LAST_GOOD_COPY_KEY = "household_state_last_good";
const UNREADABLE_COPY_KEY = "household_state_unreadable";
const SET_ASIDE_KEY = "quarantined_items";

class SaltAndSageDexie extends Dexie {
  outbox!: Table<OutboxMutation, string>;
  kv!: Table<StateEntry, string>;

  constructor() {
    super("salt_and_sage_offline_v1");
    this.version(1).stores({
      outbox: "id, entity, createdAt",
    });
    this.version(2).stores({
      outbox: "id, entity, createdAt",
      kv: "key, updatedAt",
    });
  }
}

export const offlineDb = new SaltAndSageDexie();

/**
 * Merges persisted recipes with the latest seed catalog so newly shipped seed
 * recipes appear automatically while preserving user rankings, tweaks, and cook counts.
 */
export function mergeSeedRecipes(
  persisted: readonly HouseholdRecipeRecord[] | undefined,
  seed: readonly HouseholdRecipeRecord[],
): HouseholdRecipeRecord[] {
  if (!persisted || persisted.length === 0) {
    return [...seed];
  }
  const byId = new Map<string, HouseholdRecipeRecord>();
  for (const rec of persisted) {
    byId.set(rec.contract.id, rec);
  }
  const merged: HouseholdRecipeRecord[] = [...persisted];
  for (const seedRec of seed) {
    if (!byId.has(seedRec.contract.id)) {
      merged.push(seedRec);
    }
  }
  return merged;
}

const LIST_FIELDS = ["recipes", "lineup", "cookLogs", "customShopExtras"] as const;
const OBJECT_FIELDS = ["shopStatus", "miseChecked", "studioPrefs"] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks only the outer shape. Throws when the saved data can't be used as household state. */
export function parseHouseholdState(json: string): Partial<PersistedHouseholdState> {
  const parsed: unknown = JSON.parse(json);
  if (!isPlainObject(parsed)) throw new Error("Saved data is not in the expected format.");
  for (const field of LIST_FIELDS) {
    if (parsed[field] !== undefined && !Array.isArray(parsed[field])) {
      throw new Error(`Saved "${field}" is not in the expected format.`);
    }
  }
  for (const field of OBJECT_FIELDS) {
    if (parsed[field] !== undefined && !isPlainObject(parsed[field])) {
      throw new Error(`Saved "${field}" is not in the expected format.`);
    }
  }
  return parsed as Partial<PersistedHouseholdState>;
}

export async function loadPersistedHouseholdState(store: KvStore = offlineDb.kv): Promise<LoadResult> {
  try {
    const row = await store.get(STATE_SNAPSHOT_KEY);
    if (!row) return { status: "empty" };
    const parsed = parseHouseholdState(row.valueJson);
    const dayMs = 24 * 60 * 60 * 1000;
    const refMs = row.updatedAt || Date.now();

    if (Array.isArray(parsed.recipes)) {
      parsed.recipes = parsed.recipes.map((rec) => {
        if (!isPlainObject(rec)) return rec;
        const legacy = rec as HouseholdRecipeRecord & { lastCookedDaysAgo?: number | null };
        if (legacy.lastCookedAt === undefined) {
          const lastCookedAt =
            typeof legacy.lastCookedDaysAgo === "number" ? refMs - legacy.lastCookedDaysAgo * dayMs : null;
          const { lastCookedDaysAgo: _drop, ...rest } = legacy;
          return { ...rest, lastCookedAt };
        }
        return rec;
      });
    }

    if (Array.isArray(parsed.cookLogs)) {
      parsed.cookLogs = parsed.cookLogs.map((log) => {
        if (!isPlainObject(log)) return log;
        const legacy = log as CookLogEntry & { daysAgo?: number };
        if (legacy.cookedAt === undefined) {
          const cookedAt = typeof legacy.daysAgo === "number" ? refMs - legacy.daysAgo * dayMs : refMs;
          const { daysAgo: _drop, ...rest } = legacy;
          return { ...rest, cookedAt };
        }
        return log;
      });
    }

    const setAside: QuarantinedItem[] = [];
    if (parsed.recipes) {
      const split = splitUsableRecipes(parsed.recipes);
      parsed.recipes = split.usable;
      setAside.push(...split.setAside);
    }
    if (parsed.cookLogs) {
      const split = splitUsableMeals(parsed.cookLogs);
      parsed.cookLogs = split.usable;
      setAside.push(...split.setAside);
    }
    if (parsed.lineup) parsed.lineup = keepUsableLineup(parsed.lineup);

    // Must succeed before the app runs: the next save would drop these records from the main data.
    if (setAside.length > 0) await storeSetAside(setAside, store);
    return { status: "loaded", state: parsed, rawJson: row.valueJson, setAside: await readSetAside(store) };
  } catch (err) {
    return { status: "failed", reason: err instanceof Error ? err.message : "Unknown storage error" };
  }
}

export async function readSetAside(store: KvStore = offlineDb.kv): Promise<QuarantinedItem[]> {
  const row = await store.get(SET_ASIDE_KEY);
  return row ? (JSON.parse(row.valueJson) as QuarantinedItem[]) : [];
}

export async function storeSetAside(
  items: readonly QuarantinedItem[],
  store: KvStore = offlineDb.kv,
): Promise<QuarantinedItem[]> {
  const merged = mergeSetAside(await readSetAside(store), items);
  await store.put({ key: SET_ASIDE_KEY, valueJson: JSON.stringify(merged), updatedAt: Date.now() });
  return merged;
}

/** Returns false when the save failed, so the app can tell the user instead of losing work silently. */
export async function savePersistedHouseholdState(
  state: PersistedHouseholdState,
  store: KvStore = offlineDb.kv,
): Promise<boolean> {
  return putStateJson(STATE_SNAPSHOT_KEY, JSON.stringify(state), store);
}

async function putStateJson(key: string, valueJson: string, store: KvStore): Promise<boolean> {
  try {
    await store.put({ key, valueJson, updatedAt: Date.now() });
    return true;
  } catch {
    return false;
  }
}

/** Keeps the data the app last opened with, once it has proved it can run on it. */
export async function saveLastGoodCopy(rawJson: string, store: KvStore = offlineDb.kv): Promise<boolean> {
  return putStateJson(LAST_GOOD_COPY_KEY, rawJson, store);
}

export async function readLastGoodCopy(store: KvStore = offlineDb.kv): Promise<StateEntry | null> {
  try {
    const row = await store.get(LAST_GOOD_COPY_KEY);
    if (!row) return null;
    parseHouseholdState(row.valueJson);
    return row;
  } catch {
    return null;
  }
}

/** Replaces the saved data, first setting the current copy aside so nothing is destroyed. */
export async function replaceSavedState(valueJson: string, store: KvStore = offlineDb.kv): Promise<boolean> {
  try {
    parseHouseholdState(valueJson);
    const current = await store.get(STATE_SNAPSHOT_KEY).catch(() => undefined);
    if (current) await store.put({ ...current, key: UNREADABLE_COPY_KEY });
    await store.put({ key: STATE_SNAPSHOT_KEY, valueJson, updatedAt: Date.now() });
    return true;
  } catch {
    return false;
  }
}

export async function restoreLastGoodCopy(store: KvStore = offlineDb.kv): Promise<boolean> {
  const copy = await readLastGoodCopy(store);
  return copy ? replaceSavedState(copy.valueJson, store) : false;
}

export async function readRawSavedState(store: KvStore = offlineDb.kv): Promise<string | null> {
  return (await store.get(STATE_SNAPSHOT_KEY))?.valueJson ?? null;
}

export async function clearPersistedHouseholdState(): Promise<void> {
  try {
    await offlineDb.kv.delete(STATE_SNAPSHOT_KEY);
  } catch {
    // Ignore in non-IndexedDB environments
  }
}

export async function getOutboxCount(): Promise<number> {
  try {
    return await offlineDb.outbox.count();
  } catch {
    return 0;
  }
}

export async function readOfflineOutbox(): Promise<OutboxMutation[]> {
  try {
    return await offlineDb.outbox.orderBy("createdAt").toArray();
  } catch {
    return [];
  }
}

export async function enqueueOfflineMutation(
  entity: OutboxMutation["entity"],
  payload: unknown,
): Promise<number> {
  try {
    const id = `${entity}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await offlineDb.outbox.put({
      id,
      entity,
      payloadJson: JSON.stringify(payload),
      createdAt: Date.now(),
    });
    return await offlineDb.outbox.count();
  } catch {
    // Graceful fallback in restricted/headless test environments without IndexedDB
    return 0;
  }
}

/** Removes only the given entries, so changes queued while a sync was running are kept. Returns what's left. */
export async function removeFromOutbox(ids: readonly string[]): Promise<number> {
  try {
    await offlineDb.outbox.bulkDelete([...ids]);
  } catch {
    // They stay queued and are sent again next time, which is safe: every sync write is an upsert
  }
  return getOutboxCount();
}

export async function clearOfflineOutbox(): Promise<void> {
  try {
    await offlineDb.outbox.clear();
  } catch {
    // Ignore in non-IndexedDB environments
  }
}
