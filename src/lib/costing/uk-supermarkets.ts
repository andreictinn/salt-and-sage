export type UkSupermarketId = "ALDI" | "LIDL" | "ASDA" | "TESCO" | "MS";
export type DinersMode = "just_me" | "both_of_us" | "partner_vegan";

export interface SupermarketProfile {
  id: UkSupermarketId;
  label: string;
  asdaMultiplier: number; // ASDA = 1.00 baseline
  isDiscounter: boolean;
  badgeNote: string;
}

export const UK_SUPERMARKETS: Record<UkSupermarketId, SupermarketProfile> = {
  ALDI: {
    id: "ALDI",
    label: "ALDI",
    asdaMultiplier: 0.86,
    isDiscounter: true,
    badgeNote: "Cheapest staples (~14% under ASDA); check speciality pastes",
  },
  LIDL: {
    id: "LIDL",
    label: "Lidl",
    asdaMultiplier: 0.88,
    isDiscounter: true,
    badgeNote: "Great bakery & veg (~12% under ASDA); check speciality pastes",
  },
  ASDA: {
    id: "ASDA",
    label: "ASDA",
    asdaMultiplier: 1.0,
    isDiscounter: false,
    badgeNote: "1.00× baseline pricing · Strong world-foods aisle",
  },
  TESCO: {
    id: "TESCO",
    label: "Tesco",
    asdaMultiplier: 1.05,
    isDiscounter: false,
    badgeNote: "Clubcard baseline (~5% above ASDA) · Full speciality range",
  },
  MS: {
    id: "MS",
    label: "M&S Food",
    asdaMultiplier: 1.36,
    isDiscounter: false,
    badgeNote: "Premium tier (~36% above ASDA) · Top-grade produce & pastes",
  },
};

/**
 * 1. Permanent Household Ban: Whole Fish, Seafood & Shellfish Proteins.
 * Note: Sauces/pastes containing trace marine ingredients (e.g. Thai curry paste with shrimp paste,
 * fish sauce, oyster sauce, Worcestershire sauce) are ALLOWED when dinersMode === "just_me",
 * and only substituted with vegan equivalents when dinersMode includes the vegan partner!
 */
const BANNED_SEAFOOD_PROTEIN_PATTERN =
  /\b(?:salmon|prawns?|shrimps?|cod|haddock|tuna|mackerel|sea\s*bass|sea\s*bream|trout|sardines?|pilchards?|herrings?|kippers?|basa|pollock|hake|halibut|monkfish|plaice|tilapia|swordfish|(?:lemon|dover)\s*sole|crabs?|crabmeat|lobsters?|langoustines?|crayfish|mussels?|clams?|cockles?|oysters?|squid|calamari|octopus|scallops?|shellfish|seafood|anchov(?:y|ies)|fish(?:cakes?|fingers?)?)\b/i;

/** Condiments allowed in 'just_me' mode, plus everyday phrases that only sound like seafood. */
const ALLOWED_SEAFOOD_PHRASES =
  /\b(?:fish[\s-]*sauce|fish[\s-]*stock|oyster[\s-]*sauce|shrimp[\s-]*paste|fish\s+(?:it\s+|them\s+)?out|anchovy\s*(?:paste|sauce|essence|extract)|oyster\s*mushrooms?|fish[\s-]*fragrant|fish\s*slice|no\s+(?:fish|seafood|shellfish)|contains?\s+(?:traces?\s+of\s+)?(?:fish|shrimps?|anchov(?:y|ies)))\b|\b(?:worcestershire(?:\s*sauce)?|curry\s*paste)(?:\s*\([^)]*\))?/gi;

const VEGAN_SAUCE_SWAP_RULES: Array<{ pattern: RegExp; veganSubstitute: string }> = [
  {
    pattern: /\bfish\s*sauce\b|\bnam\s*pla\b/i,
    veganSubstitute: "reduced-salt soy sauce + squeeze of fresh lime",
  },
  { pattern: /\boyster\s*sauce\b/i, veganSubstitute: "shiitake mushroom stir-fry glaze" },
  { pattern: /\bshrimp\s*paste\b|\bbelacan\b/i, veganSubstitute: "vegan Thai curry paste (or white miso)" },
  { pattern: /\bworcestershire\b/i, veganSubstitute: "Henderson's Relish (vegan)" },
];

