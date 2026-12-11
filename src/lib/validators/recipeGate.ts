import { type RecipeContractV1, RecipeContractV1Schema } from "../../contracts/recipe.v1";
import { containsBannedSeafoodProtein } from "../costing/uk-supermarkets";

const NON_VEGAN_SHARED_BASE_PATTERN =
  /\b(chicken|beef|pork|lamb|turkey|bacon|chorizo|mince|steak|halloumi|feta|cheese|cream|butter|milk|yoghurt|yogurt|egg|honey|fish\s*sauce|oyster\s*sauce|shrimp\s*paste|worcestershire|anchov)\b/i;

const PLANT_DAIRY_EXCEPTIONS =
  /\b(coconut\s*milk|oat\s*milk|soy\s*milk|plant\s*yoghurt|coconut\s*yoghurt|peanut\s*butter)\b/i;

export const HOUSEHOLD_OWNED_EQUIPMENT: ReadonlySet<string> = new Set([
  "air_fryer",
  "rice_cooker",
  "cast_iron",
  "slow_cooker",
  "instant_pot",
  "blender",
]);

export interface RecipeGateContext {
  knownCofidIds: ReadonlySet<string>;
  ownedEquipment: ReadonlySet<string>;
  cooldownTitles: readonly string[];
}

export interface RecipeGateResult {
  valid: boolean;
  errors: string[];
}

/**
 * Deterministic Layer-2 Poka-Yoke Quality Gate.
 * Physically prevents broken {ingredient} tokens, dietary leaks across 'Who's Eating?' modes,
 * Fahrenheit temperatures, unlisted equipment, or 30-day cooldown violations from entering the DB.
 */
export function validateRecipePokaYoke(candidate: unknown, ctx: RecipeGateContext): RecipeGateResult {
  const errors: string[] = [];
  const parsed = RecipeContractV1Schema.safeParse(candidate);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((i) => `Schema [${i.path.join(".")}]: ${i.message}`),
    };
  }

  const recipe: RecipeContractV1 = parsed.data;
  const recipeIngIds = new Set(recipe.ingredients.map((i) => i.cofidId));

  // 1. Permanent Household No-Seafood-Protein Gate (applies to ALL modes)
  if (containsBannedSeafoodProtein(recipe.title)) {
    errors.push(`Title "${recipe.title}" violates permanent household fish/seafood protein ban.`);
  }

  for (const ing of recipe.ingredients) {
    if (containsBannedSeafoodProtein(ing.ukIngredientName)) {
      errors.push(`Ingredient "${ing.ukIngredientName}" violates permanent fish/seafood protein ban.`);
    }
    if (!ctx.knownCofidIds.has(ing.cofidId)) {
      errors.push(`Ingredient "${ing.ukIngredientName}" references unknown CoFID ID "${ing.cofidId}".`);
    }

    // 2. Contextual Vegan & Split-Pan Household Gate
    if (recipe.dinersMode === "partner_vegan") {
      const cleaned = ing.ukIngredientName.replace(PLANT_DAIRY_EXCEPTIONS, "");
      if (ing.role === "omnivore_split" || NON_VEGAN_SHARED_BASE_PATTERN.test(cleaned)) {
        errors.push(`Partner Vegan mode forbids non-vegan ingredient or sauce "${ing.ukIngredientName}".`);
      }
    } else if (recipe.dinersMode === "both_of_us" && ing.role === "shared_base") {
      const cleaned = ing.ukIngredientName.replace(PLANT_DAIRY_EXCEPTIONS, "");
      if (NON_VEGAN_SHARED_BASE_PATTERN.test(cleaned)) {
        errors.push(
          `Shared base ingredient "${ing.ukIngredientName}" in 'both_of_us' mode must be 100% vegan (or marked role='omnivore_split').`,
        );
      }
    }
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
    if (!ctx.ownedEquipment.has(eq)) {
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
