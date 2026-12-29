import {
  type KvStore,
  type OutboxMutation,
  offlineDb,
  parseHouseholdState,
  readRawSavedState,
  readSetAside,
  replaceSavedState,
} from "./localDb";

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

/** Builds the backup straight from storage, so it works even when the app itself can't open the data. */
export async function buildBackupFromStorage(
  store: KvStore = offlineDb.kv,
  readOutbox: () => Promise<OutboxMutation[]> = () => offlineDb.outbox.toArray(),
): Promise<string> {
  const raw = await readRawSavedState(store);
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

export type ParsedBackup =
  | { ok: true; stateJson: string; recipeCount: number; mealCount: number; exportedAt: string }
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
      recipeCount: state.recipes?.length ?? 0,
      mealCount: state.cookLogs?.length ?? 0,
      exportedAt: typeof file.exportedAt === "string" ? file.exportedAt : "",
    };
  } catch {
    return { ok: false, error: "This file couldn't be read as a backup." };
  }
}

export async function importBackup(stateJson: string, store: KvStore = offlineDb.kv): Promise<boolean> {
  return replaceSavedState(stateJson, store);
}

export function backupFileName(now: Date = new Date()): string {
  return `salt-and-sage-backup-${now.toISOString().slice(0, 10)}.json`;
}
