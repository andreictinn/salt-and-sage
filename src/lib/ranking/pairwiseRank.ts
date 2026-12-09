import type { HouseholdRecipeRecord } from "../../data/seedRecipes";

export type RankableTier = "S" | "A" | "B" | "C";

export const TIER_PRIORITY: Record<RankableTier, number> = {
  S: 0,
  A: 1,
  B: 2,
  C: 3,
};

export interface PairwiseDuelSession {
  candidateId: string;
  candidateTier: RankableTier;
  /** Ordered list of existing opponent recipe IDs in the same tier (best -> worst). */
  tierOpponentIds: string[];
  /** Inclusive lower bound of candidate insertion index within tierOpponentIds. */
  low: number;
  /** Inclusive upper bound of candidate insertion index within tierOpponentIds. */
  high: number;
  /** 1-based round counter. */
  round: number;
  /** Estimated max binary-search rounds for progress display. */
  maxRounds: number;
}

/**
 * Returns saved recipes sorted by Tier (S -> A -> B -> C), then by existing rankOrder.
 */
export function sortRankedRecipes(recipes: readonly HouseholdRecipeRecord[]): HouseholdRecipeRecord[] {
  return recipes
    .filter((r) => r.saved && r.tier !== null && r.tier !== "BLACKLIST")
    .slice()
    .sort((a, b) => {
      const ta = TIER_PRIORITY[(a.tier as RankableTier) ?? "C"];
      const tb = TIER_PRIORITY[(b.tier as RankableTier) ?? "C"];
      if (ta !== tb) return ta - tb;
      return (a.rankOrder ?? Number.MAX_SAFE_INTEGER) - (b.rankOrder ?? Number.MAX_SAFE_INTEGER);
    });
}

/**
 * Starts a Beli-style binary-search pairwise duel for `candidateId` within `candidateTier`.
 * Excludes `candidateId` itself so re-ranking an already-saved recipe works cleanly.
 */
export function createDuelSession(
  candidateId: string,
  candidateTier: RankableTier,
  recipes: readonly HouseholdRecipeRecord[],
): PairwiseDuelSession {
  const tierOpponentIds = sortRankedRecipes(recipes)
    .filter((r) => r.tier === candidateTier && r.contract.id !== candidateId)
    .map((r) => r.contract.id);

  const maxRounds =
    tierOpponentIds.length === 0 ? 0 : Math.max(1, Math.ceil(Math.log2(tierOpponentIds.length + 1)));

  return {
    candidateId,
    candidateTier,
    tierOpponentIds,
    low: 0,
    high: tierOpponentIds.length,
    round: 1,
    maxRounds,
  };
}

/**
 * Returns the next opponent recipe ID to duel against, or null once binary search has converged.
 */
export function getCurrentDuelOpponentId(session: PairwiseDuelSession): string | null {
  if (session.low >= session.high) return null;
  const mid = Math.floor((session.low + session.high) / 2);
  return session.tierOpponentIds[mid] ?? null;
}

/**
 * Advances the binary-search duel based on whether the candidate beat the current opponent.
 */
export function advanceDuelSession(
  session: PairwiseDuelSession,
  winner: "candidate" | "opponent",
): PairwiseDuelSession {
  if (session.low >= session.high) return session;
  const mid = Math.floor((session.low + session.high) / 2);
  if (winner === "candidate") {
    return {
      ...session,
      high: mid,
      round: session.round + 1,
    };
  }
  return {
    ...session,
    low: mid + 1,
    round: session.round + 1,
  };
}

/**
 * Inserts `candidateId` at `insertionIndexInTier` within `candidateTier` and renumbers
 * every saved recipe with clean contiguous 1-based `rankOrder` values across S -> A -> B -> C.
 */
export function applyRankedInsertion(
  recipes: readonly HouseholdRecipeRecord[],
  candidateId: string,
  candidateTier: RankableTier,
  insertionIndexInTier: number,
): { updatedRecipes: HouseholdRecipeRecord[]; assignedOverallRank: number } {
  const tiers: RankableTier[] = ["S", "A", "B", "C"];
  const buckets: Record<RankableTier, string[]> = { S: [], A: [], B: [], C: [] };

  for (const rec of sortRankedRecipes(recipes)) {
    if (rec.contract.id === candidateId) continue;
    const tier = rec.tier as RankableTier;
    buckets[tier].push(rec.contract.id);
  }

  const targetBucket = buckets[candidateTier];
  const clampedIdx = Math.max(0, Math.min(insertionIndexInTier, targetBucket.length));
  targetBucket.splice(clampedIdx, 0, candidateId);

  const orderedIds = tiers.flatMap((t) => buckets[t]);
  const rankById = new Map<string, number>();
  orderedIds.forEach((id, idx) => {
    rankById.set(id, idx + 1);
  });

  const updatedRecipes = recipes.map((rec) => {
    if (rec.contract.id === candidateId) {
      return {
        ...rec,
        saved: true,
        tier: candidateTier,
        rankOrder: rankById.get(candidateId) ?? 1,
      };
    }
    const nextRank = rankById.get(rec.contract.id);
    if (nextRank !== undefined) {
      return { ...rec, rankOrder: nextRank };
    }
    return rec;
  });

  return {
    updatedRecipes,
    assignedOverallRank: rankById.get(candidateId) ?? 1,
  };
}
