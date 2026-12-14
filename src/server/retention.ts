import { and, lt, ne, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { events, requests } from "@/db/schema";

export const RETENTION_MONTHS = 12;

/**
 * Deletes requests from players who never played, 12 months after they last changed.
 * Requests marked Played are kept. The History gets one line with the count, no names.
 * Cheap when there's nothing to delete, so it runs with the routine clean-ups.
 */
export async function purgeStale(db: Db): Promise<number> {
  const stale = and(
    ne(requests.status, "played"),
    lt(requests.updatedAt, sql`now() - make_interval(months => ${RETENTION_MONTHS})`),
  );
  return db.transaction(async (tx) => {
    const gone = await tx.delete(requests).where(stale).returning({ id: requests.id });
    if (gone.length) {
      await tx.insert(events).values({
        requestId: null,
        actor: "system",
        action: "deleted",
        detail: { reason: "retention", count: gone.length },
      });
    }
    return gone.length;
  });
}
