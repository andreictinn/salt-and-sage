import { useEffect, useState } from "react";
import {
  type SupermarketProfile,
  UK_SUPERMARKETS,
  type UkSupermarketId,
} from "../lib/costing/uk-supermarkets";
import { groupByAisle } from "../lib/shopping/shopList";
import type { CustomShopExtra, ShopItemStatus } from "../lib/storage/localDb";

export interface MergedShopBasketItem {
  cofidId: string;
  ukName: string;
  aisle: string;
  gramsNeeded: number;
  packsNeeded: number;
  linePriceGbp: number;
  discounterStocked: boolean;
  discounterSwapHint: string | undefined;
  status: ShopItemStatus;
  recipes: string[];
}

export interface ScaledCustomShopExtra extends CustomShopExtra {
  scaledPriceGbp: number;
}

export interface ShoppingBasketView {
  store: SupermarketProfile;
  allItems: MergedShopBasketItem[];
  storeItems: MergedShopBasketItem[];
  haveAtHomeItems: MergedShopBasketItem[];
  scaledExtras: ScaledCustomShopExtra[];
  fullBasketGbp: number;
  haveAtHomeSavedGbp: number;
  remainingTillGbp: number;
  discounterWarnings: MergedShopBasketItem[];
}

export interface ShopTabProps {
  supermarket: UkSupermarketId;
  activeStore: SupermarketProfile;
  shoppingBasket: ShoppingBasketView;
  hideInTrolley: boolean;
  newExtraName: string;
  newExtraPrice: string;
  newExtraAisle: string;
  onSelectSupermarket: (sid: UkSupermarketId) => void;
  onToggleHideInTrolley: () => void;
  onUpdateItemStatus: (cofidId: string, nextStatus: ShopItemStatus) => void;
  onChangeExtraName: (val: string) => void;
  onChangeExtraPrice: (val: string) => void;
  onChangeExtraAisle: (val: string) => void;
  onAddCustomExtra: () => void;
  onUpdateCustomExtraStatus: (id: string, nextStatus: ShopItemStatus) => void;
  onRemoveCustomExtra: (id: string) => void;
  onStartNewShop: () => void;
}

