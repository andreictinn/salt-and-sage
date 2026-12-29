import type { RecipeContractV1 } from "../../contracts/recipe.v1";
import { type ImportNote, ImportNoteSchema, type ImportedIngredient } from "../../contracts/recipeImport.v1";

const MAX_LINES = 100;
const MAX_TEXT = 300;

/** Asks the AI to account for every ingredient, alongside the normal recipe. */
export function withImportNotes(recipeSchema: Record<string, unknown>): Record<string, unknown> {
  return {
    ...recipeSchema,
    required: [...(recipeSchema.required as string[]), "importNotes"],
    properties: {
      ...(recipeSchema.properties as Record<string, unknown>),
      importNotes: {
        type: "array",
        items: {
          type: "object",
          required: ["line", "original", "cofidId", "change"],
          properties: {
            line: { type: "integer" },
            original: { type: "string" },
            cofidId: { type: "string" },
            change: { type: "string" },
          },
        },
      },
    },
  };
}

function readNotes(draft: unknown): ImportNote[] {
  const notes = (draft as { importNotes?: unknown } | null)?.importNotes;
  if (!Array.isArray(notes)) return [];
  return notes.slice(0, MAX_LINES).flatMap((note) => {
    const parsed = ImportNoteSchema.safeParse(note);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * Says what happened to each original ingredient. When the page's own list is known it decides which
 * lines exist, so an ingredient the AI skipped shows up instead of vanishing.
 */
export function buildImportReport(
  draft: unknown,
  recipe: RecipeContractV1,
  sourceIngredients: readonly string[] | null,
): ImportedIngredient[] {
  const notes = readNotes(draft);
  const names = new Map(recipe.ingredients.map((i) => [i.cofidId, i.ukIngredientName]));

  const describe = (original: string, note: ImportNote | undefined): ImportedIngredient => {
    if (!note) return { original, status: "unchecked", usedName: null, change: "" };
    const usedName = names.get(note.cofidId) ?? null;
    const change = note.change.trim().slice(0, MAX_TEXT);
    return { original, status: !usedName ? "left_out" : change ? "swapped" : "matched", usedName, change };
  };

  if (sourceIngredients) {
    return sourceIngredients.map((original, i) =>
      describe(
        original,
        notes.find((n) => n.line === i + 1),
      ),
    );
  }
  return notes.map((note) => describe(note.original.slice(0, MAX_TEXT), note));
}

/** A new recipe never shares an ID with a saved one, which would replace it and lose its rating. */
export function withNewId(recipe: RecipeContractV1, now: number = Date.now()): RecipeContractV1 {
  const base = recipe.id.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 60);
  return { ...recipe, id: `${base}_${now.toString(36)}` };
}
