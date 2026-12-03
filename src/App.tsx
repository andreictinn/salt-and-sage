import { useEffect, useMemo, useState } from "react";
import { StepTokenText } from "./components/StepTokenText";
import type { DinersMode } from "./contracts/recipe.v1";
import { UK_COFID_CATALOG } from "./data/cofidUkCatalog";
import { type HouseholdRecipeRecord, SEED_HOUSEHOLD_RECIPES } from "./data/seedRecipes";
import {
  UK_SUPERMARKETS,
  type UkSupermarketId,
  calculateTakeawaySavingsGbp,
} from "./lib/costing/uk-supermarkets";
import { calculateHouseholdRecipeBreakdown } from "./lib/nutrition/splitPanMath";
import { clearOfflineOutbox, enqueueOfflineMutation } from "./lib/storage/localDb";

type StudioThemeId =
  | "manchester_botanical"
  | "terracotta_bistro"
  | "midnight_izakaya"
  | "street_food_pop"
  | "ms_editorial";

type ActiveTab = "pitch" | "shop" | "cook" | "cookbook" | "stats" | "settings";
type ShopItemStatus = "need" | "have_at_home" | "in_trolley";
type StatsHorizon = "day" | "week" | "month" | "totals";

interface LineupEntry {
  recipeId: string;
  portions: number;
  slot: "batch" | "oneoff";
}

interface CookLogEntry {
  id: string;
  recipeId: string;
  daysAgo: number;
  dateLabel: string;
  portions: number;
  dinersMode: DinersMode;
  supermarket: UkSupermarketId;
  portionGbp: number;
  partnerVerdict: "both_loved" | "partner_liked" | "solo_only";
  feel: string;
}

const STUDIO_THEMES: ReadonlyArray<{
  id: StudioThemeId;
  name: string;
  icon: string;
  desc: string;
  swatch: string;
}> = [
  {
    id: "manchester_botanical",
    name: "Manchester Botanical",
    icon: "🌿",
    desc: "Fresh sage, oat & warm brass",
    swatch: "#276749",
  },
  {
    id: "terracotta_bistro",
    name: "Terracotta Bistro",
    icon: "🏺",
    desc: "Warm clay, cream & olive",
    swatch: "#c85a32",
  },
  {
    id: "midnight_izakaya",
    name: "Midnight Izakaya",
    icon: "🏮",
    desc: "Deep slate & lantern amber",
    swatch: "#f59e0b",
  },
  {
    id: "street_food_pop",
    name: "Street-Food Pop",
    icon: "⚡",
    desc: "Saffron cream & chilli coral",
    swatch: "#e11d48",
  },
  {
    id: "ms_editorial",
    name: "M&S Editorial",
    icon: "🥂",
    desc: "Crisp ivory & editorial serif",
    swatch: "#1c3829",
  },
];

const DINERS_LABELS: Record<DinersMode, { pill: string; short: string }> = {
  both_of_us: { pill: "👩‍❤️‍👨 Both of Us (Split-Pan)", short: "Split-Pan" },
  partner_vegan: { pill: "🌱 Partner / 100% Vegan", short: "100% Vegan" },
  just_me: { pill: "👤 Just Me (Andrei)", short: "Just Me" },
};

const HOME_WIDGETS = [
  { id: "streak_plants", label: "🌱 30-Plants & Prep Streak" },
  { id: "budget_pulse", label: "💷 Supermarket Till Pulse" },
  { id: "comeback_gem", label: "🔁 >30d Comeback Gem" },
  { id: "garmin_preview", label: "⌚ Fenix 8 + Mood Bridge" },
] as const;

const INITIAL_LOGS: CookLogEntry[] = [
  {
    id: "log_1",
    recipeId: "r_vegan_gochujang_udon",
    daysAgo: 0,
    dateLabel: "Today · Shared Dinner",
    portions: 4,
    dinersMode: "partner_vegan",
    supermarket: "ASDA",
    portionGbp: 1.52,
    partnerVerdict: "both_loved",
    feel: "Energised & Sharp",
  },
  {
    id: "log_2",
    recipeId: "r_solo_gochujang_beef",
    daysAgo: 9,
    dateLabel: "9d ago · Andrei Work Prep",
    portions: 4,
    dinersMode: "just_me",
    supermarket: "ALDI",
    portionGbp: 1.48,
    partnerVerdict: "solo_only",
    feel: "Properly Filling (4h+)",
  },
  {
    id: "log_3",
    recipeId: "r_split_harissa",
    daysAgo: 38,
    dateLabel: "Last Month · Sunday Split-Pan",
    portions: 4,
    dinersMode: "both_of_us",
    supermarket: "ASDA",
    portionGbp: 1.69,
    partnerVerdict: "both_loved",
    feel: "Energised & Sharp",
  },
];

const UI_STORAGE_KEY = "salt_and_sage_studio_v1";

