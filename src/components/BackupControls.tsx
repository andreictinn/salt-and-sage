import { type ChangeEvent, useRef, useState } from "react";
import { saveTextFile } from "../lib/native/androidBridge";
import {
  type ParsedBackup,
  backupFileName,
  buildBackupFromStorage,
  importBackup,
  parseBackup,
} from "../lib/storage/backup";
import type { PersistedHouseholdState } from "../lib/storage/localDb";

export async function exportBackup(liveState?: PersistedHouseholdState): Promise<string> {
  try {
    const result = await saveTextFile(
      backupFileName(),
      await buildBackupFromStorage(undefined, undefined, liveState),
    );
    if (result === "saved") return "💾 Backup exported.";
    return result === "cancelled" ? "Export cancelled." : "⚠️ The backup couldn't be saved. Try again.";
  } catch {
    return "⚠️ The backup couldn't be created because saved data can't be read right now.";
  }
}

/** Export and import of everything saved on this device. */
export function BackupControls({
  householdState,
  notify,
}: { householdState: PersistedHouseholdState; notify: (message: string) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Extract<ParsedBackup, { ok: true }> | null>(null);

  const handleFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    const parsed = parseBackup(await file.text());
    if (parsed.ok) setPending(parsed);
    else notify(`⚠️ ${parsed.error}`);
  };

  const confirmImport = async () => {
    if (!pending) return;
    if (await importBackup(pending)) {
      window.location.reload();
      return;
    }
    notify("⚠️ The backup couldn't be saved on this device. Nothing was changed.");
    setPending(null);
  };

  return (
    <div className="ks-subcard p-3.5 space-y-2 text-xs">
      <div className="font-bold">🗂️ Backup file</div>
      <div className="ks-muted">
        Everything on this device: recipes, ratings, cooked meals and shopping list. Your sync token is never
        included.
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label="Backup file to import"
        onChange={(ev) => void handleFile(ev)}
      />
      {pending ? (
        <div className="space-y-2">
          <p className="font-semibold">
            Replace what's on this device with this backup ({pending.recipeCount} recipes, {pending.mealCount}{" "}
            cooked meals{pending.exportedAt ? `, from ${pending.exportedAt.slice(0, 10)}` : ""})?
          </p>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => void confirmImport()}
              className="px-3 py-1.5 rounded-xl ks-btn-primary font-bold"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={() => setPending(null)}
              className="px-3 py-1.5 rounded-xl ks-btn-outline font-semibold"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => void exportBackup(householdState).then(notify)}
            className="px-3 py-1.5 rounded-xl ks-btn-outline font-semibold"
          >
            Export my data
          </button>
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="px-3 py-1.5 rounded-xl ks-btn-outline font-semibold"
          >
            Import a backup
          </button>
        </div>
      )}
    </div>
  );
}
