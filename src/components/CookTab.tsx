import type { DinersMode } from "../contracts/recipe.v1";
import type { UkCatalogItem } from "../data/cofidUkCatalog";
import type { HouseholdRecipeRecord } from "../data/seedRecipes";
import {
  cancelKitchenTimerNotification,
  scheduleKitchenTimerNotification,
} from "../lib/native/androidBridge";
import { StepTokenText } from "./StepTokenText";

interface TimerOwner {
  recipeId: string;
  stepIndex: number;
}

function formatTimer(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

interface CookTabProps {
  recipes: readonly HouseholdRecipeRecord[];
  activeCookRecord: HouseholdRecipeRecord;
  targetPortions: number;
  activeStepIndex: number;
  cookDetailMode: "detailed" | "recap";
  miseChecked: Record<string, boolean>;
  wakeLockActive: boolean;
  timerRemaining: number | null;
  timerRunning: boolean;
  timerOwner: TimerOwner | null;
  dinersPillLabel: string;
  catalog: Readonly<Record<string, UkCatalogItem>>;
  onSelectRecipe: (recipeId: string) => void;
  onToggleDetailMode: () => void;
  onToggleWakeLock: () => void;
  onToggleMise: (key: string) => void;
  onStepChange: (nextStep: number) => void;
  onTimerUpdate: (owner: TimerOwner, remaining: number, running: boolean) => void;
  onTimerClear: () => void;
  onOpenTimerStep: () => void;
  onOpenRatingModal: (recipeId: string) => void;
}

export function CookTab({
  recipes,
  activeCookRecord,
  targetPortions,
  activeStepIndex,
  cookDetailMode,
  miseChecked,
  wakeLockActive,
  timerRemaining,
  timerRunning,
  timerOwner,
  dinersPillLabel,
  catalog,
  onSelectRecipe,
  onToggleDetailMode,
  onToggleWakeLock,
  onToggleMise,
  onStepChange,
  onTimerUpdate,
  onTimerClear,
  onOpenTimerStep,
  onOpenRatingModal,
}: CookTabProps) {
  const currentStep = activeCookRecord.contract.steps[activeStepIndex] ?? activeCookRecord.contract.steps[0];
  if (!currentStep) return null;

  const scale = targetPortions / Math.max(1, activeCookRecord.contract.defaultPortions);
  const isScaled = targetPortions !== activeCookRecord.contract.defaultPortions;

  const recipeId = activeCookRecord.contract.id;
  const isTimerOnThisStep = timerOwner?.recipeId === recipeId && timerOwner.stepIndex === activeStepIndex;
  const timerElsewhere = timerOwner && !isTimerOnThisStep && timerRemaining !== null ? timerOwner : null;
  const timerElsewhereTitle =
    timerElsewhere && timerElsewhere.recipeId !== recipeId
      ? recipes.find((r) => r.contract.id === timerElsewhere.recipeId)?.contract.title
      : undefined;
  const isRunningHere = isTimerOnThisStep && timerRunning;
  const secondsHere = isTimerOnThisStep && timerRemaining ? timerRemaining : currentStep.timerSeconds;

  return (
    <section className="space-y-3">
      {timerElsewhere && timerRemaining !== null && (
        <button
          type="button"
          onClick={onOpenTimerStep}
          className="sticky top-2 z-30 w-full px-4 py-3 rounded-xl ks-btn-primary text-sm font-bold flex items-center justify-between gap-3 shadow-lg"
        >
          <span className="truncate min-w-0">
            ⏱️ Step {timerElsewhere.stepIndex + 1}
            {timerElsewhereTitle ? ` · ${timerElsewhereTitle}` : ""}
          </span>
          <span className="font-mono shrink-0">
            {timerRemaining <= 0 ? "Done" : `${formatTimer(timerRemaining)}${timerRunning ? "" : " paused"}`}
          </span>
        </button>
      )}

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
            onClick={onToggleWakeLock}
            className={`px-3 py-1.5 rounded-xl font-semibold ${wakeLockActive ? "ks-btn-primary" : "ks-btn-outline"}`}
          >
            {wakeLockActive ? "🔆 Screen Wake Lock ON" : "🌙 Wake Lock Off"}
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
                    onClick={() => {
                      const nextRunning = !isRunningHere;
                      onTimerUpdate({ recipeId, stepIndex: activeStepIndex }, secondsHere, nextRunning);
                      if (nextRunning) {
                        void scheduleKitchenTimerNotification(secondsHere, activeCookRecord.contract.title);
                      } else {
                        void cancelKitchenTimerNotification();
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-xl ks-btn-primary font-bold"
                  >
                    {isRunningHere
                      ? "⏸ Pause"
                      : timerElsewhere && timerRunning
                        ? `▶ Replace Step ${timerElsewhere.stepIndex + 1} timer`
                        : "▶ Start Timer"}
                  </button>
                  {isTimerOnThisStep && (
                    <button
                      type="button"
                      onClick={onTimerClear}
                      className="px-3 py-1.5 rounded-xl ks-btn-outline"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            )}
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
