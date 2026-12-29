import { describe, expect, it } from "vitest";
import {
  type KitchenTimer,
  addTimer,
  formatTimer,
  isFinished,
  parseSavedTimers,
  pauseTimer,
  resumeTimer,
  secondsLeft,
} from "./timers";

const NOW = 1_000_000;

function start(timers: KitchenTimer[], label: string, seconds: number, stepIndex?: number) {
  const step = stepIndex === undefined ? null : { recipeId: "r1", stepIndex };
  const result = addTimer(timers, { label, seconds, step }, NOW);
  if (!result) throw new Error("timer not added");
  return result;
}

describe("Kitchen timers", () => {
  it("runs two labelled timers at once, each with its own alert ID", () => {
    const rice = start([], "Rice", 720);
    const both = start(rice.timers, "Tofu", 300);
    expect(both.timers.map((t) => t.label)).toEqual(["Rice", "Tofu"]);
    expect(new Set(both.timers.map((t) => t.id)).size).toBe(2);
    expect(both.timers.map((t) => secondsLeft(t, NOW + 60_000))).toEqual([660, 240]);
  });

  it("shows the right time left after Android closes and reopens the app", () => {
    const { timers } = start([], "Rice", 720);
    const restored = parseSavedTimers(JSON.stringify(timers), NOW + 600_000);
    expect(restored.map((t) => secondsLeft(t, NOW + 600_000))).toEqual([120]);
  });

  it("still shows a timer that finished while the app was closed, but not one from yesterday", () => {
    const json = JSON.stringify(start([], "Rice", 60).timers);
    const [timer] = parseSavedTimers(json, NOW + 3_600_000);
    expect(timer && isFinished(timer, NOW + 3_600_000)).toBe(true);
    expect(parseSavedTimers(json, NOW + 24 * 3_600_000)).toEqual([]);
  });

  it("keeps the time left while paused", () => {
    const { added } = start([], "Rice", 720);
    const paused = pauseTimer(added, NOW + 20_000);
    expect(secondsLeft(paused, NOW + 9_999_999)).toBe(700);
    expect(isFinished(paused, NOW + 9_999_999)).toBe(false);
    expect(secondsLeft(resumeTimer(paused, NOW + 500_000), NOW + 510_000)).toBe(690);
  });

  it("restarting a step replaces its timer and reuses its alert", () => {
    const first = start([], "Step 1", 720, 0);
    const again = start(first.timers, "Step 1", 720, 0);
    expect(again.timers).toHaveLength(1);
    expect(again.added.id).toBe(first.added.id);
  });

  it("rejects empty timers and unreadable saved data", () => {
    expect(addTimer([], { label: "x", seconds: 0, step: null }, NOW)).toBeNull();
    expect(addTimer([], { label: "x", seconds: Number.NaN, step: null }, NOW)).toBeNull();
    for (const bad of [null, "", "{", "{}", '[{"id":"x"}]', "[null]"]) {
      expect(parseSavedTimers(bad, NOW)).toEqual([]);
    }
  });

  it("formats long and short timers", () => {
    expect([5, 65, 3725].map(formatTimer)).toEqual(["0:05", "1:05", "1:02:05"]);
  });
});
