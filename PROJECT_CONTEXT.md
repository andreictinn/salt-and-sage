# Salt & Sage — Project Context & Architectural Decisions

> Reference summary from initial discovery ([AI Recipe and Health App Research](conversation://6066c5b3-0223-44e6-a358-9adcd06abac9)) and **Cooking App** workspace alignment.

## 1. App Identity & Device Setup
- **App Name:** **Salt & Sage**
- **Boot Behaviour:** **No first-run onboarding wizard.** Launches straight into pre-configured household defaults (Manchester UK, equipment, dietary locks, and initial Taste Profile), with all preferences editable anytime inside **Customise Studio** and **Taste & Locks**.
- **Devices:** 100% Android two-device setup:
  - **Pixel 11 Pro (Out & About):** Supermarket shopping list (`IndexedDB` + Service Worker offline mode for zero-signal supermarket aisles) + Android native Share-Sheet recipe URL clipping + quick meal rating.
  - **Android Tablet (Home Wi-Fi Only):** Couch weekly browsing/stats + Landscape Split-Screen Countertop Cook Mode (`navigator.wakeLock` Screen Wake Lock + inline scaled metric quantities + step countdown timers).
- **Location & Localisation:** **Manchester, UK**
  - Metric units (`g`, `ml`), `°C fan` oven temperatures, UK culinary terms (*coriander, courgette, aubergine, spring onion, mince, passata*), and UK supermarket pack sizes (`400g` tins, `500g` mince, `600g` thigh fillets, `280g` extra-firm tofu).
  - Local supermarkets: **ALDI, Lidl, ASDA (1.0× price baseline), Tesco, M&S**.

## 2. Household Dietary Rules & Mixed Omnivore + Vegan Engine
- **Permanent No-Seafood Protein Lock (`noFishOrSeafoodProteins = true`):**
  - **Strictly NO fish, seafood, shellfish, prawns, salmon, cod, tuna, or whole seafood items.**
  - **Sauces & Pastes Nuance:** Condiments/pastes containing fermented/trace seafood (e.g. Thai red/green curry paste with shrimp paste, fish sauce, oyster sauce, Worcestershire sauce) **ARE completely fine when cooking `👤 Just Me`**, and are **only auto-swapped to vegan equivalents** when **`👩‍❤️‍👨 Both of Us`** or **`🌱 Partner [Vegan]`** is selected!
- **Mixed-Household `Who's Eating?` Support (`👤 Just Me` · `👩‍❤️‍👨 Both of Us` · `🌱 Partner [Vegan]`):**
  1. **Split-Pan Shared Meals (1 Base, 2 Proteins):** Shared aromatic/grain/veg base cooked once, with explicit **`🔀 Partner Split`** markers in Cook Mode where proteins or cold toppings diverge (e.g. chicken thighs / halloumi + Greek yoghurt for Andrei vs extra-firm tofu / crispy chickpeas + oat/coconut yoghurt or tahini for Partner).
  2. **100% Vegan Household Dishes:** Naturally high-protein plant-based dishes cooked in a single shared pan with zero splitting.
  3. **Dual Macros & Smart Split Shopping:** Calculates separate per-portion macros (Omnivore portion vs Vegan portion) and automatically splits supermarket pack quantities (e.g. smaller meat pack + ALDI Plant Menu / ASDA Tofoo block + plant dairy swaps).
  4. **Partner Verdict Chip:** Optional post-meal chip (`😍 Both Loved` / `🙂 Partner Liked` / `👤 Solo Prep Only`) to surface **Household S-Tier** favourites on shared dinner nights.
- **High Discovery + 30-Day Repeat Cooldown:**
  - ~75–80% fresh dish discovery + **Beli-style Pairwise Ranked Cookbook (`S / A / B / C` tiers + `#1..#N` leaderboard)**.
  - **Hard 30-Day Cooldown:** Any cooked recipe is locked out of automatic proactive suggestions for 30 days (`lastCookedAt`).

## 3. Nutrition, Costing & Infrastructure (£0 Running Cost)
- **Nutrition Engine:** Deterministic **UK CoFID (McCance & Widdowson)** bundled in DB + **Open Food Facts UK** (`kcal, Protein, Carbs, Sugars, Fat, Saturates, Fibre, Salt in g`) + automatic **Weekly 30-Plants** counter.
- **Costing Engine (`src/lib/costing/uk-supermarkets.ts`):** Rough recipe & per-portion cost (`£`) anchored to **ASDA prices**, switchable across **ALDI / Lidl / ASDA / Tesco / M&S**, with discounter speciality-ingredient warnings + swaps and takeaway savings calculations.
- **Cloud Sync DB:** **Turso (`libSQL` / SQLite)** Free Tier (£0/month, never pauses or sleeps after inactivity).
- **Pluggable AI Layer:** Unified Vercel AI SDK adapter (`src/lib/ai/provider.ts`) defaulting to **Google Gemini** (`aistudio.google.com` £0 Free Tier) with 1-click switching to **Anthropic Claude** or **OpenAI ChatGPT**.

## 4. Locked v2 Kitchen Studio UX Features
1. **Customisable Kitchen Studio UI:** 5 selectable themes (*Terracotta Bistro, Midnight Izakaya, Manchester Botanical, Street-Food Pop, M&S Editorial*), custom badge/header, card density toggle, pinnable Home widgets, **🎲 Spin/Shuffle Slot**, and craving filter pills. *(Fine-tuning colours planned once installed on phone.)*
2. **Chef-Grade Cooking Steps:** Upfront *"Before You Turn On the Hob"* (*mise en place* knife cuts & bowl mixes) + sensory step-by-step guidance + **`🔀 Partner Split`** callouts + `Detailed Chef Guide ↔ Quick Recap` toggle.
3. **Two-Stage Shopping List:** **`🏠 Have at Home`** sweep (deducts pack cost from today's till total) separate from **`🛒 In Trolley`** ticks.
4. **Multi-Horizon Stats + Cost Analytics:** Filterable by **`Day` · `Week` · `Month` · `All-Time Totals`** (`◀ Older / Newer ▶`) across macros, cook counts, 30-Plants, estimated grocery spend (`£`), avg `£/portion`, and estimated `£` saved vs takeaways.
