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
