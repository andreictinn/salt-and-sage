import { describe, expect, it, vi } from "vitest";
import { generateDishViaEdge } from "../api/edgeClient";
import { GEMINI_MODEL } from "./client";
import { describeAiFailure, retryWhenBusy } from "./failures";

const busy = Object.assign(new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}'), { status: 503 });
const limit = Object.assign(new Error('{"error":{"code":429}}'), { status: 429 });

describe("AI failures", () => {
  it("uses a supported model, not the one Google retired", () => {
    expect(GEMINI_MODEL).not.toBe("gemini-2.5-flash");
  });

  it("retries once when Google is busy", async () => {
    const call = vi.fn().mockRejectedValueOnce(busy).mockResolvedValueOnce("recipe");
    expect(await retryWhenBusy(call, new AbortController().signal, 0)).toBe("recipe");
    const stillBusy = vi.fn().mockRejectedValue(busy);
    await expect(retryWhenBusy(stillBusy, new AbortController().signal, 0)).rejects.toBe(busy);
    expect(stillBusy).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry a used-up free allowance or after time has run out", async () => {
    const overLimit = vi.fn().mockRejectedValue(limit);
    await expect(retryWhenBusy(overLimit, new AbortController().signal, 0)).rejects.toBe(limit);
    expect(overLimit).toHaveBeenCalledTimes(1);
    const late = vi.fn().mockRejectedValue(busy);
    await expect(retryWhenBusy(late, AbortSignal.abort(), 0)).rejects.toBe(busy);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it("explains failures in plain words", () => {
    expect(describeAiFailure(busy, "x")).toMatchObject({ status: 502 });
    expect(describeAiFailure(busy, "x").message).toMatch(/busy/i);
    expect(describeAiFailure(limit, "x").message).toMatch(/limit/i);
    expect(describeAiFailure(new DOMException("t", "TimeoutError"), "x").message).toMatch(/too long/i);
    expect(describeAiFailure(new Error("Gate failed"), "x").message).toBe("Gate failed");
    expect(describeAiFailure("?", "Fallback").message).toBe("Fallback");
  });

  it("gives up on a server that never answers", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const c = new AbortController();
      setTimeout(() => c.abort(new DOMException("t", "TimeoutError")), ms);
      return c.signal;
    });
    const hangs = ((_url: string, init?: RequestInit) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;
    const pending = generateDishViaEdge(
      { apiBaseUrl: "https://example.com", syncToken: "t", provider: "gemini" },
      { dinersMode: "just_me", cravingPrompt: "x" },
      hangs,
    );
    await vi.advanceTimersByTimeAsync(120_000);
    const result = await pending;
    expect(result).toMatchObject({ ok: false, mode: "error" });
    if (!result.ok) expect(result.message).toMatch(/too long/i);
    spy.mockRestore();
    vi.useRealTimers();
  });
});
