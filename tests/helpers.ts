import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { nights, settings } from "@/db/schema";
import { DEFAULT_COMMUNITY_URL, NOTICE_VERSION } from "@/lib/constants";
import type { InterestInput } from "@/server/interest";

let n = 0;

/** Empty every table and put back the two open nights and the settings row. */
export async function resetDb() {
  const db = getDb();
  await db.execute(sql`truncate jvc.requests, jvc.events, jvc.receipts, jvc.idempotency_keys, jvc.rate_limits, jvc.staff_sessions, jvc.staff, jvc.nights, jvc.settings restart identity cascade`);
  await db.insert(nights).values([
    { id: "tue", label: "Tuesday nights", kickoff: "20:30", priceAed: 50 },
    { id: "fri", label: "Friday nights", kickoff: "20:30", priceAed: 50 },
  ]);
  await db.insert(settings).values({ id: 1, communityUrl: DEFAULT_COMMUNITY_URL, noticeVersion: NOTICE_VERSION });
}

export function input(over: Partial<InterestInput> = {}): InterestInput {
  n += 1;
  return {
    pick: "tue",
    fullName: "Layla Haddad",
    countryCode: "971",
    phone: "050 555 0123",
    source: "ad",
    utm: { source: "meta", campaign: "jvc-launch", content: "night-pitch-a" },
    idempotencyKey: `test-key-${Date.now()}-${n}-xxxxxxxx`,
    ...over,
  };
}

/** Each call looks like a different visitor, so the per-connection limit doesn't trip. */
export const ctx = () => ({ clientKey: `198.51.100.${(n += 1) % 250}` });
