# Changelog

All notable changes to **Salt & Sage** follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Conventional Commits.

## [Unreleased]
### Fixed
- **False "Synced" message:** sync, pull and AI recipes now fail with a clear message, and keep unsent changes, unless the server gives a real reply. A saved Edge URL that isn't a web address is replaced with the default when the app starts.
- **Weekly loop:** adding a recipe to the week clears its old shopping and prep ticks, and `🧺 Start a new shop` clears the rest while keeping cupboard staples. Finishing a meal clears its prep ticks.
- **Kitchen timer:** keeps running and stays visible when you move to another step or recipe.
- **Sample data:** made-up cooked meals, ratings and the Garmin preview card are gone, and are removed from data already saved on a device or pulled from Turso. Real meals and ratings are kept.
- **Meal dates:** logged meals show when they were cooked instead of always "Today".
- **Phone layout:** Cook Mode no longer scrolls sideways, and the shopping list is grouped by aisle in walking order.
- **Food checks (`src/lib/validators/recipeGate.ts`):** vegan rules now use the catalogue's `isVegan` label (eggs were passing as vegan), cover the vegan half of Split-Pan recipes, and read the prep and steps of 100% vegan recipes. The seafood ban catches plurals and more species.
- **Equipment:** recipes using the hob, fan oven, microwave or wok are no longer rejected.

### Changed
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
