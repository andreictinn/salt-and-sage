import type { HouseholdRecipeRecord } from "../data/seedRecipes";
import { getCooldownStatus } from "../lib/nutrition/cofid";
import { type RankableTier, sortRankedRecipes } from "../lib/ranking/pairwiseRank";

export interface CookbookTabProps {
  recipes: readonly HouseholdRecipeRecord[];
  onStartPairwiseDuel: (recipeId: string, tier: RankableTier) => void;
  onOpenAddRecipe: () => void;
}

export function CookbookTab({ recipes, onStartPairwiseDuel, onOpenAddRecipe }: CookbookTabProps) {
  return (
    <section className="ks-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="ks-heading text-base sm:text-lg font-bold">Beli-Style Ranked Household Cookbook</h2>
          <p className="text-xs ks-muted">
            Tracks both household S-Tier hits (😍 Both Loved) and solo work-prep staples — tap{" "}
            <strong>⚔️ Re-Rank</strong> to run a quick pairwise duel.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddRecipe}
          className="px-3.5 py-1.5 rounded-xl ks-btn-primary text-xs font-bold"
        >
          ➕ Add Recipe
        </button>
      </div>
      <div className="space-y-2">
        {sortRankedRecipes(recipes).length === 0 && (
          <div className="ks-subcard p-4 text-xs ks-muted text-center">
            Nothing ranked yet. Cook a meal, then tap <strong>✓ Cooked</strong> to rate it.
          </div>
        )}
        {sortRankedRecipes(recipes).map((r, i) => (
          <div
            key={r.contract.id}
            className="ks-subcard p-3.5 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="font-bold text-sm">
                #{i + 1} ({r.tier}-Tier) · {r.contract.heroEmoji} {r.contract.title}
              </div>
              <div className="text-xs ks-muted">
                {r.partnerVerdict === "both_loved"
                  ? "😍 Household Favourite (Both Loved)"
                  : r.partnerVerdict === "partner_liked"
                    ? "🌱 Partner Approved"
                    : "👤 Andrei Solo Prep"}{" "}
                · Cooked {r.timesCooked}×{r.tweaks.length > 0 ? ` · Notes: ${r.tweaks.join(", ")}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {r.tier && r.tier !== "BLACKLIST" && (
                <button
                  type="button"
                  onClick={() => onStartPairwiseDuel(r.contract.id, r.tier as RankableTier)}
                  className="text-xs px-2.5 py-1 rounded-lg ks-btn-outline font-semibold"
                >
                  ⚔️ Re-Rank
                </button>
              )}
              <span className="text-xs px-2.5 py-1 rounded-lg ks-card font-semibold">
                {getCooldownStatus(r.lastCookedAt).locked
                  ? `🔒 ${getCooldownStatus(r.lastCookedAt).daysRemaining}d cooldown`
                  : "✅ Eligible Repeat"}
              </span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
