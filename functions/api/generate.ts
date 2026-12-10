import recipeJsonSchema from "../../schemas/recipe.v1.json";
import type { DinersMode } from "../../src/contracts/recipe.v1";
import { UK_COFID_CATALOG } from "../../src/data/cofidUkCatalog";
import { createTursoClient, getCooldownTitlesSince, upsertValidatedRecipe } from "../../src/db/client";
import { type SupportedProvider, generateValidatedRecipe } from "../../src/lib/ai/client";
import { type EdgeEnv, handleCorsPreflight, verifyHouseholdToken, withCors } from "./_auth";

interface GenerateRequestBody {
  dinersMode?: DinersMode;
  cravingPrompt?: string;
  provider?: SupportedProvider;
  systemPromptMarkdown: string;
  householdProfileMarkdown: string;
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

  const body = (await context.request.json()) as GenerateRequestBody;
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

  const recipe = await generateValidatedRecipe({
    config: { provider, apiKey },
    systemInstructionMarkdown: `${body.systemPromptMarkdown}\n\n---\n\n${body.householdProfileMarkdown}`,
    userPayloadJson: JSON.stringify({
      dinersMode: body.dinersMode ?? "both_of_us",
      cravingPrompt: body.cravingPrompt ?? "Proactive high-umami weekly discovery",
      availableCofidIds: Object.keys(UK_COFID_CATALOG),
      cooldownExclusions: cooldownTitles,
    }),
    recipeJsonSchema: recipeJsonSchema as Record<string, unknown>,
    gateContext: {
      knownCofidIds: new Set(Object.keys(UK_COFID_CATALOG)),
      ownedEquipment: new Set([
        "air_fryer",
        "rice_cooker",
        "cast_iron",
        "slow_cooker",
        "instant_pot",
        "blender",
      ]),
      cooldownTitles,
    },
  });

  if (db) {
    await upsertValidatedRecipe(db, recipe);
  }

  return withCors(Response.json({ recipe }), context.request);
}
