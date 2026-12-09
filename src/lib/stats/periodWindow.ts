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

/**
 * Filters cook logs to those falling within the stepped period window.
 */
export function filterLogsByPeriod<T extends { daysAgo: number }>(
  logs: readonly T[],
  horizon: StatsHorizon,
  offset: number,
): T[] {
  const bounds = getPeriodBounds(horizon, offset);
  if (!bounds) return [...logs];
  return logs.filter((l) => l.daysAgo >= bounds.minDaysAgo && l.daysAgo <= bounds.maxDaysAgo);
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