export function App() {
  const [themeId, setThemeId] = useState<StudioThemeId>(() => {
    try {
      const raw = localStorage.getItem(UI_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { themeId?: StudioThemeId };
        if (parsed.themeId) return parsed.themeId;
      }
    } catch {
      // Ignore storage read failure
    }
    return "manchester_botanical";
  });

  const [kitchenName, setKitchenName] = useState("Salt & Sage Studio");
  const [chefAvatar, setChefAvatar] = useState("🌿");
  const [cardDensity, setCardDensity] = useState<"rich" | "compact">("rich");
  const [supermarket, setSupermarket] = useState<UkSupermarketId>("ASDA");
  const [pinnedWidgets, setPinnedWidgets] = useState<string[]>([
    "streak_plants",
    "budget_pulse",
    "comeback_gem",
    "garmin_preview",
  ]);
  const [customiserOpen, setCustomiserOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>("pitch");
  const [dinersFilter, setDinersFilter] = useState<"all" | DinersMode>("all");
  const [cravingFilter, setCravingFilter] = useState<string>("All");
  const [offlineSim, setOfflineSim] = useState(false);
  const [outboxCount, setOutboxCount] = useState(0);
  const [syncTokenInput, setSyncTokenInput] = useState("");
  const [activeLlmProvider, setActiveLlmProvider] = useState<"gemini" | "claude" | "openai">("gemini");

  const [recipes, setRecipes] = useState<HouseholdRecipeRecord[]>(() => [...SEED_HOUSEHOLD_RECIPES]);
  const [lineup, setLineup] = useState<LineupEntry[]>([
    { recipeId: "r_split_burrito", portions: 4, slot: "batch" },
    { recipeId: "r_vegan_harissa_chickpea", portions: 4, slot: "batch" },
    { recipeId: "r_solo_thai_red", portions: 4, slot: "batch" },
  ]);

  const [shopStatus, setShopStatus] = useState<Record<string, ShopItemStatus>>({
    olive_oil: "have_at_home",
    soy_sauce: "have_at_home",
    jasmine_rice: "have_at_home",
    basmati_rice: "have_at_home",
    garlic: "have_at_home",
    red_onion: "have_at_home",
  });
  const [hideInTrolley, setHideInTrolley] = useState(false);

  const [activeCookId, setActiveCookId] = useState("r_split_burrito");
  const [activeCookStep, setActiveCookStep] = useState(0);
  const [cookDetailMode, setCookDetailMode] = useState<"detailed" | "recap">("detailed");
  const [miseChecked, setMiseChecked] = useState<Record<string, boolean>>({});
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [timerRemaining, setTimerRemaining] = useState<number | null>(null);
  const [timerRunning, setTimerRunning] = useState(false);

  const [cookLogs, setCookLogs] = useState<CookLogEntry[]>(INITIAL_LOGS);
  const [statsHorizon, setStatsHorizon] = useState<StatsHorizon>("month");

  const [ratingModalRecipeId, setRatingModalRecipeId] = useState<string | null>(null);
  const [ratingTier, setRatingTier] = useState<"S" | "A" | "B" | "C">("S");
  const [ratingPartnerVerdict, setRatingPartnerVerdict] = useState<
    "both_loved" | "partner_liked" | "solo_only"
  >("both_loved");
  const [ratingTweakChip, setRatingTweakChip] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ themeId }));
    } catch {
      // Ignore storage write failure
    }
  }, [themeId]);

  useEffect(() => {
    if (!timerRunning || timerRemaining === null) return;
    if (timerRemaining <= 0) {
      setTimerRunning(false);
      setToast("⏰ Kitchen Timer Finished!");
      return;
    }
    const id = window.setInterval(() => {
      setTimerRemaining((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerRemaining]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  // Screen Wake Lock API for Countertop Tablet Mode
  const toggleScreenWakeLock = async () => {
    if (!wakeLockActive && "wakeLock" in navigator) {
      try {
        await navigator.wakeLock.request("screen");
      } catch {
        // Browser may reject if tab unfocused; keep UI state responsive
      }
    }
    setWakeLockActive((v) => !v);
  };

  // Merged Two-Stage Supermarket Basket + Costing
  const shoppingBasket = useMemo(() => {
    const store = UK_SUPERMARKETS[supermarket];
    const merged: Record<
      string,
      {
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
    > = {};

    for (const entry of lineup) {
      const rec = recipes.find((r) => r.contract.id === entry.recipeId);
      if (!rec) continue;
      const scale = entry.portions / Math.max(1, rec.contract.defaultPortions);
      for (const ing of rec.contract.ingredients) {
        const cat = UK_COFID_CATALOG[ing.cofidId];
        if (!cat) continue;
        const existing = merged[ing.cofidId];
        const addGrams = Math.round(ing.rawWeightGrams * scale);
        const shortName = rec.contract.title.split(" ").slice(0, 3).join(" ");
        if (!existing) {
          merged[ing.cofidId] = {
            cofidId: ing.cofidId,
            ukName: cat.ukName,
            aisle: cat.aisle,
            gramsNeeded: addGrams,
            packsNeeded: 1,
            linePriceGbp: 0,
            discounterStocked: cat.discounterStocked,
            discounterSwapHint: cat.discounterSwapHint,
            status: shopStatus[ing.cofidId] ?? "need",
            recipes: [shortName],
          };
        } else {
          existing.gramsNeeded += addGrams;
          if (!existing.recipes.includes(shortName)) {
            existing.recipes.push(shortName);
          }
        }
      }
    }

    const allItems = Object.values(merged).flatMap((item) => {
      const cat = UK_COFID_CATALOG[item.cofidId];
      if (!cat) return [];
      const packsNeeded = Math.max(1, Math.ceil(item.gramsNeeded / cat.asdaPackGrams));
      const linePriceGbp = +(packsNeeded * cat.asdaPackPriceGbp * store.asdaMultiplier).toFixed(2);
      return [{ ...item, packsNeeded, linePriceGbp }];
    });

    const fullBasketGbp = +allItems.reduce((s, x) => s + x.linePriceGbp, 0).toFixed(2);
    const haveAtHomeItems = allItems.filter((x) => x.status === "have_at_home");
    const storeItems = allItems.filter((x) => x.status !== "have_at_home");
    const haveAtHomeSavedGbp = +haveAtHomeItems.reduce((s, x) => s + x.linePriceGbp, 0).toFixed(2);
    const remainingTillGbp = +Math.max(0, fullBasketGbp - haveAtHomeSavedGbp).toFixed(2);
    const discounterWarnings = store.isDiscounter ? storeItems.filter((x) => !x.discounterStocked) : [];

    return {
      store,
      allItems,
      storeItems,
      haveAtHomeItems,
      fullBasketGbp,
      haveAtHomeSavedGbp,
      remainingTillGbp,
      discounterWarnings,
    };
  }, [lineup, recipes, shopStatus, supermarket]);

  const updateItemShopStatus = async (cofidId: string, nextStatus: ShopItemStatus) => {
    setShopStatus((prev) => ({ ...prev, [cofidId]: nextStatus }));
    if (offlineSim) {
      const queued = await enqueueOfflineMutation("shopping_status", { cofidId, nextStatus });
      setOutboxCount((c) => Math.max(queued, c + 1));
    }
    if (nextStatus === "have_at_home") {
      notify("🏠 Marked as Have at Home — pack cost deducted from till spend!");
    }
  };

  const toggleOfflineMode = async () => {
    if (offlineSim) {
      const synced = outboxCount;
      await clearOfflineOutbox();
      setOutboxCount(0);
      setOfflineSim(false);
      if (synced > 0) {
        notify(`📶 5G Restored: ${synced} offline IndexedDB mutations synced!`);
      }
    } else {
      setOfflineSim(true);
    }
  };

  const shuffleSlot = (idx: number) => {
    const inLineup = new Set(lineup.map((l) => l.recipeId));
    const pool = recipes.filter(
      (r) =>
        r.tier !== "BLACKLIST" &&
        !(r.lastCookedDaysAgo !== null && r.lastCookedDaysAgo < 30) &&
        !inLineup.has(r.contract.id),
    );
    if (pool.length === 0) {
      notify("Every eligible non-cooldown recipe is already in your lineup!");
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    setLineup((prev) =>
      prev.map((item, i) =>
        i === idx
          ? {
              recipeId: pick.contract.id,
              portions: pick.contract.defaultPortions,
              slot: pick.contract.isBatchFriendly ? "batch" : "oneoff",
            }
          : item,
      ),
    );
    notify(`🎲 Spun "${pick.contract.title}" into Slot #${idx + 1}!`);
  };

  const submitMealLog = async () => {
    if (!ratingModalRecipeId) return;
    const rec = recipes.find((r) => r.contract.id === ratingModalRecipeId);
    if (!rec) return;
    const breakdown = calculateHouseholdRecipeBreakdown(
      rec.contract,
      UK_COFID_CATALOG,
      rec.contract.defaultPortions,
      supermarket,
    );

    setRecipes((prev) =>
      prev.map((r) => {
        if (r.contract.id !== ratingModalRecipeId) return r;
        const nextTweaks =
          ratingTweakChip && !r.tweaks.includes(ratingTweakChip) ? [...r.tweaks, ratingTweakChip] : r.tweaks;
        return {
          ...r,
          saved: true,
          tier: ratingTier,
          partnerVerdict: ratingPartnerVerdict,
          rankOrder: r.rankOrder ?? prev.filter((x) => x.saved).length + 1,
          timesCooked: r.timesCooked + 1,
          lastCookedDaysAgo: 0,
          tweaks: nextTweaks,
          lastFeel: "Energised & Sharp",
        };
      }),
    );

    const newLog: CookLogEntry = {
      id: `log_${Date.now()}`,
      recipeId: rec.contract.id,
      daysAgo: 0,
      dateLabel: "Today · Just Logged",
      portions: rec.contract.defaultPortions,
      dinersMode: rec.contract.dinersMode,
      supermarket,
      portionGbp: breakdown.proRataPortionCostGbp,
      partnerVerdict: ratingPartnerVerdict,
      feel: "Energised & Sharp",
    };

    setCookLogs((prev) => [newLog, ...prev]);
    setLineup((prev) => prev.filter((l) => l.recipeId !== rec.contract.id));
    setRatingModalRecipeId(null);
    setRatingTweakChip(null);
    if (offlineSim) {
      await enqueueOfflineMutation("cook_log", newLog);
      setOutboxCount((c) => c + 1);
    }
    notify(`🎉 Logged "${rec.contract.title}"! 30-day repeat cooldown started.`);
  };

  const fallbackRecord = SEED_HOUSEHOLD_RECIPES[0];
  if (!fallbackRecord) {
    throw new Error("Seed library cannot be empty");
  }
  const activeCookRecord = recipes.find((r) => r.contract.id === activeCookId) ?? fallbackRecord;
  const activeStepIndex = Math.min(activeCookStep, activeCookRecord.contract.steps.length - 1);
  const currentStep = activeCookRecord.contract.steps[activeStepIndex] ?? activeCookRecord.contract.steps[0];
  if (!currentStep) {
    throw new Error("Recipe must contain at least one cooking step");
  }

  // Filtered Stats by Day / Week / Month / All-Time Totals
  const filteredLogs = useMemo(() => {
    if (statsHorizon === "day") return cookLogs.filter((l) => l.daysAgo === 0);
    if (statsHorizon === "week") return cookLogs.filter((l) => l.daysAgo <= 7);
    if (statsHorizon === "month") return cookLogs.filter((l) => l.daysAgo <= 31);
    return cookLogs;
  }, [cookLogs, statsHorizon]);

  const statsSummary = useMemo(() => {
    let portions = 0;
    let spendGbp = 0;
    let totalKcal = 0;
    let totalProtein = 0;
    let totalFibre = 0;
    let totalSalt = 0;
    const plants = new Set<string>();

    for (const log of filteredLogs) {
      const rec = recipes.find((r) => r.contract.id === log.recipeId);
      if (!rec) continue;
      const calc = calculateHouseholdRecipeBreakdown(
        rec.contract,
        UK_COFID_CATALOG,
        log.portions,
        log.supermarket,
      );
      portions += log.portions;
      spendGbp += log.portionGbp * log.portions;
      totalKcal += calc.primaryPerPortion.kcal * log.portions;
      totalProtein += calc.primaryPerPortion.proteinGrams * log.portions;
      totalFibre += calc.primaryPerPortion.fibreGrams * log.portions;
      totalSalt += calc.primaryPerPortion.saltGrams * log.portions;
      for (const p of calc.uniquePlants) plants.add(p);
    }

    const denom = Math.max(1, portions);
    return {
      portions,
      spendGbp: +spendGbp.toFixed(2),
      avgPortionGbp: +(spendGbp / denom).toFixed(2),
      savedVsTakeawayGbp: calculateTakeawaySavingsGbp(portions, spendGbp),
      avgKcal: Math.round(totalKcal / denom),
      avgProtein: Math.round(totalProtein / denom),
      avgFibre: +(totalFibre / denom).toFixed(1),
      avgSalt: +(totalSalt / denom).toFixed(2),
      plantCount: plants.size,
      plantList: Array.from(plants),
    };
  }, [filteredLogs, recipes]);

  const activeStore = UK_SUPERMARKETS[supermarket];
  const neededShopCount = shoppingBasket.storeItems.filter((x) => x.status !== "in_trolley").length;

  return (
    <div className="ks-shell" data-ks-theme={themeId}>
      <div className="max-w-6xl mx-auto p-3 sm:p-5 space-y-4">
        {/* Header Bar */}
        <header className="ks-card p-3.5 sm:p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setCustomiserOpen((v) => !v)}
                className="w-11 h-11 rounded-xl ks-subcard flex items-center justify-center text-2xl shrink-0"
                title="Customise Salt & Sage Studio"
              >
                {chefAvatar}
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="ks-heading font-bold text-base sm:text-xl truncate">{kitchenName}</h1>
                  <span className="text-xs px-2.5 py-0.5 rounded-full ks-badge font-semibold">
                    👩‍❤️‍👨 Omnivore + Vegan Split-Pan
                  </span>
                </div>
                <p className="text-xs ks-muted">
                  Manchester, UK · Zero Fish/Seafood Proteins · Pricing: <strong>{activeStore.label}</strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setCustomiserOpen((v) => !v)}
                className={`px-3 py-1.5 rounded-xl font-semibold ${customiserOpen ? "ks-btn-primary" : "ks-btn-outline"}`}
              >
                🎨 Customise Studio
              </button>
              <button
                type="button"
                onClick={() => void toggleOfflineMode()}
                className={`px-3 py-1.5 rounded-xl font-semibold ${offlineSim ? "bg-amber-400 text-black border border-amber-500" : "ks-btn-outline"}`}
              >
                {offlineSim ? `✈️ Supermarket Dead-Zone (${outboxCount} queued)` : "📶 Offline Sim: Off"}
              </button>
            </div>
          </div>

          {customiserOpen && (
            <div className="ks-subcard p-4 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider">
                Personalise Kitchen Theme, Badge &amp; Pinned Home Widgets
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {STUDIO_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    className={`p-2.5 rounded-xl text-left ${themeId === t.id ? "ks-btn-primary" : "ks-btn-outline"}`}
                  >
                    <div className="flex items-center justify-between">
                      <span>{t.icon}</span>
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/60"
                        style={{ backgroundColor: t.swatch }}
                      />
                    </div>
                    <div className="text-xs font-bold mt-1">{t.name}</div>
                    <div className="text-xs opacity-80 truncate">{t.desc}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <div className="text-xs font-semibold mb-1">Badge &amp; Studio Name</div>
                  <div className="flex gap-1 mb-1.5">
                    {["🌿", "👨‍🍳", "🌶️", "🥘", "🔥", "🥢"].map((av) => (
                      <button
                        key={av}
                        type="button"
                        onClick={() => setChefAvatar(av)}
                        className={`w-8 h-8 rounded-lg ${chefAvatar === av ? "ks-btn-primary" : "ks-btn-outline"}`}
                      >
                        {av}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={kitchenName}
                    onChange={(e) => setKitchenName(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs ks-card"
                    aria-label="Kitchen studio name"
                  />
                </div>

                <div>
                  <div className="text-xs font-semibold mb-1">Card Density &amp; Default Store</div>
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    <button
                      type="button"
                      onClick={() => setCardDensity("rich")}
                      className={`py-1.5 rounded-lg text-xs font-semibold ${cardDensity === "rich" ? "ks-btn-primary" : "ks-btn-outline"}`}
                    >
                      🖼️ Rich Cards
                    </button>
                    <button
                      type="button"
                      onClick={() => setCardDensity("compact")}
                      className={`py-1.5 rounded-lg text-xs font-semibold ${cardDensity === "compact" ? "ks-btn-primary" : "ks-btn-outline"}`}
                    >
                      📋 Compact
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(Object.keys(UK_SUPERMARKETS) as UkSupermarketId[]).map((sid) => (
                      <button
                        key={sid}
                        type="button"
                        onClick={() => setSupermarket(sid)}
                        className={`px-2 py-1 rounded-lg text-xs font-semibold ${supermarket === sid ? "ks-btn-primary" : "ks-btn-outline"}`}
                      >
                        {UK_SUPERMARKETS[sid].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold mb-1">Pinned Home Widgets</div>
                  <div className="space-y-1">
                    {HOME_WIDGETS.map((w) => {
                      const on = pinnedWidgets.includes(w.id);
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() =>
                            setPinnedWidgets((prev) =>
                              on ? prev.filter((x) => x !== w.id) : [...prev, w.id],
                            )
                          }
                          className={`w-full px-2.5 py-1 rounded-lg text-xs flex justify-between ${on ? "ks-btn-primary" : "ks-btn-outline"}`}
                        >
                          <span>{w.label}</span>
                          <span>{on ? "📌 On" : "+ Pin"}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </header>

        {/* Primary Navigation */}
        <nav className="flex gap-1.5 overflow-x-auto whitespace-nowrap pb-1" aria-label="Main sections">
          {(
            [
              { id: "pitch", label: "✨ Kitchen Studio" },
              {
                id: "shop",
                label: `🛒 UK Shop (${neededShopCount} · £${shoppingBasket.remainingTillGbp.toFixed(2)})`,
              },
              { id: "cook", label: "👨‍🍳 Chef Cook Mode" },
              {
                id: "cookbook",
                label: `🏆 Ranked (${recipes.filter((r) => r.saved).length})`,
              },
              { id: "stats", label: "📊 Stats & £ Spend" },
              { id: "settings", label: "🧠 Household & Sync" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold ${activeTab === t.id ? "ks-btn-primary" : "ks-btn-outline"}`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        {/* TAB 1: KITCHEN STUDIO */}
        {activeTab === "pitch" && (
          <section className="space-y-4">
            {pinnedWidgets.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {pinnedWidgets.includes("streak_plants") && (
                  <div className="ks-card p-3.5 space-y-1">
                    <div className="text-xs font-bold">🌱 30-Plants &amp; Streak</div>
                    <div className="text-xl font-bold">
                      {statsSummary.plantCount}{" "}
                      <span className="text-xs font-normal ks-muted">/ 30 unique plants</span>
                    </div>
                    <div className="text-xs ks-muted">🔥 3-Week Sunday Prep Streak</div>
                  </div>
                )}
                {pinnedWidgets.includes("budget_pulse") && (
                  <div className="ks-card p-3.5 space-y-1">
                    <div className="text-xs font-bold">💷 {activeStore.label} Till Estimate</div>
                    <div className="text-xl font-bold font-mono">
                      £{shoppingBasket.remainingTillGbp.toFixed(2)}
                    </div>
                    <div className="text-xs ks-muted">
                      🏠 Saved £{shoppingBasket.haveAtHomeSavedGbp.toFixed(2)} from cupboard
                    </div>
                  </div>
                )}
                {pinnedWidgets.includes("comeback_gem") && (
                  <div className="ks-card p-3.5 space-y-1">
                    <div className="text-xs font-bold">🔁 &gt;30d Household S-Tier</div>
                    <div className="text-sm font-bold truncate">🍜 Crispy Gochujang Tofu Udon</div>
                    <div className="text-xs ks-muted">😍 Both Loved · 44d since last cook</div>
                  </div>
                )}
                {pinnedWidgets.includes("garmin_preview") && (
                  <div className="ks-card p-3.5 space-y-1">
                    <div className="text-xs font-bold">⌚ Fenix 8 + Mood (Phase 3 Ready)</div>
                    <div className="text-xs font-semibold">Trail Run (-780 kcal) · Body Battery 64</div>
                    <div className="text-xs ks-muted">Suggesting high-protein Split-Pan recovery bowls</div>
                  </div>
                )}
              </div>
            )}

            {/* Active Weekly Lineup */}
            <div className="ks-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="ks-heading text-base sm:text-lg font-bold">
                    This Week&apos;s Household Lineup ({lineup.length} Meals)
                  </h2>
                  <p className="text-xs ks-muted">
                    Dual macros calculated per diner · Costs anchored to {activeStore.label}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("shop")}
                  className="px-3.5 py-1.5 rounded-xl ks-btn-primary text-xs font-semibold"
                >
                  Open Two-Stage Shop →
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {lineup.map((entry, idx) => {
                  const rec = recipes.find((r) => r.contract.id === entry.recipeId);
                  if (!rec) return null;
                  const calc = calculateHouseholdRecipeBreakdown(
                    rec.contract,
                    UK_COFID_CATALOG,
                    entry.portions,
                    supermarket,
                  );
                  return (
                    <div
                      key={entry.recipeId}
                      className="ks-subcard overflow-hidden flex flex-col justify-between"
                    >
                      {cardDensity === "rich" && (
                        <div
                          className="px-3.5 py-2.5 text-white flex items-center justify-between text-xs"
                          style={{ background: rec.bannerGradient }}
                        >
                          <span className="font-bold">
                            {rec.contract.heroEmoji} {DINERS_LABELS[rec.contract.dinersMode].short}
                          </span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() => shuffleSlot(idx)}
                              className="px-2 py-0.5 rounded bg-white/20 font-semibold"
                            >
                              🎲 Spin
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setLineup((prev) => prev.filter((x) => x.recipeId !== entry.recipeId))
                              }
                              className="px-1.5 py-0.5 rounded bg-black/25"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="ks-heading font-bold text-sm leading-snug">
                            {rec.contract.title}
                          </div>
                          <div className="text-xs ks-muted mt-0.5">
                            {rec.contract.cuisine} · {rec.contract.prepTimeMins}m · ~£
                            {calc.proRataPortionCostGbp.toFixed(2)}/portion
                          </div>
                        </div>

                        <div className="space-y-1.5 text-xs">
                          <div className="ks-card p-2 flex justify-between">
                            <span className="ks-muted">
                              {rec.contract.dinersMode === "partner_vegan"
                                ? "🌱 Vegan Portion:"
                                : "👤 Andrei Portion:"}
                            </span>
                            <span className="font-mono font-bold">
                              {calc.primaryPerPortion.kcal} kcal · {calc.primaryPerPortion.proteinGrams}g P ·{" "}
                              {calc.primaryPerPortion.fibreGrams}g Fib
                            </span>
                          </div>
                          {calc.partnerVeganPerPortion && (
                            <div className="ks-card p-2 flex justify-between">
                              <span className="ks-muted">🌱 Partner Portion:</span>
                              <span className="font-mono font-bold">
                                {calc.partnerVeganPerPortion.kcal} kcal ·{" "}
                                {calc.partnerVeganPerPortion.proteinGrams}g P ·{" "}
                                {calc.partnerVeganPerPortion.fibreGrams}g Fib
                              </span>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-1">
                            <div className="flex gap-1">
                              {[2, 4, 6].map((p) => (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() =>
                                    setLineup((prev) =>
                                      prev.map((x) =>
                                        x.recipeId === entry.recipeId ? { ...x, portions: p } : x,
                                      ),
                                    )
                                  }
                                  className={`px-2 py-0.5 rounded text-xs font-semibold ${entry.portions === p ? "ks-btn-primary" : "ks-btn-outline"}`}
                                >
                                  {p}p
                                </button>
                              ))}
                            </div>
                            <div className="flex gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveCookId(rec.contract.id);
                                  setActiveCookStep(0);
                                  setActiveTab("cook");
                                }}
                                className="px-2.5 py-1 rounded-lg ks-btn-outline font-semibold"
                              >
                                Cook
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRatingModalRecipeId(rec.contract.id);
                                  setRatingPartnerVerdict(
                                    rec.contract.dinersMode === "just_me" ? "solo_only" : "both_loved",
                                  );
                                }}
                                className="px-2.5 py-1 rounded-lg ks-btn-primary font-semibold"
                              >
                                ✓ Cooked
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Proactive Discovery & Who's Eating Filter */}
            <div className="ks-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="ks-heading text-base font-bold">
                    Proactive Discovery Menu (30-Day Cooldown Guardrail Active)
                  </h3>
                  <p className="text-xs ks-muted">Filter by Who&apos;s Eating or Craving Vibe:</p>
                </div>
                <div className="flex flex-wrap gap-1 text-xs">
                  {(["all", "both_of_us", "partner_vegan", "just_me"] as const).map((dm) => (
                    <button
                      key={dm}
                      type="button"
                      onClick={() => setDinersFilter(dm)}
                      className={`px-2.5 py-1 rounded-full font-semibold ${dinersFilter === dm ? "ks-btn-primary" : "ks-btn-outline"}`}
                    >
                      {dm === "all" ? "✨ All Diners" : DINERS_LABELS[dm].pill}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto whitespace-nowrap pb-1 text-xs">
                {[
                  "All",
                  "Fakeaway Night",
                  "Big Cosy Bowl",
                  "High-Protein Blitz",
                  "Under £1.75/Portion",
                  "≤25m Fast",
                ].map((vibe) => (
                  <button
                    key={vibe}
                    type="button"
                    onClick={() => setCravingFilter(vibe)}
                    className={`px-3 py-1 rounded-full font-semibold ${cravingFilter === vibe ? "ks-btn-primary" : "ks-btn-outline"}`}
                  >
                    {vibe}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {recipes
                  .filter((r) => dinersFilter === "all" || r.contract.dinersMode === dinersFilter)
                  .filter((r) => cravingFilter === "All" || r.contract.cravingTags.includes(cravingFilter))
                  .map((rec) => {
                    const inCooldown = rec.lastCookedDaysAgo !== null && rec.lastCookedDaysAgo < 30;
                    const inLineup = lineup.some((l) => l.recipeId === rec.contract.id);
                    const calc = calculateHouseholdRecipeBreakdown(
                      rec.contract,
                      UK_COFID_CATALOG,
                      rec.contract.defaultPortions,
                      supermarket,
                    );
                    return (
                      <div
                        key={rec.contract.id}
                        className={`ks-subcard p-3.5 space-y-2 ${inCooldown ? "opacity-60" : ""}`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="px-2 py-0.5 rounded-full ks-badge font-semibold">
                            {DINERS_LABELS[rec.contract.dinersMode].pill}
                          </span>
                          {inCooldown ? (
                            <span className="font-semibold">
                              🔒 {30 - (rec.lastCookedDaysAgo ?? 0)}d Cooldown
                            </span>
                          ) : (
                            <span className="font-mono">
                              ~£{calc.proRataPortionCostGbp.toFixed(2)}/p ({activeStore.label})
                            </span>
                          )}
                        </div>
                        <div className="ks-heading font-bold text-sm sm:text-base">
                          {rec.contract.heroEmoji} {rec.contract.title}
                        </div>
                        <div className="text-xs ks-muted">
                          {rec.contract.cuisine} · {rec.contract.prepTimeMins}m ·{" "}
                          {calc.primaryPerPortion.kcal} kcal / {calc.primaryPerPortion.proteinGrams}g P
                          {calc.partnerVeganPerPortion
                            ? ` (Partner Vegan: ${calc.partnerVeganPerPortion.proteinGrams}g P)`
                            : ""}
                        </div>
                        <div className="flex items-center justify-between pt-1 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveCookId(rec.contract.id);
                              setActiveCookStep(0);
                              setActiveTab("cook");
                            }}
                            className="underline font-semibold"
                          >
                            View Mise en Place &amp; Steps →
                          </button>
                          {inCooldown ? (
                            <span className="ks-muted italic">Cooked {rec.lastCookedDaysAgo}d ago</span>
                          ) : inLineup ? (
                            <span className="font-bold">✓ In Lineup</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setLineup((prev) => [
                                  ...prev,
                                  {
                                    recipeId: rec.contract.id,
                                    portions: rec.contract.defaultPortions,
                                    slot: rec.contract.isBatchFriendly ? "batch" : "oneoff",
                                  },
                                ]);
                                notify(`Added "${rec.contract.title}" to weekly lineup!`);
                              }}
                              className="px-3 py-1 rounded-xl ks-btn-primary font-semibold"
                            >
                              + Add to Week
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </section>
        )}

        {/* TAB 2: TWO-STAGE UK SUPERMARKET SHOPPING LIST */}
        {activeTab === "shop" && (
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
                    onClick={() => setSupermarket(sid)}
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

            <div className="flex items-center justify-between text-xs">
              <span className="ks-muted">
                Stage 1: Tap <strong>🏠 Have</strong> at home · Stage 2: Tick <strong>🛒 In Trolley</strong>{" "}
                in store
              </span>
              <button
                type="button"
                onClick={() => setHideInTrolley((v) => !v)}
                className="px-2.5 py-1 rounded-lg ks-btn-outline font-semibold"
              >
                {hideInTrolley ? "Show In-Trolley" : "Hide In-Trolley"}
              </button>
            </div>

            <div className="space-y-2">
              {shoppingBasket.storeItems
                .filter((item) => !hideInTrolley || item.status !== "in_trolley")
                .map((item) => {
                  const inTrolley = item.status === "in_trolley";
                  return (
                    <div
                      key={item.cofidId}
                      className={`ks-subcard p-3 flex items-center justify-between gap-2 ${inTrolley ? "opacity-55" : ""}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void updateItemShopStatus(item.cofidId, inTrolley ? "need" : "in_trolley")
                        }
                        className="flex items-center gap-3 text-left min-w-0 flex-1"
                      >
                        <span
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0 ${inTrolley ? "ks-btn-primary" : "ks-card"}`}
                        >
                          {inTrolley ? "✓" : ""}
                        </span>
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-semibold truncate ${inTrolley ? "line-through" : ""}`}
                          >
                            {item.ukName}
                          </div>
                          <div className="text-xs ks-muted truncate">
                            {item.aisle} · {item.gramsNeeded}g ({item.packsNeeded}× pack) ·{" "}
                            {item.recipes.join(" + ")}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-mono font-bold px-2 py-1 rounded ks-card">
                          £{item.linePriceGbp.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void updateItemShopStatus(item.cofidId, "have_at_home")}
                          className="px-2.5 py-1 rounded-lg ks-btn-outline text-xs font-semibold"
                        >
                          🏠 Have
                        </button>
                      </div>
                    </div>
                  );
                })}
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
                      onClick={() => void updateItemShopStatus(h.cofidId, "need")}
                      className="px-2 py-0.5 rounded ks-btn-outline shrink-0"
                    >
                      Need to Buy ↑
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* TAB 3: CHEF COOK MODE (SPLIT-SCREEN + MISE EN PLACE + PARTNER SPLIT) */}
        {activeTab === "cook" && (
          <section className="space-y-3">
            <div className="ks-card p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={activeCookRecord.contract.id}
                  onChange={(e) => {
                    setActiveCookId(e.target.value);
                    setActiveCookStep(0);
                    setTimerRunning(false);
                    setTimerRemaining(null);
                  }}
                  className="px-3 py-1.5 rounded-xl ks-subcard text-xs sm:text-sm font-bold"
                  aria-label="Select recipe to cook"
                >
                  {recipes.map((r) => (
                    <option key={r.contract.id} value={r.contract.id}>
                      {r.contract.heroEmoji} {r.contract.title}
                    </option>
                  ))}
                </select>
                <span className="text-xs px-2.5 py-1 rounded-full ks-badge font-semibold">
                  {DINERS_LABELS[activeCookRecord.contract.dinersMode].pill}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setCookDetailMode((m) => (m === "detailed" ? "recap" : "detailed"))}
                  className="px-3 py-1.5 rounded-xl ks-btn-outline font-semibold"
                >
                  {cookDetailMode === "detailed" ? "👨‍🍳 Detailed Chef Guide" : "⚡ Quick Recap Mode"}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleScreenWakeLock()}
                  className={`px-3 py-1.5 rounded-xl font-semibold ${wakeLockActive ? "ks-btn-primary" : "ks-btn-outline"}`}
                >
                  {wakeLockActive ? "🔆 Screen Wake Lock ON" : "🌙 Wake Lock Off"}
                </button>
              </div>
            </div>

            {/* Part 1: Mise en Place */}
            <div className="ks-card p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider">
                🔪 Part 1 · Before You Turn On the Hob (Mise en Place)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {activeCookRecord.contract.miseEnPlace.map((item, idx) => {
                  const key = `${activeCookRecord.contract.id}_${idx}`;
                  const done = Boolean(miseChecked[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMiseChecked((p) => ({ ...p, [key]: !done }))}
                      className={`ks-subcard p-2.5 text-xs text-left flex items-start gap-2 ${done ? "opacity-55 line-through" : ""}`}
                    >
                      <span className="w-5 h-5 rounded ks-card flex items-center justify-center font-bold shrink-0">
                        {done ? "✓" : idx + 1}
                      </span>
                      <span>{item}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Part 2: Tablet Landscape Split-Screen */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5 ks-card p-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider ks-muted">
                  Scaled UK Metric Ingredients ({activeCookRecord.contract.defaultPortions} Portions)
                </div>
                <div className="space-y-1 text-xs">
                  {activeCookRecord.contract.ingredients.map((ing) => (
                    <div
                      key={`${ing.cofidId}-${ing.role}`}
                      className="flex items-center justify-between py-1 border-b border-[var(--ks-border)]"
                    >
                      <span>
                        {ing.role === "omnivore_split" ? "👤 " : ing.role === "vegan_split" ? "🌱 " : ""}
                        {ing.ukIngredientName}
                      </span>
                      <span className="font-mono font-bold">{ing.rawWeightGrams}g</span>
                    </div>
                  ))}
                </div>
                <div className="ks-subcard p-3 text-xs space-y-1">
                  <div className="font-bold">📦 Batch &amp; Reheat Engineering</div>
                  <div>
                    <strong>Keep Separate:</strong> {activeCookRecord.contract.batchKeepSeparateNote}
                  </div>
                  <div className="ks-muted">
                    <strong>Reheat:</strong> {activeCookRecord.contract.reheatInstructions}
                  </div>
                </div>
              </div>

              <div className="md:col-span-7 ks-card p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold uppercase tracking-wider">
                      🔥 Step {activeStepIndex + 1} of {activeCookRecord.contract.steps.length}
                    </span>
                    <span className="px-2.5 py-1 rounded-full ks-badge font-semibold">
                      {currentStep.heatAndPanCue}
                    </span>
                  </div>

                  <p className="text-base sm:text-lg leading-relaxed font-medium">
                    <StepTokenText
                      text={
                        cookDetailMode === "detailed"
                          ? currentStep.detailedInstruction
                          : currentStep.quickRecap
                      }
                      recipe={activeCookRecord.contract}
                      catalog={UK_COFID_CATALOG}
                      targetPortions={activeCookRecord.contract.defaultPortions}
                    />
                  </p>

                  {currentStep.partnerSplitNote && (
                    <div className="p-3 rounded-xl ks-badge text-xs font-medium">
                      🔀 <strong>Partner Split-Pan Note:</strong> {currentStep.partnerSplitNote}
                    </div>
                  )}

                  {cookDetailMode === "detailed" && (
                    <div className="p-3 rounded-xl ks-subcard text-xs">
                      👀 <strong>Sensory Doneness Cue:</strong> {currentStep.sensoryDonenessCue}
                    </div>
                  )}

                  {currentStep.timerSeconds > 0 && (
                    <div className="p-3 rounded-xl ks-subcard flex items-center justify-between">
                      <div className="font-mono text-lg font-bold">
                        ⏱️ {Math.floor((timerRemaining ?? currentStep.timerSeconds) / 60)}:
                        {String((timerRemaining ?? currentStep.timerSeconds) % 60).padStart(2, "0")}
                      </div>
                      <div className="flex gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            if (timerRemaining === null) {
                              setTimerRemaining(currentStep.timerSeconds);
                            }
                            setTimerRunning((r) => !r);
                          }}
                          className="px-3.5 py-1.5 rounded-xl ks-btn-primary font-bold"
                        >
                          {timerRunning ? "⏸ Pause" : "▶ Start Timer"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTimerRunning(false);
                            setTimerRemaining(currentStep.timerSeconds);
                          }}
                          className="px-3 py-1.5 rounded-xl ks-btn-outline"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={activeStepIndex === 0}
                    onClick={() => {
                      setActiveCookStep((s) => Math.max(0, s - 1));
                      setTimerRunning(false);
                      setTimerRemaining(null);
                    }}
                    className="py-3 rounded-xl ks-btn-outline text-sm font-bold disabled:opacity-40"
                  >
                    ← Previous
                  </button>
                  {activeStepIndex < activeCookRecord.contract.steps.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCookStep((s) => s + 1);
                        setTimerRunning(false);
                        setTimerRemaining(null);
                      }}
                      className="py-3 rounded-xl ks-btn-primary text-sm font-bold"
                    >
                      Next Step →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setRatingModalRecipeId(activeCookRecord.contract.id)}
                      className="py-3 rounded-xl ks-btn-primary text-sm font-bold"
                    >
                      🎉 Finish &amp; Rate Meal
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* TAB 4: RANKED HOUSEHOLD COOKBOOK */}
        {activeTab === "cookbook" && (
          <section className="ks-card p-4 space-y-3">
            <h2 className="ks-heading text-base sm:text-lg font-bold">
              Beli-Style Ranked Household Cookbook
            </h2>
            <p className="text-xs ks-muted">
              Tracks both household S-Tier hits (`😍 Both Loved`) and solo work-prep staples
            </p>
            <div className="space-y-2">
              {recipes
                .filter((r) => r.saved)
                .sort((a, b) => (a.rankOrder ?? 99) - (b.rankOrder ?? 99))
                .map((r, i) => (
                  <div
                    key={r.contract.id}
                    className="ks-subcard p-3.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-sm">
                        #{i + 1} ({r.tier}-Tier) · {r.contract.heroEmoji} {r.contract.title}
                      </div>
                      <div className="text-xs ks-muted">
                        {r.partnerVerdict === "both_loved"
                          ? "😍 Household Favourite (Both Loved)"
                          : r.partnerVerdict === "partner_liked"
                            ? "🌱 Partner Approved"
                            : "👤 Andrei Solo Prep"}{" "}
                        · Cooked {r.timesCooked}×
                      </div>
                    </div>
                    <span className="text-xs px-2.5 py-1 rounded-lg ks-card font-semibold">
                      {r.lastCookedDaysAgo !== null && r.lastCookedDaysAgo < 30
                        ? `🔒 ${30 - r.lastCookedDaysAgo}d cooldown`
                        : "✅ Eligible Repeat"}
                    </span>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* TAB 5: MULTI-HORIZON STATS & £ SPEND */}
        {activeTab === "stats" && (
          <section className="space-y-4">
            <div className="ks-card p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5 text-xs">
                {(
                  [
                    { id: "day", label: "📅 Day" },
                    { id: "week", label: "📆 Week" },
                    { id: "month", label: "🗓️ Month" },
                    { id: "totals", label: "🏆 All-Time Totals" },
                  ] as const
                ).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setStatsHorizon(h.id)}
                    className={`px-3 py-1.5 rounded-xl font-bold ${statsHorizon === h.id ? "ks-btn-primary" : "ks-btn-outline"}`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
              <span className="text-xs ks-muted">Deterministic UK CoFID Macros + ASDA/Store Spend</span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="ks-card p-3.5">
                <div className="text-xs ks-muted">Portions Prepped</div>
                <div className="text-2xl font-bold mt-1">{statsSummary.portions}</div>
              </div>
              <div className="ks-card p-3.5">
                <div className="text-xs ks-muted">Est. Grocery Spend</div>
                <div className="text-2xl font-bold font-mono mt-1">£{statsSummary.spendGbp.toFixed(2)}</div>
                <div className="text-xs ks-muted">Avg £{statsSummary.avgPortionGbp.toFixed(2)}/portion</div>
              </div>
              <div className="ks-card p-3.5">
                <div className="text-xs ks-muted">Saved vs Takeaway</div>
                <div className="text-2xl font-bold font-mono text-emerald-700 mt-1">
                  £{statsSummary.savedVsTakeawayGbp.toFixed(2)}
                </div>
              </div>
              <div className="ks-card p-3.5">
                <div className="text-xs ks-muted">Avg Protein &amp; Salt</div>
                <div className="text-2xl font-bold mt-1">
                  {statsSummary.avgProtein}g{" "}
                  <span className="text-xs font-normal ks-muted">/ {statsSummary.avgSalt}g salt</span>
                </div>
              </div>
              <div className="ks-card p-3.5">
                <div className="text-xs ks-muted">Unique Plants</div>
                <div className="text-2xl font-bold mt-1">{statsSummary.plantCount} / 30</div>
              </div>
            </div>
          </section>
        )}

        {/* TAB 6: HOUSEHOLD RULES, SANDBOX AUTH & PLUGGABLE AI */}
        {activeTab === "settings" && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="ks-card p-4 space-y-3">
              <h2 className="ks-heading text-base font-bold">
                Household Dietary Invariants (`config/household_profile.md`)
              </h2>
              <ul className="text-xs space-y-2 ks-subcard p-3.5">
                <li>
                  🚫 <strong>Permanent Protein Ban:</strong> Zero whole fish, seafood, prawns, salmon, cod,
                  tuna, or shellfish across all modes.
                </li>
                <li>
                  👤 <strong>Just Me (Andrei):</strong> Fermented sauces/pastes (Thai red curry paste with
                  shrimp paste, fish sauce, oyster sauce, Worcestershire) ARE allowed.
                </li>
                <li>
                  👩‍❤️‍👨 <strong>Both of Us / Partner Vegan:</strong> Shared bases are strictly 100% vegan with
                  explicit <code>partnerSplitNote</code> protein/topping divergence.
                </li>
              </ul>
            </div>

            <div className="ks-card p-4 space-y-3">
              <h2 className="ks-heading text-base font-bold">£0 Edge Sync &amp; Pluggable LLM Adapter</h2>
              <div className="flex gap-1.5 text-xs">
                {(["gemini", "claude", "openai"] as const).map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => {
                      setActiveLlmProvider(prov);
                      notify(`Switched LLM adapter to ${prov.toUpperCase()}`);
                    }}
                    className={`px-3 py-1.5 rounded-xl font-bold uppercase ${activeLlmProvider === prov ? "ks-btn-primary" : "ks-btn-outline"}`}
                  >
                    {prov}
                  </button>
                ))}
              </div>
              <div className="space-y-1">
                <label htmlFor="sync-token" className="text-xs font-semibold block">
                  Household Sync Token (leaves unauthenticated visitors in safe local Sandbox Mode)
                </label>
                <input
                  id="sync-token"
                  type="password"
                  value={syncTokenInput}
                  onChange={(e) => setSyncTokenInput(e.target.value)}
                  placeholder="Optional X-Household-Token for live Cloudflare/Turso sync"
                  className="w-full px-3 py-2 rounded-xl text-xs ks-subcard"
                />
              </div>
            </div>
          </section>
        )}

        {/* Post-Cook Rating Modal */}
        {ratingModalRecipeId && (
          <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-3 z-50">
            <div className="w-full max-w-md ks-card p-5 space-y-4">
              <h3 className="ks-heading font-bold text-base">Log Meal, Partner Verdict &amp; 30d Cooldown</h3>
              <div className="space-y-1.5">
                <div className="text-xs font-bold ks-muted">1. Cookbook Tier</div>
                <div className="grid grid-cols-4 gap-1.5 text-xs">
                  {(["S", "A", "B", "C"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setRatingTier(t)}
                      className={`py-2 rounded-xl font-bold ${ratingTier === t ? "ks-btn-primary" : "ks-btn-outline"}`}
                    >
                      {t}-Tier
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold ks-muted">2. Household / Partner Verdict</div>
                <div className="grid grid-cols-3 gap-1.5 text-xs">
                  {(
                    [
                      { id: "both_loved", label: "😍 Both Loved" },
                      { id: "partner_liked", label: "🌱 Partner Liked" },
                      { id: "solo_only", label: "👤 Solo Prep" },
                    ] as const
                  ).map((pv) => (
                    <button
                      key={pv.id}
                      type="button"
                      onClick={() => setRatingPartnerVerdict(pv.id)}
                      className={`py-2 px-1 rounded-xl font-semibold ${ratingPartnerVerdict === pv.id ? "ks-btn-primary" : "ks-btn-outline"}`}
                    >
                      {pv.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold ks-muted">3. Quick Next-Time Tweak</div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {["Make 1.5x sauce", "Extra fresh lime", "Boost chilli heat", "Even better on Day 3"].map(
                    (tw) => (
                      <button
                        key={tw}
                        type="button"
                        onClick={() => setRatingTweakChip((cur) => (cur === tw ? null : tw))}
                        className={`px-2.5 py-1 rounded-full ${ratingTweakChip === tw ? "ks-btn-primary" : "ks-btn-outline"}`}
                      >
                        {tw}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRatingModalRecipeId(null)}
                  className="px-4 py-2 rounded-xl ks-btn-outline text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void submitMealLog()}
                  className="px-4 py-2 rounded-xl ks-btn-primary text-xs font-bold"
                >
                  Save Log →
                </button>
              </div>
            </div>
          </div>
        )}

        {toast && (
          <div className="fixed bottom-4 right-4 max-w-sm px-4 py-3 rounded-xl ks-btn-primary text-xs font-bold shadow-lg z-50">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
