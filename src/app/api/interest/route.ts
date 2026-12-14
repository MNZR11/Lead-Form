import { after } from "next/server";
import {
  InterestBody,
  badRequest,
  clientKey,
  interestResponse,
  logError,
  readJson,
  serverError,
  toInput,
} from "@/server/http";
import { submitInterest } from "@/server/interest";
import { leadContext, metaEnabled, sendLead } from "@/server/meta";

/** Save a new request (or add nights to the one already on file for that number). */
export async function POST(req: Request) {
  const parsed = InterestBody.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  try {
    const ip = clientKey(req);
    const result = await submitInterest(toInput(parsed.data), {
      clientKey: ip,
      // request_saved: a Lead for Meta, sent after the reply so the player never waits on it.
      onNewRequest: metaEnabled() ? (r) => after(() => sendLead(r, leadContext(req, ip))) : undefined,
    });
    // request_failed: the error code only.
    if (!result.ok) console.info(JSON.stringify({ event: "request_failed", code: result.error }));
    return interestResponse(result, 201);
  } catch (err) {
    logError("POST /api/interest", err);
    return serverError();
  }
}
