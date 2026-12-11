# Salt & Sage — Project Context & Handoff State

> Canonical handoff document for the **Cooking App** (`Salt & Sage`) workspace. Governed by [AGENTS.md](./AGENTS.md).

## 1. Live Links & Tooling Status
- **Public GitHub Repo:** `https://github.com/andreictinn/salt-and-sage` (Release `v0.1.0` published; `<60s` GitHub Actions CI green).
- **Live Cloudflare Pages + Edge Backend (`£0/mo`):** `https://salt-and-sage.pages.dev` (Turso `libSQL` EU-Central `salt-and-sage` + Google AI Studio `GEMINI_API_KEY` + `HOUSEHOLD_SYNC_TOKEN` encrypted secrets).
- **Live Installable HTTPS WebAPK:** `https://andreictinn.github.io/salt-and-sage/` (auto-deployed via `.github/workflows/deploy-pages.yml`).
- **Local PC Tooling Installed & Ready:**
  - Node.js (`v26.14`), `npm`, `git`, and `gh` (authenticated as `andreictinn`).
  - Official Google **Android CLI**: `C:\Users\Andrei\AppData\AndroidCLI\android.exe`
  - **Android SDK `platform-tools` (`adb`)**: `C:\Users\Andrei\AppData\Local\Android\Sdk\platform-tools\adb.exe`

## 2. Household Identity & Hard Invariants
- **App Name:** **Salt & Sage** (boots straight into household defaults — no first-run onboarding wizard).
- **Two-Device Android Setup:** **Pixel 11 Pro** (offline supermarket aisles + Share-Sheet URL clipping) + **Home Android Tablet** (landscape Split-Screen Chef Cook Mode + Screen Wake Lock).
- **Manchester UK Localisation:** Metric (`g`, `ml`), `°C fan`, UK terms (*courgette, aubergine, coriander, spring onion, mince*), UK salt (`g`), and ASDA `1.0×` pack pricing across **ALDI, Lidl, ASDA, Tesco, M&S**.
- **Contextual Dietary & `Who's Eating?` Rules:**
  - **Permanent Ban:** Zero whole fish, seafood, shellfish, prawns, salmon, cod, tuna, or anchovy fillets across all modes.
  - `just_me` (Andrei): Fermented/trace seafood sauces (Thai red/green curry paste with shrimp paste, fish sauce, oyster sauce, Worcestershire) ARE allowed.
  - `both_of_us` (Split-Pan) & `partner_vegan` (Partner): Shared bases MUST be 100% vegan (auto-swapping sauces) with explicit `partnerSplitNote` where proteins/toppings diverge and dual per-diner CoFID macro calculations.
- **30-Day Repeat Cooldown:** Cooked recipes are locked out of proactive suggestions for 30 days (`lastCookedAt`).

## 3. Next Session Handoff Queue (Pick Up Here)
1. **Native Android (Capacitor) — Phases 1–5 (✅ Completed):**
   - Added `docs/adr/006-capacitor-android-shell.md`, `capacitor.config.ts` (`uk.saltandsage.app`), `vite --mode capacitor` gating, safe-area CSS insets, and `android/` Gradle project.
   - Installed Eclipse Temurin JDK 21 + Android SDK Platform 37 / Build-Tools 37.0.0 locally, generated 87 adaptive icons & light/dark splash screens, wired `@capacitor-community/keep-awake`, `@capacitor/local-notifications`, `@capacitor/app` back button, and `ACTION_SEND` Share-Sheet intent (`src/lib/native/androidBridge.ts` + `MainActivity.java`), and sideloaded onto Pixel 11 Pro (`67161FDKX003XR`) with clean `logcat`.
2. **Milestone M1.5 — On-Device Polish & Local Dexie Hydration (✅ Completed):**
   - Full Dexie `v2` persistence & hydration for recipes (`mergeSeedRecipes`), lineup, cooked logs, custom shop extras, shopping statuses, mise-en-place checks, and studio prefs (`src/lib/storage/localDb.ts`).
   - Interactive **Beli-style Pairwise Rank Duel Modal** (`src/lib/ranking/pairwiseRank.ts`, `src/components/PairwiseDuelModal.tsx`), **`◀ Older / Newer ▶` Stats period stepping** (`src/lib/stats/periodWindow.ts`), and **on-phone accent colour + corner feel tuner** in `src/App.tsx`.
3. **Milestone M2 — Live Cloudflare Pages + Turso + Gemini Edge Wiring (`✅ Completed, £0/mo`):**
   - **Step 1 (✅ Completed):** Added Capacitor/GitHub Pages CORS (`functions/api/_auth.ts`, `clip.ts`, `generate.ts`, `sync.ts`), typed edge client (`src/lib/api/edgeClient.ts`), `wrangler.jsonc`, and live UI wiring for Share-Sheet Clip, **✨ Generate Fresh Dish**, and **🔄 Sync Library & Outbox Now**.
   - **Step 2 (✅ Completed):** Created Turso DB `salt-and-sage` (`aws-eu-central-1`), applied `src/db/schema.sql` via `npm run db:push` (`scripts/push-turso-schema.mjs`), uploaded 4 encrypted secrets (`GEMINI_API_KEY`, `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `HOUSEHOLD_SYNC_TOKEN`), deployed to `https://salt-and-sage.pages.dev`, and verified `401` unauth / `200` auth `/api/sync` + Capacitor CORS.
4. **Milestone M3 — Garmin Fenix 8 + Mood Closed Loop (`garmin-sync/`):**
   - Daily mood/energy check-ins + scheduled Python 3.12 (`uv` + `python-garminconnect`) worker syncing Fenix 8 Body Battery, HRV, Sleep, and active kcal into Turso.
