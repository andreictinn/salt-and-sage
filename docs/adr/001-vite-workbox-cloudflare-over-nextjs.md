# ADR 001: Vite + React 19 + Workbox + Cloudflare Pages Over Next.js

- **Status:** Accepted (2026-12-02)
- **Context:** Salt & Sage requires an instant-loading Android WebAPK on a Pixel 11 Pro inside zero-signal Manchester supermarkets alongside £0.00/month edge API endpoints (`/api/generate`, `/api/clip`, `/api/sync`) from a private GitHub repository.
- **Decision:** Use **Vite + React 19 + Strict TypeScript + `vite-plugin-pwa` (Workbox)** deployed to **Cloudflare Pages + Pages Functions** instead of Next.js 15 App Router.
- **Consequences:** Eliminates SSR hydration bloat, produces a `<60 KB` gzipped static shell with deterministic Workbox cache pruning, and runs at £0/month on private repositories.
