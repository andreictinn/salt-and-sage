import { GoogleGenAI } from "@google/genai";
import type { RecipeContractV1 } from "../../contracts/recipe.v1";
import { type RecipeGateContext, validateRecipePokaYoke } from "../validators/recipeGate";
import { retryWhenBusy } from "./failures";

/** The one place to change the recipe model. Check Google's list of supported, free-tier models first. */
export const GEMINI_MODEL = "gemini-3.5-flash-lite";

/** Covers the first draft and the repair together. Shorter than the app's own wait, so its reply arrives. */
const RECIPE_DEADLINE_MS = 60_000;

export type SupportedProvider = "gemini" | "claude" | "openai";

export interface LlmAdapterConfig {
  provider: SupportedProvider;
  apiKey: string;
  modelOverride?: string;
}

export interface StructuredRecipeCallInput {
  config: LlmAdapterConfig;
  /** Loaded from config/prompts/*.md + config/household_profile.md — ZERO hardcoded prompts in TS */
  systemInstructionMarkdown: string;
  userPayloadJson: string;
  /** Loaded from schemas/recipe.v1.json */
  recipeJsonSchema: Record<string, unknown>;
  gateContext: RecipeGateContext;
}

async function invokeProviderJson(
  cfg: LlmAdapterConfig,
  systemMarkdown: string,
  userPrompt: string,
  jsonSchema: Record<string, unknown>,
  signal: AbortSignal,
): Promise<unknown> {
  if (cfg.provider === "gemini") {
    const ai = new GoogleGenAI({ apiKey: cfg.apiKey });
    const response = await retryWhenBusy(
      () =>
        ai.models.generateContent({
          model: cfg.modelOverride ?? GEMINI_MODEL,
          contents: userPrompt,
          config: {
            systemInstruction: systemMarkdown,
            responseMimeType: "application/json",
            responseSchema: jsonSchema,
            abortSignal: signal,
          },
        }),
      signal,
    );
    return JSON.parse(response.text ?? "{}");
  }

  if (cfg.provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({
        model: cfg.modelOverride ?? "gpt-4.1",
        messages: [
          { role: "system", content: systemMarkdown },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
      }),
    });
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
  }

  // Thin fetch fallback for Anthropic Claude
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: cfg.modelOverride ?? "claude-sonnet-4-20250514",
      max_tokens: 4096,
      system: systemMarkdown,
      messages: [{ role: "user", content: `${userPrompt}\n\nReturn strictly valid JSON matching schema.` }],
    }),
  });
  const data = (await res.json()) as { content?: Array<{ text?: string }> };
  return JSON.parse(data.content?.[0]?.text ?? "{}");
}

/**
 * Executes inference-level structured generation + Layer-2 Poka-Yoke Validation
 * with Max 1 Targeted Self-Repair Retry before throwing.
 */
export async function generateValidatedRecipe(input: StructuredRecipeCallInput): Promise<RecipeContractV1> {
  const signal = AbortSignal.timeout(RECIPE_DEADLINE_MS);
  const firstDraft = await invokeProviderJson(
    input.config,
    input.systemInstructionMarkdown,
    input.userPayloadJson,
    input.recipeJsonSchema,
    signal,
  );

  const firstCheck = validateRecipePokaYoke(firstDraft, input.gateContext);
  if (firstCheck.valid) {
    return firstDraft as RecipeContractV1;
  }

  // Targeted Auto-Repair (Max 1 Retry) feeding exact deterministic gate failures back
  const repairPrompt = JSON.stringify({
    originalRequest: JSON.parse(input.userPayloadJson),
    previousInvalidDraft: firstDraft,
    deterministicValidationErrorsToFix: firstCheck.errors,
  });

  const repairedDraft = await invokeProviderJson(
    input.config,
    input.systemInstructionMarkdown,
    repairPrompt,
    input.recipeJsonSchema,
    signal,
  );

  const secondCheck = validateRecipePokaYoke(repairedDraft, input.gateContext);
  if (!secondCheck.valid) {
    throw new Error(`Poka-Yoke Recipe Gate failed after retry: ${secondCheck.errors.join(" | ")}`);
  }

  return repairedDraft as RecipeContractV1;
}
