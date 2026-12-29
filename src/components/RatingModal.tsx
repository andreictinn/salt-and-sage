import { useState } from "react";
import type { HouseholdRecipeRecord } from "../data/seedRecipes";
import { parseEarlierCookTime, toDateTimeInput } from "../lib/cooking/leftovers";
import type { RankableTier } from "../lib/ranking/pairwiseRank";

const POST_MEAL_FEELS = [
  "Energised & Sharp",
  "Properly Filling (4h+)",
  "Light & Fresh",
  "Too Heavy / Sluggish",
] as const;

const TWEAK_CHIPS = [
  "Make 1.5x sauce",
  "Extra fresh lime",
  "Boost chilli heat",
  "Even better the next day",
] as const;

interface RatingModalProps {
  recipeTitle: string;
  tier: RankableTier;
  onTierChange: (tier: RankableTier) => void;
  partnerVerdict: NonNullable<HouseholdRecipeRecord["partnerVerdict"]>;
  onPartnerVerdictChange: (v: NonNullable<HouseholdRecipeRecord["partnerVerdict"]>) => void;
  feel: string;
  onFeelChange: (feel: string) => void;
  tweakChip: string | null;
  onTweakChipToggle: (chip: string) => void;
  onCancel: () => void;
  /** When the meal was cooked. Leftover deadlines count from this. */
  onSubmit: (cookedAt: number) => void;
}

export function RatingModal({
  recipeTitle,
  tier,
  onTierChange,
  partnerVerdict,
  onPartnerVerdictChange,
  feel,
  onFeelChange,
  tweakChip,
  onTweakChipToggle,
  onCancel,
  onSubmit,
}: RatingModalProps) {
  // Null means it has just been cooked
  const [earlier, setEarlier] = useState<string | null>(null);
  const earlierMs = earlier === null ? null : parseEarlierCookTime(earlier, Date.now());
  return (
    <dialog
      open
      className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none border-0 bg-black/60 flex items-center justify-center p-3 z-50"
      aria-labelledby="rating-modal-title"
    >
      <div className="w-full max-w-md max-h-[94dvh] overflow-y-auto ks-card p-5 space-y-4 shadow-xl">
        <div>
          <h3 id="rating-modal-title" className="ks-heading font-bold text-base">
            Log Meal, Partner Verdict &amp; 30d Cooldown
          </h3>
          <p className="text-xs ks-muted truncate mt-0.5">{recipeTitle}</p>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="font-bold ks-muted">Cooked when? (sets your leftovers dates)</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setEarlier(null)}
              className={`py-2 rounded-xl font-semibold ${earlier === null ? "ks-btn-primary" : "ks-btn-outline"}`}
            >
              Just now
            </button>
            <button
              type="button"
              onClick={() => setEarlier(toDateTimeInput(Date.now()))}
              className={`py-2 rounded-xl font-semibold ${earlier !== null ? "ks-btn-primary" : "ks-btn-outline"}`}
            >
              Earlier
            </button>
          </div>
          {earlier !== null && (
            <>
              <input
                type="datetime-local"
                value={earlier}
                max={toDateTimeInput(Date.now())}
                onChange={(e) => setEarlier(e.target.value)}
                aria-label="Date and time it was cooked"
                className="w-full px-3 py-2 rounded-xl ks-subcard"
              />
              {earlierMs === null && <p role="alert">Choose a time in the past.</p>}
            </>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold ks-muted">1. Cookbook Tier</div>
          <div className="grid grid-cols-4 gap-1.5 text-xs">
            {(["S", "A", "B", "C"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onTierChange(t)}
                className={`py-2 rounded-xl font-bold ${tier === t ? "ks-btn-primary" : "ks-btn-outline"}`}
              >
                {t}-Tier
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold ks-muted">2. Household / Partner Verdict</div>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            {(
              [
                { id: "both_loved", label: "😍 Both Loved" },
                { id: "partner_liked", label: "🌱 Partner Liked" },
                { id: "solo_only", label: "👤 Solo Prep" },
              ] as const
            ).map((pv) => (
              <button
                key={pv.id}
                type="button"
                onClick={() => onPartnerVerdictChange(pv.id)}
                className={`py-2 px-1 rounded-xl font-semibold ${partnerVerdict === pv.id ? "ks-btn-primary" : "ks-btn-outline"}`}
              >
                {pv.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold ks-muted">3. How Did It Feel?</div>
          <div className="grid grid-cols-2 gap-1.5 text-xs">
            {POST_MEAL_FEELS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => onFeelChange(f)}
                className={`py-1.5 px-2 rounded-xl font-semibold text-left ${feel === f ? "ks-btn-primary" : "ks-btn-outline"}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold ks-muted">4. Quick Next-Time Tweak</div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {TWEAK_CHIPS.map((tw) => (
              <button
                key={tw}
                type="button"
                onClick={() => onTweakChipToggle(tw)}
                className={`px-2.5 py-1 rounded-full ${tweakChip === tw ? "ks-btn-primary" : "ks-btn-outline"}`}
              >
                {tw}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl ks-btn-outline text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={earlier !== null && earlierMs === null}
            onClick={() => onSubmit(earlierMs ?? Date.now())}
            className="disabled:opacity-40 px-4 py-2 rounded-xl ks-btn-primary text-xs font-bold"
          >
            Save Log →
          </button>
        </div>
      </div>
    </dialog>
  );
}
