# ADR 004: Contextual Split-Pan Dietary & Poka-Yoke Recipe Gates

- **Status:** Accepted (2026-12-02)
- **Context:** Household meals span solo omnivore prep (`just_me`: zero whole fish/seafood proteins, but shrimp/fish/oyster sauces allowed) and shared/vegan meals (`both_of_us` / `partner_vegan`: 100% vegan shared bases + Split-Pan protein divergence).
- **Decision:** Enforce deterministic code assertions (`src/lib/validators/recipeGate.ts`) verifying CoFID `{ingredient}` token integrity, contextual sauce rules per `dinersMode`, mandatory `partnerSplitNote` on split dishes, and metric-only gram weights (zero LLM macro/cost math).
- **Consequences:** Zero hallucinated calories/prices and 0% risk of non-vegan sauces leaking into shared household meals.
