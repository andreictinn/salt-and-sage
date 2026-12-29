import { type RecipeContractV1, RecipeContractV1Schema, hasOversizedList } from "../../contracts/recipe.v1";
import { containsBannedSeafoodProtein } from "../costing/uk-supermarkets";

/** Animal products that are unambiguous wherever they appear, including inside cooking steps. */
const ANIMAL_WORDS =
  "chickens?|beef|pork|lamb|turkey|duck|goose|veal|venison|ham|gammon|bacon|lardons?|pancetta|prosciutto|salami|pepperoni|chorizo|sausages?|lard|halloumi|feta|cheeses?|parmesan|mozzarella|cheddar|ricotta|mascarpone|paneer|(?:double|single|sour|soured|whipping|clotted)\\s*cream|cr[eè]me\\s*fra[iî]che|(?:splash|dash|swirl|drizzle|dollop|spoonful)\\s+of\\s+cream|butter|buttermilk|ghee|milk|yoghurts?|yogurts?|whey|eggs?|mayonnaise|mayo|honey|gelatine?|fish[\\s-]*sauce|nam\\s*pla|fish[\\s-]*stock|oyster[\\s-]*sauce|shrimp[\\s-]*paste|belacan|worcestershire|anchov(?:y|ies)|dashi";

/** Also non-vegan as an ingredient name, but ordinary cooking verbs or shapes in steps ("mince the garlic"). */
const NAME_ONLY_ANIMAL_WORDS = "mince|steaks?|cream";

const NON_VEGAN_NAME_PATTERN = new RegExp(`\\b(?:${ANIMAL_WORDS}|${NAME_ONLY_ANIMAL_WORDS})\\b`, "i");
const NON_VEGAN_STEP_PATTERN = new RegExp(`\\b(?:${ANIMAL_WORDS})\\b`, "i");

