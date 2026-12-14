import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { DEFAULT_COMMUNITY_URL, NOTICE_VERSION } from "../src/lib/constants";
import { loadEnv } from "./env";

/**
 * Base data every environment needs: the two nights and the settings row. Safe to run
 * on every start. With --sample it also adds made-up requests for local work; it
 * refuses to do that when APP_ENV=production.
 */
async function main() {
  loadEnv();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const withSample = process.argv.includes("--sample");
  if (withSample && process.env.APP_ENV === "production") {
    throw new Error("Refusing to add sample requests when APP_ENV=production.");
  }

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(sql, { schema });
  try {
    await db
      .insert(schema.nights)
      .values([
        { id: "tue", label: "Tuesday nights", kickoff: "20:30", priceAed: 50, status: "open" },
        { id: "fri", label: "Friday nights", kickoff: "20:30", priceAed: 50, status: "open" },
      ])
      .onConflictDoNothing();

    await db
      .insert(schema.settings)
      .values({ id: 1, communityUrl: DEFAULT_COMMUNITY_URL, noticeVersion: NOTICE_VERSION })
      .onConflictDoNothing();


    if (withSample) {
      const sample: Omit<typeof schema.requests.$inferInsert, "noticeVersion">[] = [
        { fullName: "Layla Haddad", phoneE164: "+971550000101", wantsTue: true, wantsFri: true, source: "ad", utmSource: "meta", utmCampaign: "jvc-launch", utmContent: "night-pitch-a" },
        { fullName: "Omar Siddiqui", phoneE164: "+971550000102", wantsTue: true, status: "contacted", source: "ad", utmSource: "meta", utmCampaign: "jvc-launch", utmContent: "night-pitch-b" },
        { fullName: "Aleksandra Wiśniewska-Kowalczyk", phoneE164: "+971550000103", wantsFri: true, source: "link" },
        { fullName: "Jo Martin", phoneE164: "+971550000104", wantsFri: true, status: "played", source: "staff", notes: "Signed up at the pitch. Bringing a friend next week." },
        { fullName: "يوسف الحمادي", phoneE164: "+971550000105", wantsTue: true, source: "ad", utmSource: "meta", utmCampaign: "jvc-launch", utmContent: "night-pitch-a" },
        { fullName: "Dr. Sara Al Mansoori", phoneE164: "+971550000106", wantsTue: true, wantsFri: true, status: "contacted", source: "link" },
        { fullName: "Ravi Menon", phoneE164: "+971550000107", wantsFri: true, status: "opted_out", source: "ad", utmSource: "meta", utmCampaign: "jvc-launch", utmContent: "night-pitch-b" },
        { fullName: "Tom Becker", phoneE164: "+971550000108", wantsTue: true, source: "ad", utmSource: "meta", utmCampaign: "jvc-launch", utmContent: "night-pitch-a" },
      ];
      const inserted = await db
        .insert(schema.requests)
        .values(sample.map((r) => ({ ...r, noticeVersion: NOTICE_VERSION })))
        .onConflictDoNothing()
        .returning({ id: schema.requests.id });
      if (inserted.length) {
        await db.insert(schema.events).values(
          inserted.map((r) => ({ requestId: r.id, actor: "system" as const, action: "created" as const, detail: { seed: true } })),
        );
      }
      console.log(`Sample requests added: ${inserted.length}.`);
    }
    console.log("Seed complete.");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
