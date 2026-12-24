import { type DinersMode, type RecipeContractV1, SCHEMA_VERSION } from "../../contracts/recipe.v1";
import type { UkCatalogItem } from "../../data/cofidUkCatalog";
import type { LineupEntry } from "../storage/localDb";
import { HOUSEHOLD_OWNED_EQUIPMENT, validateRecipePokaYoke } from "../validators/recipeGate";

export type IngredientRole = "shared_base" | "omnivore_split" | "vegan_split";

export interface ManualIngredientDraft {
  cofidId: string;
  ukIngredientName?: string;
  rawWeightGrams: number;
  role: IngredientRole;
}

export interface ManualStepDraft {
  detailedInstruction: string;
  quickRecap?: string;
  heatAndPanCue?: string;
  sensoryDonenessCue?: string;
  partnerSplitNote?: string;
  timerSeconds?: number;
}

export interface ManualRecipeDraft {
  idOverride?: string;
  title: string;
  cuisine: string;
  heroEmoji: string;
  dinersMode: DinersMode;
  prepTimeMins: number;
  defaultPortions: number;
  isBatchFriendly: boolean;
  cravingTags?: string[];
  ingredients: ManualIngredientDraft[];
  miseEnPlace?: string[];
  steps: ManualStepDraft[];
}

export function isValidPublicHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host === "169.254.169.254"
    ) {
      return false;
    }
    return host.includes(".");
  } catch {
    return false;
  }
}

export function buildGuidedCravingPrompt(params: {
  cravingText: string;
  maxPrepMins: number | null;
  vibe: string;
}): string {
  const parts: string[] = [];
  const trimmed = params.cravingText.trim();
  if (trimmed) {
    parts.push(trimmed);
  } else {
    parts.push("Proactive Manchester high-umami weekly discovery");
  }
  if (params.vibe && params.vibe !== "All") {
    parts.push(`Vibe: ${params.vibe}`);
  }
  if (params.maxPrepMins !== null) {
    parts.push(`Max prep & cook time: ${params.maxPrepMins} minutes`);
  }
  return parts.join(" · ");
}

export function insertOrReplaceLineupSlot(
  lineup: readonly LineupEntry[],
  recipe: Pick<RecipeContractV1, "id" | "defaultPortions" | "isBatchFriendly">,
  replaceSlotIndex: number | null | undefined,
): LineupEntry[] {
  const nextEntry: LineupEntry = {
    recipeId: recipe.id,
    portions: recipe.defaultPortions,
    slot: recipe.isBatchFriendly ? "batch" : "oneoff",
  };

  if (typeof replaceSlotIndex === "number" && replaceSlotIndex >= 0 && replaceSlotIndex < lineup.length) {
    const replaced = lineup.map((item, idx) => (idx === replaceSlotIndex ? nextEntry : item));
    // Deduplicate if the newly inserted recipeId also existed in another slot
    const seen = new Set<string>();
    return replaced.filter((item) => {
      if (seen.has(item.recipeId)) return false;
      seen.add(item.recipeId);
      return true;
    });
  }

  return [nextEntry, ...lineup.filter((item) => item.recipeId !== recipe.id)];
}

export function buildManualRecipeContract(
  draft: ManualRecipeDraft,
  catalog: Readonly<Record<string, UkCatalogItem>>,
): RecipeContractV1 {
  const id = draft.idOverride?.trim() || `r_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const ingredients = draft.ingredients.map((ing) => {
    const cat = catalog[ing.cofidId];
    const resolvedRole: IngredientRole = draft.dinersMode === "both_of_us" ? ing.role : "shared_base";
    return {
      cofidId: ing.cofidId,
      ukIngredientName: ing.ukIngredientName?.trim() || cat?.ukName || ing.cofidId,
      rawWeightGrams: Math.max(1, Math.round(ing.rawWeightGrams)),
      ukPackSizeHint: cat ? `${cat.asdaPackGrams}g UK pack` : "1 UK pack",
      role: resolvedRole,
    };
  });

  const cleanMise = (draft.miseEnPlace ?? []).map((m) => m.trim()).filter((m) => m.length >= 8);
  const miseEnPlace =
    cleanMise.length >= 2
      ? cleanMise
      : [
          "Weigh and prep all ingredients and chop vegetables before turning on the hob.",
          "Warm your pan or preheat the oven (°C fan) and keep serving bowls ready.",
        ];

  const steps = draft.steps
    .map((s) => {
      const detailed = s.detailedInstruction.trim();
      const recapRaw = s.quickRecap?.trim() || detailed.slice(0, 72);
      const quickRecap = recapRaw.length >= 8 ? recapRaw : `${recapRaw} until ready`;
      const splitNote = s.partnerSplitNote?.trim();
      return {
        detailedInstruction: detailed,
        quickRecap,
        heatAndPanCue: s.heatAndPanCue?.trim() || "Medium heat, large frying pan",
        sensoryDonenessCue: s.sensoryDonenessCue?.trim() || "Piping hot, aromatic, and tender",
        ...(splitNote ? { partnerSplitNote: splitNote } : {}),
        timerSeconds: Math.max(0, Math.round(s.timerSeconds ?? 0)),
      };
    })
    .filter((s) => s.detailedInstruction.length > 0);

  return {
    schemaVersion: SCHEMA_VERSION,
    id,
    title: draft.title.trim(),
    cuisine: draft.cuisine.trim() || "Household Custom",
    heroEmoji: draft.heroEmoji.trim() || "🍲",
    cravingTags: draft.cravingTags && draft.cravingTags.length > 0 ? draft.cravingTags : ["Household Custom"],
    dinersMode: draft.dinersMode,
    sourceType: "web_curated",
    isBatchFriendly: draft.isBatchFriendly,
    fridgeLifeDays: draft.isBatchFriendly ? 4 : 2,
    freezerFriendly: draft.isBatchFriendly,
    batchKeepSeparateNote: "Keep fresh herbs, lime wedges, and crispy toppings separate until serving.",
    reheatInstructions: "Reheat until piping hot (75°C+) with a splash of water to loosen any sauce.",
    prepTimeMins: Math.min(360, Math.max(5, Math.round(draft.prepTimeMins))),
    defaultPortions: Math.min(12, Math.max(1, Math.round(draft.defaultPortions))),
    equipment: [],
    ingredients,
    miseEnPlace,
    steps,
  };
}

export function validateManualRecipeDraft(
  draft: ManualRecipeDraft,
  catalog: Readonly<Record<string, UkCatalogItem>>,
  cooldownTitles: readonly string[] = [],
): { ok: true; contract: RecipeContractV1 } | { ok: false; errors: string[] } {
  const contract = buildManualRecipeContract(draft, catalog);
  const gate = validateRecipePokaYoke(contract, {
    knownCofidIds: new Set(Object.keys(catalog)),
    ownedEquipment: HOUSEHOLD_OWNED_EQUIPMENT,
    cooldownTitles,
  });

  if (!gate.valid) {
    return { ok: false, errors: gate.errors };
  }
  return { ok: true, contract };
}
