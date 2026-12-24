import { useMemo, useState } from "react";
import type { DinersMode, RecipeContractV1 } from "../contracts/recipe.v1";
import { UK_COFID_CATALOG } from "../data/cofidUkCatalog";
import type { SupermarketProfile, UkSupermarketId } from "../lib/costing/uk-supermarkets";
import { calculateHouseholdRecipeBreakdown } from "../lib/nutrition/splitPanMath";
import {
  type IngredientRole,
  type ManualIngredientDraft,
  buildGuidedCravingPrompt,
  buildManualRecipeContract,
  isValidPublicHttpsUrl,
  validateManualRecipeDraft,
} from "../lib/recipes/recipeIntake";

type IntakeTab = "ai" | "url" | "manual";

export interface AddRecipeModalProps {
  replaceSlotIndex: number | null;
  replacingTitle: string | null;
  defaultDinersMode: DinersMode;
  supermarket: UkSupermarketId;
  activeStore: SupermarketProfile;
  edgeArmed: boolean;
  isOffline: boolean;
  edgeBusy: "clip" | "generate" | "sync" | "pull" | null;
  cooldownTitles: readonly string[];
  onClose: () => void;
  onGenerateWithAi: (params: {
    dinersMode: DinersMode;
    cravingPrompt: string;
    replaceSlotIndex: number | null;
  }) => Promise<string | null>;
  onClipUrl: (params: {
    url: string;
    dinersMode: DinersMode;
    replaceSlotIndex: number | null;
  }) => Promise<string | null>;
  onClipRawText: (params: {
    rawText: string;
    dinersMode: DinersMode;
    replaceSlotIndex: number | null;
  }) => Promise<string | null>;
  onSaveManualRecipe: (contract: RecipeContractV1, replaceSlotIndex: number | null) => Promise<void>;
}

const DINERS_OPTIONS: ReadonlyArray<{ id: DinersMode; label: string }> = [
  { id: "both_of_us", label: "👩‍❤️‍👨 Both of Us (Split-Pan)" },
  { id: "partner_vegan", label: "🌱 100% Vegan" },
  { id: "just_me", label: "👤 Just Me (Andrei)" },
];

const VIBE_OPTIONS = [
  "All",
  "Fakeaway Night",
  "Big Cosy Bowl",
  "High-Protein Blitz",
  "Under £1.75/Portion",
  "≤25m Fast",
] as const;

const EMOJI_CHOICES = ["🍲", "🍛", "🍜", "🌮", "🥗", "🥘", "🍝", "🥙"] as const;

const ROLE_LABELS: Record<IngredientRole, string> = {
  shared_base: "Shared Base (Vegan)",
  omnivore_split: "Andrei Split",
  vegan_split: "Partner Vegan Split",
};

const CATALOG_ENTRIES = Object.values(UK_COFID_CATALOG);

