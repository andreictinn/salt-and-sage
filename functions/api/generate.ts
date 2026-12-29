import recipeJsonSchema from "../../schemas/recipe.v1.json";
import type { DinersMode } from "../../src/contracts/recipe.v1";
import { UK_COFID_CATALOG } from "../../src/data/cofidUkCatalog";
import { createTursoClient, getCooldownTitlesSince, upsertValidatedRecipe } from "../../src/db/client";
import { GENERATE_RECIPE_PROMPT_MD, HOUSEHOLD_PROFILE_MD } from "../../src/generated/prompts";
import { type SupportedProvider, generateValidatedRecipe } from "../../src/lib/ai/client";
import { describeAiFailure } from "../../src/lib/ai/failures";
import { withNewId } from "../../src/lib/recipes/importReport";
import { HOUSEHOLD_OWNED_EQUIPMENT } from "../../src/lib/validators/recipeGate";
import { type EdgeEnv, handleCorsPreflight, verifyHouseholdToken, withCors } from "./_auth";
import { BodyError, readJsonBody } from "./_body";

interface GenerateRequestBody {
  dinersMode?: DinersMode;
  cravingPrompt?: string;
  provider?: SupportedProvider;
}

export async function onRequestOptions(context: { request: Request }): Promise<Response> {
  return handleCorsPreflight(context.request);
}

export async function onRequestPost(context: {
  request: Request;
  env: EdgeEnv;
}): Promise<Response> {
  const authErr = verifyHouseholdToken(context.request, context.env);
  if (authErr) return withCors(authErr, context.request);

  try {
    const body = await readJsonBody<GenerateRequestBody>(context.request, 16_000);
    const provider: SupportedProvider = body.provider ?? "gemini";
    const apiKey =
      provider === "gemini"
        ? context.env.GEMINI_API_KEY
        : provider === "openai"
          ? context.env.OPENAI_API_KEY
          : context.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
      return withCors(
        Response.json({ error: `Missing API key for provider: ${provider}` }, { status: 503 }),
        context.request,
      );
    }

    let cooldownTitles: string[] = [];
    const db = context.env.TURSO_DATABASE_URL
      ? createTursoClient({
          TURSO_DATABASE_URL: context.env.TURSO_DATABASE_URL,
          ...(context.env.TURSO_AUTH_TOKEN ? { TURSO_AUTH_TOKEN: context.env.TURSO_AUTH_TOKEN } : {}),
        })
      : null;

    if (db) {
      const thirtyDaysAgoMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
      cooldownTitles = await getCooldownTitlesSince(db, thirtyDaysAgoMs);
    }

    const draft = await generateValidatedRecipe({
      config: { provider, apiKey },
      systemInstructionMarkdown: `${GENERATE_RECIPE_PROMPT_MD}\n\n---\n\n${HOUSEHOLD_PROFILE_MD}`,
      userPayloadJson: JSON.stringify({
        dinersMode: body.dinersMode ?? "both_of_us",
        cravingPrompt: body.cravingPrompt ?? "Proactive high-umami weekly discovery",
        availableCofidIds: Object.keys(UK_COFID_CATALOG),
        cooldownExclusions: cooldownTitles,
      }),
      recipeJsonSchema: recipeJsonSchema as Record<string, unknown>,
      gateContext: {
        catalog: UK_COFID_CATALOG,
        ownedEquipment: HOUSEHOLD_OWNED_EQUIPMENT,
        cooldownTitles,
      },
    });

    const recipe = withNewId(draft);
    if (db) {
      await upsertValidatedRecipe(db, recipe);
    }

    return withCors(Response.json({ recipe }), context.request);
  } catch (err) {
    if (err instanceof BodyError) {
      return withCors(Response.json({ error: err.message }, { status: err.status }), context.request);
    }
    const { status, message } = describeAiFailure(err, "Failed to generate recipe.");
    return withCors(Response.json({ error: message }, { status }), context.request);
  }
}
