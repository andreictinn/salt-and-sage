import { describe, expect, it } from "vitest";
import { SEED_HOUSEHOLD_RECIPES } from "../../data/seedRecipes";
import type { CookLogEntry, OutboxMutation } from "../storage/localDb";
import { extractOutboxSyncPayload } from "./edgeClient";

const recipe = SEED_HOUSEHOLD_RECIPES[0];
if (!recipe) throw new Error("no seed recipes");
const cooked = { ...recipe, tier: "A" as const, timesCooked: 1, lastCookedAt: 5000, rankOrder: 1 };

const log: CookLogEntry = {
  id: "log_5000",
  recipeId: recipe.contract.id,
  cookedAt: 5000,
  dateLabel: "1 Jan",
  portions: 4,
  dinersMode: recipe.contract.dinersMode,
  supermarket: "ALDI",
  portionGbp: 1.5,
  partnerVerdict: "both_loved",
  feel: "Energised & Sharp",
};

function mutation(id: string, entity: string, payload: unknown): OutboxMutation {
  return {
    id,
    entity: entity as OutboxMutation["entity"],
    payloadJson: typeof payload === "string" ? payload : JSON.stringify(payload),
    createdAt: Number(id.slice(1)),
  };
}

describe("Outbox sync payload", () => {
  it("sends a meal logged offline, with its recipe's rating and cook count", () => {
    const payload = extractOutboxSyncPayload([mutation("m1", "cook_log", log)], [cooked]);
    expect(payload.cookLogs).toEqual([log]);
    expect(payload.recipes).toHaveLength(1);
    expect(payload.recipes[0]).toMatchObject({ tier: "A", timesCooked: 1, lastCookedAt: 5000, rankOrder: 1 });
    expect(payload.sentIds).toEqual(["m1"]);
  });

  it("only lists entries it really sends, so unknown or unreadable ones stay queued", () => {
    const payload = extractOutboxSyncPayload(
      [
        mutation("m1", "shopping_status", { cofidId: "garlic", nextStatus: "need" }),
        mutation("m2", "something_new", { a: 1 }),
        mutation("m3", "cook_log", "{broken"),
        mutation("m4", "studio_prefs", { themeId: "x" }),
      ],
      [cooked],
    );
    expect(payload.sentIds).toEqual(["m1"]);
  });

  it("recognises hand-typed extras, which the server doesn't store", () => {
    const queued = [
      mutation("m1", "shopping_status", { customExtraAdded: { id: "x" } }),
      mutation("m2", "shopping_status", { customExtraId: "x", nextStatus: "need" }),
    ];
    expect(extractOutboxSyncPayload(queued)).toMatchObject({ sentIds: [], deviceOnlyIds: ["m1", "m2"] });
  });

  it("counts every tick of one item as sent, using the latest", () => {
    const payload = extractOutboxSyncPayload(
      [
        mutation("m1", "shopping_status", { cofidId: "garlic", nextStatus: "need" }),
        mutation("m2", "shopping_status", { cofidId: "garlic", nextStatus: "in_trolley" }),
      ],
      [],
    );
    expect(payload.shoppingStates).toEqual([{ ingredientKey: "garlic", status: "in_trolley" }]);
    expect(payload.sentIds).toEqual(["m1", "m2"]);
  });

  it("sends a new recipe with its current rating rather than as unrated", () => {
    const payload = extractOutboxSyncPayload(
      [mutation("m1", "recipe_upsert", { contract: recipe.contract })],
      [cooked],
    );
    expect(payload.recipes[0]).toMatchObject({ contract: recipe.contract, timesCooked: 1 });
  });

  it("keeps a meal queued when its recipe is missing, because the server would reject it", () => {
    expect(extractOutboxSyncPayload([mutation("m1", "cook_log", log)], []).sentIds).toEqual([]);
  });
});