export function containsBannedSeafoodProtein(rawText: string): boolean {
  // Explicitly allow "fish sauce", "oyster sauce", and "curry paste" while blocking actual fish/seafood proteins
  return BANNED_SEAFOOD_PROTEIN_PATTERN.test(rawText.replace(ALLOWED_SEAFOOD_PHRASES, " "));
}

export function adaptIngredientForDiners(
  rawName: string,
  dinersMode: DinersMode = "just_me",
): { wasSubstituted: boolean; cleanName: string; note?: string } {
  if (containsBannedSeafoodProtein(rawName)) {
    const fallback = dinersMode === "just_me" ? "skinless chicken thigh fillets" : "extra-firm tofu";
    return {
      wasSubstituted: true,
      cleanName: fallback,
      note: `Replaced banned fish/seafood protein "${rawName}" → ${fallback}`,
    };
  }

  // Only swap fish sauce / oyster sauce / shrimp-paste condiments when Partner (Vegan) is eating!
  if (dinersMode === "both_of_us" || dinersMode === "partner_vegan") {
    for (const rule of VEGAN_SAUCE_SWAP_RULES) {
      if (rule.pattern.test(rawName)) {
        return {
          wasSubstituted: true,
          cleanName: rule.veganSubstitute,
          note: `Vegan Partner Mode: swapped "${rawName}" → ${rule.veganSubstitute}`,
        };
      }
    }
  }

  return { wasSubstituted: false, cleanName: rawName };
}

export interface PricedPackRef {
  ingredientId: string;
  gramsNeeded: number;
  asdaPackPriceGbp: number;
  asdaPackGrams: number;
  haveAtHome?: boolean;
}

export interface BasketCostSummary {
  supermarket: UkSupermarketId;
  proRataPerPortionGbp: number;
  fullBasketPacksGbp: number;
  haveAtHomeSavedGbp: number;
  remainingTillSpendGbp: number;
}

export function calculateSupermarketCosts(
  items: PricedPackRef[],
  totalPortions: number,
  supermarket: UkSupermarketId = "ASDA",
): BasketCostSummary {
  const mult = UK_SUPERMARKETS[supermarket]?.asdaMultiplier ?? 1.0;
  let proRataTotal = 0;
  let fullPacksTotal = 0;
  let haveAtHomeSaved = 0;

  for (const item of items) {
    const packGrams = Math.max(1, item.asdaPackGrams);
    const storePackPrice = item.asdaPackPriceGbp * mult;
    const packsRequired = Math.max(1, Math.ceil(item.gramsNeeded / packGrams));
    const packLineCost = packsRequired * storePackPrice;

    proRataTotal += (item.gramsNeeded / packGrams) * storePackPrice;
    fullPacksTotal += packLineCost;

    if (item.haveAtHome) {
      haveAtHomeSaved += packLineCost;
    }
  }

  const portions = Math.max(1, totalPortions);
  return {
    supermarket,
    proRataPerPortionGbp: +(proRataTotal / portions).toFixed(2),
    fullBasketPacksGbp: +fullPacksTotal.toFixed(2),
    haveAtHomeSavedGbp: +haveAtHomeSaved.toFixed(2),
    remainingTillSpendGbp: +Math.max(0, fullPacksTotal - haveAtHomeSaved).toFixed(2),
  };
}

export function calculateTakeawaySavingsGbp(
  portionsCooked: number,
  actualFoodSpendGbp: number,
  comparisonBaselinePerMealGbp = 8.5,
): number {
  return +Math.max(0, portionsCooked * comparisonBaselinePerMealGbp - actualFoodSpendGbp).toFixed(2);
}
