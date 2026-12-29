import { useEffect, useRef, useState } from "react";
import {
  type TimerAlertStatus,
  cancelTimerAlert,
  getTimerAlertStatus,
  scheduleTimerAlert,
} from "../native/androidBridge";
import { type KitchenTimer, addTimer, isFinished, parseSavedTimers, pauseTimer, resumeTimer } from "./timers";

const TIMERS_STORAGE_KEY = "salt_and_sage_timers_v1";

function readSavedTimers(): KitchenTimer[] {
  try {
    return parseSavedTimers(localStorage.getItem(TIMERS_STORAGE_KEY), Date.now());
  } catch {
    return [];
  }
}

/** Runs the kitchen timers, keeps them across restarts, and matches each to an Android alert. */
export function useKitchenTimers(notify: (message: string) => void) {
  const [timers, setTimers] = useState<KitchenTimer[]>(readSavedTimers);
  const [now, setNow] = useState(() => Date.now());
  const [alertStatus, setAlertStatus] = useState<TimerAlertStatus>("ok");
  // Timers that were already finished on opening were announced by Android, so they aren't repeated here
  const announced = useRef(new Set(timers.filter((t) => isFinished(t, Date.now())).map((t) => t.id)));
  const restored = useRef(timers);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(() => {
    try {
      localStorage.setItem(TIMERS_STORAGE_KEY, JSON.stringify(timers));
    } catch {
      // The timers still run; they just won't survive the app closing
    }
  }, [timers]);

  // Android drops scheduled alerts when some settings change, so running timers are re-armed on opening
  useEffect(() => {
    const running = restored.current.filter((t) => t.endAt !== null && !isFinished(t, Date.now()));
    if (running.length === 0) return;
    void Promise.all(running.map(scheduleTimerAlert)).then(getTimerAlertStatus).then(setAlertStatus);
  }, []);

  const anyRunning = timers.some((t) => t.endAt !== null && !announced.current.has(t.id));
  useEffect(() => {
    if (!anyRunning) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      for (const t of timers) {
        if (!isFinished(t, current) || announced.current.has(t.id)) continue;
        announced.current.add(t.id);
        notifyRef.current(`⏰ ${t.label} is done!`);
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [anyRunning, timers]);

  const arm = (timer: KitchenTimer) => {
    announced.current.delete(timer.id);
    setNow(Date.now());
    void scheduleTimerAlert(timer).then(getTimerAlertStatus).then(setAlertStatus);
  };

  const clearWhere = (matches: (timer: KitchenTimer) => boolean) => {
    for (const t of timers.filter(matches)) {
      announced.current.delete(t.id);
      void cancelTimerAlert(t.id);
    }
    setTimers((prev) => prev.filter((t) => !matches(t)));
  };

  return {
    timers,
    now,
    alertStatus,
    start: (label: string, seconds: number, step: KitchenTimer["step"] = null) => {
      const result = addTimer(timers, { label, seconds, step }, Date.now());
      if (!result) return;
      setTimers(result.timers);
      arm(result.added);
    },
    togglePause: (id: number) => {
      const timer = timers.find((t) => t.id === id);
      if (!timer) return;
      const next = timer.endAt === null ? resumeTimer(timer, Date.now()) : pauseTimer(timer, Date.now());
      setTimers((prev) => prev.map((t) => (t.id === id ? next : t)));
      if (next.endAt === null) void cancelTimerAlert(id);
      else arm(next);
    },
    clear: (id: number) => clearWhere((t) => t.id === id),
    clearForRecipe: (recipeId: string) => clearWhere((t) => t.step?.recipeId === recipeId),
  };
}

export type KitchenTimers = ReturnType<typeof useKitchenTimers>;
