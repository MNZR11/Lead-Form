import { z } from "zod";
import type { InterestInput, InterestResult } from "./interest";

export const InterestBody = z.object({
  nights: z.enum(["tue", "fri", "both"]),
  full_name: z.string().max(200),
  country_code: z.string().regex(/^\d{1,4}$/),
  phone: z.string().max(40),
  source: z.enum(["ad", "link"]).default("ad"),
  utm_source: z.string().trim().max(100).optional(),
  utm_campaign: z.string().trim().max(100).optional(),
  utm_content: z.string().trim().max(100).optional(),
  idempotency_key: z.string().regex(/^[A-Za-z0-9_-]{16,100}$/),
});

export function toInput(body: z.infer<typeof InterestBody>, editReceipt?: string | null): InterestInput {
  return {
    pick: body.nights,
    fullName: body.full_name,
    countryCode: body.country_code,
    phone: body.phone,
    source: body.source,
    utm: { source: body.utm_source, campaign: body.utm_campaign, content: body.utm_content },
    idempotencyKey: body.idempotency_key,
    editReceipt,
  };
}

const NO_STORE = { "Cache-Control": "no-store" };

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: NO_STORE });

/** Parse a small JSON body; anything over 4 KB or not JSON is rejected. */
export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > 4096) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The caller's address for rate limiting. Vercel sets x-forwarded-for itself. */
export function clientKey(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return xff?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export function receiptFrom(req: Request): string | null {
  const v = req.headers.get("x-receipt")?.trim();
  return v && /^[A-Za-z0-9_-]{16,100}$/.test(v) ? v : null;
}

const STATUS: Record<string, number> = {
  invalid_name: 400,
  invalid_phone: 400,
  night_paused: 409,
  rate_limited: 429,
};

export function interestResponse(result: InterestResult, okStatus: number) {
  if (result.ok) {
    return json(
      {
        ok: true,
        receipt: result.receipt,
        first_name: result.firstName,
        nights: result.pick,
        community_url: result.communityUrl,
        lead_id: result.leadId,
      },
      okStatus,
    );
  }
  return json(result, STATUS[result.error] ?? 400);
}

/** Log a failure without the request body or database values (Postgres messages can quote them). */
export function logError(where: string, err: unknown) {
  const e = err as { code?: string; constraint_name?: string; name?: string };
  console.error(`[${where}]`, { name: e?.name, code: e?.code, constraint: e?.constraint_name });
}

export const badRequest = () => json({ ok: false, error: "bad_request" }, 400);
export const serverError = () => json({ ok: false, error: "server_error" }, 500);
