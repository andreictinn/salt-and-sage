import { useEffect, useState } from "react";
import { readLastGoodCopy, restoreLastGoodCopy } from "../lib/storage/localDb";
import { exportBackup } from "./BackupControls";

interface StorageRecoveryProps {
  title: string;
  explanation: string;
  detail: string;
}

/** Shown instead of the app when it can't run safely. Nothing here overwrites data without a tap. */
export function StorageRecovery({ title, explanation, detail }: StorageRecoveryProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [lastGoodAt, setLastGoodAt] = useState<number | null>(null);
  const [confirmRestore, setConfirmRestore] = useState(false);

  useEffect(() => {
    void readLastGoodCopy().then((copy) => setLastGoodAt(copy?.updatedAt ?? null));
  }, []);

  const restore = async () => {
    if (await restoreLastGoodCopy()) window.location.reload();
    else setMessage("⚠️ The last good copy couldn't be restored. Export your data, then try again.");
  };

  return (
    <main className="max-w-lg mx-auto p-5 pt-[calc(env(safe-area-inset-top,0px)+2rem)]">
      <div className="ks-card p-5 space-y-4 text-sm">
        <h1 className="ks-heading text-lg font-bold">{title}</h1>
        <p>{explanation}</p>
        <div className="flex flex-col gap-2 font-bold">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="py-3 rounded-xl ks-btn-primary"
          >
            Reload
          </button>
          <button
            type="button"
            onClick={() => void exportBackup().then(setMessage)}
            className="py-3 rounded-xl ks-btn-outline"
          >
            Export my data
          </button>
          {lastGoodAt !== null && (
            <button
              type="button"
              onClick={() => (confirmRestore ? void restore() : setConfirmRestore(true))}
              className="py-3 rounded-xl ks-btn-outline"
            >
              {confirmRestore ? "Tap again to restore" : "Restore the last good copy"} (
              {new Date(lastGoodAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })})
            </button>
          )}
        </div>
        {lastGoodAt !== null && (
          <p className="text-xs ks-muted">
            Anything you changed after the time shown isn't in the last good copy. The data that couldn't be
            opened is kept as well.
          </p>
        )}
        {message && <output className="block font-semibold">{message}</output>}
        <p className="text-xs ks-muted">Technical detail: {detail}</p>
      </div>
    </main>
  );
}
