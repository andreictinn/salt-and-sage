import type { HouseholdRecipeRecord } from "../data/seedRecipes";
import { UK_SUPERMARKETS } from "../lib/costing/uk-supermarkets";
import { type StatsHorizon, getCookedLabel } from "../lib/stats/periodWindow";
import type { CookLogEntry } from "../lib/storage/localDb";

export interface StatsSummaryView {
  portions: number;
  spendGbp: number;
  avgPortionGbp: number;
  savedVsTakeawayGbp: number;
  avgKcal: number;
  avgProtein: number;
  avgFibre: number;
  avgSalt: number;
  plantCount: number;
  plantList: string[];
}

export interface StatsTabProps {
  statsHorizon: StatsHorizon;
  statsPeriodOffset: number;
  activePeriodLabel: string;
  statsSummary: StatsSummaryView;
  filteredLogs: readonly CookLogEntry[];
  recipes: readonly HouseholdRecipeRecord[];
  onChangeHorizon: (horizon: StatsHorizon) => void;
  onStepOlder: () => void;
  onStepNewer: () => void;
}

export function StatsTab({
  statsHorizon,
  statsPeriodOffset,
  activePeriodLabel,
  statsSummary,
  filteredLogs,
  recipes,
  onChangeHorizon,
  onStepOlder,
  onStepNewer,
}: StatsTabProps) {
  return (
    <section className="space-y-4">
      <div className="ks-card p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              { id: "day", label: "📅 Day" },
              { id: "week", label: "📆 Week" },
              { id: "month", label: "🗓️ Month" },
              { id: "totals", label: "🏆 All-Time Totals" },
            ] as const
          ).map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => onChangeHorizon(h.id)}
              className={`px-3 py-1.5 rounded-xl font-bold ${statsHorizon === h.id ? "ks-btn-primary" : "ks-btn-outline"}`}
            >
              {h.label}
            </button>
          ))}
        </div>

        {/* ◀ Older / Newer ▶ Period Stepper */}
        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            disabled={statsHorizon === "totals"}
            onClick={onStepOlder}
            className="px-2.5 py-1.5 rounded-xl ks-btn-outline font-bold disabled:opacity-40"
          >
            ◀ Older
          </button>
          <span className="px-3 py-1.5 rounded-xl ks-subcard font-semibold min-w-36 text-center">
            {activePeriodLabel}
          </span>
          <button
            type="button"
            disabled={statsHorizon === "totals" || statsPeriodOffset === 0}
            onClick={onStepNewer}
            className="px-2.5 py-1.5 rounded-xl ks-btn-outline font-bold disabled:opacity-40"
          >
            Newer ▶
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="ks-card p-3.5">
          <div className="text-xs ks-muted">Portions Prepped</div>
          <div className="text-2xl font-bold mt-1">{statsSummary.portions}</div>
        </div>
        <div className="ks-card p-3.5">
          <div className="text-xs ks-muted">Est. Grocery Spend</div>
          <div className="text-2xl font-bold font-mono mt-1">£{statsSummary.spendGbp.toFixed(2)}</div>
          <div className="text-xs ks-muted">Avg £{statsSummary.avgPortionGbp.toFixed(2)}/portion</div>
        </div>
        <div className="ks-card p-3.5">
          <div className="text-xs ks-muted">Saved vs Takeaway</div>
          <div className="text-2xl font-bold font-mono text-emerald-700 mt-1">
            £{statsSummary.savedVsTakeawayGbp.toFixed(2)}
          </div>
        </div>
        <div className="ks-card p-3.5">
          <div className="text-xs ks-muted">Avg Protein &amp; Salt</div>
          <div className="text-2xl font-bold mt-1">
            {statsSummary.avgProtein}g{" "}
            <span className="text-xs font-normal ks-muted">/ {statsSummary.avgSalt}g salt</span>
          </div>
        </div>
        <div className="ks-card p-3.5">
          <div className="text-xs ks-muted">Unique Plants</div>
          <div className="text-2xl font-bold mt-1">{statsSummary.plantCount} / 30</div>
        </div>
      </div>

      {/* Period Cook Log Breakdown */}
      <div className="ks-card p-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold uppercase tracking-wider">
            Cooked Meals in {activePeriodLabel} ({filteredLogs.length})
          </span>
          <span className="ks-muted">Deterministic UK CoFID Macros + ASDA/Store Spend</span>
        </div>
        {filteredLogs.length === 0 ? (
          <div className="ks-subcard p-4 text-xs ks-muted text-center">
            No cooked meals logged in <strong>{activePeriodLabel}</strong>. Step ◀ Older or Newer ▶ to inspect
            other periods.
          </div>
        ) : (
          <div className="space-y-1.5">
            {filteredLogs.map((log) => {
              const rec = recipes.find((r) => r.contract.id === log.recipeId);
              return (
                <div
                  key={log.id}
                  className="ks-subcard p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold">
                      {rec?.contract.heroEmoji ?? "🍲"} {rec?.contract.title ?? log.recipeId}
                    </div>
                    <div className="ks-muted">
                      {getCookedLabel(log.cookedAt)} · {log.portions} portions ·{" "}
                      {UK_SUPERMARKETS[log.supermarket].label} · {log.feel}
                    </div>
                  </div>
                  <span className="font-mono font-bold px-2.5 py-1 rounded-lg ks-card">
                    £{(log.portionGbp * log.portions).toFixed(2)} (£{log.portionGbp.toFixed(2)}/p)
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
