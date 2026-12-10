# ADR-006: Capacitor Android Shell for Native APK Packaging

- **Status:** Accepted
- **Date:** 2026-12-09
- **Context:** Salt & Sage needs a sideloadable Android `.apk` for Pixel 11 Pro and Home Android Tablet (supporting native Share-Sheet intents, background timer notifications, and screen keep-awake) without rewriting the React 19 + TypeScript + Dexie codebase or violating the £0.00/month mandate.
- **Decision:** Add `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/app`, `@capacitor/local-notifications`, and `@capacitor-community/keep-awake` (`appId: uk.saltandsage.app`) to wrap `dist/` into an `android/` Gradle project while keeping `vite-plugin-pwa` active for web/GitHub Pages deploys (`CAPACITOR_BUILD=1` disables SW bundling in APK builds).
- **Consequences:** Single TypeScript/React codebase targets both WebAPK and native Android APK with £0/month operating cost; local APK compilation requires JDK 17/21 and Android SDK platform/build-tools.
