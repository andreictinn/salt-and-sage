# Salt & Sage — Project Context & Handoff State

> Canonical handoff document for the **Cooking App** (`Salt & Sage`) workspace. Governed by [AGENTS.md](./AGENTS.md).

## 1. Live Links & Tooling Status
- **Public GitHub Repo:** `https://github.com/andreictinn/salt-and-sage` (Release `v0.1.0` published; `<60s` GitHub Actions CI green).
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
1. **USB Pixel 11 Pro WebAPK Install & Live Error Audit:**
   - Connect Pixel 11 Pro with USB Debugging enabled → run `adb devices -l` → launch `https://andreictinn.github.io/salt-and-sage/` in Chrome via `adb`, verify native WebAPK minting (`192px`/`512px` PNG icons, Workbox `sw.js`, zero console/`logcat` errors), and test Aeroplane-mode offline startup.
2. **Milestone M1.5 — On-Device Polish & Local Dexie Hydration (✅ Completed):**
   - Full Dexie `v2` persistence & hydration for recipes (`mergeSeedRecipes`), lineup, cooked logs, custom shop extras, shopping statuses, mise-en-place checks, and studio prefs (`src/lib/storage/localDb.ts`).
   - Interactive **Beli-style Pairwise Rank Duel Modal** (`src/lib/ranking/pairwiseRank.ts`, `src/components/PairwiseDuelModal.tsx`), **`◀ Older / Newer ▶` Stats period stepping** (`src/lib/stats/periodWindow.ts`), and **on-phone accent colour + corner feel tuner** in `src/App.tsx`.
3. **Milestone M2 — Live Cloudflare Pages + Turso + Gemini Edge Wiring (`£0/mo`):**
   - Provision free Turso DB (`src/db/schema.sql`), `GEMINI_API_KEY`, and `HOUSEHOLD_SYNC_TOKEN` on Cloudflare Pages.
   - Connect live Android Share-Sheet (`/?share=1` → `/api/clip`), `"✨ Generate Fresh Dish"` (`/api/generate`), and two-device background outbox sync (`/api/sync`).
4. **Milestone M3 — Garmin Fenix 8 + Mood Closed Loop (`garmin-sync/`):**
   - Daily mood/energy check-ins + scheduled Python 3.12 (`uv` + `python-garminconnect`) worker syncing Fenix 8 Body Battery, HRV, Sleep, and active kcal into Turso.
