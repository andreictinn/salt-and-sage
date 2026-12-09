import type { HouseholdRecipeRecord } from "../data/seedRecipes";
import type { PairwiseDuelSession } from "../lib/ranking/pairwiseRank";

interface PairwiseDuelModalProps {
  session: PairwiseDuelSession;
  candidate: HouseholdRecipeRecord;
  opponent: HouseholdRecipeRecord;
  onChoose: (winner: "candidate" | "opponent") => void;
  onSkipToTierBottom: () => void;
}

const VERDICT_LABEL: Record<NonNullable<HouseholdRecipeRecord["partnerVerdict"]>, string> = {
  both_loved: "😍 Both Loved",
  partner_liked: "🌱 Partner Approved",
  solo_only: "👤 Andrei Solo",
};

export function PairwiseDuelModal({
  session,
  candidate,
  opponent,
  onChoose,
  onSkipToTierBottom,
}: PairwiseDuelModalProps) {
  return (
    <dialog
      open
      className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none border-0 bg-black/65 flex items-center justify-center p-3 z-50"
      aria-labelledby="pairwise-duel-title"
    >
      <div className="w-full max-w-xl ks-card p-5 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-xs px-2.5 py-0.5 rounded-full ks-badge font-bold">
              ⚔️ Beli-Style {session.candidateTier}-Tier Rank Duel · Round {session.round} of ~
              {Math.max(session.round, session.maxRounds)}
            </span>
            <h3 id="pairwise-duel-title" className="ks-heading font-bold text-base sm:text-lg mt-1.5">
              Which dish deserves the higher spot in your Cookbook?
            </h3>
            <p className="text-xs ks-muted">
              Tap your winner — binary search slots it in {session.maxRounds} quick tap
              {session.maxRounds === 1 ? "" : "s"}.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Candidate Card */}
          <button
            type="button"
            onClick={() => onChoose("candidate")}
            className="ks-subcard p-4 text-left space-y-2.5 hover:ring-2 hover:ring-[var(--ks-accent)] transition flex flex-col justify-between"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="px-2 py-0.5 rounded-full ks-btn-primary font-bold">NEW / RE-RANK</span>
                <span className="text-lg">{candidate.contract.heroEmoji}</span>
              </div>
              <div className="ks-heading font-bold text-sm sm:text-base leading-snug">
                {candidate.contract.title}
              </div>
              <div className="text-xs ks-muted">
                {candidate.contract.cuisine} · {candidate.contract.prepTimeMins}m
                {candidate.partnerVerdict ? ` · ${VERDICT_LABEL[candidate.partnerVerdict]}` : ""}
              </div>
            </div>
            <div className="pt-2 text-xs font-bold text-center py-2 rounded-xl ks-btn-primary">
              🏆 Prefer This Dish
            </div>
          </button>

          {/* Opponent Card */}
          <button
            type="button"
            onClick={() => onChoose("opponent")}
            className="ks-subcard p-4 text-left space-y-2.5 hover:ring-2 hover:ring-[var(--ks-accent)] transition flex flex-col justify-between"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="px-2 py-0.5 rounded-full ks-badge font-bold">
                  CURRENT #{opponent.rankOrder ?? "?"} ({opponent.tier}-Tier)
                </span>
                <span className="text-lg">{opponent.contract.heroEmoji}</span>
              </div>
              <div className="ks-heading font-bold text-sm sm:text-base leading-snug">
                {opponent.contract.title}
              </div>
              <div className="text-xs ks-muted">
                {opponent.contract.cuisine} · Cooked {opponent.timesCooked}×
                {opponent.partnerVerdict ? ` · ${VERDICT_LABEL[opponent.partnerVerdict]}` : ""}
              </div>
            </div>
            <div className="pt-2 text-xs font-bold text-center py-2 rounded-xl ks-btn-outline">
              🏆 Keep Existing Higher
            </div>
          </button>
        </div>

        <div className="flex items-center justify-between pt-1 text-xs">
          <span className="ks-muted">
            Comparing against {session.tierOpponentIds.length} dish
            {session.tierOpponentIds.length === 1 ? "" : "es"} in {session.candidateTier}-Tier
          </span>
          <button
            type="button"
            onClick={onSkipToTierBottom}
            className="px-3 py-1.5 rounded-xl ks-btn-outline font-semibold"
          >
            Skip Duel (Place at Bottom of {session.candidateTier}-Tier)
          </button>
        </div>
      </div>
    </dialog>
  );
}
