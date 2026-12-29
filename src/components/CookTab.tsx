import { useState } from "react";
import type { DinersMode } from "../contracts/recipe.v1";
import type { UkCatalogItem } from "../data/cofidUkCatalog";
import type { HouseholdRecipeRecord } from "../data/seedRecipes";
import { MAX_TIMER_MINUTES, findStepTimer, formatTimer, secondsLeft } from "../lib/cooking/timers";
import type { KitchenTimers } from "../lib/cooking/useKitchenTimers";
import type { UkSupermarketId } from "../lib/costing/uk-supermarkets";
import type { CookLogEntry } from "../lib/storage/localDb";
import { LeftoversCard } from "./LeftoversCard";
import { RecipeNutrition } from "./NutritionPanels";
import { StepTokenText } from "./StepTokenText";

interface CookTabProps {
  recipes: readonly HouseholdRecipeRecord[];
  activeCookRecord: HouseholdRecipeRecord;
  targetPortions: number;
  activeStepIndex: number;
  cookDetailMode: "detailed" | "recap";
  miseChecked: Record<string, boolean>;
  /** The latest time this recipe was cooked, if its leftovers could still be around. */
  recentLog: CookLogEntry | undefined;
  supermarket: UkSupermarketId;
  keepScreenOn: boolean;
  kitchen: KitchenTimers;
  dinersPillLabel: string;
  catalog: Readonly<Record<string, UkCatalogItem>>;
  onSelectRecipe: (recipeId: string) => void;
  onToggleDetailMode: () => void;
  onToggleKeepScreenOn: () => void;
  onToggleMise: (key: string) => void;
  onStepChange: (nextStep: number) => void;
  onOpenRatingModal: (recipeId: string) => void;
}

