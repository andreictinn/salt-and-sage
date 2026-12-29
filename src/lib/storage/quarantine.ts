import { type RecipeContractV1, RecipeContractV1Schema, hasOversizedList } from "../../contracts/recipe.v1";
import type { HouseholdRecipeRecord } from "../../data/seedRecipes";
import { UK_SUPERMARKETS } from "../costing/uk-supermarkets";
import type { CookLogEntry, LineupEntry } from "./localDb";

/** A saved item the app can't use safely. It is kept with its reason, never deleted. */
export interface QuarantinedItem {
  kind: "recipe" | "meal";
  label: string;
  reason: string;
  raw: unknown;
}

const TIERS: ReadonlySet<unknown> = new Set(["S", "A", "B", "C", "BLACKLIST"]);
const VERDICTS: ReadonlySet<unknown> = new Set(["both_loved", "partner_liked", "solo_only"]);
const DEFAULT_BANNER = "linear-gradient(135deg, #276749 0%, #c85a32 100%)";
const DEFAULT_FLAVOUR = { heat: 3, acid: 3, umami: 4, richness: 3, crunch: 3 };

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function asNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Splits recipes into usable ones and ones to set aside. The recipe itself must match the schema;
 * a damaged rating only loses the damaged part, because the recipe can still be cooked.
 */
export function splitUsableRecipes(items: readonly unknown[]): {
  usable: HouseholdRecipeRecord[];
  setAside: QuarantinedItem[];
} {
  const usable: HouseholdRecipeRecord[] = [];
  const setAside: QuarantinedItem[] = [];
  for (const item of items) {
    const rec = asObject(item);
    const contract = RecipeContractV1Schema.safeParse(
      hasOversizedList(rec.contract) ? undefined : rec.contract,
    );
    if (!contract.success) {
      const title = asObject(rec.contract).title;
      const issue = contract.error.issues[0];
      setAside.push({
        kind: "recipe",
        label: typeof title === "string" && title ? title : "Untitled recipe",
        reason: issue ? `${issue.path.join(".") || "recipe"}: ${issue.message}` : "Not a valid recipe",
        raw: item,
      });
      continue;
    }
    usable.push({
      contract: contract.data as RecipeContractV1,
      bannerGradient: typeof rec.bannerGradient === "string" ? rec.bannerGradient : DEFAULT_BANNER,
      flavorVector: (rec.flavorVector as HouseholdRecipeRecord["flavorVector"]) ?? DEFAULT_FLAVOUR,
      saved: rec.saved === true,
      tier: (TIERS.has(rec.tier) ? rec.tier : null) as HouseholdRecipeRecord["tier"],
      partnerVerdict: (VERDICTS.has(rec.partnerVerdict)
        ? rec.partnerVerdict
        : null) as HouseholdRecipeRecord["partnerVerdict"],
      rankOrder: asNumberOrNull(rec.rankOrder),
      timesCooked: asNumberOrNull(rec.timesCooked) ?? 0,
      lastCookedAt: asNumberOrNull(rec.lastCookedAt),
      tweaks: Array.isArray(rec.tweaks) ? rec.tweaks.filter((t): t is string => typeof t === "string") : [],
      lastFeel: typeof rec.lastFeel === "string" ? rec.lastFeel : null,
    });
  }
  return { usable, setAside };
}

export function splitUsableMeals(items: readonly unknown[]): {
  usable: CookLogEntry[];
  setAside: QuarantinedItem[];
} {
  const usable: CookLogEntry[] = [];
  const setAside: QuarantinedItem[] = [];
  for (const item of items) {
    const log = asObject(item);
    const problem =
      typeof log.id !== "string" || typeof log.recipeId !== "string"
        ? "missing its recipe"
        : asNumberOrNull(log.cookedAt) === null
          ? "missing its date"
          : asNumberOrNull(log.portions) === null || asNumberOrNull(log.portionGbp) === null
            ? "missing its portions or cost"
            : !Object.hasOwn(UK_SUPERMARKETS, String(log.supermarket))
              ? "has an unknown supermarket"
              : null;
    if (problem) {
      const label = typeof log.dateLabel === "string" ? `Meal from ${log.dateLabel}` : "A cooked meal";
      setAside.push({ kind: "meal", label, reason: problem, raw: item });
    } else {
      usable.push(item as CookLogEntry);
    }
  }
  return { usable, setAside };
}

export function keepUsableLineup(items: readonly unknown[]): LineupEntry[] {
  return items.filter((item): item is LineupEntry => {
    const entry = asObject(item);
    return typeof entry.recipeId === "string" && (asNumberOrNull(entry.portions) ?? 0) > 0;
  });
}

/** Adds newly set-aside items, skipping ones already kept from an earlier launch or pull. */
export function mergeSetAside(
  existing: readonly QuarantinedItem[],
  added: readonly QuarantinedItem[],
): QuarantinedItem[] {
  const byRaw = new Map(existing.map((q) => [JSON.stringify(q.raw), q]));
  for (const q of added) byRaw.set(JSON.stringify(q.raw), q);
  return Array.from(byRaw.values());
}
