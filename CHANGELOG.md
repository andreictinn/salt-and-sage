# Changelog

All notable changes to **Salt & Sage** follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Conventional Commits.

## [Unreleased]
### Added
- **Backup:** export everything on the device to a file and import it back (never includes the sync token). The last good copy of saved data is kept and can be restored.
- **Leftovers plan:** after cooking, shows what to eat by when and what to freeze that day, following UK food-safety guidance (48 hours; 24 for cooked rice). Works for recipes already saved. You can set when a meal was cooked, so logging it late doesn't extend the dates.
- **Import review:** clipped recipes use the site's own recipe data when it has any, and nothing is saved until you've seen what was swapped, left out or missed.
- **Nutrition:** fibre, saturated fat and salt per portion for each person, NHS daily figures for reference, and at most one fibre idea per recipe.
- **Kitchen timers:** several labelled timers at once, each with its own alert. They survive the app closing.

### Fixed
- **Data loss:** a failed load no longer replaces saved data with defaults, and failed saves are shown.
- **Offline meals:** meals logged offline are now synced with their rating. Only changes the server accepted leave the queue.
- **Damaged records:** a bad recipe or meal is set aside, named and kept in the backup instead of breaking the app. Crashes show a recovery screen.
- **AI and imported recipes** get their own ID, so they can't replace a saved recipe.
- **False "Synced" message:** sync, pull and AI recipes now fail with a clear message, and keep unsent changes, unless the server gives a real reply. A saved Edge URL that isn't a web address is replaced with the default when the app starts.
- **Weekly loop:** adding a recipe to the week clears its old shopping and prep ticks, and `🧺 Start a new shop` clears the rest while keeping cupboard staples. Finishing a meal clears its prep ticks.
- **Kitchen timer:** keeps running and stays visible when you move to another step or recipe.
- **Sample data:** made-up cooked meals, ratings and the Garmin preview card are gone, and are removed from data already saved on a device or pulled from Turso. Real meals and ratings are kept.
- **Meal dates:** logged meals show when they were cooked instead of always "Today".
- **Phone layout:** Cook Mode no longer scrolls sideways, and the shopping list is grouped by aisle in walking order.
- **Food checks (`src/lib/validators/recipeGate.ts`):** vegan rules now use the catalogue's `isVegan` label (eggs were passing as vegan), cover the vegan half of Split-Pan recipes, and read the prep and steps of 100% vegan recipes. The seafood ban catches plurals and more species.
- **Equipment:** recipes using the hob, fan oven, microwave or wok are no longer rejected.

### Changed
- **AI model:** `gemini-3.5-flash-lite` replaces `gemini-2.5-flash`, which Google retired. In a small test both it and `gemini-3.8-flash` made three valid recipes, but it took 8–15s against 20–37s.
- Requests now time out with a clear message, a busy AI service gets one retry, and request sizes are capped.
- Capacitor 9.2.1 and matching plugin patches. Zod stays on v3: its memory advisory needs huge lists, which are refused first.
- Recipes ask for 2 days in the fridge and freezing the rest, instead of 3–4 days.
- Plant variety always counts the last 7 days. The screen stays awake while Cook Mode is open.
- `/api/sync` no longer rejects already-saved recipes over food rules; the app names them after a push or pull instead.

## [0.2.0] - 2026-12-24
### Added
- **Unified `+ Add Recipe` & Weekly Slot-Swap Workflow (`src/components/AddRecipeModal.tsx`, `src/lib/recipes/recipeIntake.ts`):**
  - Replace any weekly lineup slot in-place (`🔄 Replace`) or add fresh dishes via 3 intake paths: **Guided AI Craving / Pasted Raw Recipe Text**, **In-App HTTPS URL Clipper**, and **100% Offline Manual UK CoFID Recipe Builder** with live deterministic macro & ASDA/store £/portion previews and mandatory Poka-Yoke dietary gates.
  - Extended `functions/api/clip.ts` and `src/lib/api/edgeClient.ts` to accept OWASP-delimited `rawText` payloads alongside public `https://` URLs, and wired `recipe_upsert` outbox extraction for offline-to-Turso auto-sync.
- **M1.5 & Native Android (Capacitor):** Full Dexie `v2` persistence/hydration, Beli-style pairwise rank duel modal, `◀ Older / Newer ▶` stats period stepping, theme/accent/corner tuner, and standalone Capacitor Android app (`uk.saltandsage.app`, ADR-006) with Share-Sheet intent, Keep-Awake, and wall-clock timer notifications.
- **M2 Live Cloudflare + Turso Edge Sync:** Live deployment at `https://salt-and-sage.pages.dev` with Turso `libSQL` two-way sync, `npm run db:push` schema script, and Capacitor CORS.

### Changed
- Decomposed `src/App.tsx` by extracting `PitchTab`, `ShopTab`, `CookbookTab`, and `StatsTab` into `src/components/`.
- Updated `README.md` and removed stale M2 copy from the Android Share-Sheet banner.

## [0.1.0] - 2026-12-02
### Added
- Established `AGENTS.md` operational contract and `docs/adr/001..004` Architecture Decision Records.
- Extracted zero-code prompt templates (`config/prompts/*.md`) and `config/household_profile.md` supporting `just_me`, `both_of_us` (Split-Pan), and `partner_vegan` modes.
- Added versioned `RecipeContractV1` (`src/contracts/recipe.v1.ts` & `schemas/recipe.v1.json`) and Layer-2 Poka-Yoke validator (`src/lib/validators/recipeGate.ts`) + OWASP URL sanitiser.
- Replaced Next.js + Drizzle + Vercel AI SDK draft with lean Vite + React 19 + Workbox + `@libsql/client` + direct `@google/genai` adapter + `<60s` GitHub Actions CI.
