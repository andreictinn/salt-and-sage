import { z } from "zod";

export const SCHEMA_VERSION = "1.0" as const;

export const DinersModeSchema = z.enum(["just_me", "both_of_us", "partner_vegan"]);
export type DinersMode = z.infer<typeof DinersModeSchema>;

export const IngredientRoleSchema = z.enum([
  "shared_base", // Eaten by everyone (MUST be vegan when dinersMode !== "just_me")
  "omnivore_split", // Added only to Andrei's half in Split-Pan mode
  "vegan_split", // Added only to Partner's half in Split-Pan mode
]);

export const RecipeIngredientV1Schema = z.object({
  cofidId: z.string().min(1),
  ukIngredientName: z.string().min(1),
  rawWeightGrams: z.number().positive(),
  ukPackSizeHint: z.string().min(1),
  role: IngredientRoleSchema.default("shared_base"),
});

export const RecipeStepV1Schema = z.object({
  detailedInstruction: z.string().min(15),
  quickRecap: z.string().min(8),
  heatAndPanCue: z.string().min(4),
  sensoryDonenessCue: z.string().min(4),
  partnerSplitNote: z.string().optional(),
  timerSeconds: z.number().int().min(0).default(0),
});

export const RecipeContractV1Schema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.string().min(1),
  title: z.string().min(3),
  cuisine: z.string().min(2),
  heroEmoji: z.string().default("🍲"),
  cravingTags: z.array(z.string()),
  dinersMode: DinersModeSchema,
  sourceType: z.enum(["ai_generated", "web_curated", "share_sheet_clipped"]),
  sourceUrl: z.string().url().startsWith("https://").optional(),
  isBatchFriendly: z.boolean(),
  fridgeLifeDays: z.number().int().min(1).max(5),
  freezerFriendly: z.boolean(),
  batchKeepSeparateNote: z.string().min(5),
  reheatInstructions: z.string().min(5),
  prepTimeMins: z.number().int().min(5).max(360),
  defaultPortions: z.number().int().min(1).max(12),
  equipment: z.array(z.string()),
  ingredients: z.array(RecipeIngredientV1Schema).min(3),
  miseEnPlace: z.array(z.string().min(8)).min(2),
  steps: z.array(RecipeStepV1Schema).min(2),
});

export type RecipeContractV1 = z.infer<typeof RecipeContractV1Schema>;

const MAX_LIST_LENGTH = 200;

/**
 * True when any list is far longer than a real recipe's. Check before RecipeContractV1Schema, because
 * Zod 3 can run out of memory on huge lists (GHSA-mrhx-c7xc-m3w5).
 */
export function hasOversizedList(candidate: unknown): boolean {
  if (typeof candidate !== "object" || candidate === null) return false;
  return Object.values(candidate).some((v) => Array.isArray(v) && v.length > MAX_LIST_LENGTH);
}
