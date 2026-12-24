import type { DinersMode } from "../contracts/recipe.v1";
import { UK_COFID_CATALOG } from "../data/cofidUkCatalog";
import type { HouseholdRecipeRecord } from "../data/seedRecipes";
import type { SupermarketProfile, UkSupermarketId } from "../lib/costing/uk-supermarkets";
import { getCooldownStatus } from "../lib/nutrition/cofid";
import { calculateHouseholdRecipeBreakdown } from "../lib/nutrition/splitPanMath";
import type { LineupEntry } from "../lib/storage/localDb";

export interface PitchTabProps {
  pinnedWidgets: readonly string[];
  statsPlantCount: number;
  filteredLogsCount: number;
  statsPortions: number;
  activePeriodLabel: string;
  activeStore: SupermarketProfile;
  supermarket: UkSupermarketId;
  remainingTillGbp: number;
  haveAtHomeSavedGbp: number;
  comebackGem: { title: string; daysAgo: number; verdict: string } | null;
  lineup: readonly LineupEntry[];
  recipes: readonly HouseholdRecipeRecord[];
  cardDensity: "rich" | "compact";
  dinersLabels: Record<DinersMode, { pill: string; short: string }>;
  dinersFilter: "all" | DinersMode;
  cravingFilter: string;
  cravingPromptInput: string;
  edgeBusy: "clip" | "generate" | "sync" | "pull" | null;
  onOpenShop: () => void;
  onOpenAddRecipe: (replaceSlotIndex?: number) => void;
  onShuffleSlot: (idx: number) => void;
  onRemoveFromLineup: (recipeId: string) => void;
  onChangeLineupPortions: (recipeId: string, portions: number) => void;
  onOpenCook: (recipeId: string) => void;
  onOpenRating: (recipe: HouseholdRecipeRecord) => void;
  onChangeDinersFilter: (filter: "all" | DinersMode) => void;
  onChangeCravingFilter: (vibe: string) => void;
  onChangeCravingPrompt: (value: string) => void;
  onGenerateFreshDish: () => void;
  onAddToLineup: (recipe: HouseholdRecipeRecord) => void;
}

const CRAVING_VIBES = [
  "All",
  "Fakeaway Night",
  "Big Cosy Bowl",
  "High-Protein Blitz",
  "Under £1.75/Portion",
  "≤25m Fast",
] as const;

