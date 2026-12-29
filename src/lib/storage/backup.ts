import {
  type KvStore,
  type OutboxMutation,
  type PersistedHouseholdState,
  offlineDb,
  parseHouseholdState,
  readRawSavedState,
  readSetAside,
  replaceSavedState,
  storeSetAside,
} from "./localDb";
import type { QuarantinedItem } from "./quarantine";

const BACKUP_APP_ID = "salt-and-sage";
const BACKUP_VERSION = 1;

/** Only these fields are exported. Connection settings (server address, sync token) live elsewhere on purpose. */
const STATE_FIELDS = [
  "recipes",
  "lineup",
  "cookLogs",
  "shopStatus",
  "customShopExtras",
  "miseChecked",
  "studioPrefs",
] as const;

const PREF_FIELDS = [
  "themeId",
  "customAccentHex",
  "cornerStyle",
  "kitchenName",
  "chefAvatar",
  "cardDensity",
  "supermarket",
  "pinnedWidgets",
] as const;

function pick(source: object, fields: readonly string[]): Record<string, unknown> {
  const values = source as Record<string, unknown>;
  return Object.fromEntries(fields.filter((f) => values[f] !== undefined).map((f) => [f, values[f]]));
}

/**
 * Pass the running app's own state when there is one: if saving is failing, storage is missing the newest
 * changes. Without it the backup is read from storage, which works even when the app can't open the data.
 */
export async function buildBackupFromStorage(
  store: KvStore = offlineDb.kv,
  readOutbox: () => Promise<OutboxMutation[]> = () => offlineDb.outbox.toArray(),
  liveState?: PersistedHouseholdState,
): Promise<string> {
  const raw = liveState ? JSON.stringify(liveState) : await readRawSavedState(store);
  const backup: Record<string, unknown> = {
    app: BACKUP_APP_ID,
    backupVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    unsyncedChanges: await readOutbox().catch(() => []),
    setAside: await readSetAside(store).catch(() => []),
  };
  if (raw !== null) {
    try {
      const state = pick(parseHouseholdState(raw), STATE_FIELDS);
      if (state.studioPrefs) state.studioPrefs = pick(state.studioPrefs as object, PREF_FIELDS);
      backup.state = state;
    } catch {
      backup.unreadableState = raw;
    }
  }
  return JSON.stringify(backup, null, 2);
}

function isQuarantinedItem(value: unknown): value is QuarantinedItem {
  const item = value as QuarantinedItem | null;
  return typeof item?.label === "string" && typeof item.reason === "string" && item.raw !== undefined;
}

export type ParsedBackup =
  | {
      ok: true;
      stateJson: string;
      setAside: QuarantinedItem[];
      recipeCount: number;
      mealCount: number;
      exportedAt: string;
    }
  | { ok: false; error: string };

export function parseBackup(text: string): ParsedBackup {
  try {
    const file = JSON.parse(text) as Record<string, unknown> | null;
    if (file?.app !== BACKUP_APP_ID) return { ok: false, error: "This isn't a Salt & Sage backup file." };
    if (file.backupVersion !== BACKUP_VERSION) {
      return { ok: false, error: "This backup was made by a different version of the app." };
    }
    if (!file.state) return { ok: false, error: "This backup has no readable household data in it." };
    const stateJson = JSON.stringify(file.state);
    const state = parseHouseholdState(stateJson);
    return {
      ok: true,
      stateJson,
      setAside: Array.isArray(file.setAside) ? file.setAside.filter(isQuarantinedItem) : [],
      recipeCount: state.recipes?.length ?? 0,
      mealCount: state.cookLogs?.length ?? 0,
      exportedAt: typeof file.exportedAt === "string" ? file.exportedAt : "",
    };
  } catch {
    return { ok: false, error: "This file couldn't be read as a backup." };
  }
}

export async function importBackup(
  backup: { stateJson: string; setAside: readonly QuarantinedItem[] },
  store: KvStore = offlineDb.kv,
): Promise<boolean> {
  try {
    if (backup.setAside.length > 0) await storeSetAside(backup.setAside, store);
  } catch {
    return false;
  }
  return replaceSavedState(backup.stateJson, store);
}

export function backupFileName(now: Date = new Date()): string {
  return `salt-and-sage-backup-${now.toISOString().slice(0, 10)}.json`;
}
