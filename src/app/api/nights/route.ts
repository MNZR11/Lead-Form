import { connection } from "next/server";
import { json, logError, serverError } from "@/server/http";
import { listNights } from "@/server/interest";

export async function GET() {
  await connection();
  try {
    const rows = await listNights();
    return json({
      nights: rows.map((n) => ({
        id: n.id,
        label: n.label,
        kickoff: n.kickoff.slice(0, 5),
        price_aed: n.priceAed,
        status: n.status,
      })),
    });
  } catch (err) {
    logError("GET /api/nights", err);
    return serverError();
  }
}
