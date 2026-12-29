# Project Status — Salt & Sage (Household Cooking & UK Pricing PWA)

> Concise cross-repo dispatch for Syl (keep ≤20 lines; update at end of coding sessions).

- **Stage:** Live / Iterating (`v0.2.0` + unreleased fixes on `main`; M0–M2 complete)
- **Operating Cost:** £0.00/month (Cloudflare Pages Edge + Turso libSQL + Gemini free tier)
- **Stack:** Vite + React 19 + TypeScript 5.8 + Workbox + Dexie IndexedDB + Cloudflare Pages Functions + Capacitor Android (`uk.saltandsage.app`)
- **Last Shipped (29 Dec, on GitHub only; not yet on the phone or confirmed on Cloudflare):**
  - Food checks use each ingredient's vegan label, catch more seafood names, and accept the hob, oven, microwave and wok.
  - Weekly loop: shopping and prep ticks reset, list grouped by aisle, timer survives changing step, Cook Mode fits a phone.
  - Made-up meals, ratings and Garmin card removed, including from old saves and cloud pulls.
- **Earlier:**
  - Mixed omnivore + vegan Split-Pan engine, deterministic UK CoFID nutrition & 5-supermarket costing (ALDI/Lidl/ASDA/Tesco/M&S).
  - Live Turso two-way sync, Beli-style pairwise rank duels, OWASP-hardened URL clipping, and standalone Android Share-Sheet shell.
- **Known Limits:** Push/pull is last-write-wins, so an out-of-date device can overwrite newer ratings (fix before using a second device). Live AI recipes not retested since the fixes.
- **Active Blockers:** M3 (`garmin-sync/` Fenix 8 + mood/energy recovery loop) intentionally parked until ready.
- **Next Smallest Action:** Push data from the app, then update the phone app (confirm the signing key first; never uninstall) and the Cloudflare backend, and try one AI recipe. Then cook with it before adding features.
- **Last Updated:** 2026-12-29
