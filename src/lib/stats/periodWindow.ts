export type StatsHorizon = "day" | "week" | "month" | "totals";

export interface PeriodWindowBounds {
  minDaysAgo: number;
  maxDaysAgo: number;
}

/**
 * Computes inclusive [minDaysAgo, maxDaysAgo] bounds for a horizon & non-negative period offset.
 * offset = 0 is the current period; offset = 1 is the previous period, etc.
 */
export function getPeriodBounds(horizon: StatsHorizon, rawOffset: number): PeriodWindowBounds | null {
  const offset = Math.max(0, Math.floor(rawOffset));
  if (horizon === "totals") return null;
  if (horizon === "day") {
    return { minDaysAgo: offset, maxDaysAgo: offset };
  }
  if (horizon === "week") {
    return { minDaysAgo: offset * 7, maxDaysAgo: offset * 7 + 6 };
  }
  return { minDaysAgo: offset * 30, maxDaysAgo: offset * 30 + 29 };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Filters cook logs to those falling within the stepped period window.
 * Supports epoch `cookedAt` timestamps (preferred) or legacy `daysAgo` values.
 */
export function filterLogsByPeriod<T extends { cookedAt?: number; daysAgo?: number }>(
  logs: readonly T[],
  horizon: StatsHorizon,
  offset: number,
  nowMs: number = Date.now(),
): T[] {
  const bounds = getPeriodBounds(horizon, offset);
  if (!bounds) return [...logs];
  return logs.filter((l) => {
    const daysAgo =
      typeof l.cookedAt === "number"
        ? Math.max(0, Math.floor((nowMs - l.cookedAt) / DAY_MS))
        : (l.daysAgo ?? 0);
    return daysAgo >= bounds.minDaysAgo && daysAgo <= bounds.maxDaysAgo;
  });
}

/** Label for when a meal was cooked, worked out from its date so it never goes stale. */
export function getCookedLabel(cookedAt: number, nowMs: number = Date.now()): string {
  const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
  // Rounding absorbs the 23 and 25 hour days when the clocks change
  const days = Math.round((startOfDay(nowMs) - startOfDay(cookedAt)) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(cookedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Human-readable label for the stepped stats period header.
 */
export function getPeriodRangeLabel(horizon: StatsHorizon, rawOffset: number): string {
  const offset = Math.max(0, Math.floor(rawOffset));
  if (horizon === "totals") return "All-Time Totals";
  if (horizon === "day") {
    if (offset === 0) return "Today";
    if (offset === 1) return "Yesterday";
    return `${offset} Days Ago`;
  }
  if (horizon === "week") {
    if (offset === 0) return "This Week (0–6d)";
    if (offset === 1) return "Last Week (7–13d)";
    return `${offset} Weeks Ago (${offset * 7}–${offset * 7 + 6}d)`;
  }
  if (offset === 0) return "This Month (0–29d)";
  if (offset === 1) return "Last Month (30–59d)";
  return `${offset} Months Ago (${offset * 30}–${offset * 30 + 29}d)`;
}
