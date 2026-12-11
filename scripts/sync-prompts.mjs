import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const householdProfileMd = fs.readFileSync(path.join(root, "config/household_profile.md"), "utf8");
const clipRecipePromptMd = fs.readFileSync(path.join(root, "config/prompts/clip_recipe_url.md"), "utf8");
const generateRecipePromptMd = fs.readFileSync(path.join(root, "config/prompts/generate_recipe.md"), "utf8");

const outDir = path.join(root, "src/generated");
fs.mkdirSync(outDir, { recursive: true });

const content = `// Auto-generated from config/household_profile.md and config/prompts/*.md by scripts/sync-prompts.mjs
// Do not edit directly — edit the Markdown files in config/ and run \`node scripts/sync-prompts.mjs\`.

export const HOUSEHOLD_PROFILE_MD = ${JSON.stringify(householdProfileMd)};
export const CLIP_RECIPE_PROMPT_MD = ${JSON.stringify(clipRecipePromptMd)};
export const GENERATE_RECIPE_PROMPT_MD = ${JSON.stringify(generateRecipePromptMd)};
`;

fs.writeFileSync(path.join(outDir, "prompts.ts"), content, "utf8");
console.log("Generated src/generated/prompts.ts from config/*.md");
