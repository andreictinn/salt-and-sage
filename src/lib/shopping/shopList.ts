import type { RecipeContractV1 } from "../../contracts/recipe.v1";
import type { UkCatalogItem } from "../../data/cofidUkCatalog";
import type { ShopItemStatus } from "../storage/localDb";

type ShopStatusMap = Readonly<Record<string, ShopItemStatus>>;

/** Order you walk a typical UK supermarket: fresh first, tins and cupboard last. */
export const AISLE_ORDER: readonly UkCatalogItem["aisle"][] = [
  "Fresh Produce",
  "Butcher & Poultry",
  "Chilled & Dairy",
  "Plant Proteins & Deli",
  "Tins & World Foods",
  "Herbs & Storecupboard",
];

/** Groups items by aisle in walking order. Unknown aisles go last so nothing is dropped from the list. */
export function groupByAisle<T extends { aisle: string }>(
  items: readonly T[],
): Array<{ aisle: string; items: T[] }> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.aisle);
    if (group) group.push(item);
    else groups.set(item.aisle, [item]);
  }
  const rank = (aisle: string) => {
    const index = (AISLE_ORDER as readonly string[]).indexOf(aisle);
    return index === -1 ? AISLE_ORDER.length : index;
  };
  return Array.from(groups, ([aisle, grouped]) => ({ aisle, items: grouped })).sort(
    (a, b) => rank(a.aisle) - rank(b.aisle),
  );
}

/** Adding a recipe means buying for it, so a tick left from an earlier shop no longer counts. */
export function getTicksToClearForRecipe(
  status: ShopStatusMap,
  recipe: Pick<RecipeContractV1, "ingredients">,
): string[] {
  const ids = new Set(recipe.ingredients.map((i) => i.cofidId));
  return Array.from(ids).filter((id) => status[id] === "in_trolley");
}

/**
 * Starting a new shop clears every trolley tick, plus "have at home" for fresh items.
 * Storecupboard staples (oil, rice, spices) stay marked as at home.
 */
export function getItemsToClearForNewShop(
  status: ShopStatusMap,
  catalog: Readonly<Record<string, UkCatalogItem>>,
): string[] {
  return Object.entries(status)
    .filter(
      ([id, state]) =>
        state === "in_trolley" || (state === "have_at_home" && !catalog[id]?.isStorecupboardStaple),
    )
    .map(([id]) => id);
}
