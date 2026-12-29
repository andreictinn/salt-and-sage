# Salt & Sage 🌿🧂

[![Salt & Sage CI](https://github.com/andreictinn/salt-and-sage/actions/workflows/ci.yml/badge.svg)](https://github.com/andreictinn/salt-and-sage/actions/workflows/ci.yml)
[![Live PWA](https://img.shields.io/badge/Live%20WebAPK-andreictinn.github.io%2Fsalt--and--sage-276749)](https://andreictinn.github.io/salt-and-sage/)
![TypeScript Strict](https://img.shields.io/badge/TypeScript-5.8%20Strict-3178C6)
![Stack](https://img.shields.io/badge/PWA-Vite%20%2B%20React%2019%20%2B%20Workbox-276749)
![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)

> **Live Edge PWA & API (`£0/mo`):** **https://salt-and-sage.pages.dev** · **GitHub Pages Mirror:** **https://andreictinn.github.io/salt-and-sage/** · **Standalone Android App (Capacitor):** `uk.saltandsage.app`

**Salt & Sage** is an offline-first, contract-driven culinary discovery, **Split-Pan** meal-prep, and UK supermarket PWA built for a mixed **omnivore + vegan** household in Manchester, UK—designed across a two-device Android workflow (**Pixel 11 Pro** in zero-signal supermarket aisles + **Android Tablet** in countertop Split-Screen Cook Mode) at **£0.00/month** operating cost.

---

## Why This Architecture Stands Out

Most AI recipe apps fail in real kitchens because they hallucinate nutrition numbers, break in offline supermarket aisles, hardcode brittle prompts inside UI code, and force mixed-diet couples to cook two separate dinners. **Salt & Sage** solves these systematically:

1. **Deterministic UK Nutrition & Supermarket Math (Zero LLM Hallucinations):**
   - LLMs are physically restricted to outputting **raw edible gram weights** mapped to validated **UK CoFID (McCance & Widdowson)** IDs.
   - Deterministic TypeScript ([splitPanMath.ts](./src/lib/nutrition/splitPanMath.ts) & [uk-supermarkets.ts](./src/lib/costing/uk-supermarkets.ts)) computes per-portion `kcal`, `protein`, `fibre`, UK `salt (g)`, **Weekly 30-Plants** diversity, and pack-rounded basket pricing across **ALDI, Lidl, ASDA (1.0× baseline), Tesco, and M&S**.
2. **Mixed-Household `Who's Eating?` Split-Pan Engine:**
   - Supports `both_of_us` (**1 shared 100% vegan base + 2 diverging proteins/toppings** with side-by-side omnivore vs vegan macros), `partner_vegan` (**100% plant-based**), and `just_me` (**solo work prep**, contextually allowing fermented sauces like Thai shrimp-paste curry paste or fish sauce while maintaining a permanent household ban on whole fish/seafood proteins).
3. **3-Tier Poka-Yoke AI Quality Gates & Self-Repair:**
   - **Layer 1:** Native JSON Schema constrained decoding (`@google/genai` `responseSchema`).
   - **Layer 2:** Deterministic code assertions ([recipeGate.ts](./src/lib/validators/recipeGate.ts)) verifying `{cofidId}` inline step-token referential integrity, contextual vegan sauce locks, mandatory `partnerSplitNote` callouts, `°C fan` temperatures, and a **30-day repeat cooldown**—with **1 targeted self-repair retry** feeding exact validation errors back to the model.
   - **Layer 3:** Golden offline evaluation suite ([evals/](./evals/clipperSanitiser.eval.test.ts)).
4. **OWASP LLM01 & LLM05 Hardening:**
   - Scraped recipe URLs are stripped of scripts/comments/hidden DOM, SSRF-checked (`https://` public hosts only), and isolated in `<untrusted_recipe_web_content>` delimiters.
   - `dangerouslySetInnerHTML` is banned via Biome (`error`); inline scaled gram pills render through pure React token splitting ([StepTokenText.tsx](./src/components/StepTokenText.tsx)).

---

## System Architecture

```mermaid
flowchart LR
  subgraph Android["Two-Device Android WebAPK"]
    P["Pixel 11 Pro (Supermarket Offline + Share Sheet)"]
    T["Home Tablet (Wake Lock + Split-Screen Cook Mode)"]
  end

  subgraph Client["Local-First Engine"]
    W["Workbox Service Worker"]
    D["Dexie IndexedDB Outbox"]
  end

  subgraph Edge["Cloudflare Pages Functions (£0/mo)"]
    A["X-Household-Token Auth"]
    V["Poka-Yoke Recipe Gate + Max-1 Auto-Repair"]
    G["Direct @google/genai Adapter"]
  end

  subgraph Data["Persistence & Prompts"]
    C["config/*.md (Prompts as Versioned Data)"]
    DB[("Turso libSQL (Zero ORM)")]
  end

  P & T <--> W & D
  D <--> A --> V <--> G
  C --> G
  V --> DB
```

---

## Quick Start (Zero API Keys Required)

Anyone reviewing this repository can clone, run the full test & evaluation suite, and explore the interactive **Kitchen Studio** locally in **Sandbox Mode** with zero environment variables needed:

```bash
git clone https://github.com/andreictinn/salt-and-sage.git
cd salt-and-sage
npm install
npm run check && npm test
npm run dev
```

### Production Edge & Cloud Sync Setup (Optional — £0.00/month Tier)
Copy [`.env.example`](./.env.example) to `.dev.vars` (local Cloudflare Wrangler) or configure encrypted secrets in **Cloudflare Pages**:
- `GEMINI_API_KEY` — Google AI Studio Free Tier (model set in `src/lib/ai/client.ts`)
- `TURSO_DATABASE_URL` & `TURSO_AUTH_TOKEN` — Turso `libSQL` Free Tier (initialise with [`src/db/schema.sql`](./src/db/schema.sql))
- `HOUSEHOLD_SYNC_TOKEN` — Protects `/api/generate`, `/api/clip`, and `/api/sync` while keeping public visitors in local Sandbox Mode

---

## Repository Blueprint & Architecture Decision Records

```text
├── AGENTS.md                     # Operational contract & invariants for AI coding sessions
├── config/                       # Zero-prompts-in-code: household_profile.md & prompt templates
├── docs/
│   ├── architecture.md           # Two-device sync, Split-Pan engine & OWASP threat model
│   └── adr/                      # Architecture Decision Records (001..004)
├── evals/                        # Golden evaluation suite for schema sync & OWASP URL clipping
├── functions/api/                # Cloudflare Pages Edge Functions (_auth, generate, clip, sync)
├── schemas/recipe.v1.json        # Canonical JSON Schema contract (schemaVersion: "1.0")
└── src/
    ├── components/               # Pure React UI & OWASP-safe StepTokenText renderer
    ├── contracts/                # Strict Zod v1 contracts
    ├── data/                     # Deterministic UK CoFID + ASDA catalog & validated seed library
    ├── db/                       # Zero-ORM SQLite DDL & parameterised Turso client
    └── lib/                      # Split-Pan macro math, UK supermarket costing, Dexie outbox & gates
```

- [ADR 001: Vite + React 19 + Workbox + Cloudflare Pages Over Next.js](./docs/adr/001-vite-workbox-cloudflare-over-nextjs.md)
- [ADR 002: Turso libSQL (Zero ORM) + Dexie IndexedDB Outbox Sync](./docs/adr/002-turso-libsql-and-dexie-offline-sync.md)
- [ADR 003: Direct `@google/genai` SDK + Prompts as Versioned Data](./docs/adr/003-direct-genai-sdk-and-prompts-as-data.md)
- [ADR 004: Contextual Split-Pan Dietary & Poka-Yoke Recipe Gates](./docs/adr/004-split-pan-contextual-dietary-gates.md)
- [ADR 005: Dual Deployment — Instant GitHub Pages PWA + Cloudflare Pages Edge](./docs/adr/005-dual-github-pages-and-cloudflare-deployment.md)
- [ADR 006: Standalone Capacitor Android Shell (`uk.saltandsage.app`)](./docs/adr/006-capacitor-android-shell.md)

---

## Roadmap
- **Milestone M0–M1 (Complete):** Contract-first governance, Poka-Yoke dietary & token validators, Split-Pan dual-macro Kitchen Studio PWA, Two-Stage UK Supermarket List (`Have at Home` + `In Trolley`), and Chef Cook Mode.
- **Milestone M1.5 & Native Android (Complete):** Full Dexie `v2` offline hydration, Beli-style pairwise rank duel modal, `◀ Older / Newer ▶` stats period stepping, on-device theme/accent tuner, and standalone Capacitor Android shell (`uk.saltandsage.app`) with `ACTION_SEND` Share-Sheet clipping, Keep-Awake, and wall-clock timer notifications.
- **Milestone M2 & Recipe Intake Polish (Complete):** Live Cloudflare Pages Functions (`https://salt-and-sage.pages.dev`) + Turso `libSQL` two-way sync + unified **`+ Add Recipe` / Lineup Slot-Swap** workflow supporting Guided AI Cravings, Raw Recipe Text / URL Clipping (OWASP LLM01 delimited), and a 100% Offline UK CoFID Manual Recipe Builder.
- **Milestone M3 (`garmin-sync/` — Next):** Scheduled Python 3.12 (`uv` + `python-garminconnect`) worker ingesting **Garmin Fenix 8** Body Battery, overnight HRV, and sleep telemetry alongside mood check-ins to adapt meal recovery targets automatically.

## License
Released under the [MIT License](./LICENSE).
