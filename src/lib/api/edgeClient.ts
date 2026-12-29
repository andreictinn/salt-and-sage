import type { DinersMode, RecipeContractV1 } from "../../contracts/recipe.v1";
import type { HouseholdRecipeRecord } from "../../data/seedRecipes";
import type { PulledHouseholdSnapshot } from "../../db/client";
import type { CookLogEntry, OutboxMutation, ShopItemStatus, StudioPrefs } from "../storage/localDb";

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

/**
 * True for a full http(s) address. Anything else (such as a token pasted into the URL box) would be
 * treated as a path inside the app itself, which answers every request with its own home page.
 */
export function isUsableEdgeUrl(apiBaseUrl: string): boolean {
  try {
    const { protocol } = new URL(apiBaseUrl.trim());
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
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
    lastCookedAt: null,
    tweaks: [],
    lastFeel: null,
  };
}

async function requestEdgeJson<T>(
  config: EdgeConnectionConfig,
  method: "GET" | "POST",
  path: `/api/${string}`,
  isExpectedReply: (json: Record<string, unknown>) => boolean,
  body?: Record<string, unknown>,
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

  // An empty URL is fine here: on the website the API lives at the same address as the app.
  if (config.apiBaseUrl.trim() && !isUsableEdgeUrl(config.apiBaseUrl)) {
    return {
      ok: false,
      mode: "error",
      message: "The Edge URL in Household & Sync isn't a web address. It should start with https://",
    };
  }

  try {
    const res = await fetchImpl(resolveEdgeEndpoint(config.apiBaseUrl, path), {
      method,
      headers: {
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
        "X-Household-Token": token,
      },
      ...(method === "POST" && body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) {
      const errMsg = typeof json?.error === "string" ? json.error : `Edge returned HTTP ${res.status}`;
      return { ok: false, mode: res.status === 503 ? "sandbox" : "error", message: errMsg };
    }
    // A 200 alone proves nothing: a wrong address can answer with a web page.
    if (!json || !isExpectedReply(json)) {
      return {
        ok: false,
        mode: "error",
        message: "No valid reply from the Salt & Sage server. Check the Edge URL in Household & Sync.",
      };
    }
    return { ok: true, data: json as T };
  } catch (err) {
    return {
      ok: false,
      mode: "error",
      message: err instanceof Error ? err.message : "Network request failed",
    };
  }
}

function hasRecipe(json: Record<string, unknown>): boolean {
  return typeof json.recipe === "object" && json.recipe !== null;
}

export async function clipRecipeViaEdge(
  config: EdgeConnectionConfig,
  params: { url?: string; rawText?: string; dinersMode: DinersMode },
  fetchImpl?: typeof fetch,
): Promise<EdgeResult<{ recipe: RecipeContractV1 }>> {
  return requestEdgeJson<{ recipe: RecipeContractV1 }>(
    config,
    "POST",
    "/api/clip",
    hasRecipe,
    {
      ...(params.url ? { url: params.url } : {}),
      ...(params.rawText ? { rawText: params.rawText } : {}),
      dinersMode: params.dinersMode,
      provider: mapProviderToEdge(config.provider),
    },
    fetchImpl,
  );
}

export async function generateDishViaEdge(
  config: EdgeConnectionConfig,
  params: { dinersMode: DinersMode; cravingPrompt: string },
  fetchImpl?: typeof fetch,
): Promise<EdgeResult<{ recipe: RecipeContractV1 }>> {
  return requestEdgeJson<{ recipe: RecipeContractV1 }>(
    config,
    "POST",
    "/api/generate",
    hasRecipe,
    {
      dinersMode: params.dinersMode,
      cravingPrompt: params.cravingPrompt,
      provider: mapProviderToEdge(config.provider),
    },
    fetchImpl,
  );
}

export async function pullHouseholdViaEdge(
  config: EdgeConnectionConfig,
  fetchImpl?: typeof fetch,
): Promise<EdgeResult<{ ok: boolean } & PulledHouseholdSnapshot>> {
  return requestEdgeJson<{ ok: boolean } & PulledHouseholdSnapshot>(
    config,
    "GET",
    "/api/sync",
    (json) => json.ok === true && Array.isArray(json.recipes) && Array.isArray(json.cookLogs),
    undefined,
    fetchImpl,
  );
}

export async function syncHouseholdViaEdge(
  config: EdgeConnectionConfig,
  params: {
    recipes?: Array<
      | RecipeContractV1
      | Pick<
          HouseholdRecipeRecord,
          | "contract"
          | "saved"
          | "tier"
          | "partnerVerdict"
          | "rankOrder"
          | "timesCooked"
          | "lastCookedAt"
          | "tweaks"
          | "lastFeel"
        >
    >;
    shoppingStates?: Array<{ ingredientKey: string; status: ShopItemStatus }>;
    cookLogs?: CookLogEntry[];
    studioPrefs?: StudioPrefs;
  },
  fetchImpl?: typeof fetch,
): Promise<EdgeResult<{ ok: boolean; syncedAt: number }>> {
  return requestEdgeJson<{ ok: boolean; syncedAt: number }>(
    config,
    "POST",
    "/api/sync",
    (json) => json.ok === true && typeof json.syncedAt === "number",
    params as Record<string, unknown>,
    fetchImpl,
  );
}

export function extractOutboxSyncPayload(mutations: readonly OutboxMutation[]): {
  shoppingStates: Array<{ ingredientKey: string; status: ShopItemStatus }>;
  recipes: RecipeContractV1[];
} {
  const latestByIngredient = new Map<string, ShopItemStatus>();
  const latestRecipeById = new Map<string, RecipeContractV1>();
  for (const m of mutations) {
    if (m.entity === "shopping_status") {
      try {
        const parsed = JSON.parse(m.payloadJson) as { cofidId?: string; nextStatus?: ShopItemStatus };
        if (parsed.cofidId && parsed.nextStatus) {
          latestByIngredient.set(parsed.cofidId, parsed.nextStatus);
        }
      } catch {
        // Ignore malformed outbox row
      }
    } else if (m.entity === "recipe_upsert") {
      try {
        const parsed = JSON.parse(m.payloadJson) as { contract?: RecipeContractV1 };
        if (parsed.contract?.id) {
          latestRecipeById.set(parsed.contract.id, parsed.contract);
        }
      } catch {
        // Ignore malformed outbox row
      }
    }
  }
  return {
    shoppingStates: Array.from(latestByIngredient.entries()).map(([ingredientKey, status]) => ({
      ingredientKey,
      status,
    })),
    recipes: Array.from(latestRecipeById.values()),
  };
}
