/** A kitchen timer. It stores when it ends, not a countdown, so it stays right while the app is closed. */
export interface KitchenTimer {
  /** Also the Android notification ID, so every timer has its own alert. */
  id: number;
  label: string;
  /** The recipe step it was started from, or null for a timer the cook added by hand. */
  step: { recipeId: string; stepIndex: number } | null;
  /** Null while paused. */
  endAt: number | null;
  /** Seconds left when it was paused. Only meaningful while endAt is null. */
  pausedSeconds: number;
}

const FIRST_ID = 4201;
const LAST_ID = 4299;
const FINISHED_KEEP_MS = 12 * 60 * 60 * 1000;
export const MAX_TIMER_MINUTES = 12 * 60;

export function secondsLeft(timer: KitchenTimer, nowMs: number): number {
  if (timer.endAt === null) return timer.pausedSeconds;
  return Math.max(0, Math.ceil((timer.endAt - nowMs) / 1000));
}

export function isFinished(timer: KitchenTimer, nowMs: number): boolean {
  return timer.endAt !== null && timer.endAt <= nowMs;
}

export function addTimer(
  timers: readonly KitchenTimer[],
  input: { label: string; seconds: number; step: KitchenTimer["step"] },
  nowMs: number,
): { timers: KitchenTimer[]; added: KitchenTimer } | null {
  // Restarting a step's timer replaces it, and its alert, instead of running two for one step
  const same = input.step ? findStepTimer(timers, input.step.recipeId, input.step.stepIndex) : undefined;
  const others = timers.filter((t) => t !== same);
  const used = new Set(others.map((t) => t.id));
  let id = same?.id ?? FIRST_ID;
  while (used.has(id)) id++;
  if (id > LAST_ID || !(input.seconds > 0)) return null;
  const added: KitchenTimer = {
    id,
    label: input.label,
    step: input.step,
    endAt: nowMs + input.seconds * 1000,
    pausedSeconds: input.seconds,
  };
  return { timers: [...others, added], added };
}

export function pauseTimer(timer: KitchenTimer, nowMs: number): KitchenTimer {
  return { ...timer, pausedSeconds: secondsLeft(timer, nowMs), endAt: null };
}

export function resumeTimer(timer: KitchenTimer, nowMs: number): KitchenTimer {
  return timer.endAt === null ? { ...timer, endAt: nowMs + timer.pausedSeconds * 1000 } : timer;
}

export function findStepTimer(
  timers: readonly KitchenTimer[],
  recipeId: string,
  stepIndex: number,
): KitchenTimer | undefined {
  return timers.find((t) => t.step?.recipeId === recipeId && t.step.stepIndex === stepIndex);
}

export function formatTimer(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function isTimer(value: unknown): value is KitchenTimer {
  const t = value as KitchenTimer | null;
  return (
    typeof t === "object" &&
    t !== null &&
    Number.isInteger(t.id) &&
    typeof t.label === "string" &&
    (t.endAt === null || Number.isFinite(t.endAt)) &&
    Number.isFinite(t.pausedSeconds)
  );
}

/** Reads saved timers, ignoring anything unreadable and alerts that finished long ago. */
export function parseSavedTimers(json: string | null, nowMs: number): KitchenTimer[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isTimer).filter((t) => t.endAt === null || nowMs - t.endAt < FINISHED_KEEP_MS);
  } catch {
    return [];
  }
}
