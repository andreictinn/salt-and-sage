import type { ImportedIngredient, RecipeImport } from "../contracts/recipeImport.v1";

interface ImportReviewProps {
  imported: RecipeImport;
  replacingTitle: string | null;
  onSave: () => void;
  onDiscard: () => void;
}

const STATUS_TEXT: Record<ImportedIngredient["status"], string> = {
  matched: "Used as",
  swapped: "Swapped for",
  left_out: "Left out",
  unchecked: "Not accounted for: check the recipe",
};

function IngredientLine({ item }: { item: ImportedIngredient }) {
  return (
    <li className="py-1 border-b border-[var(--ks-border)]">
      <div className="font-semibold">{item.original}</div>
      <div className="ks-muted">
        {STATUS_TEXT[item.status]}
        {item.usedName ? ` ${item.usedName}` : ""}
        {item.change ? ` (${item.change})` : ""}
      </div>
    </li>
  );
}

/** Shows an imported recipe before anything is saved, with every ingredient that changed. */
export function ImportReview({ imported, replacingTitle, onSave, onDiscard }: ImportReviewProps) {
  const { recipe, ingredients, fromRecipeData } = imported;
  const changed = ingredients.filter((i) => i.status !== "matched");
  const matched = ingredients.filter((i) => i.status === "matched");

  return (
    <dialog
      open
      className="fixed inset-0 m-0 h-full w-full max-h-none max-w-none border-0 bg-black/60 flex items-center justify-center p-3 z-50"
      aria-labelledby="import-review-title"
    >
      <div className="w-full max-w-lg max-h-[90dvh] ks-card p-5 flex flex-col gap-3 shadow-xl">
        <div>
          <h3 id="import-review-title" className="ks-heading font-bold text-base">
            Check this recipe before saving
          </h3>
          <p className="text-sm font-semibold mt-0.5">
            {recipe.heroEmoji} {recipe.title}
          </p>
          <p className="text-xs ks-muted">
            {recipe.defaultPortions} portions · {recipe.prepTimeMins} min
            {recipe.sourceUrl ? ` · ${new URL(recipe.sourceUrl).hostname}` : ""}
          </p>
        </div>

        <div className="overflow-y-auto space-y-3 text-xs">
          {changed.length > 0 ? (
            <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/50">
              <div className="font-bold">⚠️ Changed or missing ({changed.length})</div>
              <ul>
                {changed.map((item, i) => (
                  <IngredientLine key={`${i}-${item.original}`} item={item} />
                ))}
              </ul>
            </div>
          ) : (
            <p className="ks-subcard p-3">
              {ingredients.length > 0
                ? "✓ Every original ingredient was matched."
                : "⚠️ The original ingredients couldn't be compared, so check the list below carefully."}
            </p>
          )}
          {!fromRecipeData && (
            <p className="ks-subcard p-3">
              This was read from plain text, so ingredients may have been missed. Compare it with the
              original.
            </p>
          )}

          <div>
            <div className="font-bold">Ingredients in the saved recipe</div>
            <ul>
              {recipe.ingredients.map((ing) => (
                <li
                  key={`${ing.cofidId}-${ing.role}`}
                  className="flex justify-between py-1 border-b border-[var(--ks-border)]"
                >
                  <span>
                    {ing.role === "omnivore_split" ? "👤 " : ing.role === "vegan_split" ? "🌱 " : ""}
                    {ing.ukIngredientName}
                  </span>
                  <span className="font-mono font-bold">{Math.round(ing.rawWeightGrams)}g</span>
                </li>
              ))}
            </ul>
          </div>

          {matched.length > 0 && (
            <details>
              <summary className="font-bold cursor-pointer">Matched ingredients ({matched.length})</summary>
              <ul>
                {matched.map((item, i) => (
                  <IngredientLine key={`${i}-${item.original}`} item={item} />
                ))}
              </ul>
            </details>
          )}

          <details>
            <summary className="font-bold cursor-pointer">Method ({recipe.steps.length} steps)</summary>
            <ol className="list-decimal pl-4 space-y-1">
              {recipe.steps.map((step) => (
                <li key={step.detailedInstruction}>
                  {step.detailedInstruction.replace(
                    /\{([a-zA-Z0-9_]+)\}/g,
                    (_, id: string) =>
                      recipe.ingredients.find((i) => i.cofidId === id)?.ukIngredientName ?? id,
                  )}
                </li>
              ))}
            </ol>
          </details>
        </div>

        <div className="flex justify-end gap-2 text-xs">
          <button
            type="button"
            onClick={onDiscard}
            className="px-4 py-2 rounded-xl ks-btn-outline font-semibold"
          >
            Don't save
          </button>
          <button type="button" onClick={onSave} className="px-4 py-2 rounded-xl ks-btn-primary font-bold">
            {replacingTitle ? `Save and replace ${replacingTitle}` : "Save to this week"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
