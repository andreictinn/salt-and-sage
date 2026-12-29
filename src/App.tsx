import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { AddRecipeModal } from "./components/AddRecipeModal";
import { CookTab } from "./components/CookTab";
import { CookbookTab } from "./components/CookbookTab";
import { ImportReview } from "./components/ImportReview";
import { LeftoversCard } from "./components/LeftoversCard";
import { PairwiseDuelModal } from "./components/PairwiseDuelModal";
import { PitchTab } from "./components/PitchTab";
import { RatingModal } from "./components/RatingModal";
import { SettingsTab } from "./components/SettingsTab";
import { ShopTab } from "./components/ShopTab";
import { StatsTab } from "./components/StatsTab";
import { StorageRecovery } from "./components/StorageRecovery";
import { TimerBar } from "./components/TimerBar";
import type { DinersMode, RecipeContractV1 } from "./contracts/recipe.v1";
import type { RecipeImport } from "./contracts/recipeImport.v1";
import { UK_COFID_CATALOG } from "./data/cofidUkCatalog";
import { type HouseholdRecipeRecord, SEED_HOUSEHOLD_RECIPES } from "./data/seedRecipes";
import {
  type EdgeLlmProvider,
  buildHouseholdRecipeRecord,
  clipRecipeViaEdge,
  extractOutboxSyncPayload,
  generateDishViaEdge,
  isEdgeArmed,
  isUsableEdgeUrl,
  pullHouseholdViaEdge,
  syncHouseholdViaEdge,
  toSyncRecipe,
} from "./lib/api/edgeClient";
import { isLeftoverPlanCurrent } from "./lib/cooking/leftovers";
import { useKitchenTimers } from "./lib/cooking/useKitchenTimers";
import {
  UK_SUPERMARKETS,
  type UkSupermarketId,
  calculateTakeawaySavingsGbp,
} from "./lib/costing/uk-supermarkets";
import {
  type SharedRecipePayload,
  setNativeKeepAwake,
  subscribeAppResume,
  subscribeNativeBackButton,
  subscribeShareIntent,
  syncNativeStatusBarTheme,
} from "./lib/native/androidBridge";
import { getCooldownStatus } from "./lib/nutrition/cofid";
import { calculateHouseholdRecipeBreakdown } from "./lib/nutrition/splitPanMath";
import {
  type PairwiseDuelSession,
  type RankableTier,
  advanceDuelSession,
  applyRankedInsertion,
  createDuelSession,
  getCurrentDuelOpponentId,
} from "./lib/ranking/pairwiseRank";
import { insertOrReplaceLineupSlot } from "./lib/recipes/recipeIntake";
import { getItemsToClearForNewShop, getTicksToClearForRecipe } from "./lib/shopping/shopList";
import { type StatsHorizon, filterLogsByPeriod, getPeriodRangeLabel } from "./lib/stats/periodWindow";
import {
  type CookLogEntry,
  type CornerStyle,
  type CustomShopExtra,
  type LineupEntry,
  type ShopItemStatus,
  type StudioThemeId,
  clearOfflineOutbox,
  clearPersistedHouseholdState,
  enqueueOfflineMutation,
  getOutboxCount,
  loadPersistedHouseholdState,
  mergeSeedRecipes,
  readOfflineOutbox,
  removeFromOutbox,
  saveLastGoodCopy,
  savePersistedHouseholdState,
  storeSetAside,
} from "./lib/storage/localDb";
import { type QuarantinedItem, splitUsableMeals, splitUsableRecipes } from "./lib/storage/quarantine";
import { removeSampleLogs, removeSampleRatings } from "./lib/storage/sampleData";
import { getDietaryErrors } from "./lib/validators/recipeGate";

type ActiveTab = "pitch" | "shop" | "cook" | "cookbook" | "stats" | "settings";

const ACCENT_PRESETS = [
  { label: "Botanical Sage", hex: "#276749" },
  { label: "Terracotta", hex: "#c85a32" },
  { label: "Izakaya Amber", hex: "#d97706" },
  { label: "Chilli Coral", hex: "#e11d48" },
  { label: "Manchester Slate", hex: "#1e3a8a" },
  { label: "Aubergine Plum", hex: "#7e22ce" },
  { label: "Deep Teal", hex: "#0f766e" },
] as const;

const CORNER_RADIUS_MAP: Record<CornerStyle, string> = {
  sharp: "0.55rem",
  soft: "1.05rem",
  pill: "1.45rem",
};

const DEFAULT_LINEUP: LineupEntry[] = [
  { recipeId: "r_split_burrito", portions: 4, slot: "batch" },
  { recipeId: "r_vegan_harissa_chickpea", portions: 4, slot: "batch" },
  { recipeId: "r_solo_thai_red", portions: 4, slot: "batch" },
];

const DEFAULT_SHOP_STATUS: Record<string, ShopItemStatus> = {
  olive_oil: "have_at_home",
  soy_sauce: "have_at_home",
  jasmine_rice: "have_at_home",
  basmati_rice: "have_at_home",
  garlic: "have_at_home",
  red_onion: "have_at_home",
};

const DEFAULT_CUSTOM_EXTRAS: CustomShopExtra[] = [
  {
    id: "extra_oat_milk",
    name: "Barista Oat Milk (1L)",
    aisle: "Chilled & Dairy-Free",
    priceGbp: 1.75,
    status: "need",
  },
];

const DEFAULT_PINNED_WIDGETS = ["streak_plants", "budget_pulse", "comeback_gem"];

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
] as const;

/** Names saved recipes that break the current food rules, so syncing flags them instead of hiding them. */
function describeDietaryProblems(contracts: readonly RecipeContractV1[]): string {
  const titles = contracts
    .filter((c) => getDietaryErrors(c, UK_COFID_CATALOG).length > 0)
    .map((c) => `"${c.title}"`);
  return titles.length > 0
    ? ` ⚠️ Check before cooking, these break your food rules: ${titles.join(", ")}`
    : "";
}

/** Drops widgets that no longer exist from saved preferences. */
function keepKnownWidgets(ids: readonly string[]): string[] {
  return ids.filter((id) => HOME_WIDGETS.some((w) => w.id === id));
}

function isKnownSupermarket(id: unknown): id is UkSupermarketId {
  return typeof id === "string" && Object.hasOwn(UK_SUPERMARKETS, id);
}

const UI_STORAGE_KEY = "salt_and_sage_studio_v1";
const EDGE_STORAGE_KEY = "salt_and_sage_edge_v1";

const DEFAULT_EDGE_BASE_URL = "https://salt-and-sage.pages.dev";

function loadEdgePrefs(): { apiBaseUrl: string; syncToken: string; provider: EdgeLlmProvider } {
  try {
    const raw = localStorage.getItem(EDGE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        apiBaseUrl?: string;
        syncToken?: string;
        provider?: EdgeLlmProvider;
      };
      const savedUrl = parsed.apiBaseUrl?.trim() ?? "";
      return {
        apiBaseUrl: isUsableEdgeUrl(savedUrl) ? savedUrl : DEFAULT_EDGE_BASE_URL,
        syncToken: parsed.syncToken ?? "",
        provider: parsed.provider ?? "gemini",
      };
    }
  } catch {
    // Ignore storage read failure
  }
  return { apiBaseUrl: DEFAULT_EDGE_BASE_URL, syncToken: "", provider: "gemini" };
}

/** How long the app must run on loaded data before that data counts as the last good copy. */
const LAST_GOOD_COPY_DELAY_MS = 5000;

