# Salt & Sage — AI Agent Operational Contract

## 1. Mission & Non-Negotiable Constraints
- **App:** **Salt & Sage** — Android-first PWA (Pixel 11 Pro + Home Android Tablet) for Manchester UK meal prep, mixed omnivore + vegan Split-Pan cooking, and supermarket shopping.
- **Operating Cost Mandate:** Strictly **£0.00/month** (Cloudflare Pages + Pages Functions Free Tier, Turso `libSQL` Free Tier, Google AI Studio Free Tier). Never add paid SaaS or server-bound dependencies.
- **Startup Behaviour:** **No first-run onboarding wizard.** Boot straight into pre-configured household defaults; preferences are editable anytime in Studio/Settings.

## 2. Household Dietary & Culinary Laws (Hard Invariants)
- **Permanent Protein Ban:** Strictly ZERO whole fish, seafood, shellfish, prawns, salmon, cod, tuna, or anchovy fillets anywhere in seed data, AI outputs, or clipped recipes.
- **Contextual Sauce & Household Rule (`Who's Eating?`):**
  - `just_me` (Andrei): Sauces/pastes with fermented/trace seafood (Thai red/green curry paste with shrimp paste, fish sauce, oyster sauce, Worcestershire sauce) ARE allowed.
  - `both_of_us` (Split-Pan) | `partner_vegan` (Partner): Shared bases MUST be **100% vegan** (auto-swap fish sauce -> soy + lime, oyster sauce -> shiitake mushroom glaze, shrimp-paste curry paste -> vegan curry paste, Worcestershire -> Henderson's Relish). `both_of_us` recipes MUST populate `partnerSplitNote` where proteins/toppings diverge.
- **UK Localisation:** British English terms (`courgette`, `aubergine`, `coriander`, `spring onion`, `mince`, `passata`), metric (`g`, `ml`), `°C fan` oven temperatures, UK salt (`g`), and ASDA `1.0x` pack-price baseline (`ALDI`, `Lidl`, `ASDA`, `Tesco`, `M&S`).
- **Deterministic Math Only:** LLMs output raw edible gram weights and CoFID IDs ONLY. Macros, 30-Plants, and £ costs are computed strictly in deterministic TypeScript (`src/lib/nutrition/` & `src/lib/costing/`).
- **30-Day Repeat Cooldown:** Cooked recipes are locked out of automatic proactive suggestions for 30 days (`lastCookedAt`).

## 3. Architecture & Dependency Minimalism
- **Stack:** Vite + React 19 + Strict TypeScript + Tailwind CSS + `vite-plugin-pwa` (Workbox) + Dexie (`IndexedDB` offline outbox) + `@libsql/client` (Turso, zero ORM) + `@google/genai` (primary, native `responseSchema`) + thin `fetch` fallback for Claude/OpenAI. Python 3.12 (`uv`) is reserved for Phase 3 (`garmin-sync/`).
- **Zero Prompts in Code:** All LLM system instructions and household context live in `config/prompts/*.md` and `config/household_profile.md`. Never hardcode culinary prose in `.ts` files.
- **Zero Unapproved Dependencies:** Do NOT install Next.js, Drizzle/Prisma, LangChain, Redux, or UI component libraries without explicit user approval and a <= 25-line ADR in `docs/adr/`.
- **Contracts First:** Any payload change starts in `src/contracts/*.v1.ts` (`schemaVersion: "1.0"`), updates `schemas/*.v1.json`, and enforces assertions in `src/lib/validators/recipeGate.ts`.
- **Security (OWASP LLM01 & LLM05):**
  - Never use `dangerouslySetInnerHTML`. Render `{ingredient}` step pills via pure React token splitting.
  - Strip scripts/styles/hidden DOM and wrap scraped external URL text in `<untrusted_recipe_web_content>` delimiters (<= 8,000 chars); allowlist `https://` on `sourceUrl`.

## 4. Required Quality Gates Before Completing Any Task
Once Node.js LTS is active on the machine, run and pass all checks before declaring work done:
1. `npm run check` (`biome check` + `tsc --noEmit` strict mode)
2. `npm test` (`vitest run` — unit tests for CoFID macros, ASDA/store costing, `Have at Home` deductions, 30d cooldown, and Poka-Yoke recipe/dietary validators)
3. `npm run build` (verifies Vite + Workbox PWA bundle builds cleanly)

## 5. Git & Change Discipline
- Public GitHub Repo (`andreictinn/salt-and-sage`) built to Staff/Portfolio review standards with strict zero-secret hygiene (`.env.example` only; household API endpoints gated by `HOUSEHOLD_SYNC_TOKEN`; safe local Demo Mode when unauthenticated) and deployed to Cloudflare Pages (£0/mo).
- Use Conventional Commits (`feat(shop): ...`, `fix(cook): ...`, `config(prompts): ...`); direct commits to `main` are fine for small solo tweaks while CI runs on every push.
- Record stack, schema, or hosting changes in a <= 25-line ADR under `docs/adr/`.

## 6. Session Close-Out Protocol (Handoff to Syl)
When Andrei says **"close out the session"** (or similar wrap-up cue):
1. Update `PROJECT_STATUS.md` (keep ≤20 lines: current stage/version, last shipped, active blockers, next smallest action, and `Last Updated` date)—this serves as the live dispatch read by Syl (`../Syl`).
2. Verify quality gates pass, then stage, commit (Conventional Commit), and push changes to GitHub.
3. Output a short, scannable **Session Summary** (what shipped, commit hash/push status, and next smallest action).