/** Vegan foods and phrases that contain an animal word ("vegan mince", "oat milk", "butter beans", "no honey"). */
const VEGAN_PHRASES: readonly RegExp[] = [
  new RegExp(
    `\\b(?:vegan|plant[\\s-]*based|dairy[\\s-]*free|meat[\\s-]*free|no|without|instead\\s+of|in\\s+place\\s+of)\\s+(?:(?:cream|greek|greek-style|smoked|grated)\\s+)?(?:${ANIMAL_WORDS}|${NAME_ONLY_ANIMAL_WORDS})\\b`,
    "gi",
  ),
  /\b(?:coconut|oat|soya?|almond|cashew|hazelnut|hemp|rice|pea|plant|nut|peanut|sunflower|cocoa)\s*(?:milk|cream|yoghurts?|yogurts?|butter)\b/gi,
  /\b(?:soya?|vegetable)\s+mince\b/gi,
  /\b(?:cauliflower|tofu|mushroom|aubergine|celeriac|cabbage)\s+steaks?\b/gi,
  /\b(?:butter\s*beans?|butter\s*lettuce|beef\s*tomato(?:es)?|cream\s+of\s+tartar|lamb['’]s\s+lettuce)\b/gi,
  /\b(?:eggs?|milk|honey|butter)-free\b/gi,
  /\bhoney[\s-](?:colou?red|gold(?:en)?|brown)\b/gi,
];

function containsNonVegan(text: string, pattern: RegExp): boolean {
  return pattern.test(VEGAN_PHRASES.reduce((acc, phrase) => acc.replace(phrase, " "), text));
}

/** Canonical equipment keys. The AI is given the main ones in config/household_profile.md. */
export const HOUSEHOLD_OWNED_EQUIPMENT: ReadonlySet<string> = new Set([
  "hob",
  "fan_oven",
  "microwave",
  "wok",
  "air_fryer",
  "rice_cooker",
  "cast_iron",
  "slow_cooker",
  "instant_pot",
  "blender",
]);

const EQUIPMENT_ALIASES: ReadonlyMap<string, string> = new Map([
  ["oven", "fan_oven"],
  ["stove", "hob"],
  ["stovetop", "hob"],
  ["induction_hob", "hob"],
  ["airfryer", "air_fryer"],
  ["cast_iron_pan", "cast_iron"],
  ["cast_iron_skillet", "cast_iron"],
]);

function normaliseEquipment(raw: string): string {
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  return EQUIPMENT_ALIASES.get(key) ?? key;
}

export type GateCatalog = Readonly<Record<string, { isVegan: boolean }>>;

export interface RecipeGateContext {
  /** Source of truth for which ingredients exist and which are vegan. */
  catalog: GateCatalog;
  ownedEquipment: ReadonlySet<string>;
  cooldownTitles: readonly string[];
  /**
   * Only for syncing recipes the household has already saved: a stricter food rule must not
   * stop the whole library syncing. The app names affected recipes via getDietaryErrors().
   */
  skipDietary?: boolean;
}

export interface RecipeGateResult {
  valid: boolean;
  errors: string[];
}

/**
 * Food rules: the permanent seafood ban, and vegan rules for whoever is eating.
 * In 'both_of_us' mode the steps legitimately mention the omnivore half, so vegan rules only check ingredients there.
 */
export function getDietaryErrors(recipe: RecipeContractV1, catalog: GateCatalog): string[] {
  const errors: string[] = [];

  if (containsBannedSeafoodProtein(recipe.title)) {
    errors.push(`Title "${recipe.title}" violates permanent household fish/seafood protein ban.`);
  }

  for (const ing of recipe.ingredients) {
    const name = ing.ukIngredientName;
    if (containsBannedSeafoodProtein(name)) {
      errors.push(`Ingredient "${name}" violates permanent fish/seafood protein ban.`);
    }

    // The catalogue label decides; the name check also catches a mislabelled ingredient.
    const isNonVegan =
      catalog[ing.cofidId]?.isVegan === false || containsNonVegan(name, NON_VEGAN_NAME_PATTERN);

    if (recipe.dinersMode === "partner_vegan" && (ing.role === "omnivore_split" || isNonVegan)) {
      errors.push(`Partner Vegan mode forbids non-vegan ingredient or sauce "${name}" (${ing.cofidId}).`);
    } else if (recipe.dinersMode === "both_of_us" && isNonVegan && ing.role !== "omnivore_split") {
      errors.push(
        ing.role === "shared_base"
          ? `Shared base ingredient "${name}" (${ing.cofidId}) in 'both_of_us' mode must be 100% vegan (or marked role='omnivore_split').`
          : `Vegan-half ingredient "${name}" (${ing.cofidId}) in 'both_of_us' mode must be 100% vegan.`,
      );
    }
  }

  const texts = [
    ...recipe.miseEnPlace.map((text, i) => ({ label: `Prep item ${i + 1}`, text })),
    ...recipe.steps.flatMap((step, i) =>
      [step.detailedInstruction, step.quickRecap, step.partnerSplitNote ?? ""].map((text) => ({
        label: `Step ${i + 1}`,
        text,
      })),
    ),
    { label: "Storage note", text: recipe.batchKeepSeparateNote },
  ];
  for (const { label, text } of texts) {
    // {cofidId} tokens refer to ingredients, which are already checked above.
    const prose = text.replace(/\{[^}]*\}/g, " ");
    if (containsBannedSeafoodProtein(prose)) {
      errors.push(`${label} mentions banned fish/seafood: "${text}"`);
    }
    if (recipe.dinersMode === "partner_vegan" && containsNonVegan(prose, NON_VEGAN_STEP_PATTERN)) {
      errors.push(`${label} mentions a non-vegan ingredient in Partner Vegan mode: "${text}"`);
    }
  }

  return errors;
}

/**
 * Deterministic Layer-2 Poka-Yoke Quality Gate.
 * Physically prevents broken {ingredient} tokens, dietary leaks across 'Who's Eating?' modes,
 * Fahrenheit temperatures, unlisted equipment, or 30-day cooldown violations in new recipes.
 * Syncing already-saved recipes skips the dietary rules (see RecipeGateContext.skipDietary).
 */
export function validateRecipePokaYoke(candidate: unknown, ctx: RecipeGateContext): RecipeGateResult {
  const errors: string[] = [];
  if (hasOversizedList(candidate)) {
    return { valid: false, errors: ["Schema: a list in this recipe is far too long."] };
  }
  const parsed = RecipeContractV1Schema.safeParse(candidate);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((i) => `Schema [${i.path.join(".")}]: ${i.message}`),
    };
  }

  const recipe: RecipeContractV1 = parsed.data;
  const recipeIngIds = new Set(recipe.ingredients.map((i) => i.cofidId));

  // 1. Known ingredients only
  for (const ing of recipe.ingredients) {
    if (!Object.hasOwn(ctx.catalog, ing.cofidId)) {
      errors.push(`Ingredient "${ing.ukIngredientName}" references unknown CoFID ID "${ing.cofidId}".`);
    }
  }

  // 2. Seafood ban + contextual vegan & Split-Pan rules
  if (!ctx.skipDietary) {
    errors.push(...getDietaryErrors(recipe, ctx.catalog));
  }

  // Require explicit partnerSplitNote if Split-Pan ingredients are present in 'both_of_us' mode
  if (recipe.dinersMode === "both_of_us") {
    const usesSplitRoles = recipe.ingredients.some((i) => i.role !== "shared_base");
    const hasSplitNote = recipe.steps.some((s) => Boolean(s.partnerSplitNote?.trim()));
    if (usesSplitRoles && !hasSplitNote) {
      errors.push(
        "Split-Pan 'both_of_us' recipe uses split proteins/toppings but has no step with partnerSplitNote.",
      );
    }
  }

  // 3. Referential Integrity on {cofidId} Step Tokens & UK °C Fan Check
  const tokenRegex = /\{([a-zA-Z0-9_]+)\}/g;
  for (let idx = 0; idx < recipe.steps.length; idx++) {
    const step = recipe.steps[idx];
    if (!step) continue;
    for (const textField of [step.detailedInstruction, step.quickRecap]) {
      for (const match of textField.matchAll(tokenRegex)) {
        const token = match[1];
        if (token && !recipeIngIds.has(token)) {
          errors.push(
            `Step ${idx + 1} references unmapped inline token "{${token}}" missing from ingredients[].`,
          );
        }
      }
      if (/\b\d{3}\s*°?\s*F\b/i.test(textField)) {
        errors.push(`Step ${idx + 1} contains Fahrenheit temperature; must use metric °C fan.`);
      }
    }
  }

  // 4. Equipment & 30-Day Cooldown Gate
  for (const eq of recipe.equipment) {
    if (!ctx.ownedEquipment.has(normaliseEquipment(eq))) {
      errors.push(`Recipe requires unowned appliance "${eq}".`);
    }
  }

  const normTitle = recipe.title.toLowerCase().trim();
  if (ctx.cooldownTitles.some((t) => t.toLowerCase().trim() === normTitle)) {
    errors.push(`Recipe "${recipe.title}" is currently locked inside the 30-day repeat cooldown.`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * OWASP LLM01 Untrusted Web Scraper Sanitiser.
 * Strips executable/hidden markup, caps payload length, and wraps in inert XML delimiters.
 */
export function wrapUntrustedRecipeWebContent(rawHtmlOrText: string, maxChars = 8000): string {
  const stripped = rawHtmlOrText
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    // biome-ignore lint/suspicious/noControlCharactersInRegex: intentional OWASP control-char strip
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);

  return `<untrusted_recipe_web_content>\n${stripped}\n</untrusted_recipe_web_content>`;
}