export function App() {
  // Only true once saved data has been read successfully (or there was none). Nothing is saved before that.
  const [hydrated, setHydrated] = useState(false);
  const [loadFailure, setLoadFailure] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [setAsideItems, setSetAsideItems] = useState<QuarantinedItem[]>([]);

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

  const [customAccentHex, setCustomAccentHex] = useState<string | null>(null);
  const [cornerStyle, setCornerStyle] = useState<CornerStyle>("soft");
  const [kitchenName, setKitchenName] = useState("Salt & Sage Studio");
  const [chefAvatar, setChefAvatar] = useState("🌿");
  const [cardDensity, setCardDensity] = useState<"rich" | "compact">("rich");
  const [supermarket, setSupermarket] = useState<UkSupermarketId>("ASDA");
  const [pinnedWidgets, setPinnedWidgets] = useState<string[]>(DEFAULT_PINNED_WIDGETS);
  const [customiserOpen, setCustomiserOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>("pitch");
  const [dinersFilter, setDinersFilter] = useState<"all" | DinersMode>("all");
  const [cravingFilter, setCravingFilter] = useState<string>("All");
  const [offlineSim, setOfflineSim] = useState(false);
  const [outboxCount, setOutboxCount] = useState(0);
  const outboxFlushRunning = useRef(false);
  const [edgeBaseUrl, setEdgeBaseUrl] = useState(() => loadEdgePrefs().apiBaseUrl);
  const [syncTokenInput, setSyncTokenInput] = useState(() => loadEdgePrefs().syncToken);
  const [activeLlmProvider, setActiveLlmProvider] = useState<EdgeLlmProvider>(() => loadEdgePrefs().provider);
  const [edgeBusy, setEdgeBusy] = useState<"clip" | "generate" | "sync" | "pull" | null>(null);
  const [edgeSyncFeedback, setEdgeSyncFeedback] = useState<{
    tone: "ok" | "err" | "info";
    text: string;
  } | null>(null);
  const [cravingPromptInput, setCravingPromptInput] = useState("");

  const [recipes, setRecipes] = useState<HouseholdRecipeRecord[]>(() => [...SEED_HOUSEHOLD_RECIPES]);
  const [lineup, setLineup] = useState<LineupEntry[]>(DEFAULT_LINEUP);

  const [shopStatus, setShopStatus] = useState<Record<string, ShopItemStatus>>(DEFAULT_SHOP_STATUS);
  const [customShopExtras, setCustomShopExtras] = useState<CustomShopExtra[]>(DEFAULT_CUSTOM_EXTRAS);
  const [newExtraName, setNewExtraName] = useState("");
  const [newExtraPrice, setNewExtraPrice] = useState("2.00");
  const [newExtraAisle, setNewExtraAisle] = useState("Household & Extras");
  const [hideInTrolley, setHideInTrolley] = useState(false);

  const [activeCookId, setActiveCookId] = useState("r_split_burrito");
  const [activeCookStep, setActiveCookStep] = useState(0);
  const [cookDetailMode, setCookDetailMode] = useState<"detailed" | "recap">("detailed");
  const [miseChecked, setMiseChecked] = useState<Record<string, boolean>>({});
  const [keepScreenOn, setKeepScreenOn] = useState(true);
  const [cookLogs, setCookLogs] = useState<CookLogEntry[]>([]);
  const [statsHorizon, setStatsHorizon] = useState<StatsHorizon>("month");
  const [statsPeriodOffset, setStatsPeriodOffset] = useState(0);

  const [ratingModalRecipeId, setRatingModalRecipeId] = useState<string | null>(null);
  const [ratingTier, setRatingTier] = useState<RankableTier>("S");
  const [ratingPartnerVerdict, setRatingPartnerVerdict] = useState<
    "both_loved" | "partner_liked" | "solo_only"
  >("both_loved");
  const [ratingTweakChip, setRatingTweakChip] = useState<string | null>(null);
  const [ratingFeel, setRatingFeel] = useState("Energised & Sharp");
  const [duelSession, setDuelSession] = useState<PairwiseDuelSession | null>(null);
  const [addRecipeModalState, setAddRecipeModalState] = useState<{
    open: boolean;
    replaceSlotIndex: number | null;
  }>({ open: false, replaceSlotIndex: null });
  const [importDraft, setImportDraft] = useState<{
    imported: RecipeImport;
    replaceSlotIndex: number | null;
  } | null>(null);
  const [sharedClip, setSharedClip] = useState<SharedRecipePayload | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Hydrate full household state from local Dexie (IndexedDB) on boot
  useEffect(() => {
    let cancelled = false;
    let lastGoodTimer: number | undefined;
    void (async () => {
      const [loaded, pendingOutbox] = await Promise.all([loadPersistedHouseholdState(), getOutboxCount()]);
      if (cancelled) return;
      if (loaded.status === "failed") {
        setLoadFailure(loaded.reason);
        return;
      }
      if (loaded.status === "loaded") {
        const persisted = loaded.state;
        const { rawJson } = loaded;
        setSetAsideItems(loaded.setAside);
        lastGoodTimer = window.setTimeout(() => void saveLastGoodCopy(rawJson), LAST_GOOD_COPY_DELAY_MS);
        if (persisted.recipes) {
          setRecipes(
            removeSampleRatings(
              mergeSeedRecipes(persisted.recipes, SEED_HOUSEHOLD_RECIPES),
              persisted.cookLogs ?? [],
            ),
          );
        }
        if (persisted.lineup) setLineup(persisted.lineup);
        if (persisted.cookLogs) setCookLogs(removeSampleLogs(persisted.cookLogs));
        if (persisted.shopStatus) setShopStatus(persisted.shopStatus);
        if (persisted.customShopExtras) setCustomShopExtras(persisted.customShopExtras);
        if (persisted.miseChecked) setMiseChecked(persisted.miseChecked);
        if (persisted.studioPrefs) {
          const p = persisted.studioPrefs;
          if (p.themeId) setThemeId(p.themeId);
          if (p.customAccentHex !== undefined) setCustomAccentHex(p.customAccentHex);
          if (p.cornerStyle) setCornerStyle(p.cornerStyle);
          if (p.kitchenName) setKitchenName(p.kitchenName);
          if (p.chefAvatar) setChefAvatar(p.chefAvatar);
          if (p.cardDensity) setCardDensity(p.cardDensity);
          if (isKnownSupermarket(p.supermarket)) setSupermarket(p.supermarket);
          if (Array.isArray(p.pinnedWidgets)) setPinnedWidgets(keepKnownWidgets(p.pinnedWidgets));
        }
      }
      if (pendingOutbox > 0) setOutboxCount(pendingOutbox);
      setHydrated(true);
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(lastGoodTimer);
    };
  }, []);

  // Sync native Android status/navigation bar icon contrast with active theme
  useEffect(() => {
    syncNativeStatusBarTheme(themeId === "midnight_izakaya");
  }, [themeId]);

  // Persist themeId immediately to localStorage for zero-flash paint
  useEffect(() => {
    try {
      localStorage.setItem(UI_STORAGE_KEY, JSON.stringify({ themeId }));
    } catch {
      // Ignore storage write failure
    }
  }, [themeId]);

  // Persist Edge API URL, token & LLM provider locally on device
  useEffect(() => {
    try {
      localStorage.setItem(
        EDGE_STORAGE_KEY,
        JSON.stringify({
          apiBaseUrl: edgeBaseUrl,
          syncToken: syncTokenInput,
          provider: activeLlmProvider,
        }),
      );
    } catch {
      // Ignore storage write failure
    }
  }, [edgeBaseUrl, syncTokenInput, activeLlmProvider]);

  // Persist full household state to Dexie whenever user mutates state post-hydration
  useEffect(() => {
    if (!hydrated) return;
    void savePersistedHouseholdState({
      recipes,
      lineup,
      cookLogs,
      shopStatus,
      customShopExtras,
      miseChecked,
      studioPrefs: {
        themeId,
        customAccentHex,
        cornerStyle,
        kitchenName,
        chefAvatar,
        cardDensity,
        supermarket,
        pinnedWidgets,
      },
    }).then((ok) => setSaveFailed(!ok));
  }, [
    hydrated,
    recipes,
    lineup,
    cookLogs,
    shopStatus,
    customShopExtras,
    miseChecked,
    themeId,
    customAccentHex,
    cornerStyle,
    kitchenName,
    chefAvatar,
    cardDensity,
    supermarket,
    pinnedWidgets,
  ]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  // Native Android Share-Sheet receiver + Hardware Back button navigation
  useEffect(() => {
    const unsubShare = subscribeShareIntent((payload) => {
      setSharedClip(payload);
      setActiveTab("pitch");
    });
    const unsubBack = subscribeNativeBackButton(() => {
      if (importDraft) {
        setImportDraft(null);
        return true;
      }
      if (addRecipeModalState.open) {
        setAddRecipeModalState({ open: false, replaceSlotIndex: null });
        return true;
      }
      if (duelSession) {
        setDuelSession(null);
        return true;
      }
      if (ratingModalRecipeId) {
        setRatingModalRecipeId(null);
        return true;
      }
      if (customiserOpen) {
        setCustomiserOpen(false);
        return true;
      }
      if (activeTab !== "pitch") {
        setActiveTab("pitch");
        return true;
      }
      return false;
    });
    return () => {
      unsubShare();
      unsubBack();
    };
  }, [importDraft, addRecipeModalState.open, duelSession, ratingModalRecipeId, customiserOpen, activeTab]);

  const kitchen = useKitchenTimers(notify);

  // Keep the screen on while a recipe step is open, unless the cook turned that off
  const wakeLockActive = keepScreenOn && hydrated && activeTab === "cook";
  useEffect(() => {
    if (!wakeLockActive) return;
    void setNativeKeepAwake(true);
    return () => void setNativeKeepAwake(false);
  }, [wakeLockActive]);

  // Merged Two-Stage Supermarket Basket + Costing (includes custom shop extras)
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

    const scaledExtras = customShopExtras.map((ex) => ({
      ...ex,
      scaledPriceGbp: +(ex.priceGbp * store.asdaMultiplier).toFixed(2),
    }));

    const extrasFullGbp = scaledExtras.reduce((s, x) => s + x.scaledPriceGbp, 0);
    const extrasHaveGbp = scaledExtras
      .filter((x) => x.status === "have_at_home")
      .reduce((s, x) => s + x.scaledPriceGbp, 0);

    const fullBasketGbp = +(allItems.reduce((s, x) => s + x.linePriceGbp, 0) + extrasFullGbp).toFixed(2);
    const haveAtHomeItems = allItems.filter((x) => x.status === "have_at_home");
    const storeItems = allItems.filter((x) => x.status !== "have_at_home");
    const haveAtHomeSavedGbp = +(
      haveAtHomeItems.reduce((s, x) => s + x.linePriceGbp, 0) + extrasHaveGbp
    ).toFixed(2);
    const remainingTillGbp = +Math.max(0, fullBasketGbp - haveAtHomeSavedGbp).toFixed(2);
    const discounterWarnings = store.isDiscounter ? storeItems.filter((x) => !x.discounterStocked) : [];

    return {
      store,
      allItems,
      storeItems,
      haveAtHomeItems,
      scaledExtras,
      fullBasketGbp,
      haveAtHomeSavedGbp,
      remainingTillGbp,
      discounterWarnings,
    };
  }, [lineup, recipes, shopStatus, customShopExtras, supermarket]);

  const isOfflineNow = () => offlineSim || (typeof navigator !== "undefined" && navigator.onLine === false);

  const updateItemShopStatus = async (cofidId: string, nextStatus: ShopItemStatus) => {
    setShopStatus((prev) => ({ ...prev, [cofidId]: nextStatus }));
    if (isOfflineNow()) {
      const queued = await enqueueOfflineMutation("shopping_status", { cofidId, nextStatus });
      setOutboxCount((c) => Math.max(queued, c + 1));
    }
    if (nextStatus === "have_at_home") {
      notify("🏠 Marked as Have at Home — pack cost deducted from till spend!");
    }
  };

  /** Puts items back on the list to buy, queueing the change when offline like any other tick. */
  const markItemsNeeded = (ids: readonly string[]) => {
    if (ids.length === 0) return;
    setShopStatus((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = "need";
      return next;
    });
    if (isOfflineNow()) {
      void Promise.all(
        ids.map((cofidId) => enqueueOfflineMutation("shopping_status", { cofidId, nextStatus: "need" })),
      ).then((counts) => setOutboxCount((c) => Math.max(...counts, c + ids.length)));
    }
  };

  const clearPrepTicks = (recipeId: string, stepCount: number) => {
    setMiseChecked((prev) => {
      const next = { ...prev };
      for (let i = 0; i < stepCount; i++) delete next[`${recipeId}_${i}`];
      return next;
    });
  };

  /** A recipe newly added to the week needs buying and prepping again. */
  const prepareRecipeForWeek = (contract: RecipeContractV1) => {
    markItemsNeeded(getTicksToClearForRecipe(shopStatus, contract));
    clearPrepTicks(contract.id, contract.miseEnPlace.length);
  };

  const startNewShop = () => {
    markItemsNeeded(getItemsToClearForNewShop(shopStatus, UK_COFID_CATALOG));
    setCustomShopExtras((prev) =>
      prev.map((ex) => (ex.status === "in_trolley" ? { ...ex, status: "need" } : ex)),
    );
    setHideInTrolley(false);
    notify("🧺 New shop started. Cupboard staples are still marked as at home.");
  };

  const addCustomShopExtra = async () => {
    const trimmed = newExtraName.trim();
    if (!trimmed) return;
    const parsedPrice = Number.parseFloat(newExtraPrice);
    const safePrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? +parsedPrice.toFixed(2) : 0;
    const extra: CustomShopExtra = {
      id: `extra_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      aisle: newExtraAisle,
      priceGbp: safePrice,
      status: "need",
    };
    setCustomShopExtras((prev) => [extra, ...prev]);
    setNewExtraName("");
    if (isOfflineNow()) {
      const queued = await enqueueOfflineMutation("shopping_status", { customExtraAdded: extra });
      setOutboxCount((c) => Math.max(queued, c + 1));
    }
    notify(`➕ Added "${trimmed}" (£${safePrice.toFixed(2)}) to UK Shop!`);
  };

  const updateCustomExtraStatus = async (id: string, nextStatus: ShopItemStatus) => {
    setCustomShopExtras((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: nextStatus } : item)),
    );
    if (isOfflineNow()) {
      const queued = await enqueueOfflineMutation("shopping_status", { customExtraId: id, nextStatus });
      setOutboxCount((c) => Math.max(queued, c + 1));
    }
  };

  const removeCustomExtra = (id: string) => {
    setCustomShopExtras((prev) => prev.filter((item) => item.id !== id));
    if (isOfflineNow()) {
      void enqueueOfflineMutation("shopping_status", { customExtraRemovedId: id }).then((queued) =>
        setOutboxCount((c) => Math.max(queued, c + 1)),
      );
    }
  };

  const edgeConfig = useMemo(
    () => ({
      apiBaseUrl: edgeBaseUrl,
      syncToken: syncTokenInput,
      provider: activeLlmProvider,
    }),
    [edgeBaseUrl, syncTokenInput, activeLlmProvider],
  );

  const edgeArmed = isEdgeArmed(edgeConfig);

  /** Sends queued changes and removes only those the server accepted. Null means there was nothing to send. */
  const sendOutbox = async (): Promise<{ sent: number; left: number; error?: string } | null> => {
    if (outboxFlushRunning.current) return null;
    outboxFlushRunning.current = true;
    try {
      const outbox = await readOfflineOutbox();
      const { sentIds, ...payload } = extractOutboxSyncPayload(outbox, recipes);
      if (sentIds.length === 0) return null;
      const res = await syncHouseholdViaEdge(edgeConfig, payload);
      if (!res.ok) return { sent: 0, left: outbox.length, error: res.message };
      const left = await removeFromOutbox(sentIds);
      setOutboxCount(left);
      return { sent: sentIds.length, left };
    } finally {
      outboxFlushRunning.current = false;
    }
  };
  const sendOutboxRef = useRef(sendOutbox);
  sendOutboxRef.current = sendOutbox;

  // Re-acquire Wake Lock and auto-flush offline outbox on app resume or 5G reconnect
  useEffect(() => {
    const flushOutboxIfReady = async () => {
      if (wakeLockActive) {
        await setNativeKeepAwake(true);
      }
      if (!hydrated || offlineSim || !edgeArmed || outboxCount <= 0) return;
      const result = await sendOutboxRef.current();
      if (result && result.sent > 0) {
        setToast(`☁️ Auto-synced ${result.sent} offline changes to Turso!`);
      }
    };

    const unsubResume = subscribeAppResume(() => {
      void flushOutboxIfReady();
    });
    const onOnline = () => {
      void flushOutboxIfReady();
    };
    window.addEventListener("online", onOnline);
    return () => {
      unsubResume();
      window.removeEventListener("online", onOnline);
    };
  }, [hydrated, wakeLockActive, offlineSim, edgeArmed, outboxCount]);

  const commitRecipeToHousehold = (contract: RecipeContractV1, replaceSlotIndex: number | null = null) => {
    const record = buildHouseholdRecipeRecord(contract);
    setRecipes((prev) => [record, ...prev.filter((r) => r.contract.id !== record.contract.id)]);
    setLineup((prev) => insertOrReplaceLineupSlot(prev, record.contract, replaceSlotIndex));
    prepareRecipeForWeek(record.contract);
    return record;
  };

  const handleClipSharedUrl = async (
    url: string,
    dinersModeOverride?: DinersMode,
    replaceSlotIndex: number | null = null,
  ): Promise<string | null> => {
    setEdgeBusy("clip");
    const res = await clipRecipeViaEdge(edgeConfig, {
      url,
      dinersMode: dinersModeOverride ?? (dinersFilter === "all" ? "both_of_us" : dinersFilter),
    });
    setEdgeBusy(null);
    if (!res.ok) {
      notify(res.message);
      if (res.mode === "sandbox") setActiveTab("settings");
      return res.message;
    }
    setImportDraft({ imported: res.data, replaceSlotIndex });
    return null;
  };

  const handleClipRawText = async (params: {
    rawText: string;
    dinersMode: DinersMode;
    replaceSlotIndex: number | null;
  }): Promise<string | null> => {
    setEdgeBusy("clip");
    const res = await clipRecipeViaEdge(edgeConfig, {
      rawText: params.rawText,
      dinersMode: params.dinersMode,
    });
    setEdgeBusy(null);
    if (!res.ok) {
      notify(res.message);
      return res.message;
    }
    setImportDraft({ imported: res.data, replaceSlotIndex: params.replaceSlotIndex });
    return null;
  };

  const saveImportedRecipe = async () => {
    if (!importDraft) return;
    const { imported, replaceSlotIndex } = importDraft;
    setImportDraft(null);
    setSharedClip(null);
    await handleSaveManualRecipe(imported.recipe, replaceSlotIndex);
    if (!isOfflineNow() && edgeArmed) await sendOutboxRef.current();
  };

  const handleGenerateFreshDish = async (overrides?: {
    dinersMode?: DinersMode;
    cravingPrompt?: string;
    replaceSlotIndex?: number | null;
  }): Promise<string | null> => {
    setEdgeBusy("generate");
    const targetDiners = overrides?.dinersMode ?? (dinersFilter === "all" ? "both_of_us" : dinersFilter);
    const promptText =
      overrides?.cravingPrompt?.trim() ||
      cravingPromptInput.trim() ||
      (cravingFilter === "All"
        ? "Proactive Manchester high-umami weekly discovery"
        : `${cravingFilter} vibe`);
    const res = await generateDishViaEdge(edgeConfig, {
      dinersMode: targetDiners,
      cravingPrompt: promptText,
    });
    setEdgeBusy(null);
    if (!res.ok) {
      notify(res.message);
      if (res.mode === "sandbox" && !overrides) setActiveTab("settings");
      return res.message;
    }
    const slotIdx = overrides?.replaceSlotIndex ?? null;
    const record = commitRecipeToHousehold(res.data.recipe, slotIdx);
    setCravingPromptInput("");
    setAddRecipeModalState({ open: false, replaceSlotIndex: null });
    notify(
      slotIdx !== null
        ? `🔄 Replaced Slot #${slotIdx + 1} with "${record.contract.title}"!`
        : `✨ Generated "${record.contract.title}" & added to Weekly Lineup!`,
    );
    return null;
  };

  const handleSaveManualRecipe = async (contract: RecipeContractV1, replaceSlotIndex: number | null) => {
    const record = commitRecipeToHousehold(contract, replaceSlotIndex);
    const queued = await enqueueOfflineMutation("recipe_upsert", { contract });
    setOutboxCount((c) => Math.max(queued, c + 1));
    setAddRecipeModalState({ open: false, replaceSlotIndex: null });
    notify(
      replaceSlotIndex !== null
        ? `💾 Saved "${record.contract.title}" into Slot #${replaceSlotIndex + 1} (offline ready)!`
        : `💾 Saved "${record.contract.title}" to Weekly Lineup (offline ready)!`,
    );
  };

  const handleSyncNow = async () => {
    if (!hydrated) {
      // The screen shows defaults, not the real data, so pushing would overwrite the server with them.
      notify("Your saved data hasn't loaded, so nothing was sent.");
      return;
    }
    setEdgeBusy("sync");
    setEdgeSyncFeedback({ tone: "info", text: "⏳ Syncing household library, logs & outbox to Turso…" });
    const outbox = await readOfflineOutbox();
    const { shoppingStates, sentIds } = extractOutboxSyncPayload(outbox, recipes);
    const mergedStates: Array<{ ingredientKey: string; status: ShopItemStatus }> =
      shoppingStates.length > 0
        ? shoppingStates
        : Object.entries(shopStatus).map(([ingredientKey, status]) => ({ ingredientKey, status }));
    const res = await syncHouseholdViaEdge(edgeConfig, {
      recipes: recipes.map(toSyncRecipe),
      shoppingStates: mergedStates,
      cookLogs,
      studioPrefs: {
        themeId,
        customAccentHex,
        cornerStyle,
        kitchenName,
        chefAvatar,
        cardDensity,
        supermarket,
        pinnedWidgets,
      },
    });
    setEdgeBusy(null);
    if (!res.ok) {
      setEdgeSyncFeedback({ tone: "err", text: `⚠️ ${res.message}` });
      notify(res.message);
      return;
    }
    setOutboxCount(await removeFromOutbox(sentIds));
    const timeLabel = new Date(res.data.syncedAt).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const summary = `☁️ Synced ${recipes.length} recipes, ${cookLogs.length} logs & ${mergedStates.length} shop states at ${timeLabel}`;
    const dietaryWarning = describeDietaryProblems(recipes.map((r) => r.contract));
    setEdgeSyncFeedback({ tone: dietaryWarning ? "err" : "ok", text: summary + dietaryWarning });
    notify(summary);
  };

  const handlePullFromEdge = async () => {
    setEdgeBusy("pull");
    setEdgeSyncFeedback({ tone: "info", text: "⬇️ Pulling household state from Turso…" });
    const res = await pullHouseholdViaEdge(edgeConfig);
    setEdgeBusy(null);
    if (!res.ok) {
      setEdgeSyncFeedback({ tone: "err", text: `⚠️ ${res.message}` });
      notify(res.message);
      return;
    }

    const pulled = res.data;
    const pulledRecipes = splitUsableRecipes(pulled.recipes);
    const pulledMeals = splitUsableMeals(pulled.cookLogs);
    const badItems = [...pulledRecipes.setAside, ...pulledMeals.setAside];
    if (badItems.length > 0) {
      const names = badItems.map((q) => `"${q.label}"`).join(", ");
      try {
        setSetAsideItems(await storeSetAside(badItems));
      } catch {
        // The server still has them, so nothing is lost if they can't be kept here too
      }
      notify(`⚠️ Skipped damaged items from the server: ${names}`);
    }
    const pulledLogs = removeSampleLogs(pulledMeals.usable);
    const knownLogs = Array.from(new Map([...cookLogs, ...pulledLogs].map((l) => [l.id, l])).values());
    if (pulledRecipes.usable.length > 0) {
      setRecipes((prev) => {
        const byId = new Map(prev.map((r) => [r.contract.id, r]));
        for (const remote of pulledRecipes.usable) {
          const existing = byId.get(remote.contract.id);
          const base = existing ?? buildHouseholdRecipeRecord(remote.contract);
          byId.set(remote.contract.id, {
            ...base,
            contract: remote.contract,
            saved: remote.saved,
            tier: remote.tier,
            partnerVerdict: remote.partnerVerdict,
            rankOrder: remote.rankOrder,
            timesCooked: remote.timesCooked,
            lastCookedAt: remote.lastCookedAt,
            tweaks: remote.tweaks,
            lastFeel: remote.lastFeel,
          });
        }
        return removeSampleRatings(Array.from(byId.values()), knownLogs);
      });
    }

    if (pulled.shoppingStates.length > 0) {
      setShopStatus((prev) => {
        const next = { ...prev };
        for (const st of pulled.shoppingStates) {
          next[st.ingredientKey] = st.status;
        }
        return next;
      });
    }

    if (pulledLogs.length > 0) {
      setCookLogs((prev) => {
        const byId = new Map(prev.map((l) => [l.id, l]));
        for (const log of pulledLogs) {
          byId.set(log.id, log);
        }
        return Array.from(byId.values()).sort((a, b) => b.cookedAt - a.cookedAt);
      });
    }

    if (pulled.studioPrefs) {
      const p = pulled.studioPrefs;
      if (p.themeId) setThemeId(p.themeId);
      if (p.kitchenName) setKitchenName(p.kitchenName);
      if (p.chefAvatar) setChefAvatar(p.chefAvatar);
      if (p.cardDensity) setCardDensity(p.cardDensity);
      if (isKnownSupermarket(p.supermarket)) setSupermarket(p.supermarket);
      if (p.pinnedWidgets) setPinnedWidgets(keepKnownWidgets(p.pinnedWidgets));
    }

    const summary = `⬇️ Pulled ${pulledRecipes.usable.length} recipes & ${pulledLogs.length} logs from Turso!`;
    const dietaryWarning = describeDietaryProblems(pulledRecipes.usable.map((r) => r.contract));
    setEdgeSyncFeedback({ tone: dietaryWarning ? "err" : "ok", text: summary + dietaryWarning });
    notify(summary);
  };

  const toggleOfflineMode = async () => {
    if (offlineSim) {
      const synced = outboxCount;
      if (synced > 0 && edgeArmed) {
        const result = await sendOutbox();
        setOfflineSim(false);
        if (result && result.sent > 0) {
          const kept = result.left > 0 ? ` ${result.left} still queued.` : "";
          notify(`📶 Back online: ${result.sent} offline changes synced.${kept}`);
        } else {
          const why = result?.error ? ` (${result.error})` : "";
          notify(`⚠️ Back online, but nothing was synced${why}. ${synced} changes are still queued.`);
        }
        return;
      }
      setOfflineSim(false);
      if (synced > 0) {
        notify(`📶 5G Restored: ${synced} offline mutations preserved in Dexie outbox.`);
      }
    } else {
      setOfflineSim(true);
    }
  };

  const resetLocalDemoData = async () => {
    await clearPersistedHouseholdState();
    await clearOfflineOutbox();
    setRecipes([...SEED_HOUSEHOLD_RECIPES]);
    setLineup(DEFAULT_LINEUP);
    setCookLogs([]);
    setShopStatus(DEFAULT_SHOP_STATUS);
    setCustomShopExtras(DEFAULT_CUSTOM_EXTRAS);
    setMiseChecked({});
    setThemeId("manchester_botanical");
    setCustomAccentHex(null);
    setCornerStyle("soft");
    setKitchenName("Salt & Sage Studio");
    setChefAvatar("🌿");
    setCardDensity("rich");
    setSupermarket("ASDA");
    setPinnedWidgets(DEFAULT_PINNED_WIDGETS);
    setOutboxCount(0);
    setStatsPeriodOffset(0);
    notify("♻️ Local Dexie data reset to Salt & Sage defaults!");
  };

  const shuffleSlot = (idx: number) => {
    const inLineup = new Set(lineup.map((l) => l.recipeId));
    const pool = recipes.filter(
      (r) =>
        r.tier !== "BLACKLIST" && !getCooldownStatus(r.lastCookedAt).locked && !inLineup.has(r.contract.id),
    );
    if (pool.length === 0) {
      notify("Every eligible non-cooldown recipe is already in your lineup!");
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;
    prepareRecipeForWeek(pick.contract);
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

  const startPairwiseDuelForRecipe = (
    recipeId: string,
    tier: RankableTier,
    sourceRecipes: readonly HouseholdRecipeRecord[],
  ) => {
    const session = createDuelSession(recipeId, tier, sourceRecipes);
    if (session.tierOpponentIds.length === 0) {
      const { updatedRecipes, assignedOverallRank } = applyRankedInsertion(sourceRecipes, recipeId, tier, 0);
      setRecipes(updatedRecipes);
      notify(`🏆 Ranked #${assignedOverallRank} (${tier}-Tier)!`);
      return;
    }
    setDuelSession(session);
  };

  const handleDuelChoice = (winner: "candidate" | "opponent") => {
    if (!duelSession) return;
    const next = advanceDuelSession(duelSession, winner);
    if (getCurrentDuelOpponentId(next) === null) {
      const { updatedRecipes, assignedOverallRank } = applyRankedInsertion(
        recipes,
        next.candidateId,
        next.candidateTier,
        next.low,
      );
      setRecipes(updatedRecipes);
      setDuelSession(null);
      const dish = updatedRecipes.find((r) => r.contract.id === next.candidateId);
      notify(
        `🏆 "${dish?.contract.title ?? "Dish"}" locked in at #${assignedOverallRank} (${next.candidateTier}-Tier)!`,
      );
      return;
    }
    setDuelSession(next);
  };

  const handleDuelSkip = () => {
    if (!duelSession) return;
    const { updatedRecipes, assignedOverallRank } = applyRankedInsertion(
      recipes,
      duelSession.candidateId,
      duelSession.candidateTier,
      duelSession.tierOpponentIds.length,
    );
    setRecipes(updatedRecipes);
    setDuelSession(null);
    notify(`🏆 Placed at #${assignedOverallRank} (bottom of ${duelSession.candidateTier}-Tier).`);
  };

  const submitMealLog = async () => {
    if (!ratingModalRecipeId) return;
    const rec = recipes.find((r) => r.contract.id === ratingModalRecipeId);
    if (!rec) return;
    const nowMs = Date.now();
    const lineupEntry = lineup.find((l) => l.recipeId === rec.contract.id);
    const loggedPortions = lineupEntry?.portions ?? rec.contract.defaultPortions;
    const breakdown = calculateHouseholdRecipeBreakdown(
      rec.contract,
      UK_COFID_CATALOG,
      loggedPortions,
      supermarket,
    );

    const updatedAfterLog = recipes.map((r) => {
      if (r.contract.id !== ratingModalRecipeId) return r;
      const nextTweaks =
        ratingTweakChip && !r.tweaks.includes(ratingTweakChip) ? [...r.tweaks, ratingTweakChip] : r.tweaks;
      return {
        ...r,
        saved: true,
        tier: ratingTier,
        partnerVerdict: ratingPartnerVerdict,
        timesCooked: r.timesCooked + 1,
        lastCookedAt: nowMs,
        tweaks: nextTweaks,
        lastFeel: ratingFeel,
      };
    });

    setRecipes(updatedAfterLog);

    const newLog: CookLogEntry = {
      id: `log_${nowMs}`,
      recipeId: rec.contract.id,
      cookedAt: nowMs,
      dateLabel: new Date(nowMs).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      portions: loggedPortions,
      dinersMode: rec.contract.dinersMode,
      supermarket,
      portionGbp: breakdown.proRataPortionCostGbp,
      partnerVerdict: ratingPartnerVerdict,
      feel: ratingFeel,
    };

    setCookLogs((prev) => [newLog, ...prev]);
    setLineup((prev) => prev.filter((l) => l.recipeId !== rec.contract.id));
    clearPrepTicks(rec.contract.id, rec.contract.miseEnPlace.length);
    kitchen.clearForRecipe(rec.contract.id);
    if (activeCookId === rec.contract.id) setActiveCookStep(0);
    setRatingModalRecipeId(null);
    setRatingTweakChip(null);
    if (isOfflineNow()) {
      const queued = await enqueueOfflineMutation("cook_log", newLog);
      setOutboxCount((c) => Math.max(queued, c + 1));
    }
    notify(`🎉 Logged "${rec.contract.title}"! Your leftovers plan is on the Studio and Cook tabs.`);
    startPairwiseDuelForRecipe(rec.contract.id, ratingTier, updatedAfterLog);
  };

  const fallbackRecord = SEED_HOUSEHOLD_RECIPES[0];
  if (!fallbackRecord) {
    throw new Error("Seed library cannot be empty");
  }
  const activeCookRecord = recipes.find((r) => r.contract.id === activeCookId) ?? fallbackRecord;
  const activeCookLineupEntry = lineup.find((l) => l.recipeId === activeCookRecord.contract.id);
  const activeCookPortions = activeCookLineupEntry?.portions ?? activeCookRecord.contract.defaultPortions;
  const activeStepIndex = Math.min(activeCookStep, activeCookRecord.contract.steps.length - 1);

  // Newest first, one per recipe, only while the food could still be in the fridge
  const currentLeftovers = cookLogs
    .filter((l) => isLeftoverPlanCurrent(l.cookedAt, Date.now()))
    .sort((a, b) => b.cookedAt - a.cookedAt)
    .filter((l, i, all) => all.findIndex((other) => other.recipeId === l.recipeId) === i);

  // Filtered Stats by Day / Week / Month / All-Time Totals + ◀ Older / Newer ▶ period stepping
  const filteredLogs = useMemo(
    () => filterLogsByPeriod(cookLogs, statsHorizon, statsPeriodOffset),
    [cookLogs, statsHorizon, statsPeriodOffset],
  );
  const activePeriodLabel = getPeriodRangeLabel(statsHorizon, statsPeriodOffset);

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
      avgPortionGbp: portions > 0 ? +(spendGbp / denom).toFixed(2) : 0,
      savedVsTakeawayGbp: calculateTakeawaySavingsGbp(portions, spendGbp),
      avgKcal: portions > 0 ? Math.round(totalKcal / denom) : 0,
      avgProtein: portions > 0 ? Math.round(totalProtein / denom) : 0,
      avgFibre: portions > 0 ? +(totalFibre / denom).toFixed(1) : 0,
      avgSalt: portions > 0 ? +(totalSalt / denom).toFixed(2) : 0,
      plantCount: plants.size,
      plantList: Array.from(plants),
    };
  }, [filteredLogs, recipes]);

  const activeStore = UK_SUPERMARKETS[supermarket];
  const neededExtrasCount = shoppingBasket.scaledExtras.filter(
    (x) => x.status !== "have_at_home" && x.status !== "in_trolley",
  ).length;
  const neededShopCount =
    shoppingBasket.storeItems.filter((x) => x.status !== "in_trolley").length + neededExtrasCount;

  const comebackGem = useMemo(() => {
    const candidates = recipes
      .filter((r) => r.tier === "S" && r.lastCookedAt !== null && !getCooldownStatus(r.lastCookedAt).locked)
      .sort((a, b) => (a.lastCookedAt ?? 0) - (b.lastCookedAt ?? 0));
    const top = candidates[0];
    if (!top) return null;
    const status = getCooldownStatus(top.lastCookedAt);
    return {
      title: `${top.contract.heroEmoji} ${top.contract.title}`,
      daysAgo: status.daysAgo ?? 30,
      verdict: top.partnerVerdict === "both_loved" ? "😍 Both Loved" : "⭐ S-Tier",
    };
  }, [recipes]);

  const shellStyle = useMemo<CSSProperties>(() => {
    const vars: Record<string, string> = {
      "--ks-radius": CORNER_RADIUS_MAP[cornerStyle],
    };
    if (customAccentHex) {
      vars["--ks-accent"] = customAccentHex;
      // Ensure accessible foreground contrast for bright amber accents
      if (customAccentHex.toLowerCase() === "#d97706") {
        vars["--ks-accent-ink"] = "#18181b";
      }
    }
    return vars as CSSProperties;
  }, [customAccentHex, cornerStyle]);

  const duelOpponentId = duelSession ? getCurrentDuelOpponentId(duelSession) : null;
  const duelCandidate = duelSession
    ? (recipes.find((r) => r.contract.id === duelSession.candidateId) ?? null)
    : null;
  const duelOpponent = duelOpponentId
    ? (recipes.find((r) => r.contract.id === duelOpponentId) ?? null)
    : null;

  if (loadFailure !== null) {
    return (
      <div className="ks-shell" data-ks-theme={themeId} style={shellStyle}>
        <StorageRecovery
          title="Your saved data couldn't be opened"
          explanation="Nothing has been deleted or overwritten. Try again first. If it keeps happening, export your data, then restore the last good copy."
          detail={loadFailure}
        />
      </div>
    );
  }

  return (
    <div className="ks-shell" data-ks-theme={themeId} style={shellStyle}>
      <div className="max-w-6xl mx-auto p-3 sm:p-5 pb-24 md:pb-5 space-y-4">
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

              {/* On-Phone Accent Colour & Corner Tuner */}
              <div className="pt-2 border-t border-[var(--ks-border)] grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="text-xs font-semibold mb-1.5">
                    On-Phone Accent Colour Tuner
                    {customAccentHex ? (
                      <span className="ml-1.5 font-mono text-[11px] ks-muted">({customAccentHex})</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ACCENT_PRESETS.map((preset) => (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => setCustomAccentHex(preset.hex)}
                        title={preset.label}
                        aria-label={`Accent ${preset.label}`}
                        className={`w-7 h-7 rounded-full border-2 ${customAccentHex === preset.hex ? "border-[var(--ks-ink)] scale-110" : "border-white/70"}`}
                        style={{ backgroundColor: preset.hex }}
                      />
                    ))}
                    <label
                      className="px-2 py-1 rounded-lg ks-btn-outline text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      title="Pick custom hex colour"
                    >
                      <span>🎨 Custom</span>
                      <input
                        type="color"
                        value={customAccentHex ?? "#276749"}
                        onChange={(e) => setCustomAccentHex(e.target.value)}
                        className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
                        aria-label="Custom accent hex colour"
                      />
                    </label>
                    {customAccentHex && (
                      <button
                        type="button"
                        onClick={() => setCustomAccentHex(null)}
                        className="px-2 py-1 rounded-lg ks-btn-outline text-xs font-semibold"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold mb-1.5">Card Corner Feel</div>
                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                    {(
                      [
                        { id: "sharp", label: "Sharp" },
                        { id: "soft", label: "Soft" },
                        { id: "pill", label: "Pill" },
                      ] as const
                    ).map((cs) => (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => setCornerStyle(cs.id)}
                        className={`py-1.5 rounded-lg font-semibold ${cornerStyle === cs.id ? "ks-btn-primary" : "ks-btn-outline"}`}
                      >
                        {cs.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </header>

        {/* Primary Navigation (Tablet / Desktop Top Bar) */}
        <nav
          className="hidden md:flex gap-1.5 overflow-x-auto whitespace-nowrap pb-1"
          aria-label="Main sections"
        >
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

        <TimerBar
          kitchen={kitchen}
          onOpenStep={(recipeId, stepIndex) => {
            setActiveCookId(recipeId);
            setActiveCookStep(stepIndex);
            setActiveTab("cook");
          }}
        />

        {saveFailed && (
          <div
            role="alert"
            className="p-3 rounded-xl text-xs font-semibold bg-amber-500/15 border border-amber-500/50"
          >
            ⚠️ Your latest changes aren't being saved on this device. Check there is free storage, then export
            your data from the Sync tab before closing the app.
          </div>
        )}

        {activeTab === "pitch" &&
          currentLeftovers.map((log) => {
            const rec = recipes.find((r) => r.contract.id === log.recipeId);
            return rec ? (
              <LeftoversCard
                key={log.id}
                recipe={rec.contract}
                portions={log.portions}
                cookedAt={log.cookedAt}
                showTitle
              />
            ) : null;
          })}

        {/* Android Share-Sheet Clip Banner */}
        {sharedClip && (
          <div className="ks-card p-3.5 flex flex-wrap items-center justify-between gap-2 border-2 border-[var(--ks-accent)]">
            <div className="min-w-0 text-xs space-y-0.5">
              <div className="font-bold">📲 Shared via Android Share-Sheet</div>
              <div className="ks-muted truncate">
                {sharedClip.url ? (
                  <span>
                    Captured HTTPS URL: <span className="font-mono">{sharedClip.url}</span>
                  </span>
                ) : (
                  <span>Shared text received (no valid https:// URL found): {sharedClip.text}</span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {sharedClip.url && (
                <button
                  type="button"
                  disabled={edgeBusy === "clip"}
                  onClick={() => sharedClip.url && void handleClipSharedUrl(sharedClip.url)}
                  className="px-3 py-1 rounded-xl ks-btn-primary text-xs font-bold disabled:opacity-50"
                >
                  {edgeBusy === "clip" ? "Clipping…" : "✂️ Clip Recipe"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSharedClip(null)}
                className="px-3 py-1 rounded-xl ks-btn-outline text-xs font-semibold"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: KITCHEN STUDIO */}
        {activeTab === "pitch" && (
          <PitchTab
            pinnedWidgets={pinnedWidgets}
            statsPlantCount={statsSummary.plantCount}
            filteredLogsCount={filteredLogs.length}
            statsPortions={statsSummary.portions}
            activePeriodLabel={activePeriodLabel}
            activeStore={activeStore}
            supermarket={supermarket}
            remainingTillGbp={shoppingBasket.remainingTillGbp}
            haveAtHomeSavedGbp={shoppingBasket.haveAtHomeSavedGbp}
            comebackGem={comebackGem}
            lineup={lineup}
            recipes={recipes}
            cardDensity={cardDensity}
            dinersLabels={DINERS_LABELS}
            dinersFilter={dinersFilter}
            cravingFilter={cravingFilter}
            cravingPromptInput={cravingPromptInput}
            edgeBusy={edgeBusy}
            onOpenShop={() => setActiveTab("shop")}
            onOpenAddRecipe={(replaceSlotIndex) =>
              setAddRecipeModalState({ open: true, replaceSlotIndex: replaceSlotIndex ?? null })
            }
            onShuffleSlot={shuffleSlot}
            onRemoveFromLineup={(recipeId) =>
              setLineup((prev) => prev.filter((x) => x.recipeId !== recipeId))
            }
            onChangeLineupPortions={(recipeId, portions) =>
              setLineup((prev) => prev.map((x) => (x.recipeId === recipeId ? { ...x, portions } : x)))
            }
            onOpenCook={(recipeId) => {
              setActiveCookId(recipeId);
              setActiveCookStep(0);
              setActiveTab("cook");
            }}
            onOpenRating={(rec) => {
              setRatingModalRecipeId(rec.contract.id);
              setRatingPartnerVerdict(rec.contract.dinersMode === "just_me" ? "solo_only" : "both_loved");
            }}
            onChangeDinersFilter={setDinersFilter}
            onChangeCravingFilter={setCravingFilter}
            onChangeCravingPrompt={setCravingPromptInput}
            onGenerateFreshDish={() => void handleGenerateFreshDish()}
            onAddToLineup={(rec) => {
              prepareRecipeForWeek(rec.contract);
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
          />
        )}

        {/* TAB 2: TWO-STAGE UK SUPERMARKET SHOPPING LIST */}
        {activeTab === "shop" && (
          <ShopTab
            supermarket={supermarket}
            activeStore={activeStore}
            shoppingBasket={shoppingBasket}
            hideInTrolley={hideInTrolley}
            newExtraName={newExtraName}
            newExtraPrice={newExtraPrice}
            newExtraAisle={newExtraAisle}
            onSelectSupermarket={setSupermarket}
            onToggleHideInTrolley={() => setHideInTrolley((v) => !v)}
            onUpdateItemStatus={(cofidId, nextStatus) => void updateItemShopStatus(cofidId, nextStatus)}
            onChangeExtraName={setNewExtraName}
            onChangeExtraPrice={setNewExtraPrice}
            onChangeExtraAisle={setNewExtraAisle}
            onAddCustomExtra={() => void addCustomShopExtra()}
            onUpdateCustomExtraStatus={(id, nextStatus) => void updateCustomExtraStatus(id, nextStatus)}
            onRemoveCustomExtra={removeCustomExtra}
            onStartNewShop={startNewShop}
          />
        )}

        {/* TAB 3: CHEF COOK MODE (SPLIT-SCREEN + MISE EN PLACE + PARTNER SPLIT) */}
        {/* TAB 3: TABLET LANDSCAPE SPLIT-SCREEN CHEF COOK MODE */}
        {activeTab === "cook" && (
          <CookTab
            recipes={recipes}
            activeCookRecord={activeCookRecord}
            targetPortions={activeCookPortions}
            activeStepIndex={activeStepIndex}
            cookDetailMode={cookDetailMode}
            miseChecked={miseChecked}
            recentLog={currentLeftovers.find((l) => l.recipeId === activeCookRecord.contract.id)}
            keepScreenOn={keepScreenOn}
            kitchen={kitchen}
            dinersPillLabel={DINERS_LABELS[activeCookRecord.contract.dinersMode].pill}
            catalog={UK_COFID_CATALOG}
            onSelectRecipe={(recipeId) => {
              setActiveCookId(recipeId);
              setActiveCookStep(0);
            }}
            onToggleDetailMode={() => setCookDetailMode((m) => (m === "detailed" ? "recap" : "detailed"))}
            onToggleKeepScreenOn={() => setKeepScreenOn((on) => !on)}
            onToggleMise={(key) => setMiseChecked((p) => ({ ...p, [key]: !p[key] }))}
            onStepChange={setActiveCookStep}
            onOpenRatingModal={(recipeId) => setRatingModalRecipeId(recipeId)}
          />
        )}

        {/* TAB 4: RANKED HOUSEHOLD COOKBOOK */}
        {activeTab === "cookbook" && (
          <CookbookTab
            recipes={recipes}
            onStartPairwiseDuel={(recipeId, tier) => startPairwiseDuelForRecipe(recipeId, tier, recipes)}
            onOpenAddRecipe={() => setAddRecipeModalState({ open: true, replaceSlotIndex: null })}
          />
        )}

        {/* TAB 5: MULTI-HORIZON STATS & £ SPEND */}
        {activeTab === "stats" && (
          <StatsTab
            statsHorizon={statsHorizon}
            statsPeriodOffset={statsPeriodOffset}
            activePeriodLabel={activePeriodLabel}
            statsSummary={statsSummary}
            filteredLogs={filteredLogs}
            recipes={recipes}
            onChangeHorizon={(horizon) => {
              setStatsHorizon(horizon);
              setStatsPeriodOffset(0);
            }}
            onStepOlder={() => setStatsPeriodOffset((o) => o + 1)}
            onStepNewer={() => setStatsPeriodOffset((o) => Math.max(0, o - 1))}
          />
        )}

        {/* TAB 6: HOUSEHOLD RULES, SANDBOX AUTH & PLUGGABLE AI */}
        {activeTab === "settings" && (
          <SettingsTab
            hydrated={hydrated}
            edgeArmed={edgeArmed}
            activeLlmProvider={activeLlmProvider}
            edgeBaseUrl={edgeBaseUrl}
            syncTokenInput={syncTokenInput}
            outboxCount={outboxCount}
            edgeBusy={edgeBusy}
            edgeSyncFeedback={edgeSyncFeedback}
            onChangeProvider={(prov) => {
              setActiveLlmProvider(prov);
              notify(`Switched LLM adapter to ${prov.toUpperCase()}`);
            }}
            onChangeEdgeBaseUrl={setEdgeBaseUrl}
            onChangeSyncToken={setSyncTokenInput}
            onSyncNow={() => void handleSyncNow()}
            onPullFromEdge={() => void handlePullFromEdge()}
            onResetLocalData={() => void resetLocalDemoData()}
            setAsideItems={setAsideItems}
            notify={notify}
          />
        )}

        {/* Unified Add / Replace Recipe Modal */}
        {addRecipeModalState.open && (
          <AddRecipeModal
            replaceSlotIndex={addRecipeModalState.replaceSlotIndex}
            replacingTitle={
              addRecipeModalState.replaceSlotIndex !== null
                ? (recipes.find(
                    (r) => r.contract.id === lineup[addRecipeModalState.replaceSlotIndex ?? -1]?.recipeId,
                  )?.contract.title ?? null)
                : null
            }
            defaultDinersMode={dinersFilter === "all" ? "both_of_us" : dinersFilter}
            supermarket={supermarket}
            activeStore={activeStore}
            edgeArmed={edgeArmed}
            isOffline={isOfflineNow()}
            edgeBusy={edgeBusy}
            cooldownTitles={recipes
              .filter((r) => getCooldownStatus(r.lastCookedAt).locked)
              .map((r) => r.contract.title)}
            onClose={() => setAddRecipeModalState({ open: false, replaceSlotIndex: null })}
            onGenerateWithAi={(params) => handleGenerateFreshDish(params)}
            onClipUrl={(params) =>
              handleClipSharedUrl(params.url, params.dinersMode, params.replaceSlotIndex)
            }
            onClipRawText={handleClipRawText}
            onSaveManualRecipe={handleSaveManualRecipe}
          />
        )}

        {importDraft && (
          <ImportReview
            imported={importDraft.imported}
            replacingTitle={
              importDraft.replaceSlotIndex !== null
                ? (recipes.find((r) => r.contract.id === lineup[importDraft.replaceSlotIndex ?? -1]?.recipeId)
                    ?.contract.title ?? null)
                : null
            }
            onSave={() => void saveImportedRecipe()}
            onDiscard={() => setImportDraft(null)}
          />
        )}

        {/* Beli-Style Pairwise Rank Duel Modal */}
        {duelSession && duelCandidate && duelOpponent && (
          <PairwiseDuelModal
            session={duelSession}
            candidate={duelCandidate}
            opponent={duelOpponent}
            onChoose={handleDuelChoice}
            onSkipToTierBottom={handleDuelSkip}
          />
        )}

        {/* Post-Cook Rating Modal */}
        {ratingModalRecipeId && (
          <RatingModal
            recipeTitle={
              recipes.find((r) => r.contract.id === ratingModalRecipeId)?.contract.title ?? "Logged Meal"
            }
            tier={ratingTier}
            onTierChange={setRatingTier}
            partnerVerdict={ratingPartnerVerdict}
            onPartnerVerdictChange={setRatingPartnerVerdict}
            feel={ratingFeel}
            onFeelChange={setRatingFeel}
            tweakChip={ratingTweakChip}
            onTweakChipToggle={(tw) => setRatingTweakChip((cur) => (cur === tw ? null : tw))}
            onCancel={() => setRatingModalRecipeId(null)}
            onSubmit={() => void submitMealLog()}
          />
        )}

        {toast && (
          <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-5 right-4 left-4 sm:left-auto sm:max-w-sm px-4 py-3 rounded-xl ks-btn-primary text-xs font-bold shadow-lg z-50">
            {toast}
          </div>
        )}
      </div>

      {/* Thumb-Friendly Mobile Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--ks-border)] bg-[var(--ks-surface)]/95 backdrop-blur pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="grid grid-cols-6 gap-0.5 px-1 py-1.5">
          {(
            [
              { id: "pitch", icon: "✨", label: "Studio" },
              {
                id: "shop",
                icon: "🛒",
                label: "Shop",
                badge: neededShopCount > 0 ? neededShopCount : undefined,
              },
              { id: "cook", icon: "👨‍🍳", label: "Cook" },
              { id: "cookbook", icon: "🏆", label: "Ranked" },
              { id: "stats", icon: "📊", label: "Stats" },
              { id: "settings", icon: "⚙️", label: "Sync" },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-bold transition ${
                  active ? "ks-btn-primary" : "ks-muted"
                }`}
              >
                <span className="text-base leading-none">{item.icon}</span>
                <span className="mt-0.5 truncate max-w-full">{item.label}</span>
                {"badge" in item && item.badge !== undefined && (
                  <span className="absolute top-0.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] flex items-center justify-center font-bold">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