export function PitchTab({
  pinnedWidgets,
  statsPlantCount,
  filteredLogsCount,
  statsPortions,
  activePeriodLabel,
  activeStore,
  supermarket,
  remainingTillGbp,
  haveAtHomeSavedGbp,
  comebackGem,
  lineup,
  recipes,
  cardDensity,
  dinersLabels,
  dinersFilter,
  cravingFilter,
  cravingPromptInput,
  edgeBusy,
  onOpenShop,
  onOpenAddRecipe,
  onShuffleSlot,
  onRemoveFromLineup,
  onChangeLineupPortions,
  onOpenCook,
  onOpenRating,
  onChangeDinersFilter,
  onChangeCravingFilter,
  onChangeCravingPrompt,
  onGenerateFreshDish,
  onAddToLineup,
}: PitchTabProps) {
  return (
    <section className="space-y-4">
      {pinnedWidgets.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {pinnedWidgets.includes("streak_plants") && (
            <div className="ks-card p-3.5 space-y-1">
              <div className="text-xs font-bold">🌱 30-Plants &amp; Streak</div>
              <div className="text-xl font-bold">
                {statsPlantCount} <span className="text-xs font-normal ks-muted">/ 30 unique plants</span>
              </div>
              <div className="text-xs ks-muted">
                🍳 {filteredLogsCount} cook{filteredLogsCount === 1 ? "" : "s"} · {statsPortions} portions (
                {activePeriodLabel})
              </div>
            </div>
          )}
          {pinnedWidgets.includes("budget_pulse") && (
            <div className="ks-card p-3.5 space-y-1">
              <div className="text-xs font-bold">💷 {activeStore.label} Till Estimate</div>
              <div className="text-xl font-bold font-mono">£{remainingTillGbp.toFixed(2)}</div>
              <div className="text-xs ks-muted">🏠 Saved £{haveAtHomeSavedGbp.toFixed(2)} from cupboard</div>
            </div>
          )}
          {pinnedWidgets.includes("comeback_gem") && (
            <div className="ks-card p-3.5 space-y-1">
              <div className="text-xs font-bold">🔁 &gt;30d Household S-Tier</div>
              {comebackGem ? (
                <>
                  <div className="text-sm font-bold truncate">{comebackGem.title}</div>
                  <div className="text-xs ks-muted">
                    {comebackGem.verdict} · {comebackGem.daysAgo}d since last cook
                  </div>
                </>
              ) : (
                <>
                  <div className="text-sm font-bold">All S-Tier dishes fresh!</div>
                  <div className="text-xs ks-muted">Cook &amp; rate more meals to build history</div>
                </>
              )}
            </div>
          )}
          {pinnedWidgets.includes("garmin_preview") && (
            <div className="ks-card p-3.5 space-y-1">
              <div className="text-xs font-bold">⌚ Fenix 8 + Mood (Phase 3 Ready)</div>
              <div className="text-xs font-semibold">Trail Run (-780 kcal) · Body Battery 64</div>
              <div className="text-xs ks-muted">Suggesting high-protein Split-Pan recovery bowls</div>
            </div>
          )}
        </div>
      )}

      {/* Active Weekly Lineup */}
      <div className="ks-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="ks-heading text-base sm:text-lg font-bold">
              This Week&apos;s Household Lineup ({lineup.length} Meals)
            </h2>
            <p className="text-xs ks-muted">
              Dual macros calculated per diner · Costs anchored to {activeStore.label}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAddRecipe()}
              className="px-3.5 py-1.5 rounded-xl ks-btn-outline text-xs font-bold"
            >
              ➕ Add Recipe
            </button>
            <button
              type="button"
              onClick={onOpenShop}
              className="px-3.5 py-1.5 rounded-xl ks-btn-primary text-xs font-semibold"
            >
              Open Two-Stage Shop →
            </button>
          </div>
        </div>

        {lineup.length === 0 ? (
          <div className="ks-subcard p-5 text-center space-y-2">
            <div className="text-sm font-bold">Your weekly lineup is empty</div>
            <p className="text-xs ks-muted">
              Pick from the discovery menu below, or add a brand-new recipe via AI, URL, or offline builder.
            </p>
            <button
              type="button"
              onClick={() => onOpenAddRecipe()}
              className="px-4 py-2 rounded-xl ks-btn-primary text-xs font-bold"
            >
              ➕ Add New Recipe to Week
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {lineup.map((entry, idx) => {
              const rec = recipes.find((r) => r.contract.id === entry.recipeId);
              if (!rec) return null;
              const calc = calculateHouseholdRecipeBreakdown(
                rec.contract,
                UK_COFID_CATALOG,
                entry.portions,
                supermarket,
              );
              return (
                <div
                  key={entry.recipeId}
                  className="ks-subcard overflow-hidden flex flex-col justify-between"
                >
                  {cardDensity === "rich" && (
                    <div
                      className="px-3.5 py-2.5 text-white flex items-center justify-between text-xs gap-1"
                      style={{ background: rec.bannerGradient }}
                    >
                      <span className="font-bold truncate">
                        {rec.contract.heroEmoji} {dinersLabels[rec.contract.dinersMode].short}
                      </span>
                      <div className="flex gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onShuffleSlot(idx)}
                          className="px-2 py-0.5 rounded bg-white/20 font-semibold"
                          title="Spin another recipe from your library"
                        >
                          🎲 Spin
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAddRecipe(idx)}
                          className="px-2 py-0.5 rounded bg-white/20 font-semibold"
                          title="Replace this slot with a new AI, clipped, or custom recipe"
                        >
                          🔄 Replace
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFromLineup(entry.recipeId)}
                          className="px-1.5 py-0.5 rounded bg-black/25"
                          aria-label={`Remove ${rec.contract.title} from lineup`}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="ks-heading font-bold text-sm leading-snug">{rec.contract.title}</div>
                        <div className="text-xs ks-muted mt-0.5">
                          {rec.contract.cuisine} · {rec.contract.prepTimeMins}m · ~£
                          {calc.proRataPortionCostGbp.toFixed(2)}/portion
                        </div>
                      </div>
                      {cardDensity === "compact" && (
                        <div className="flex gap-1 shrink-0 text-xs">
                          <button
                            type="button"
                            onClick={() => onOpenAddRecipe(idx)}
                            className="px-2 py-0.5 rounded ks-btn-outline font-semibold"
                          >
                            🔄
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveFromLineup(entry.recipeId)}
                            className="px-1.5 py-0.5 rounded ks-btn-outline"
                            aria-label={`Remove ${rec.contract.title}`}
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div className="ks-card p-2 flex justify-between">
                        <span className="ks-muted">
                          {rec.contract.dinersMode === "partner_vegan"
                            ? "🌱 Vegan Portion:"
                            : "👤 Andrei Portion:"}
                        </span>
                        <span className="font-mono font-bold">
                          {calc.primaryPerPortion.kcal} kcal · {calc.primaryPerPortion.proteinGrams}g P ·{" "}
                          {calc.primaryPerPortion.fibreGrams}g Fib
                        </span>
                      </div>
                      {calc.partnerVeganPerPortion && (
                        <div className="ks-card p-2 flex justify-between">
                          <span className="ks-muted">🌱 Partner Portion:</span>
                          <span className="font-mono font-bold">
                            {calc.partnerVeganPerPortion.kcal} kcal ·{" "}
                            {calc.partnerVeganPerPortion.proteinGrams}g P ·{" "}
                            {calc.partnerVeganPerPortion.fibreGrams}g Fib
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <div className="flex gap-1">
                          {[2, 4, 6].map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => onChangeLineupPortions(entry.recipeId, p)}
                              className={`px-2 py-0.5 rounded text-xs font-semibold ${entry.portions === p ? "ks-btn-primary" : "ks-btn-outline"}`}
                            >
                              {p}p
                            </button>
                          ))}
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenCook(rec.contract.id)}
                            className="px-2.5 py-1 rounded-lg ks-btn-outline font-semibold"
                          >
                            Cook
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenRating(rec)}
                            className="px-2.5 py-1 rounded-lg ks-btn-primary font-semibold"
                          >
                            ✓ Cooked
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Proactive Discovery & Who's Eating Filter */}
      <div className="ks-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="ks-heading text-base font-bold">
              Proactive Discovery Menu (30-Day Cooldown Guardrail Active)
            </h3>
            <p className="text-xs ks-muted">Filter by Who&apos;s Eating or Craving Vibe:</p>
          </div>
          <div className="flex flex-wrap gap-1 text-xs">
            {(["all", "both_of_us", "partner_vegan", "just_me"] as const).map((dm) => (
              <button
                key={dm}
                type="button"
                onClick={() => onChangeDinersFilter(dm)}
                className={`px-2.5 py-1 rounded-full font-semibold ${dinersFilter === dm ? "ks-btn-primary" : "ks-btn-outline"}`}
              >
                {dm === "all" ? "✨ All Diners" : dinersLabels[dm].pill}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto whitespace-nowrap pb-1 text-xs">
          {CRAVING_VIBES.map((vibe) => (
            <button
              key={vibe}
              type="button"
              onClick={() => onChangeCravingFilter(vibe)}
              className={`px-3 py-1 rounded-full font-semibold ${cravingFilter === vibe ? "ks-btn-primary" : "ks-btn-outline"}`}
            >
              {vibe}
            </button>
          ))}
        </div>

        <div className="ks-subcard p-3 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={cravingPromptInput}
            onChange={(e) => onChangeCravingPrompt(e.target.value)}
            placeholder="Quick craving (e.g. smoky aubergine pasta, 25m high-protein)"
            className="flex-1 min-w-48 px-3 py-1.5 rounded-xl ks-card"
            aria-label="Craving prompt for AI dish generation"
          />
          <button
            type="button"
            disabled={edgeBusy === "generate"}
            onClick={onGenerateFreshDish}
            className="px-3.5 py-1.5 rounded-xl ks-btn-primary font-bold disabled:opacity-50"
          >
            {edgeBusy === "generate" ? "Generating…" : "✨ Generate Fresh Dish"}
          </button>
          <button
            type="button"
            onClick={() => onOpenAddRecipe()}
            className="px-3 py-1.5 rounded-xl ks-btn-outline font-semibold"
          >
            URL / Text / Manual…
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {recipes
            .filter((r) => dinersFilter === "all" || r.contract.dinersMode === dinersFilter)
            .filter((r) => cravingFilter === "All" || r.contract.cravingTags.includes(cravingFilter))
            .map((rec) => {
              const cooldown = getCooldownStatus(rec.lastCookedAt);
              const inCooldown = cooldown.locked;
              const inLineup = lineup.some((l) => l.recipeId === rec.contract.id);
              const calc = calculateHouseholdRecipeBreakdown(
                rec.contract,
                UK_COFID_CATALOG,
                rec.contract.defaultPortions,
                supermarket,
              );
              return (
                <div
                  key={rec.contract.id}
                  className={`ks-subcard p-3.5 space-y-2 ${inCooldown ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="px-2 py-0.5 rounded-full ks-badge font-semibold">
                      {dinersLabels[rec.contract.dinersMode].pill}
                    </span>
                    {inCooldown ? (
                      <span className="font-semibold">🔒 {cooldown.daysRemaining}d Cooldown</span>
                    ) : (
                      <span className="font-mono">
                        ~£{calc.proRataPortionCostGbp.toFixed(2)}/p ({activeStore.label})
                      </span>
                    )}
                  </div>
                  <div className="ks-heading font-bold text-sm sm:text-base">
                    {rec.contract.heroEmoji} {rec.contract.title}
                  </div>
                  <div className="text-xs ks-muted">
                    {rec.contract.cuisine} · {rec.contract.prepTimeMins}m · {calc.primaryPerPortion.kcal} kcal
                    / {calc.primaryPerPortion.proteinGrams}g P
                    {calc.partnerVeganPerPortion
                      ? ` (Partner Vegan: ${calc.partnerVeganPerPortion.proteinGrams}g P)`
                      : ""}
                  </div>
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenCook(rec.contract.id)}
                      className="underline font-semibold"
                    >
                      View Mise en Place &amp; Steps →
                    </button>
                    {inCooldown ? (
                      <span className="ks-muted italic">Cooked {cooldown.daysAgo}d ago</span>
                    ) : inLineup ? (
                      <span className="font-bold">✓ In Lineup</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddToLineup(rec)}
                        className="px-3 py-1 rounded-xl ks-btn-primary font-semibold"
                      >
                        + Add to Week
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </section>
  );
}
