# ADR 005: Dual Deployment — Instant GitHub Pages PWA + Cloudflare Pages Edge

- **Status:** Accepted (2026-12-03)
- **Context:** Salt & Sage needs immediate HTTPS WebAPK installation on Pixel 11 Pro & Android Tablet without blocking on external cloud account setup, while keeping Cloudflare Pages Functions ready for Milestone M2 AI/Turso endpoints.
- **Decision:** Parameterise Vite & Workbox base URL via `VITE_BASE_PATH` (defaulting to `"/"` for Cloudflare Pages and `"/salt-and-sage/"` in `.github/workflows/deploy-pages.yml` for automatic GitHub Pages deployment on every push to `main`).
- **Consequences:** Instant live HTTPS WebAPK URL (`https://andreictinn.github.io/salt-and-sage/`) auto-updated on every commit at £0/month, with zero-change compatibility for Cloudflare Pages (`/`).
