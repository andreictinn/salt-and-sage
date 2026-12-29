import { useState } from "react";
import type { RecipeContractV1 } from "../contracts/recipe.v1";
import { type LeftoverChoice, readLeftoverChoice, saveLeftoverChoice } from "../lib/cooking/leftoverChoices";
import {
  type FridgeMeal,
  defaultPeopleEating,
  describeFridgeDay,
  formatEatBy,
  planLeftovers,
  wasCookedToday,
} from "../lib/cooking/leftovers";

interface LeftoversCardProps {
  recipe: RecipeContractV1;
  portions: number;
  /** Null while planning, before the meal is logged as cooked. */
  cookedAt: number | null;
  /** The logged meal, so the choices below are remembered. Null while planning. */
  logId: string | null;
  showTitle?: boolean;
}

const plural = (n: number) => `${n} ${n === 1 ? "portion" : "portions"}`;

function riceNote(meal: FridgeMeal): string {
  if (meal.rice === "use_cooked") return " with the cooked rice (reheat it once only)";
  return meal.rice === "cook_fresh" ? ", with freshly cooked rice" : "";
}

/** What to eat, by when, and what to freeze. Worked out fresh each time, so older recipes get it too. */
export function LeftoversCard({ recipe, portions, cookedAt, logId, showTitle = false }: LeftoversCardProps) {
  const [{ people, eatenNow }, setChoice] = useState<LeftoverChoice>(() => {
    const usual = defaultPeopleEating(recipe);
    return (logId && readLeftoverChoice(logId)) || { people: usual, eatenNow: Math.min(portions, usual) };
  });
  const change = (next: Partial<LeftoverChoice>) => {
    const choice = { people, eatenNow, ...next };
    setChoice(choice);
    if (logId) saveLeftoverChoice(logId, choice);
  };
  const now = Date.now();
  const plan = planLeftovers({ recipe, portions, people, eatenNow, cookedAt });
  const freezeToday = cookedAt === null || wasCookedToday(cookedAt, now);

  return (
    <div className="ks-subcard p-3 text-xs space-y-2">
      <div className="font-bold">🧊 Leftovers{showTitle ? `: ${recipe.title}` : " plan"}</div>
      {cookedAt !== null && <p className="ks-muted">Cooked {formatEatBy(cookedAt)}</p>}

      {plan.fridge.length === 0 ? (
        <p>No leftovers from {plural(portions)}.</p>
      ) : (
        <ul className="space-y-1">
          {plan.fridge.map((meal) => (
            <li key={meal.day}>
              <strong>{describeFridgeDay(meal, cookedAt, now)}:</strong> {plural(meal.portions)}
              {riceNote(meal)}
              {meal.eatBy !== null && <span className="ks-muted"> · eat by {formatEatBy(meal.eatBy)}</span>}
            </li>
          ))}
          {plan.toFreeze > 0 && (
            <li>
              <strong>{freezeToday ? "Freeze today:" : "Frozen on the day?"}</strong> {plural(plan.toFreeze)}
              {plan.hasRice ? " without the rice" : ""}
              {freezeToday ? "" : ". If not, don't keep them past the last time above"}
            </li>
          )}
        </ul>
      )}

      {plan.cookInstead !== null && (
        <p className="font-semibold">
          This dish doesn't freeze well.{" "}
          {cookedAt === null
            ? plan.cookInstead > 0
              ? `Cook ${plural(plan.cookInstead)} instead, or expect a softer texture from the frozen ones.`
              : "Cook it fresh when you want it."
            : "The frozen portions are safe but will be softer. Cook fewer next time."}
        </p>
      )}
      {plan.hasRice && plan.fridge.length > 0 && (
        <p className="ks-muted">
          If the rice is mixed into the dish, eat it all within 24 hours or freeze it today.
        </p>
      )}
      {plan.fridge.length > 0 && (
        <p className="ks-muted">
          Chill within {plan.hasRice ? "1 hour (because of the rice)" : "1–2 hours"}. Reheat until steaming
          hot all the way through.
        </p>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {(
          [
            ["Eaten when cooked", [0, 1, 2], eatenNow, (n: number) => change({ eatenNow: n })],
            ["People per meal", [1, 2], people, (n: number) => change({ people: n })],
          ] as const
        ).map(([label, options, value, onChange]) => (
          <fieldset key={label} className="flex items-center gap-1">
            <legend className="float-left mr-1 ks-muted">{label}</legend>
            {options
              .filter((n) => n <= portions)
              .map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={value === n}
                  onClick={() => onChange(n)}
                  className={`w-8 h-8 rounded-lg font-bold ${value === n ? "ks-btn-primary" : "ks-btn-outline"}`}
                >
                  {n}
                </button>
              ))}
          </fieldset>
        ))}
      </div>
    </div>
  );
}