export function ShopTab({
  supermarket,
  activeStore,
  shoppingBasket,
  hideInTrolley,
  newExtraName,
  newExtraPrice,
  newExtraAisle,
  onSelectSupermarket,
  onToggleHideInTrolley,
  onUpdateItemStatus,
  onChangeExtraName,
  onChangeExtraPrice,
  onChangeExtraAisle,
  onAddCustomExtra,
  onUpdateCustomExtraStatus,
  onRemoveCustomExtra,
  onStartNewShop,
}: ShopTabProps) {
  // Two taps, so a stray thumb in the aisle can't wipe a half-finished shop
  const [confirmNewShop, setConfirmNewShop] = useState(false);
  useEffect(() => {
    if (!confirmNewShop) return;
    const id = window.setTimeout(() => setConfirmNewShop(false), 4000);
    return () => window.clearTimeout(id);
  }, [confirmNewShop]);

  const tickedCount =
    shoppingBasket.storeItems.filter((x) => x.status === "in_trolley").length +
    shoppingBasket.scaledExtras.filter((x) => x.status === "in_trolley").length;

  return (
    <section className="ks-card p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="ks-heading text-base sm:text-lg font-bold">
            Manchester Supermarket List &amp; ASDA Pack Costing
          </h2>
          <p className="text-xs ks-muted">{activeStore.badgeNote}</p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(Object.keys(UK_SUPERMARKETS) as UkSupermarketId[]).map((sid) => (
            <button
              key={sid}
              type="button"
              onClick={() => onSelectSupermarket(sid)}
              className={`px-3 py-1.5 rounded-xl font-semibold ${supermarket === sid ? "ks-btn-primary" : "ks-btn-outline"}`}
            >
              {UK_SUPERMARKETS[sid].label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center ks-subcard p-3">
        <div>
          <div className="text-xs ks-muted">Full Packs Total</div>
          <div className="text-base sm:text-lg font-bold font-mono">
            £{shoppingBasket.fullBasketGbp.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-xs ks-muted">🏠 Have at Home</div>
          <div className="text-base sm:text-lg font-bold font-mono text-emerald-700">
            -£{shoppingBasket.haveAtHomeSavedGbp.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-xs font-semibold">Est. {activeStore.label} Till</div>
          <div className="text-base sm:text-xl font-bold font-mono">
            £{shoppingBasket.remainingTillGbp.toFixed(2)}
          </div>
        </div>
      </div>

      {shoppingBasket.discounterWarnings.length > 0 && (
        <div className="p-3 rounded-xl border border-amber-500/60 bg-amber-500/10 text-xs space-y-1">
          <div className="font-bold">📍 {activeStore.label} Speciality Ingredient Heads-Up:</div>
          {shoppingBasket.discounterWarnings.map((w) => (
            <div key={w.cofidId}>
              <strong>{w.ukName}:</strong> {w.discounterSwapHint}
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="ks-muted">
          Stage 1: Tap <strong>🏠 Have</strong> at home · Stage 2: Tick <strong>🛒 In Trolley</strong> in
          store
        </span>
        <button
          type="button"
          onClick={onToggleHideInTrolley}
          className="px-2.5 py-1 rounded-lg ks-btn-outline font-semibold"
        >
          {hideInTrolley ? "Show In-Trolley" : "Hide In-Trolley"}
        </button>
        {tickedCount > 0 && (
          <button
            type="button"
            onClick={() => {
              if (confirmNewShop) onStartNewShop();
              setConfirmNewShop(!confirmNewShop);
            }}
            className={`w-full py-2.5 rounded-xl font-bold ${confirmNewShop ? "ks-btn-primary" : "ks-btn-outline"}`}
          >
            {confirmNewShop
              ? `Tap again to clear ${tickedCount} ticked item${tickedCount === 1 ? "" : "s"}`
              : "🧺 Start a new shop"}
          </button>
        )}
      </div>

      {groupByAisle(
        shoppingBasket.storeItems.filter((item) => !hideInTrolley || item.status !== "in_trolley"),
      ).map((group) => (
        <div key={group.aisle} className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider">{group.aisle}</h3>
          {group.items.map((item) => {
            const inTrolley = item.status === "in_trolley";
            return (
              <div
                key={item.cofidId}
                className={`ks-subcard p-3 flex items-center justify-between gap-2 ${inTrolley ? "opacity-55" : ""}`}
              >
                <button
                  type="button"
                  onClick={() => onUpdateItemStatus(item.cofidId, inTrolley ? "need" : "in_trolley")}
                  className="flex items-center gap-3 text-left min-w-0 flex-1"
                >
                  <span
                    className={`w-6 h-6 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0 ${inTrolley ? "ks-btn-primary" : "ks-card"}`}
                  >
                    {inTrolley ? "✓" : ""}
                  </span>
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold truncate ${inTrolley ? "line-through" : ""}`}>
                      {item.ukName}
                    </div>
                    <div className="text-xs ks-muted truncate">
                      {item.gramsNeeded}g ({item.packsNeeded}× pack) · {item.recipes.join(" + ")}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-mono font-bold px-2 py-1 rounded ks-card">
                    £{item.linePriceGbp.toFixed(2)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateItemStatus(item.cofidId, "have_at_home")}
                    className="px-2.5 py-1 rounded-lg ks-btn-outline text-xs font-semibold"
                  >
                    🏠 Have
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ))}

      <div className="pt-3 border-t border-[var(--ks-border)] space-y-2.5">
        <div className="text-xs font-bold">
          🧺 Household &amp; Custom Shop Extras (Persisted Offline in Dexie)
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onAddCustomExtra();
          }}
          className="flex flex-wrap gap-1.5 text-xs"
        >
          <input
            type="text"
            value={newExtraName}
            onChange={(e) => onChangeExtraName(e.target.value)}
            placeholder="Add extra (e.g. Sourdough, Bin bags, Coffee beans)"
            className="flex-1 min-w-44 px-3 py-1.5 rounded-xl ks-subcard"
            aria-label="Custom shop extra name"
          />
          <select
            value={newExtraAisle}
            onChange={(e) => onChangeExtraAisle(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl ks-subcard"
            aria-label="Custom shop extra aisle"
          >
            <option value="Household & Extras">Household &amp; Extras</option>
            <option value="Chilled & Dairy-Free">Chilled &amp; Dairy-Free</option>
            <option value="Bakery">Bakery</option>
            <option value="Fresh Produce">Fresh Produce</option>
            <option value="Cupboard & Tins">Cupboard &amp; Tins</option>
          </select>
          <input
            type="number"
            min="0"
            step="0.05"
            value={newExtraPrice}
            onChange={(e) => onChangeExtraPrice(e.target.value)}
            className="w-20 px-2.5 py-1.5 rounded-xl ks-subcard font-mono"
            aria-label="Estimated ASDA price in pounds"
          />
          <button type="submit" className="px-3.5 py-1.5 rounded-xl ks-btn-primary font-bold">
            + Add Extra
          </button>
        </form>

        {shoppingBasket.scaledExtras.length > 0 && (
          <div className="space-y-1.5">
            {shoppingBasket.scaledExtras
              .filter((ex) => !hideInTrolley || ex.status !== "in_trolley")
              .map((ex) => {
                const inTrolley = ex.status === "in_trolley";
                const have = ex.status === "have_at_home";
                return (
                  <div
                    key={ex.id}
                    className={`ks-subcard p-2.5 flex items-center justify-between gap-2 text-xs ${inTrolley || have ? "opacity-55" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => onUpdateCustomExtraStatus(ex.id, inTrolley ? "need" : "in_trolley")}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center font-bold shrink-0 ${inTrolley ? "ks-btn-primary" : "ks-card"}`}
                      >
                        {inTrolley ? "✓" : ""}
                      </span>
                      <div className="min-w-0">
                        <div className={`font-semibold truncate ${inTrolley ? "line-through" : ""}`}>
                          {ex.name}
                        </div>
                        <div className="ks-muted truncate">
                          {ex.aisle} · Custom Extra{have ? " · 🏠 Have at Home" : ""}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono font-bold px-2 py-0.5 rounded ks-card">
                        £{ex.scaledPriceGbp.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateCustomExtraStatus(ex.id, have ? "need" : "have_at_home")}
                        className="px-2 py-1 rounded-lg ks-btn-outline font-semibold"
                      >
                        {have ? "Need ↑" : "🏠 Have"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveCustomExtra(ex.id)}
                        className="px-2 py-1 rounded-lg ks-btn-outline"
                        aria-label={`Remove ${ex.name}`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-[var(--ks-border)] space-y-2">
        <div className="text-xs font-bold">
          🏠 Already Have at Home ({shoppingBasket.haveAtHomeItems.length} items · Deducted -£
          {shoppingBasket.haveAtHomeSavedGbp.toFixed(2)})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {shoppingBasket.haveAtHomeItems.map((h) => (
            <div key={h.cofidId} className="ks-subcard p-2 text-xs flex items-center justify-between">
              <span className="truncate">
                🏠 {h.ukName} (-£{h.linePriceGbp.toFixed(2)})
              </span>
              <button
                type="button"
                onClick={() => onUpdateItemStatus(h.cofidId, "need")}
                className="px-2 py-0.5 rounded ks-btn-outline shrink-0"
              >
                Need to Buy ↑
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
