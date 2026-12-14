import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { idempotencyKeys, rateLimits, receipts } from "@/db/schema";
import { hmac } from "@/lib/hash";
import { purgeStale } from "./retention";

/** Count one hit against a fixed one-minute window and return the total so far. */
export async function hit(db: Db, purpose: "ip" | "phone" | "signin", value: string): Promise<number> {
  const key = `${purpose}:${hmac(`rate-${purpose}`, value)}`;
  const rows = await db.execute<{ hits: number }>(sql`
    insert into ${rateLimits} as r (key, window_start, hits)
    values (${key}, date_trunc('minute', now()), 1)
    on conflict (key, window_start) do update set hits = r.hits + 1
    returning hits`);
  return rows[0]?.hits ?? 0;
}

/** Drop expired rows. Cheap at this scale, so it runs on every submit and when the portal lists requests. */
export async function sweep(db: Db) {
  await db.execute(sql`delete from ${rateLimits} where window_start < now() - interval '1 hour'`);
  await db.execute(sql`delete from ${idempotencyKeys} where created_at < now() - interval '24 hours'`);
  await db.execute(sql`delete from ${receipts} where created_at < now() - interval '24 hours'`);
  await purgeStale(db);
}
