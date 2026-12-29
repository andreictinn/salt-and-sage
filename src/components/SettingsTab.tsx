import { useState } from "react";
import type { EdgeLlmProvider } from "../lib/api/edgeClient";
import type { PersistedHouseholdState } from "../lib/storage/localDb";
import type { QuarantinedItem } from "../lib/storage/quarantine";
import { BackupControls } from "./BackupControls";

interface SettingsTabProps {
  hydrated: boolean;
  edgeArmed: boolean;
  activeLlmProvider: EdgeLlmProvider;
  edgeBaseUrl: string;
  syncTokenInput: string;
  outboxCount: number;
  edgeBusy: "clip" | "generate" | "sync" | "pull" | null;
  edgeSyncFeedback: { tone: "ok" | "err" | "info"; text: string } | null;
  onChangeProvider: (provider: EdgeLlmProvider) => void;
  onChangeEdgeBaseUrl: (url: string) => void;
  onChangeSyncToken: (token: string) => void;
  onSyncNow: () => void;
  onPullFromEdge: () => void;
  onResetLocalData: () => void;
  householdState: PersistedHouseholdState;
  setAsideItems: readonly QuarantinedItem[];
  notify: (message: string) => void;
}

export function SettingsTab({
  hydrated,
  edgeArmed,
  activeLlmProvider,
  edgeBaseUrl,
  syncTokenInput,
  outboxCount,
  edgeBusy,
  edgeSyncFeedback,
  onChangeProvider,
  onChangeEdgeBaseUrl,
  onChangeSyncToken,
  onSyncNow,
  onPullFromEdge,
  onResetLocalData,
  householdState,
  setAsideItems,
  notify,
}: SettingsTabProps) {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="ks-card p-4 space-y-3">
        <h2 className="ks-heading text-base font-bold">
          Household Dietary Invariants (`config/household_profile.md`)
        </h2>
        <ul className="text-xs space-y-2 ks-subcard p-3.5">
          <li>
            🚫 <strong>Permanent Protein Ban:</strong> Zero whole fish, seafood, prawns, salmon, cod, tuna, or
            shellfish across all modes.
          </li>
          <li>
            👤 <strong>Just Me (Andrei):</strong> Fermented sauces/pastes (Thai red curry paste with shrimp
            paste, fish sauce, oyster sauce, Worcestershire) ARE allowed.
          </li>
          <li>
            👩‍❤️‍👨 <strong>Both of Us / Partner Vegan:</strong> Shared bases are strictly 100% vegan with
            explicit <code>partnerSplitNote</code> protein/topping divergence.
          </li>
        </ul>

        <div className="ks-subcard p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <div className="font-bold">💾 Local On-Device Dexie Storage</div>
            <div className="ks-muted">
              {hydrated
                ? "Active — lineup, shop statuses, extras, logs & theme persist across reloads."
                : "Hydrating local IndexedDB…"}
            </div>
          </div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="px-3 py-1.5 rounded-xl ks-btn-outline font-semibold"
            >
              ♻️ Reset Local Data
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetLocalData();
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1.5 rounded-xl ks-btn-outline font-semibold"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <BackupControls householdState={householdState} notify={notify} />

        {setAsideItems.length > 0 && (
          <div className="p-3.5 rounded-xl text-xs space-y-1 bg-amber-500/15 border border-amber-500/50">
            <div className="font-bold">⚠️ Set aside because they're damaged ({setAsideItems.length})</div>
            <p>These aren't shown in the app, but they are kept and included in your backup file.</p>
            <ul className="list-disc pl-4">
              {setAsideItems.map((q) => (
                <li key={JSON.stringify(q.raw)}>
                  <strong>{q.label}</strong> ({q.reason})
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="ks-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="ks-heading text-base font-bold">£0 Edge Sync &amp; Pluggable LLM Adapter</h2>
          <span className="text-xs px-2.5 py-0.5 rounded-full ks-badge font-semibold">
            {edgeArmed ? "🟢 Edge Armed" : "🛡️ Sandbox Mode"}
          </span>
        </div>
        <div className="flex gap-1.5 text-xs">
          {(["gemini", "claude", "openai"] as const).map((prov) => (
            <button
              key={prov}
              type="button"
              onClick={() => onChangeProvider(prov)}
              className={`px-3 py-1.5 rounded-xl font-bold uppercase ${activeLlmProvider === prov ? "ks-btn-primary" : "ks-btn-outline"}`}
            >
              {prov}
            </button>
          ))}
        </div>
        <div className="space-y-1">
          <label htmlFor="edge-base-url" className="text-xs font-semibold block">
            Cloudflare Pages Edge URL (required for standalone Android APK)
          </label>
          <input
            id="edge-base-url"
            type="url"
            value={edgeBaseUrl}
            onChange={(e) => onChangeEdgeBaseUrl(e.target.value)}
            placeholder="https://salt-and-sage.pages.dev"
            className="w-full px-3 py-2 rounded-xl text-xs ks-subcard font-mono"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="sync-token" className="text-xs font-semibold block">
            Household Sync Token (leaves unauthenticated visitors in safe local Sandbox Mode)
          </label>
          <input
            id="sync-token"
            type="password"
            value={syncTokenInput}
            onChange={(e) => onChangeSyncToken(e.target.value)}
            placeholder="Optional X-Household-Token for live Cloudflare/Turso sync"
            className="w-full px-3 py-2 rounded-xl text-xs ks-subcard"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <span className="ks-muted">
            Outbox queued: <strong>{outboxCount}</strong>
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={edgeBusy !== null}
              onClick={onPullFromEdge}
              className="px-3 py-1.5 rounded-xl ks-btn-outline font-bold disabled:opacity-50"
            >
              {edgeBusy === "pull" ? "Pulling…" : "⬇️ Pull from Turso"}
            </button>
            <button
              type="button"
              disabled={edgeBusy !== null}
              onClick={onSyncNow}
              className="px-3.5 py-1.5 rounded-xl ks-btn-primary font-bold disabled:opacity-50"
            >
              {edgeBusy === "sync" ? "Syncing…" : "🔄 Push & Sync Outbox"}
            </button>
          </div>
        </div>
        {edgeSyncFeedback && (
          <div
            className={`p-2.5 rounded-xl text-xs font-semibold ${
              edgeSyncFeedback.tone === "err" ? "bg-amber-500/15 border border-amber-500/50" : "ks-subcard"
            }`}
          >
            {edgeSyncFeedback.text}
          </div>
        )}
      </div>
    </section>
  );
}
