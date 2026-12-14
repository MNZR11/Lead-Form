import { connection } from "next/server";
import {
  InterestBody,
  badRequest,
  clientKey,
  interestResponse,
  json,
  logError,
  readJson,
  receiptFrom,
  serverError,
  toInput,
} from "@/server/http";
import { readReceipt, submitInterest } from "@/server/interest";

/** Restore the Join screen after a refresh. The receipt travels in X-Receipt, never the URL. */
export async function GET(req: Request) {
  await connection();
  const receipt = receiptFrom(req);
  if (!receipt) return json({ ok: false, error: "no_receipt" }, 404);
  try {
    const r = await readReceipt(receipt);
    if (!r) return json({ ok: false, error: "no_receipt" }, 404);
    // can_edit stays server-side: it would reveal whether the number was already on the list.
    return json({ ok: true, nights: r.pick, community_url: r.communityUrl });
  } catch (err) {
    logError("GET /api/interest/me", err);
    return serverError();
  }
}

/** Back from Join, then Submit again: update the request this session created. */
export async function PUT(req: Request) {
  const parsed = InterestBody.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  try {
    const result = await submitInterest(toInput(parsed.data, receiptFrom(req)), {
      clientKey: clientKey(req),
    });
    return interestResponse(result, 200);
  } catch (err) {
    logError("PUT /api/interest/me", err);
    return serverError();
  }
}
