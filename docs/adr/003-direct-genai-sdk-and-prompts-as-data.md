# ADR 003: Direct `@google/genai` SDK + Prompts as Versioned Data

- **Status:** Accepted (2026-12-02)
- **Context:** Hardcoded prompts and heavy AI wrapper frameworks cause silent JSON drift and frequent breaking dependency updates.
- **Decision:** Store all prompts and household profiles as Markdown files in `config/`, invoke Gemini (`gemini-2.5-flash`) directly via `@google/genai` with native `responseSchema` (plus a 40-line `fetch` fallback for Claude/OpenAI), and defer Python 3.12 (`uv` + `python-garminconnect`) strictly to Phase 3 (`garmin-sync/`).
- **Consequences:** Zero prompts in TypeScript code, single-language Phase 1–2 CI, and £0/month inference via Google AI Studio Free Tier.
