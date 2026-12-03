-- Salt & Sage — Turso (libSQL / SQLite) Schema v1.0 (Zero ORM)

CREATE TABLE IF NOT EXISTS household_settings (
  id TEXT PRIMARY KEY DEFAULT 'default_household',
  schema_version TEXT NOT NULL DEFAULT '1.0',
  kitchen_name TEXT NOT NULL DEFAULT 'Salt & Sage Studio',
  chef_avatar TEXT NOT NULL DEFAULT '🌿',
  theme_id TEXT NOT NULL DEFAULT 'manchester_botanical',
  card_density TEXT NOT NULL DEFAULT 'rich',
  pinned_widgets_json TEXT NOT NULL DEFAULT '["streak_plants","budget_pulse","comeback_gem","garmin_preview"]',
  preferred_supermarket TEXT NOT NULL DEFAULT 'ASDA',
  equipment_json TEXT NOT NULL DEFAULT '["air_fryer","rice_cooker","cast_iron"]',
  hard_passes_json TEXT NOT NULL DEFAULT '[]',
  flavor_weights_json TEXT NOT NULL DEFAULT '{"heat":4,"acid":4,"umami":5,"richness":3,"crunch":4}',
  active_llm_provider TEXT NOT NULL DEFAULT 'gemini',
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  schema_version TEXT NOT NULL DEFAULT '1.0',
  title TEXT NOT NULL,
  cuisine TEXT NOT NULL,
  diners_mode TEXT NOT NULL DEFAULT 'both_of_us', -- 'just_me' | 'both_of_us' | 'partner_vegan'
  payload_json TEXT NOT NULL, -- Validated RecipeContractV1 JSON
  personal_tweaks_json TEXT NOT NULL DEFAULT '[]',
  saved INTEGER NOT NULL DEFAULT 0,
  tier TEXT, -- 'S' | 'A' | 'B' | 'C' | 'BLACKLIST'
  partner_verdict TEXT, -- 'both_loved' | 'partner_liked' | 'solo_only'
  rank_order INTEGER,
  times_cooked INTEGER NOT NULL DEFAULT 0,
  last_cooked_at INTEGER, -- Enforces strict >= 30-day repeat cooldown
  last_post_meal_feel TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shopping_list_state (
  ingredient_key TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'need', -- 'need' | 'have_at_home' | 'in_trolley'
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cook_logs (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipes(id),
  diners_mode TEXT NOT NULL,
  cooked_at INTEGER NOT NULL,
  portions_made INTEGER NOT NULL,
  supermarket_used TEXT NOT NULL DEFAULT 'ASDA',
  estimated_portion_cost_gbp REAL NOT NULL,
  selected_chips_json TEXT NOT NULL,
  partner_verdict TEXT,
  post_meal_feel TEXT
);

CREATE TABLE IF NOT EXISTS taste_memory_notes (
  id TEXT PRIMARY KEY,
  note_text TEXT NOT NULL,
  source_recipe_id TEXT,
  created_at INTEGER NOT NULL
);
