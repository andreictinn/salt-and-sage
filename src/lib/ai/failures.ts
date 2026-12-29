const BUSY_RETRY_DELAY_MS = 2000;

function statusOf(err: unknown): number | null {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" ? status : null;
}

export function isTimeout(err: unknown): boolean {
  const name = (err as { name?: unknown } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
}

/** Google's free tier is sometimes overloaded for a moment, so a busy reply gets one more try. */
export async function retryWhenBusy<T>(
  call: () => Promise<T>,
  signal: AbortSignal,
  delayMs = BUSY_RETRY_DELAY_MS,
): Promise<T> {
  try {
    return await call();
  } catch (err) {
    if (statusOf(err) !== 503 || signal.aborted) throw err;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return call();
  }
}

/** Never uses 503 itself: the app reads that as "server not set up". */
export function describeAiFailure(err: unknown, fallback: string): { status: number; message: string } {
  if (isTimeout(err)) {
    return { status: 504, message: "That took too long, so it was stopped. Nothing was saved. Try again." };
  }
  const status = statusOf(err);
  if (status === 503) {
    return { status: 502, message: "The AI service is busy right now. Try again in a few minutes." };
  }
  if (status === 429) {
    return { status: 429, message: "The free AI limit has been reached. Try again later, or tomorrow." };
  }
  return { status: 500, message: err instanceof Error ? err.message : fallback };
}
