import householdProfileMd from "../../../config/household_profile.md?raw";
import clipRecipePromptMd from "../../../config/prompts/clip_recipe_url.md?raw";
import generateRecipePromptMd from "../../../config/prompts/generate_recipe.md?raw";
import type { DinersMode, RecipeContractV1 } from "../../contracts/recipe.v1";
import type { HouseholdRecipeRecord } from "../../data/seedRecipes";
import type { OutboxMutation, ShopItemStatus } from "../storage/localDb";

export type EdgeLlmProvider = "gemini" | "claude" | "openai";

export interface EdgeConnectionConfig {
  apiBaseUrl: string;
  syncToken: string;
  provider: EdgeLlmProvider;
}

export type EdgeResult<T> = { ok: true; data: T } | { ok: false; mode: "sandbox" | "error"; message: string };

const BANNER_GRADIENTS: Record<DinersMode, string> = {
  both_of_us: "linear-gradient(135deg, #276749 0%, #c85a32 100%)",
  partner_vegan: "linear-gradient(135deg, #1d5038 0%, #4f772d 100%)",
  just_me: "linear-gradient(135deg, #7f1d1d 0%, #d97706 100%)",
};

function mapProviderToEdge(provider: EdgeLlmProvider): "gemini" | "openai" | "anthropic" {
  return provider === "claude" ? "anthropic" : provider;
}

/**
 * Resolves an API path against an optional Cloudflare Pages origin (needed in Capacitor
 * where `window.location.origin` is `https://localhost` and on GitHub Pages).
 */
export function resolveEdgeEndpoint(apiBaseUrl: string, path: `/api/${string}`): string {
  const trimmed = apiBaseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return path;
  return `${trimmed}${path}`;
}

export function isEdgeArmed(config: Pick<EdgeConnectionConfig, "apiBaseUrl" | "syncToken">): boolean {
  if (!config.syncToken.trim()) return false;
  if (typeof window !== "undefined") {
    const origin = window.location.origin;
    const isRemoteAppShell =
      origin === "https://localhost" || origin === "capacitor://localhost" || origin.includes("github.io");
    if (isRemoteAppShell && !config.apiBaseUrl.trim()) {
      return false;
    }
  }
  return true;
}

export function buildHouseholdRecipeRecord(contract: RecipeContractV1): HouseholdRecipeRecord {
  return {
    contract,
    bannerGradient: BANNER_GRADIENTS[contract.dinersMode],
    flavorVector: { heat: 3, acid: 3, umami: 4, richness: 3, crunch: 3 },
    saved: false,
    tier: null,
    partnerVerdict: null,
    rankOrder: null,
    timesCooked: 0,
    lastCookedDaysAgo: null,
    tweaks: [],
    lastFeel: null,
  };
}

async function postEdgeJson<T>(
  config: EdgeConnectionConfig,
  path: `/api/${string}`,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<EdgeResult<T>> {
  const token = config.syncToken.trim();
  if (!token) {
    return {
      ok: false,
      mode: "sandbox",
      message:
        "Sandbox Mode active — add your Household Sync Token in Household & Sync to use live Edge AI/Turso.",
    };
  }
  if (!isEdgeArmed(config)) {
    return {
      ok: false,
      mode: "sandbox",
      message: "Set your Cloudflare Pages Edge URL in Household & Sync to reach /api/* from this device.",
    };
  }

  try {
    const res = await fetchImpl(resolveEdgeEndpoint(config.apiBaseUrl, path), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Household-Token": token,
      },
      body: JSON.stringify(body),
    });

    const json = (await res.json().catch(() => ({}))) as { error?: unknown } & T;
    if (!res.ok) {
      const errMsg = typeof json.error === "string" ? json.error : `Edge returned HTTP ${res.status}`;
      return { ok: false, mode: res.status === 503 ? "sandbox" : "error", message: errMsg };
    }
    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      mode: "error",
      message: err instanceof Error ? err.message : "Network request failed",
    };
  }
}

export async function clipRecipeViaEdge(
  config: EdgeConnectionConfig,
  params: { url: string; dinersMode: DinersMode },
  fetchImpl?: typeof fetch,
): Promise<EdgeResult<{ recipe: RecipeContractV1 }>> {
  return postEdgeJson<{ recipe: RecipeContractV1 }>(
    config,
    "/api/clip",
    {
      url: params.url,
      dinersMode: params.dinersMode,
      provider: mapProviderToEdge(config.provider),
      systemPromptMarkdown: clipRecipePromptMd,
    },
    fetchImpl,
  );
}

export async function generateDishViaEdge(
  config: EdgeConnectionConfig,
  params: { dinersMode: DinersMode; cravingPrompt: string },
  fetchImpl?: typeof fetch,
): Promise<EdgeResult<{ recipe: RecipeContractV1 }>> {
  return postEdgeJson<{ recipe: RecipeContractV1 }>(
    config,
    "/api/generate",
    {
      dinersMode: params.dinersMode,
      cravingPrompt: params.cravingPrompt,
      provider: mapProviderToEdge(config.provider),
      systemPromptMarkdown: generateRecipePromptMd,
      householdProfileMarkdown: householdProfileMd,
    },
    fetchImpl,
  );
}

export async function syncHouseholdViaEdge(
  config: EdgeConnectionConfig,
  params: {
    recipes?: RecipeContractV1[];
    shoppingStates?: Array<{ ingredientKey: string; status: ShopItemStatus }>;
  },
  fetchImpl?: typeof fetch,
): Promise<EdgeResult<{ ok: boolean; syncedAt: number }>> {
  return postEdgeJson<{ ok: boolean; syncedAt: number }>(config, "/api/sync", params, fetchImpl);
}

export function extractOutboxSyncPayload(mutations: readonly OutboxMutation[]): {
  shoppingStates: Array<{ ingredientKey: string; status: ShopItemStatus }>;
} {
  const latestByIngredient = new Map<string, ShopItemStatus>();
  for (const m of mutations) {
    if (m.entity !== "shopping_status") continue;
    try {
      const parsed = JSON.parse(m.payloadJson) as { cofidId?: string; nextStatus?: ShopItemStatus };
      if (parsed.cofidId && parsed.nextStatus) {
        latestByIngredient.set(parsed.cofidId, parsed.nextStatus);
      }
    } catch {
      // Ignore malformed outbox row
    }
  }
  return {
    shoppingStates: Array.from(latestByIngredient.entries()).map(([ingredientKey, status]) => ({
      ingredientKey,
      status,
    })),
  };
}
