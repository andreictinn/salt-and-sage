import { z } from "zod";
import type { RecipeContractV1 } from "./recipe.v1";

/** What the AI says it did with one ingredient line from the original recipe. */
export const ImportNoteSchema = z.object({
  /** Number of the line in the original recipe, starting at 1. */
  line: z.number().int(),
  original: z.string(),
  /** The catalogue ingredient used instead, or empty when it was left out. */
  cofidId: z.string(),
  /** Why it differs from the original. Empty when it is the same ingredient. */
  change: z.string(),
});
export type ImportNote = z.infer<typeof ImportNoteSchema>;

export interface ImportedIngredient {
  original: string;
  /** "unchecked": the AI never accounted for this line, so the cook has to. */
  status: "matched" | "swapped" | "left_out" | "unchecked";
  usedName: string | null;
  change: string;
}

export interface RecipeImport {
  recipe: RecipeContractV1;
  ingredients: ImportedIngredient[];
  /** False when the page had no recipe data, so the recipe was read from its text. */
  fromRecipeData: boolean;
}
