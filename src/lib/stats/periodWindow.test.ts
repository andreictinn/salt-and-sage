import { describe, expect, it } from "vitest";
import { filterLogsByPeriod, getCookedLabel, getPeriodBounds, getPeriodRangeLabel } from "./periodWindow";

const DAY_MS = 24 * 60 * 60 * 1000;
const FIXED_NOW = 1_780_000_000_000;

const SAMPLE_LOGS = [
  { id: "today", cookedAt: FIXED_NOW - 1_000 },
  { id: "yesterday", cookedAt: FIXED_NOW - 1 * DAY_MS - 1_000 },
  { id: "last_week", cookedAt: FIXED_NOW - 9 * DAY_MS },
  { id: "last_month", cookedAt: FIXED_NOW - 38 * DAY_MS },
];

describe("Stats Period Stepping (◀ Older / Newer ▶)", () => {
  it("steps day windows accurately from Today -> Yesterday -> N Days Ago", () => {
    expect(filterLogsByPeriod(SAMPLE_LOGS, "day", 0, FIXED_NOW).map((l) => l.id)).toEqual(["today"]);
    expect(filterLogsByPeriod(SAMPLE_LOGS, "day", 1, FIXED_NOW).map((l) => l.id)).toEqual(["yesterday"]);
    expect(getPeriodRangeLabel("day", 0)).toBe("Today");
    expect(getPeriodRangeLabel("day", 1)).toBe("Yesterday");
    expect(getPeriodRangeLabel("day", 4)).toBe("4 Days Ago");
  });

  it("steps 7-day week windows accurately", () => {
    expect(filterLogsByPeriod(SAMPLE_LOGS, "week", 0, FIXED_NOW).map((l) => l.id)).toEqual([
      "today",
      "yesterday",
    ]);
    expect(filterLogsByPeriod(SAMPLE_LOGS, "week", 1, FIXED_NOW).map((l) => l.id)).toEqual(["last_week"]);
    expect(getPeriodRangeLabel("week", 0)).toBe("This Week (0–6d)");
    expect(getPeriodRangeLabel("week", 1)).toBe("Last Week (7–13d)");
  });

  it("steps 30-day month windows and supports all-time totals", () => {
    expect(filterLogsByPeriod(SAMPLE_LOGS, "month", 0, FIXED_NOW).map((l) => l.id)).toEqual([
      "today",
      "yesterday",
      "last_week",
    ]);
    expect(filterLogsByPeriod(SAMPLE_LOGS, "month", 1, FIXED_NOW).map((l) => l.id)).toEqual(["last_month"]);
    expect(filterLogsByPeriod(SAMPLE_LOGS, "totals", 5, FIXED_NOW).length).toBe(4);
    expect(getPeriodBounds("totals", 2)).toBeNull();
    expect(getPeriodBounds("day", -3)).toEqual({ minDaysAgo: 0, maxDaysAgo: 0 });
  });
});

describe("getCookedLabel", () => {
  const now = new Date(2026, 11, 29, 9, 0).getTime();
  it.each([
    ["Today", new Date(2026, 11, 29, 0, 5)],
    ["Yesterday", new Date(2026, 11, 28, 23, 55)],
    ["6 days ago", new Date(2026, 11, 23, 12, 0)],
    ["22 Dec 2026", new Date(2026, 11, 22, 12, 0)],
  ])("shows %s by calendar day", (label, cooked) => {
    expect(getCookedLabel(cooked.getTime(), now)).toBe(label);
  });
});
