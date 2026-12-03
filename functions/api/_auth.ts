export interface EdgeEnv {
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
  HOUSEHOLD_SYNC_TOKEN?: string;
}

/**
 * Protects household Turso mutations and free-tier LLM quota when deployed publicly.
 * Unauthenticated visitors stay safely in client-side Sandbox Mode.
 */
export function verifyHouseholdToken(request: Request, env: EdgeEnv): Response | null {
  const expected = env.HOUSEHOLD_SYNC_TOKEN?.trim();
  if (!expected) {
    return Response.json(
      { error: "Edge endpoint disabled: HOUSEHOLD_SYNC_TOKEN not configured (Sandbox Mode active)." },
      { status: 503 },
    );
  }

  const provided = request.headers.get("X-Household-Token")?.trim() ?? "";
  if (provided.length !== expected.length || provided !== expected) {
    return Response.json(
      { error: "Unauthorized: valid X-Household-Token required for household sync & AI endpoints." },
      { status: 401 },
    );
  }

  return null;
}
