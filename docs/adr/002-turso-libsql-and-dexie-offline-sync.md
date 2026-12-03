# ADR 002: Turso libSQL (Zero ORM) + Dexie IndexedDB Outbox Sync

- **Status:** Accepted (2026-12-02)
- **Context:** Two Android devices (Home Tablet + Pixel 11 Pro) share read/write state across shopping ticks, weekly lineups, and pairwise cookbook rankings, including offline writes in supermarket dead-zones.
- **Decision:** Store cloud state in **Turso (`libSQL` Free Tier, never sleeps)** queried via thin parameterised SQL (`@libsql/client`, zero Drizzle/Prisma ORM), paired with a local **Dexie (`IndexedDB`)** store and idempotent sync outbox.
- **Consequences:** `0ms` offline supermarket interactions, zero 7-day DB pause issues (unlike Supabase Free), and zero ORM migration churn.
