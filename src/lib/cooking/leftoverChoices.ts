/** How a cooked meal is being eaten. Kept per meal, so the freezing advice doesn't change on its own. */
export interface LeftoverChoice {
  people: number;
  eatenNow: number;
}

const STORAGE_KEY = "salt_and_sage_leftovers_v1";
const MAX_MEALS = 30;

type TextStorage = Pick<Storage, "getItem" | "setItem">;

function readAll(storage: TextStorage): Array<[string, LeftoverChoice]> {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is [string, LeftoverChoice] =>
        Array.isArray(row) &&
        typeof row[0] === "string" &&
        [1, 2].includes(row[1]?.people) &&
        [0, 1, 2].includes(row[1]?.eatenNow),
    );
  } catch {
    return [];
  }
}

export function readLeftoverChoice(
  logId: string,
  storage: TextStorage = localStorage,
): LeftoverChoice | null {
  return readAll(storage).find(([id]) => id === logId)?.[1] ?? null;
}

export function saveLeftoverChoice(
  logId: string,
  choice: LeftoverChoice,
  storage: TextStorage = localStorage,
): void {
  const others = readAll(storage).filter(([id]) => id !== logId);
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify([[logId, choice], ...others].slice(0, MAX_MEALS)));
  } catch {
    // The choice still applies until the app closes
  }
}
