import Dexie, { type Table } from "dexie";

export interface OutboxMutation {
  id: string;
  entity: "shopping_status" | "cook_log" | "recipe_upsert";
  payloadJson: string;
  createdAt: number;
}

class SaltAndSageDexie extends Dexie {
  outbox!: Table<OutboxMutation, string>;

  constructor() {
    super("salt_and_sage_offline_v1");
    this.version(1).stores({
      outbox: "id, entity, createdAt",
    });
  }
}

export const offlineDb = new SaltAndSageDexie();

export async function enqueueOfflineMutation(
  entity: OutboxMutation["entity"],
  payload: unknown,
): Promise<number> {
  try {
    const id = `${entity}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await offlineDb.outbox.put({
      id,
      entity,
      payloadJson: JSON.stringify(payload),
      createdAt: Date.now(),
    });
    return await offlineDb.outbox.count();
  } catch {
    // Graceful fallback in restricted/headless test environments without IndexedDB
    return 0;
  }
}

export async function clearOfflineOutbox(): Promise<void> {
  try {
    await offlineDb.outbox.clear();
  } catch {
    // Ignore in non-IndexedDB environments
  }
}