export function CookTab({
  recipes,
  activeCookRecord,
  targetPortions,
  activeStepIndex,
  cookDetailMode,
  miseChecked,
  recentLog,
  supermarket,
  keepScreenOn,
  kitchen,
  dinersPillLabel,
  catalog,
  onSelectRecipe,
  onToggleDetailMode,
  onToggleKeepScreenOn,
  onToggleMise,
  onStepChange,
  onOpenRatingModal,
}: CookTabProps) {
  const leftoverPortions = recentLog?.portions ?? targetPortions;
  const [quickLabel, setQuickLabel] = useState("");
  const [quickMinutes, setQuickMinutes] = useState("");
  const currentStep = activeCookRecord.contract.steps[activeStepIndex] ?? activeCookRecord.contract.steps[0];
  if (!currentStep) return null;

  const scale = targetPortions / Math.max(1, activeCookRecord.contract.defaultPortions);
  const isScaled = targetPortions !== activeCookRecord.contract.defaultPortions;

  const recipeId = activeCookRecord.contract.id;
  const stepTimer = findStepTimer(kitchen.timers, recipeId, activeStepIndex);
  const secondsHere = stepTimer ? secondsLeft(stepTimer, kitchen.now) : currentStep.timerSeconds;
  const quickMinutesValue = Number(quickMinutes);
  const quickValid = quickMinutesValue > 0 && quickMinutesValue <= MAX_TIMER_MINUTES;

  return (
    <section className="space-y-3">
      <div className="ks-card p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <select
            value={activeCookRecord.contract.id}
            onChange={(e) => onSelectRecipe(e.target.value)}
            className="min-w-0 max-w-full truncate px-3 py-1.5 rounded-xl ks-subcard text-xs sm:text-sm font-bold"
            aria-label="Select recipe to cook"
          >
            {recipes.map((r) => (
              <option key={r.contract.id} value={r.contract.id}>
                {r.contract.heroEmoji} {r.contract.title}
              </option>
            ))}
          </select>
          <span className="text-xs px-2.5 py-1 rounded-full ks-badge font-semibold">{dinersPillLabel}</span>
        </div>

        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={onToggleDetailMode}
            className="px-3 py-1.5 rounded-xl ks-btn-outline font-semibold"
          >
            {cookDetailMode === "detailed" ? "👨‍🍳 Detailed Chef Guide" : "⚡ Quick Recap Mode"}
          </button>
          <button
            type="button"
            onClick={onToggleKeepScreenOn}
            className={`px-3 py-1.5 rounded-xl font-semibold ${keepScreenOn ? "ks-btn-primary" : "ks-btn-outline"}`}
          >
            {keepScreenOn ? "🔆 Screen stays on" : "🌙 Screen can sleep"}
          </button>
        </div>
      </div>

      {/* Part 1: Mise en Place */}
      <div className="ks-card p-4 space-y-2">
        <div className="text-xs font-bold uppercase tracking-wider">
          🔪 Part 1 · Before You Turn On the Hob (Mise en Place)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {activeCookRecord.contract.miseEnPlace.map((item, idx) => {
            const key = `${activeCookRecord.contract.id}_${idx}`;
            const done = Boolean(miseChecked[key]);
            return (
              <button
                key={key}
                type="button"
                onClick={() => onToggleMise(key)}
                className={`ks-subcard p-2.5 text-xs text-left flex items-start gap-2 ${done ? "opacity-55 line-through" : ""}`}
              >
                <span className="w-5 h-5 rounded ks-card flex items-center justify-center font-bold shrink-0">
                  {done ? "✓" : idx + 1}
                </span>
                <span>{item}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Part 2: Tablet Landscape Split-Screen */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-5 ks-card p-4 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider ks-muted">
            Scaled UK Metric Ingredients ({targetPortions} Portions
            {isScaled ? ` · scaled from ${activeCookRecord.contract.defaultPortions}` : ""})
          </div>
          <div className="space-y-1 text-xs">
            {activeCookRecord.contract.ingredients.map((ing) => (
              <div
                key={`${ing.cofidId}-${ing.role}`}
                className="flex items-center justify-between py-1 border-b border-[var(--ks-border)]"
              >
                <span>
                  {ing.role === "omnivore_split" ? "👤 " : ing.role === "vegan_split" ? "🌱 " : ""}
                  {ing.ukIngredientName}
                </span>
                <span className="font-mono font-bold">{Math.round(ing.rawWeightGrams * scale)}g</span>
              </div>
            ))}
          </div>
          <div className="ks-subcard p-3 text-xs space-y-1">
            <div className="font-bold">📦 Batch &amp; Reheat Engineering</div>
            <div>
              <strong>Keep Separate:</strong> {activeCookRecord.contract.batchKeepSeparateNote}
            </div>
            <div className="ks-muted">
              <strong>Reheat:</strong> {activeCookRecord.contract.reheatInstructions}
            </div>
          </div>
          <RecipeNutrition
            recipe={activeCookRecord.contract}
            portions={targetPortions}
            catalog={catalog}
            supermarket={supermarket}
          />
          <LeftoversCard
            key={`${recentLog?.id ?? recipeId}_${leftoverPortions}`}
            recipe={activeCookRecord.contract}
            portions={leftoverPortions}
            cookedAt={recentLog?.cookedAt ?? null}
            logId={recentLog?.id ?? null}
          />
        </div>

        <div className="md:col-span-7 ks-card p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold uppercase tracking-wider">
                🔥 Step {activeStepIndex + 1} of {activeCookRecord.contract.steps.length}
              </span>
              <span className="px-2.5 py-1 rounded-full ks-badge font-semibold">
                {currentStep.heatAndPanCue}
              </span>
            </div>

            <p className="text-base sm:text-lg leading-relaxed font-medium">
              <StepTokenText
                text={
                  cookDetailMode === "detailed" ? currentStep.detailedInstruction : currentStep.quickRecap
                }
                recipe={activeCookRecord.contract}
                catalog={catalog}
                targetPortions={targetPortions}
              />
            </p>

            {currentStep.partnerSplitNote && (
              <div className="p-3 rounded-xl ks-badge text-xs font-medium">
                🔀 <strong>Partner Split-Pan Note:</strong> {currentStep.partnerSplitNote}
              </div>
            )}

            {cookDetailMode === "detailed" && (
              <div className="p-3 rounded-xl ks-subcard text-xs">
                👀 <strong>Sensory Doneness Cue:</strong> {currentStep.sensoryDonenessCue}
              </div>
            )}

            {currentStep.timerSeconds > 0 && (
              <div className="p-3 rounded-xl ks-subcard flex items-center justify-between">
                <div className="font-mono text-lg font-bold">⏱️ {formatTimer(secondsHere)}</div>
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      stepTimer && secondsHere > 0
                        ? kitchen.togglePause(stepTimer.id)
                        : kitchen.start(
                            `Step ${activeStepIndex + 1} · ${activeCookRecord.contract.title}`,
                            currentStep.timerSeconds,
                            { recipeId, stepIndex: activeStepIndex },
                          )
                    }
                    className="px-3.5 py-1.5 rounded-xl ks-btn-primary font-bold"
                  >
                    {!stepTimer
                      ? "▶ Start Timer"
                      : secondsHere <= 0
                        ? "▶ Start again"
                        : stepTimer.endAt === null
                          ? "▶ Resume"
                          : "⏸ Pause"}
                  </button>
                  {stepTimer && (
                    <button
                      type="button"
                      onClick={() => kitchen.clear(stepTimer.id)}
                      className="px-3 py-1.5 rounded-xl ks-btn-outline"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            )}

            <form
              className="flex items-center gap-2 text-xs"
              onSubmit={(e) => {
                e.preventDefault();
                if (!quickValid) return;
                kitchen.start(quickLabel.trim() || "Extra timer", Math.round(quickMinutesValue * 60));
                setQuickLabel("");
                setQuickMinutes("");
              }}
            >
              <input
                type="text"
                value={quickLabel}
                onChange={(e) => setQuickLabel(e.target.value)}
                maxLength={40}
                placeholder="Extra timer, e.g. Rice"
                aria-label="Extra timer name"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl ks-subcard"
              />
              <input
                type="number"
                inputMode="decimal"
                min="0.5"
                max={MAX_TIMER_MINUTES}
                step="0.5"
                value={quickMinutes}
                onChange={(e) => setQuickMinutes(e.target.value)}
                placeholder="Mins"
                aria-label="Extra timer minutes"
                className="w-16 px-2 py-2 rounded-xl ks-subcard"
              />
              <button
                type="submit"
                disabled={!quickValid}
                className="px-3 py-2 rounded-xl ks-btn-outline font-bold disabled:opacity-40"
              >
                ▶ Start
              </button>
            </form>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={activeStepIndex === 0}
              onClick={() => onStepChange(Math.max(0, activeStepIndex - 1))}
              className="py-3 rounded-xl ks-btn-outline text-sm font-bold disabled:opacity-40"
            >
              ← Previous
            </button>
            {activeStepIndex < activeCookRecord.contract.steps.length - 1 ? (
              <button
                type="button"
                onClick={() => onStepChange(activeStepIndex + 1)}
                className="py-3 rounded-xl ks-btn-primary text-sm font-bold"
              >
                Next Step →
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenRatingModal(activeCookRecord.contract.id)}
                className="py-3 rounded-xl ks-btn-primary text-sm font-bold"
              >
                🎉 Finish &amp; Rate Meal
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export type { DinersMode };