export function AddRecipeModal({
  replaceSlotIndex,
  replacingTitle,
  defaultDinersMode,
  supermarket,
  activeStore,
  edgeArmed,
  isOffline,
  edgeBusy,
  cooldownTitles,
  onClose,
  onGenerateWithAi,
  onClipUrl,
  onClipRawText,
  onSaveManualRecipe,
}: AddRecipeModalProps) {
  const [tab, setTab] = useState<IntakeTab>(!edgeArmed || isOffline ? "manual" : "ai");
  const [dinersMode, setDinersMode] = useState<DinersMode>(defaultDinersMode);

  // Tab A: Guided AI Craving / Paste Raw Text
  const [aiSubMode, setAiSubMode] = useState<"craving" | "raw_text">("craving");
  const [cravingText, setCravingText] = useState("");
  const [maxPrepMins, setMaxPrepMins] = useState<number | null>(30);
  const [vibe, setVibe] = useState<string>("All");
  const [rawRecipeText, setRawRecipeText] = useState("");
  const [aiError, setAiError] = useState<string | null>(null);

  // Tab B: Paste URL
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  // Tab C: Manual Offline CoFID Builder
  const [title, setTitle] = useState("");
  const [cuisine, setCuisine] = useState("Manchester Home-Cooked");
  const [heroEmoji, setHeroEmoji] = useState("🍲");
  const [prepTimeMins, setPrepTimeMins] = useState(25);
  const [defaultPortions, setDefaultPortions] = useState(4);
  const [isBatchFriendly, setIsBatchFriendly] = useState(true);
  const [ingredientSearch, setIngredientSearch] = useState("");
  const [ingredients, setIngredients] = useState<ManualIngredientDraft[]>([
    { cofidId: "olive_oil", rawWeightGrams: 15, role: "shared_base" },
    { cofidId: "garlic", rawWeightGrams: 15, role: "shared_base" },
    { cofidId: "red_onion", rawWeightGrams: 160, role: "shared_base" },
  ]);
  const [steps, setSteps] = useState<Array<{ text: string; splitNote: string }>>([
    {
      text: "Prep all vegetables and heat the pan over medium heat with olive oil until shimmering.",
      splitNote: "",
    },
    {
      text: "Simmer and toss everything together until piping hot, tender, and well seasoned to taste.",
      splitNote: "",
    },
  ]);
  const [manualErrors, setManualErrors] = useState<string[]>([]);

  const filteredCatalog = useMemo(() => {
    const q = ingredientSearch.trim().toLowerCase();
    const list = q
      ? CATALOG_ENTRIES.filter(
          (item) =>
            item.ukName.toLowerCase().includes(q) ||
            item.aisle.toLowerCase().includes(q) ||
            item.id.toLowerCase().includes(q),
        )
      : CATALOG_ENTRIES;
    return list.slice(0, 12);
  }, [ingredientSearch]);

  const liveBreakdown = useMemo(() => {
    if (ingredients.length === 0) return null;
    try {
      const previewContract = buildManualRecipeContract(
        {
          idOverride: "preview_manual",
          title: title || "Draft Dish",
          cuisine,
          heroEmoji,
          dinersMode,
          prepTimeMins,
          defaultPortions,
          isBatchFriendly,
          ingredients,
          steps: steps.map((s) => ({ detailedInstruction: s.text, partnerSplitNote: s.splitNote })),
        },
        UK_COFID_CATALOG,
      );
      return calculateHouseholdRecipeBreakdown(
        previewContract,
        UK_COFID_CATALOG,
        defaultPortions,
        supermarket,
      );
    } catch {
      return null;
    }
  }, [
    title,
    cuisine,
    heroEmoji,
    dinersMode,
    prepTimeMins,
    defaultPortions,
    isBatchFriendly,
    ingredients,
    steps,
    supermarket,
  ]);

  const handleAiSubmit = async () => {
    setAiError(null);
    if (aiSubMode === "raw_text") {
      if (rawRecipeText.trim().length < 20) {
        setAiError("Paste at least a short ingredients list or method (20+ characters).");
        return;
      }
      const err = await onClipRawText({
        rawText: rawRecipeText.trim(),
        dinersMode,
        replaceSlotIndex,
      });
      if (err) setAiError(err);
      return;
    }

    const prompt = buildGuidedCravingPrompt({ cravingText, maxPrepMins, vibe });
    const err = await onGenerateWithAi({
      dinersMode,
      cravingPrompt: prompt,
      replaceSlotIndex,
    });
    if (err) setAiError(err);
  };

  const handleUrlSubmit = async () => {
    setUrlError(null);
    const trimmed = urlInput.trim();
    if (!isValidPublicHttpsUrl(trimmed)) {
      setUrlError("Enter a valid public https:// recipe URL (e.g. https://www.bbcgoodfood.com/...).");
      return;
    }
    const err = await onClipUrl({
      url: trimmed,
      dinersMode,
      replaceSlotIndex,
    });
    if (err) setUrlError(err);
  };

  const addCatalogIngredient = (cofidId: string) => {
    const item = UK_COFID_CATALOG[cofidId];
    if (!item) return;
    if (ingredients.some((i) => i.cofidId === cofidId)) return;
    const defaultRole: IngredientRole =
      dinersMode === "both_of_us" && !item.isVegan ? "omnivore_split" : "shared_base";
    const defaultGrams = Math.min(item.asdaPackGrams, item.asdaPackGrams >= 400 ? 300 : 150);
    setIngredients((prev) => [...prev, { cofidId, rawWeightGrams: defaultGrams, role: defaultRole }]);
    setIngredientSearch("");
  };

  const handleManualSave = async () => {
    setManualErrors([]);
    const result = validateManualRecipeDraft(
      {
        title,
        cuisine,
        heroEmoji,
        dinersMode,
        prepTimeMins,
        defaultPortions,
        isBatchFriendly,
        ingredients,
        steps: steps.map((s) => ({
          detailedInstruction: s.text,
          ...(s.splitNote.trim() ? { partnerSplitNote: s.splitNote.trim() } : {}),
        })),
      },
      UK_COFID_CATALOG,
      cooldownTitles,
    );

    if (!result.ok) {
      setManualErrors(result.errors);
      return;
    }
    await onSaveManualRecipe(result.contract, replaceSlotIndex);
  };

  const edgeUnavailable = !edgeArmed || isOffline;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <dialog
        open
        aria-modal="true"
        aria-label="Add or replace weekly recipe"
        className="ks-card m-0 p-0 text-inherit w-full sm:max-w-2xl max-h-[92vh] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl pb-[env(safe-area-inset-bottom,0px)]"
      >
        {/* Modal Header */}
        <div className="p-4 border-b border-[var(--ks-border)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="ks-heading text-base sm:text-lg font-bold truncate">
              {replaceSlotIndex !== null
                ? `🔄 Replace Slot #${replaceSlotIndex + 1}`
                : "➕ Add New Recipe to Week"}
            </h3>
            <p className="text-xs ks-muted truncate">
              {replacingTitle
                ? `Swapping out "${replacingTitle}" · UK CoFID macros & Poka-Yoke verified`
                : "Generate via AI, clip from URL/text, or author 100% offline with UK CoFID math"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-xl ks-btn-outline text-xs font-bold shrink-0"
            aria-label="Close add recipe modal"
          >
            ✕
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-4 pt-3 flex gap-1.5 text-xs">
          {(
            [
              { id: "ai", label: "✨ AI Craving / Text" },
              { id: "url", label: "🔗 Paste URL" },
              { id: "manual", label: "📝 Manual (Offline)" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex-1 py-2 px-2.5 rounded-xl font-bold ${tab === t.id ? "ks-btn-primary" : "ks-btn-outline"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Shared Who's Eating? Selector */}
        <div className="px-4 pt-3">
          <div className="text-xs font-semibold mb-1.5">Who&apos;s Eating?</div>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            {DINERS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDinersMode(opt.id)}
                className={`py-1.5 px-2 rounded-xl font-semibold ${dinersMode === opt.id ? "ks-btn-primary" : "ks-btn-outline"}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Tab Body */}
        <div className="p-4 overflow-y-auto space-y-3.5 text-xs flex-1">
          {/* TAB A: GUIDED AI CRAVING OR PASTE TEXT */}
          {tab === "ai" && (
            <div className="space-y-3">
              {edgeUnavailable && (
                <div className="p-3 rounded-xl border border-amber-500/60 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {isOffline
                      ? "✈️ You are offline — AI generation needs a connection."
                      : "🧪 Sandbox Mode — add your Household Sync Token in Household & Sync for live AI."}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab("manual")}
                    className="px-2.5 py-1 rounded-lg ks-btn-primary font-bold"
                  >
                    Switch to Manual (Offline) →
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setAiSubMode("craving")}
                  className={`py-1.5 rounded-xl font-semibold ${aiSubMode === "craving" ? "ks-btn-primary" : "ks-btn-outline"}`}
                >
                  🎯 Guided Craving Pitch
                </button>
                <button
                  type="button"
                  onClick={() => setAiSubMode("raw_text")}
                  className={`py-1.5 rounded-xl font-semibold ${aiSubMode === "raw_text" ? "ks-btn-primary" : "ks-btn-outline"}`}
                >
                  📋 Paste Recipe Text / Notes
                </button>
              </div>

              {aiSubMode === "craving" ? (
                <div className="space-y-3">
                  <div>
                    <div className="font-semibold mb-1">What are you craving or trying to use up?</div>
                    <textarea
                      rows={3}
                      value={cravingText}
                      onChange={(e) => setCravingText(e.target.value)}
                      placeholder="e.g. Smoky aubergine & chickpea curry, crispy halloumi tacos, or something high-protein using courgette..."
                      className="w-full p-2.5 rounded-xl ks-subcard"
                    />
                  </div>

                  <div>
                    <div className="font-semibold mb-1">Max Prep &amp; Cook Time</div>
                    <div className="flex flex-wrap gap-1.5">
                      {[null, 20, 30, 45].map((mins) => (
                        <button
                          key={String(mins)}
                          type="button"
                          onClick={() => setMaxPrepMins(mins)}
                          className={`px-3 py-1 rounded-full font-semibold ${maxPrepMins === mins ? "ks-btn-primary" : "ks-btn-outline"}`}
                        >
                          {mins === null ? "Any Time" : `≤ ${mins}m`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold mb-1">Craving Vibe</div>
                    <div className="flex flex-wrap gap-1.5">
                      {VIBE_OPTIONS.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setVibe(v)}
                          className={`px-2.5 py-1 rounded-full font-semibold ${vibe === v ? "ks-btn-primary" : "ks-btn-outline"}`}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="font-semibold">
                    Paste raw recipe text (Instagram caption, Reddit, WhatsApp, or book notes)
                  </div>
                  <textarea
                    rows={6}
                    value={rawRecipeText}
                    onChange={(e) => setRawRecipeText(e.target.value)}
                    placeholder="Paste ingredients and method here. Salt & Sage strips HTML/scripts, wraps in OWASP untrusted delimiters, converts to UK metric CoFID grams, and applies Split-Pan vegan base rules..."
                    className="w-full p-2.5 rounded-xl ks-subcard"
                  />
                  <div className="ks-muted">
                    Protected by OWASP LLM01 untrusted-content delimiters (≤8,000 chars) + Poka-Yoke dietary
                    gate.
                  </div>
                </div>
              )}

              {aiError && (
                <div className="p-2.5 rounded-xl border border-rose-500/60 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold">
                  ⚠️ {aiError}
                </div>
              )}

              <button
                type="button"
                disabled={edgeBusy === "generate" || edgeBusy === "clip"}
                onClick={() => void handleAiSubmit()}
                className="w-full py-2.5 rounded-xl ks-btn-primary font-bold disabled:opacity-50"
              >
                {edgeBusy === "generate" || edgeBusy === "clip"
                  ? "Working with Edge AI & Poka-Yoke Gate…"
                  : aiSubMode === "raw_text"
                    ? "✂️ Import & Normalise Pasted Recipe"
                    : replaceSlotIndex !== null
                      ? "✨ Generate & Replace Slot"
                      : "✨ Generate Fresh Dish"}
              </button>
            </div>
          )}

          {/* TAB B: PASTE RECIPE URL */}
          {tab === "url" && (
            <div className="space-y-3">
              {edgeUnavailable && (
                <div className="p-3 rounded-xl border border-amber-500/60 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {isOffline
                      ? "✈️ You are offline — URL clipping needs a connection."
                      : "🧪 Sandbox Mode — add your Household Sync Token in Household & Sync to clip URLs."}
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab("manual")}
                    className="px-2.5 py-1 rounded-lg ks-btn-primary font-bold"
                  >
                    Switch to Manual (Offline) →
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="font-semibold block" htmlFor="clip-url-input">
                  Public HTTPS Recipe URL
                </label>
                <input
                  id="clip-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://www.bbcgoodfood.com/recipes/..."
                  className="w-full px-3 py-2 rounded-xl ks-subcard font-mono"
                />
                <p className="ks-muted">
                  Only public <code>https://</code> URLs are allowed (SSRF-guarded). US cups/°F are
                  auto-converted to UK metric grams &amp; °C fan.
                </p>
              </div>

              {urlError && (
                <div className="p-2.5 rounded-xl border border-rose-500/60 bg-rose-500/10 text-rose-700 dark:text-rose-300 font-semibold">
                  ⚠️ {urlError}
                </div>
              )}

              <button
                type="button"
                disabled={edgeBusy === "clip"}
                onClick={() => void handleUrlSubmit()}
                className="w-full py-2.5 rounded-xl ks-btn-primary font-bold disabled:opacity-50"
              >
                {edgeBusy === "clip"
                  ? "Clipping & Validating URL…"
                  : replaceSlotIndex !== null
                    ? "✂️ Clip URL & Replace Slot"
                    : "✂️ Clip Recipe from URL"}
              </button>
            </div>
          )}

          {/* TAB C: MANUAL CUSTOM RECIPE BUILDER (100% OFFLINE) */}
          {tab === "manual" && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="font-semibold block mb-1" htmlFor="manual-title">
                    Recipe Title
                  </label>
                  <input
                    id="manual-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Smoky Chickpea & Courgette Traybake"
                    className="w-full px-3 py-2 rounded-xl ks-subcard"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1" htmlFor="manual-cuisine">
                    Cuisine
                  </label>
                  <input
                    id="manual-cuisine"
                    type="text"
                    value={cuisine}
                    onChange={(e) => setCuisine(e.target.value)}
                    placeholder="e.g. Mediterranean, Korean, British"
                    className="w-full px-3 py-2 rounded-xl ks-subcard"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {EMOJI_CHOICES.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setHeroEmoji(em)}
                      className={`w-8 h-8 rounded-lg ${heroEmoji === em ? "ks-btn-primary" : "ks-btn-outline"}`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1 font-semibold">
                    <span>Prep (m):</span>
                    <input
                      type="number"
                      min={5}
                      max={240}
                      value={prepTimeMins}
                      onChange={(e) => setPrepTimeMins(Number(e.target.value) || 25)}
                      className="w-16 px-2 py-1 rounded-lg ks-subcard font-mono"
                    />
                  </label>
                  <div className="flex gap-1">
                    {[2, 4, 6].map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setDefaultPortions(p)}
                        className={`px-2 py-1 rounded-lg font-semibold ${defaultPortions === p ? "ks-btn-primary" : "ks-btn-outline"}`}
                      >
                        {p}p
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsBatchFriendly((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg font-semibold ${isBatchFriendly ? "ks-btn-primary" : "ks-btn-outline"}`}
                  >
                    {isBatchFriendly ? "🥡 Batch" : "🍽️ One-Off"}
                  </button>
                </div>
              </div>

              {/* Live Deterministic Macro & UK Costing Preview */}
              {liveBreakdown && (
                <div className="ks-subcard p-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 font-bold">
                    <span>
                      📊 Live UK CoFID Preview ({defaultPortions}p · {activeStore.label})
                    </span>
                    <span className="font-mono">
                      ~£{liveBreakdown.proRataPortionCostGbp.toFixed(2)}/portion ·{" "}
                      {liveBreakdown.uniquePlants.length} plants
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 ks-muted font-mono">
                    <span>
                      {dinersMode === "partner_vegan" ? "🌱 Vegan:" : "👤 Andrei:"}{" "}
                      {liveBreakdown.primaryPerPortion.kcal} kcal ·{" "}
                      {liveBreakdown.primaryPerPortion.proteinGrams}g P ·{" "}
                      {liveBreakdown.primaryPerPortion.fibreGrams}g Fib ·{" "}
                      {liveBreakdown.primaryPerPortion.saltGrams}g Salt
                    </span>
                    {liveBreakdown.partnerVeganPerPortion && (
                      <span>
                        🌱 Partner: {liveBreakdown.partnerVeganPerPortion.kcal} kcal ·{" "}
                        {liveBreakdown.partnerVeganPerPortion.proteinGrams}g P
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Searchable UK CoFID Ingredient Picker */}
              <div className="space-y-2">
                <div className="font-semibold">UK CoFID Ingredients (min 3 required)</div>
                <input
                  type="text"
                  value={ingredientSearch}
                  onChange={(e) => setIngredientSearch(e.target.value)}
                  placeholder="Search UK CoFID catalog (e.g. chicken, tofu, courgette, chickpeas, gochujang)..."
                  className="w-full px-3 py-2 rounded-xl ks-subcard"
                  aria-label="Search UK CoFID ingredients"
                />
                {ingredientSearch.trim().length > 0 && (
                  <div className="ks-subcard p-2 max-h-40 overflow-y-auto space-y-1">
                    {filteredCatalog.length === 0 ? (
                      <div className="ks-muted p-1">No matching UK CoFID items.</div>
                    ) : (
                      filteredCatalog.map((item) => {
                        const already = ingredients.some((i) => i.cofidId === item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={already}
                            onClick={() => addCatalogIngredient(item.id)}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg ks-card flex items-center justify-between gap-2 disabled:opacity-45"
                          >
                            <span className="truncate font-semibold">
                              {item.isVegan ? "🌱" : "🍖"} {item.ukName}{" "}
                              <span className="ks-muted font-normal">({item.aisle})</span>
                            </span>
                            <span className="font-mono ks-muted shrink-0">
                              {already ? "Added" : `+ Add (${item.asdaPackGrams}g)`}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  {ingredients.map((ing, idx) => {
                    const cat = UK_COFID_CATALOG[ing.cofidId];
                    return (
                      <div
                        key={ing.cofidId}
                        className="ks-subcard p-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="font-semibold truncate flex-1 min-w-36">
                          {cat?.isVegan ? "🌱" : "🍖"} {cat?.ukName ?? ing.cofidId}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={1}
                            max={5000}
                            value={ing.rawWeightGrams}
                            onChange={(e) => {
                              const val = Math.max(1, Number(e.target.value) || 1);
                              setIngredients((prev) =>
                                prev.map((x, i) => (i === idx ? { ...x, rawWeightGrams: val } : x)),
                              );
                            }}
                            className="w-20 px-2 py-1 rounded-lg ks-card font-mono"
                            aria-label={`Grams for ${cat?.ukName ?? ing.cofidId}`}
                          />
                          <span className="ks-muted">g</span>
                          {dinersMode === "both_of_us" && (
                            <select
                              value={ing.role}
                              onChange={(e) => {
                                const role = e.target.value as IngredientRole;
                                setIngredients((prev) =>
                                  prev.map((x, i) => (i === idx ? { ...x, role } : x)),
                                );
                              }}
                              className="px-2 py-1 rounded-lg ks-card"
                              aria-label={`Split role for ${cat?.ukName ?? ing.cofidId}`}
                            >
                              {(Object.keys(ROLE_LABELS) as IngredientRole[]).map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_LABELS[r]}
                                </option>
                              ))}
                            </select>
                          )}
                          <button
                            type="button"
                            onClick={() => setIngredients((prev) => prev.filter((_, i) => i !== idx))}
                            className="px-2 py-1 rounded-lg ks-btn-outline"
                            aria-label={`Remove ${cat?.ukName ?? ing.cofidId}`}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cooking Steps */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Cooking Steps (min 2, metric °C fan)</span>
                  <button
                    type="button"
                    onClick={() => setSteps((prev) => [...prev, { text: "", splitNote: "" }])}
                    className="px-2.5 py-1 rounded-lg ks-btn-outline font-semibold"
                  >
                    + Add Step
                  </button>
                </div>
                {steps.map((st, idx) => (
                  <div key={`step_${idx + 1}`} className="ks-subcard p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">Step {idx + 1}</span>
                      {steps.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setSteps((prev) => prev.filter((_, i) => i !== idx))}
                          className="px-2 py-0.5 rounded ks-btn-outline"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={2}
                      value={st.text}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x)),
                        )
                      }
                      placeholder="Describe the cooking step (at least 15 chars, use °C fan for oven temps)..."
                      className="w-full p-2 rounded-lg ks-card"
                    />
                    {dinersMode === "both_of_us" && (
                      <input
                        type="text"
                        value={st.splitNote}
                        onChange={(e) =>
                          setSteps((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, splitNote: e.target.value } : x)),
                          )
                        }
                        placeholder="Optional Partner Split-Pan note (required if using split proteins)"
                        className="w-full px-2.5 py-1.5 rounded-lg ks-card"
                      />
                    )}
                  </div>
                ))}
              </div>

              {manualErrors.length > 0 && (
                <div className="p-3 rounded-xl border border-rose-500/60 bg-rose-500/10 text-rose-700 dark:text-rose-300 space-y-1">
                  <div className="font-bold">🛑 Poka-Yoke Quality Gate Blocked Save:</div>
                  {manualErrors.map((err) => (
                    <div key={err}>• {err}</div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleManualSave()}
                className="w-full py-2.5 rounded-xl ks-btn-primary font-bold"
              >
                {replaceSlotIndex !== null
                  ? "💾 Save & Replace Weekly Slot (Offline Ready)"
                  : "💾 Save Custom Recipe to Week (Offline Ready)"}
              </button>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
