import { describe, expect, it } from "vitest";
import { filterLogsByPeriod, getPeriodBounds, getPeriodRangeLabel } from "./periodWindow";

const SAMPLE_LOGS = [
  { id: "today", daysAgo: 0 },
  { id: "yesterday", daysAgo: 1 },
  { id: "last_week", daysAgo: 9 },
  { id: "last_month", daysAgo: 38 },
];

describe("Stats Period Stepping (◀ Older / Newer ▶)", () => {
  it("steps day windows accurately from Today -> Yesterday -> N Days Ago", () => {
    expect(filterLogsByPeriod(SAMPLE_LOGS, "day", 0).map((l) => l.id)).toEqual(["today"]);
    expect(filterLogsByPeriod(SAMPLE_LOGS, "day", 1).map((l) => l.id)).toEqual(["yesterday"]);
    expect(getPeriodRangeLabel("day", 0)).toBe("Today");
    expect(getPeriodRangeLabel("day", 1)).toBe("Yesterday");
    expect(getPeriodRangeLabel("day", 4)).toBe("4 Days Ago");
  });

  it("steps 7-day week windows accurately", () => {
    expect(filterLogsByPeriod(SAMPLE_LOGS, "week", 0).map((l) => l.id)).toEqual(["today", "yesterday"]);
    expect(filterLogsByPeriod(SAMPLE_LOGS, "week", 1).map((l) => l.id)).toEqual(["last_week"]);
    expect(getPeriodRangeLabel("week", 0)).toBe("This Week (0–6d)");
    expect(getPeriodRangeLabel("week", 1)).toBe("Last Week (7–13d)");
  });

  it("steps 30-day month windows and supports all-time totals", () => {
    expect(filterLogsByPeriod(SAMPLE_LOGS, "month", 0).map((l) => l.id)).toEqual([
      "today",
      "yesterday",
      "last_week",
    ]);
    expect(filterLogsByPeriod(SAMPLE_LOGS, "month", 1).map((l) => l.id)).toEqual(["last_month"]);
    expect(filterLogsByPeriod(SAMPLE_LOGS, "totals", 5).length).toBe(4);
    expect(getPeriodBounds("totals", 2)).toBeNull();
    expect(getPeriodBounds("day", -3)).toEqual({ minDaysAgo: 0, maxDaysAgo: 0 });
  });
});
