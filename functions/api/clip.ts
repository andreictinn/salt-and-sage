import recipeJsonSchema from "../../schemas/recipe.v1.json";
import { RecipeContractV1Schema } from "../../src/contracts/recipe.v1";
import type { RecipeImport } from "../../src/contracts/recipeImport.v1";
import { UK_COFID_CATALOG } from "../../src/data/cofidUkCatalog";
import { createTursoClient, getCooldownTitlesSince } from "../../src/db/client";
import { CLIP_RECIPE_PROMPT_MD, HOUSEHOLD_PROFILE_MD } from "../../src/generated/prompts";
import { type SupportedProvider, generateValidatedRecipe } from "../../src/lib/ai/client";
import { describeAiFailure } from "../../src/lib/ai/failures";
import { buildImportReport, withImportNotes, withNewId } from "../../src/lib/recipes/importReport";
import { extractStructuredRecipe, structuredRecipeToText } from "../../src/lib/recipes/structuredRecipe";
import {
  HOUSEHOLD_OWNED_EQUIPMENT,
  wrapUntrustedRecipeWebContent,
} from "../../src/lib/validators/recipeGate";
import { type EdgeEnv, handleCorsPreflight, verifyHouseholdToken, withCors } from "./_auth";
import { BodyError, readJsonBody } from "./_body";

interface ClipRequestBody {
  url?: string;
  rawText?: string;
  dinersMode?: "just_me" | "both_of_us" | "partner_vegan";
  provider?: SupportedProvider;
}

/** Recipe data often sits near the end of a long page. */
const MAX_RECIPE_DATA_CHARS = 2_000_000;
const MAX_FETCH_CHARS = 250_000;
const PAGE_TIMEOUT_MS = 12_000;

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

  try {
    const body = await readJsonBody<ClipRequestBody>(context.request, 256_000);
    const trimmedUrl = body?.url?.trim() ?? "";
    const trimmedRawText = body?.rawText?.trim() ?? "";

    if (!trimmedUrl && !trimmedRawText) {
      return withCors(
        Response.json(
          { error: "Provide either a public https:// recipe URL or pasted recipe text." },
          { status: 400 },
        ),
        context.request,
      );
    }

    if (trimmedUrl && !isAllowedPublicHttpsUrl(trimmedUrl)) {
      return withCors(
        Response.json(
          { error: "Invalid URL: only public https:// recipe URLs are allowed." },
          { status: 400 },
        ),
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

    let safeDelimitedPayload: string;
    let sourceIngredients: string[] | null = null;
    if (trimmedUrl) {
      const upstream = await fetch(trimmedUrl, {
        headers: { "User-Agent": "SaltAndSageRecipeClipper/1.0" },
        signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
      });
      if (!upstream.ok) {
        return withCors(
          Response.json({ error: `Upstream recipe page returned HTTP ${upstream.status}.` }, { status: 502 }),
          context.request,
        );
      }
      const contentType = upstream.headers.get("content-type") ?? "";
      if (contentType && !/text\/|application\/(xhtml\+xml|json|ld\+json)/i.test(contentType)) {
        return withCors(
          Response.json({ error: `Unsupported recipe content type: ${contentType}` }, { status: 415 }),
          context.request,
        );
      }

      const rawHtml = await upstream.text();
      const structured = extractStructuredRecipe(rawHtml.slice(0, MAX_RECIPE_DATA_CHARS));
      const pageHtml = rawHtml.slice(0, MAX_FETCH_CHARS);
      sourceIngredients = structured?.ingredients ?? null;
      // Some sites publish the ingredients without the method, so the page text fills that gap
      const source = !structured
        ? pageHtml
        : structured.steps.length > 0
          ? structuredRecipeToText(structured)
          : `${structuredRecipeToText(structured)}\nPage text: ${pageHtml}`;
      safeDelimitedPayload = wrapUntrustedRecipeWebContent(source, 8000);
    } else {
      safeDelimitedPayload = wrapUntrustedRecipeWebContent(trimmedRawText, 8000);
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
      systemInstructionMarkdown: `${CLIP_RECIPE_PROMPT_MD}\n\n---\n\n${HOUSEHOLD_PROFILE_MD}`,
      userPayloadJson: JSON.stringify({
        ...(trimmedUrl ? { sourceUrl: trimmedUrl } : {}),
        dinersMode: body.dinersMode ?? "both_of_us",
        availableCofidIds: Object.keys(UK_COFID_CATALOG),
        untrustedWebPayload: safeDelimitedPayload,
      }),
      recipeJsonSchema: withImportNotes(recipeJsonSchema as Record<string, unknown>),
      gateContext: {
        catalog: UK_COFID_CATALOG,
        ownedEquipment: HOUSEHOLD_OWNED_EQUIPMENT,
        cooldownTitles,
      },
    });

    // Nothing is saved here: the cook checks the recipe first, and the app syncs it once they keep it
    const recipe = withNewId(
      RecipeContractV1Schema.parse(trimmedUrl ? { ...draft, sourceUrl: new URL(trimmedUrl).href } : draft),
    );
    const result: RecipeImport = {
      recipe,
      ingredients: buildImportReport(draft, recipe, sourceIngredients),
      fromRecipeData: sourceIngredients !== null,
    };
    return withCors(Response.json(result), context.request);
  } catch (err) {
    if (err instanceof BodyError) {
      return withCors(Response.json({ error: err.message }, { status: err.status }), context.request);
    }
    const { status, message } = describeAiFailure(err, "Failed to clip recipe.");
    return withCors(Response.json({ error: message }, { status }), context.request);
  }
}
