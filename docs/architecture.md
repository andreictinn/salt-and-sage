# Salt & Sage — System Architecture & Security Model

## 1. Architectural Posture
**Salt & Sage** is designed around **"Tier-1 Rigor, Zero Enterprise Theater"**:
- **Contract-First:** Versioned Zod schemas (`src/contracts/recipe.v1.ts` → `schemas/recipe.v1.json`) act as the sole interface between client state, Cloudflare Pages Edge Functions, Turso `libSQL` storage, and LLM structured decoding.
- **Zero Hallucinated Math:** LLMs never compute kcal, macros, salt, or grocery prices. They emit raw edible gram weights mapped to UK CoFID IDs; deterministic TypeScript (`src/lib/nutrition/splitPanMath.ts` & `src/lib/costing/uk-supermarkets.ts`) computes per-diner nutrition, 30-Plants diversity, and ASDA-anchored basket costs.
- **Prompts as Versioned Data:** Zero culinary prose lives inside `.ts` files; all system prompts and household dietary profiles reside in `config/`.

## 2. Two-Device Offline-First Dataflow

```mermaid
flowchart LR
  subgraph Devices["Android WebAPK Clients"]
    Phone["Pixel 11 Pro (Supermarket Dead-Zone + Share Sheet)"]
    Tablet["Android Tablet (Split-Screen Countertop Cook Mode)"]
  end

  subgraph Local["0ms Client Persistence"]
    SW["Workbox CacheFirst App Shell"]
    IDB["Dexie IndexedDB + Mutation Outbox"]
  end

  subgraph Edge["Cloudflare Pages Functions (£0/mo)"]
    Auth["X-Household-Token Guard"]
    Gate["Layer-2 Poka-Yoke Recipe & Dietary Gate"]
  end

  subgraph Cloud["Always-On Storage (£0/mo)"]
    Turso[("Turso libSQL")]
    Garmin["Phase 3: Python uv Garmin Fenix 8 Sync"]
  end

  Phone <--> SW & IDB
  Tablet <--> SW & IDB
  IDB <--> Auth --> Gate --> Turso
  Garmin --> Turso
```

## 3. Security Threat Model (OWASP LLM Top 10 & Edge Hardening)
1. **OWASP LLM01 (Indirect Prompt Injection via Clipped URLs):**
   - `wrapUntrustedRecipeWebContent()` strips `<script>`, `<style>`, HTML comments, markup tags, and ASCII control characters, caps input at 8,000 characters, and isolates text inside `<untrusted_recipe_web_content>` delimiters.
   - `functions/api/clip.ts` enforces `https://` and blocks loopback/RFC1918 targets to prevent SSRF.
2. **OWASP LLM05 (Improper Output Handling / XSS):**
   - Biome enforces `noDangerouslySetInnerHtml: "error"` across the entire repository.
   - Inline `{cofidId}` ingredient badges in Cook Mode are rendered via pure React array tokenisation (`src/components/StepTokenText.tsx`).
3. **Public Demo vs Protected Household Boundary:**
   - Unauthenticated visitors (e.g., portfolio reviewers) run completely locally in client Sandbox Mode with zero network secrets required.
   - All Edge write and LLM endpoints (`/api/generate`, `/api/clip`, `/api/sync`) require a matching `X-Household-Token` secret header.

## 4. Phase 3 Biometric Extension (`garmin-sync/`)
The schema and UI widgets are pre-wired for Phase 3, where a scheduled Python 3.12 (`uv` + `python-garminconnect`) GitHub Action ingests daily **Garmin Fenix 8** recovery metrics (Body Battery, overnight HRV, Sleep, active kcal) alongside post-meal mood logs into Turso—closing the loop between biometric recovery and proactive meal suggestions.
