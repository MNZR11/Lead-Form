import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { nights } from "@/db/schema";

/** Uptime check: confirms the app can reach the database. Returns no personal data. */
export async function GET() {
  await connection();
  try {
    const rows = await getDb().execute<{ nights: number }>(
      sql`select count(*)::int as nights from ${nights}`,
    );
    return Response.json({ ok: true, db: "up", nights: rows[0]?.nights ?? 0 });
  } catch {
    return Response.json({ ok: false, db: "down" }, { status: 503 });
  }
}
