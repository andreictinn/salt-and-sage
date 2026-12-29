/** Recipe data that sites publish for search engines (schema.org JSON-LD). Untrusted, like the rest of the page. */
export interface StructuredRecipe {
  title: string;
  servings: string;
  totalTime: string;
  ingredients: string[];
  steps: string[];
}

const MAX_ITEMS = 100;
const MAX_ITEM_CHARS = 400;
const MAX_DEPTH = 6;
const LD_JSON_SCRIPT = /<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi;

const ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  nbsp: " ",
  lt: "<",
  gt: ">",
  deg: "°",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
};

function cleanText(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value)
    .slice(0, MAX_ITEM_CHARS * 4)
    .replace(/&#(x[0-9a-f]{1,6}|\d{1,7});/gi, (_, code: string) => {
      const point = /^x/i.test(code) ? Number.parseInt(code.slice(1), 16) : Number(code);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/&([a-z]+\d*);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,;:!?])/g, "$1")
    .trim()
    .slice(0, MAX_ITEM_CHARS);
}

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null ? [] : [value];
}

function isRecipeNode(node: Record<string, unknown>): boolean {
  return asList(node["@type"]).some((t) => typeof t === "string" && /(^|\/)Recipe$/i.test(t));
}

/** Finds the first recipe with ingredients, whether it is top-level, in an array, or inside "@graph". */
function findRecipeNode(value: unknown, depth = 0): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || depth > MAX_DEPTH) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRecipeNode(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const node = value as Record<string, unknown>;
  if (isRecipeNode(node) && asList(node.recipeIngredient ?? node.ingredients).length > 0) return node;
  return findRecipeNode(node["@graph"] ?? node.mainEntity ?? node.mainEntityOfPage, depth + 1);
}

/** Steps come as text, a list of text, HowToStep objects, or HowToSection groups of steps. */
function readSteps(value: unknown, depth = 0): string[] {
  if (depth > MAX_DEPTH) return [];
  return asList(value).flatMap((item) => {
    if (typeof item !== "object" || item === null) return [cleanText(item)];
    const step = item as Record<string, unknown>;
    if (step.itemListElement) return readSteps(step.itemListElement, depth + 1);
    return [cleanText(step.text ?? step.name)];
  });
}

const tidy = (items: string[]) => items.filter(Boolean).slice(0, MAX_ITEMS);

function parseLenient(json: string): unknown {
  // Some sites leave raw line breaks inside the text, which strict JSON forbids
  // biome-ignore lint/suspicious/noControlCharactersInRegex: replacing the control characters is the point
  return JSON.parse(json.replace(/[\u0000-\u001F]+/g, " "));
}

export function extractStructuredRecipe(html: string): StructuredRecipe | null {
  for (const match of html.matchAll(LD_JSON_SCRIPT)) {
    let node: Record<string, unknown> | null = null;
    try {
      node = findRecipeNode(parseLenient(match[1] ?? ""));
    } catch {
      continue;
    }
    if (!node) continue;
    const ingredients = tidy(asList(node.recipeIngredient ?? node.ingredients).map(cleanText));
    if (ingredients.length === 0) continue;
    return {
      title: cleanText(node.name),
      servings: asList(node.recipeYield).map(cleanText).filter(Boolean).join(", "),
      totalTime: cleanText(node.totalTime ?? node.cookTime),
      ingredients,
      steps: tidy(readSteps(node.recipeInstructions)),
    };
  }
  return null;
}

/** Plain text for the AI. Ingredients come first so a length limit never cuts them off before the method. */
export function structuredRecipeToText(recipe: StructuredRecipe): string {
  return [
    `Title: ${recipe.title}`,
    `Serves: ${recipe.servings || "not stated"}`,
    `Time: ${recipe.totalTime || "not stated"}`,
    "Ingredients:",
    ...recipe.ingredients.map((line, i) => `[${i + 1}] ${line}`),
    "Method:",
    ...recipe.steps.map((step, i) => `(${i + 1}) ${step}`),
  ].join("\n");
}
