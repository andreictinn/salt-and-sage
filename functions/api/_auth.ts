export interface EdgeEnv {
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
  HOUSEHOLD_SYNC_TOKEN?: string;
}

const ALLOWED_ORIGINS = new Set([
  "https://localhost",
  "capacitor://localhost",
  "https://andreictinn.github.io",
]);

function resolveAllowedOrigin(request: Request): string | null {
  const origin = request.headers.get("Origin");
  if (!origin) return null;
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  if (/^https?:\/\/localhost(:\d+)?$/i.test(origin)) return origin;
  if (/^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(origin)) return origin;
  return null;
}

export function withCors(response: Response, request: Request): Response {
  const allowedOrigin = resolveAllowedOrigin(request);
  if (!allowedOrigin) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", allowedOrigin);
  headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, X-Household-Token");
  headers.set("Vary", "Origin");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function handleCorsPreflight(request: Request): Response {
  return withCors(new Response(null, { status: 204 }), request);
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
