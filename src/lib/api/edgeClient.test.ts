import { describe, expect, it, vi } from "vitest";
import { withCors } from "../../../functions/api/_auth";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import {
  extractOutboxSyncPayload,
  generateDishViaEdge,
  pullHouseholdViaEdge,
  resolveEdgeEndpoint,
  syncHouseholdViaEdge,
} from "./edgeClient";

describe("Edge Client & Capacitor CORS", () => {
  it("stays in Sandbox Mode without hitting the network when syncToken is empty", async () => {
    const mockFetch = vi.fn();
    const res = await generateDishViaEdge(
      { apiBaseUrl: "https://salt-and-sage.pages.dev", syncToken: "", provider: "gemini" },
      { dinersMode: "both_of_us", cravingPrompt: "Fakeaway Night" },
      mockFetch as unknown as typeof fetch,
    );

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.mode).toBe("sandbox");
    }
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("resolves Edge endpoints cleanly with or without trailing slashes", () => {
    expect(resolveEdgeEndpoint("", "/api/sync")).toBe("/api/sync");
    expect(resolveEdgeEndpoint("https://salt-and-sage.pages.dev/", "/api/clip")).toBe(
      "https://salt-and-sage.pages.dev/api/clip",
    );
  });

  it("sends X-Household-Token and provider to /api/generate without client-supplied prompts", async () => {
    const sampleContract = SEED_HOUSEHOLD_RECIPES[0]?.contract;
    expect(sampleContract).toBeDefined();
    if (!sampleContract) return;

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ recipe: sampleContract }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const res = await generateDishViaEdge(
      {
        apiBaseUrl: "https://salt-and-sage.pages.dev",
        syncToken: "secret-household-token",
        provider: "claude",
      },
      { dinersMode: "both_of_us", cravingPrompt: "Smoky aubergine" },
      mockFetch as unknown as typeof fetch,
    );

    expect(res.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://salt-and-sage.pages.dev/api/generate");
    expect((init.headers as Record<string, string>)["X-Household-Token"]).toBe("secret-household-token");
    const parsedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(parsedBody.provider).toBe("anthropic");
    expect(parsedBody.systemPromptMarkdown).toBeUndefined();
    expect(parsedBody.householdProfileMarkdown).toBeUndefined();
  });

  it("pulls household snapshot via GET /api/sync", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          recipes: [],
          shoppingStates: [{ ingredientKey: "garlic", status: "have_at_home" }],
          cookLogs: [],
          studioPrefs: null,
          pulledAt: 12345,
        }),
        { status: 200 },
      ),
    );

    const res = await pullHouseholdViaEdge(
      { apiBaseUrl: "https://salt-and-sage.pages.dev", syncToken: "tok", provider: "gemini" },
      mockFetch as unknown as typeof fetch,
    );
    expect(res.ok).toBe(true);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://salt-and-sage.pages.dev/api/sync");
    expect(init.method).toBe("GET");
  });

  it("deduplicates offline shopping outbox mutations to latest status per ingredient", async () => {
    const payload = extractOutboxSyncPayload([
      {
        id: "m1",
        entity: "shopping_status",
        payloadJson: JSON.stringify({ cofidId: "garlic", nextStatus: "in_trolley" }),
        createdAt: 100,
      },
      {
        id: "m2",
        entity: "shopping_status",
        payloadJson: JSON.stringify({ cofidId: "garlic", nextStatus: "have_at_home" }),
        createdAt: 200,
      },
    ]);

    expect(payload.shoppingStates).toEqual([{ ingredientKey: "garlic", status: "have_at_home" }]);

    const mockFetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ ok: true, syncedAt: 999 }), { status: 200 }));
    const syncRes = await syncHouseholdViaEdge(
      { apiBaseUrl: "https://salt-and-sage.pages.dev", syncToken: "tok", provider: "gemini" },
      payload,
      mockFetch as unknown as typeof fetch,
    );
    expect(syncRes).toEqual({ ok: true, data: { ok: true, syncedAt: 999 } });
  });

  it("adds CORS headers for Capacitor and GitHub Pages origins only", () => {
    const capReq = new Request("https://salt-and-sage.pages.dev/api/sync", {
      headers: { Origin: "https://localhost" },
    });
    const capRes = withCors(Response.json({ ok: true }), capReq);
    expect(capRes.headers.get("Access-Control-Allow-Origin")).toBe("https://localhost");

    const evilReq = new Request("https://salt-and-sage.pages.dev/api/sync", {
      headers: { Origin: "https://evil.example.com" },
    });
    const evilRes = withCors(Response.json({ ok: true }), evilReq);
    expect(evilRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});
