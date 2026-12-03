# Changelog

All notable changes to **Salt & Sage** follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Conventional Commits.

## [0.1.0] - 2026-12-02
### Added
- Established `AGENTS.md` operational contract and `docs/adr/001..004` Architecture Decision Records.
- Extracted zero-code prompt templates (`config/prompts/*.md`) and `config/household_profile.md` supporting `just_me`, `both_of_us` (Split-Pan), and `partner_vegan` modes.
- Added versioned `RecipeContractV1` (`src/contracts/recipe.v1.ts` & `schemas/recipe.v1.json`) and Layer-2 Poka-Yoke validator (`src/lib/validators/recipeGate.ts`) + OWASP URL sanitiser.
- Replaced Next.js + Drizzle + Vercel AI SDK draft with lean Vite + React 19 + Workbox + `@libsql/client` + direct `@google/genai` adapter + `<60s` GitHub Actions CI.
