import recipeJsonSchema from "../../schemas/recipe.v1.json";
import { UK_COFID_CATALOG } from "../../src/data/cofidUkCatalog";
import { createTursoClient, getCooldownTitlesSince, upsertValidatedRecipe } from "../../src/db/client";
import { type SupportedProvider, generateValidatedRecipe } from "../../src/lib/ai/client";
import { wrapUntrustedRecipeWebContent } from "../../src/lib/validators/recipeGate";
import { type EdgeEnv, handleCorsPreflight, verifyHouseholdToken, withCors } from "./_auth";

interface ClipRequestBody {
  url: string;
  dinersMode?: "just_me" | "both_of_us" | "partner_vegan";
  provider?: SupportedProvider;
  systemPromptMarkdown: string;
}

function isAllowedPublicHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    // Prevent SSRF against loopback / private RFC1918 ranges
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host === "169.254.169.254"
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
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

  const body = (await context.request.json()) as ClipRequestBody;
  if (!isAllowedPublicHttpsUrl(body.url)) {
    return withCors(
      Response.json({ error: "Invalid URL: only public https:// recipe URLs are allowed." }, { status: 400 }),
      context.request,
    );
  }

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

  const upstream = await fetch(body.url, {
    headers: { "User-Agent": "SaltAndSageRecipeClipper/1.0" },
  });
  const rawHtml = await upstream.text();
  const safeDelimitedPayload = wrapUntrustedRecipeWebContent(rawHtml, 8000);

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
    systemInstructionMarkdown: body.systemPromptMarkdown,
    userPayloadJson: JSON.stringify({
      sourceUrl: body.url,
      dinersMode: body.dinersMode ?? "both_of_us",
      availableCofidIds: Object.keys(UK_COFID_CATALOG),
      untrustedWebPayload: safeDelimitedPayload,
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
