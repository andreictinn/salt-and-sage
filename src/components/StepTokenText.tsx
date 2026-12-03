import type { ReactNode } from "react";
import type { RecipeContractV1 } from "../contracts/recipe.v1";
import type { UkCatalogItem } from "../data/cofidUkCatalog";

interface StepTokenTextProps {
  text: string;
  recipe: RecipeContractV1;
  catalog: Readonly<Record<string, UkCatalogItem>>;
  targetPortions: number;
}

/**
 * OWASP LLM05 Compliant Inline Token Renderer.
 * Splits "{cofidId}" tokens into pure React elements — zero dangerouslySetInnerHTML.
 */
export function StepTokenText({ text, recipe, catalog, targetPortions }: StepTokenTextProps): ReactNode {
  const scale = targetPortions / Math.max(1, recipe.defaultPortions);
  const parts = text.split(/(\{[a-zA-Z0-9_]+\})/g);

  return (
    <>
      {parts.map((segment, idx) => {
        const key = `${idx}-${segment.slice(0, 8)}`;
        const match = /^\{([a-zA-Z0-9_]+)\}$/.exec(segment);
        const cofidId = match?.[1];
        if (!cofidId) {
          return <span key={key}>{segment}</span>;
        }
        const ing = recipe.ingredients.find((i) => i.cofidId === cofidId);
        const cat = catalog[cofidId];
        if (!ing || !cat) {
          return <span key={key}>{cofidId}</span>;
        }
        const scaledGrams = Math.round(ing.rawWeightGrams * scale);
        return (
          <strong key={key} className="px-1.5 py-0.5 rounded ks-badge font-semibold mx-0.5">
            {scaledGrams}g {cat.ukName.toLowerCase()}
          </strong>
        );
      })}
    </>
  );
}
