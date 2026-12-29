import { formatTimer, isFinished, secondsLeft } from "../lib/cooking/timers";
import type { KitchenTimers } from "../lib/cooking/useKitchenTimers";

interface TimerBarProps {
  kitchen: KitchenTimers;
  onOpenStep: (recipeId: string, stepIndex: number) => void;
}

/** Every timer, always in view on every tab. */
export function TimerBar({ kitchen, onOpenStep }: TimerBarProps) {
  if (kitchen.timers.length === 0) return null;
  return (
    <section
      aria-label="Kitchen timers"
      className="sticky top-[calc(env(safe-area-inset-top,0px)+0.5rem)] z-30 space-y-1.5"
    >
      {kitchen.timers.map((t) => {
        const done = isFinished(t, kitchen.now);
        const paused = t.endAt === null;
        const { step } = t;
        const label = <span className="truncate">⏱️ {t.label}</span>;
        return (
          <div
            key={t.id}
            className="px-3 py-2 rounded-xl ks-btn-primary text-sm font-bold flex items-center gap-2 shadow-lg"
          >
            {step ? (
              <button
                type="button"
                onClick={() => onOpenStep(step.recipeId, step.stepIndex)}
                className="flex-1 min-w-0 py-1 text-left truncate"
              >
                {label}
              </button>
            ) : (
              <span className="flex-1 min-w-0 truncate">{label}</span>
            )}
            <span className="font-mono shrink-0">
              {done ? "Done" : formatTimer(secondsLeft(t, kitchen.now))}
              {paused ? " paused" : ""}
            </span>
            {!done && (
              <button
                type="button"
                onClick={() => kitchen.togglePause(t.id)}
                aria-label={paused ? `Resume ${t.label}` : `Pause ${t.label}`}
                className="w-9 h-9 rounded-lg bg-black/15 shrink-0"
              >
                {paused ? "▶" : "⏸"}
              </button>
            )}
            <button
              type="button"
              onClick={() => kitchen.clear(t.id)}
              aria-label={`Clear ${t.label}`}
              className="w-9 h-9 rounded-lg bg-black/15 shrink-0"
            >
              ✕
            </button>
          </div>
        );
      })}
      {kitchen.alertStatus !== "ok" && (
        <p
          role="alert"
          className="px-3 py-2 rounded-xl text-xs font-semibold ks-card border border-amber-500/60"
        >
          {kitchen.alertStatus === "blocked"
            ? "⚠️ Notifications are off, so timers only alert you while this app is open. Turn them on in Android settings."
            : "⚠️ Android may deliver timer alerts late. Allow “Alarms & reminders” for this app in Android settings."}
        </p>
      )}
    </section>
  );
}
