import Dexie, { type Table } from "dexie";
import type { DinersMode } from "../../contracts/recipe.v1";
import type { HouseholdRecipeRecord } from "../../data/seedRecipes";
import type { UkSupermarketId } from "../costing/uk-supermarkets";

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
  daysAgo: number;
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

interface StateEntry {
  key: string;
  valueJson: string;
  updatedAt: number;
}

const STATE_SNAPSHOT_KEY = "household_state_v2";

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

export async function loadPersistedHouseholdState(): Promise<Partial<PersistedHouseholdState> | null> {
  try {
    const row = await offlineDb.kv.get(STATE_SNAPSHOT_KEY);
    if (!row) return null;
    return JSON.parse(row.valueJson) as Partial<PersistedHouseholdState>;
  } catch {
    return null;
  }
}

export async function savePersistedHouseholdState(state: PersistedHouseholdState): Promise<void> {
  try {
    await offlineDb.kv.put({
      key: STATE_SNAPSHOT_KEY,
      valueJson: JSON.stringify(state),
      updatedAt: Date.now(),
    });
  } catch {
    // Graceful fallback in restricted/headless environments without IndexedDB
  }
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

export async function clearOfflineOutbox(): Promise<void> {
  try {
    await offlineDb.outbox.clear();
  } catch {
    // Ignore in non-IndexedDB environments
  }
}
