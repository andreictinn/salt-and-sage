# Project Status — Salt & Sage (Household Cooking & UK Pricing PWA)

> Concise cross-repo dispatch for Syl (keep ≤20 lines; update at end of coding sessions).

- **Stage:** Live / Iterating (`v0.2.0` + unreleased fixes; M0–M2 complete)
- **Operating Cost:** £0.00/month (Cloudflare Pages Edge + Turso libSQL + Gemini free tier)
- **Stack:** Vite + React 19 + TypeScript 5.8 + Workbox + Dexie IndexedDB + Cloudflare Pages Functions + Capacitor Android (`uk.saltandsage.app`)
- **Last Shipped (29 Dec, on the phone and live on Cloudflare):**
  - Sync, pull and AI recipes no longer report success without a real server reply; an unusable saved Edge URL resets to the default.
  - Food checks use each ingredient's vegan label, catch more seafood names, and accept the hob, oven, microwave and wok.
  - Weekly loop: shopping and prep ticks reset, list grouped by aisle, timer survives changing step, Cook Mode fits a phone.
  - Made-up meals, ratings and Garmin card removed, including from old saves and cloud pulls.
- **Also shipped 29 Dec (evening, `b4c346a`):** protected saved data and backup file, offline meals sync, reliable kitchen timers, supported AI model with time limits, UK-safe leftovers plan, reviewed recipe imports, fibre/salt/saturated fat for each person. Still to try on the phone: timer alerts while locked, screen staying on, saving a backup file.
- **Earlier:**
  - Mixed omnivore + vegan Split-Pan engine, deterministic UK CoFID nutrition & 5-supermarket costing (ALDI/Lidl/ASDA/Tesco/M&S).
  - Live Turso two-way sync, Beli-style pairwise rank duels, OWASP-hardened URL clipping, and standalone Android Share-Sheet shell.
- **Known Limits:** Push/pull is last-write-wins, so an out-of-date device can overwrite newer ratings (fix before using a second device). AI recipes save straight to Turso when generated; imports wait for review.
- **Active Blockers:** M3 (`garmin-sync/` Fenix 8 + mood/energy recovery loop) intentionally parked until ready.
- **Next Smallest Action:** Cook with it before adding features. Phone updates: `adb install -r` with this PC's debug key; never uninstall. Backend updates: `npm run build`, then `npx wrangler pages deploy dist --project-name salt-and-sage --branch main`.
- **Last Updated:** 2026-12-29
