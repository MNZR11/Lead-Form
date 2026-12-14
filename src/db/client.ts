import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

type Sql = ReturnType<typeof postgres>;
type Db = ReturnType<typeof drizzle<typeof schema>>;

// Reuse one pool across hot reloads in development and across invocations of a warm server.
const cache = globalThis as unknown as { hawiSql?: Sql; hawiDb?: Db };

function connect(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }
  // prepare:false keeps the driver working behind connection poolers (PgBouncer, Neon, Supabase).
  return postgres(url, {
    prepare: false,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
  });
}

/** The database, connected on first use so builds never need a live connection. */
export function getDb(): Db {
  if (!cache.hawiDb) {
    cache.hawiSql ??= connect();
    cache.hawiDb = drizzle(cache.hawiSql, { schema });
  }
  return cache.hawiDb;
}

/** Close the pool (tests and scripts). */
export async function closeDb() {
  await cache.hawiSql?.end();
  cache.hawiSql = undefined;
  cache.hawiDb = undefined;
}

export type { Db };
