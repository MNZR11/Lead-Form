import "server-only";
import { hmac } from "@/lib/hash";
import type { NewRequest } from "./interest";

/**
 * The Lead event for Meta's Conversions API, sent from the server once per new request.
 * It never carries a name or number. The browser details below are the same ones the
 * Pixel already sends from the page, so Meta learns nothing new about the player.
 * Switched off until NEXT_PUBLIC_META_PIXEL_ID and META_CAPI_TOKEN are both set.
 */
export type LeadContext = {
  ip: string | null;
  userAgent: string | null;
  fbp: string | null;
  fbc: string | null;
  sourceUrl: string | null;
};

/**
 * The id Meta uses to match the browser's Lead with the server's, so it counts one.
 * A keyed hash of the request id: it says nothing about the player.
 */
export const leadEventId = (requestId: string) => hmac("meta-lead", requestId);

export const metaEnabled = () => Boolean(process.env.NEXT_PUBLIC_META_PIXEL_ID && process.env.META_CAPI_TOKEN);

export function leadPayload(r: NewRequest, c: LeadContext, now = Date.now()) {
  const user = Object.fromEntries(
    Object.entries({
      client_ip_address: c.ip,
      client_user_agent: c.userAgent,
      fbp: c.fbp,
      fbc: c.fbc,
    }).filter(([, v]) => v),
  );
  return {
    data: [
      {
        event_name: "Lead",
        event_time: Math.floor(now / 1000),
        // Same id for the same request, so Meta counts it once even if this is sent twice.
        event_id: leadEventId(r.requestId),
        action_source: "website",
        ...(c.sourceUrl ? { event_source_url: c.sourceUrl } : {}),
        user_data: user,
        custom_data: { nights: r.pick, source: r.source, ...(r.campaign ? { campaign: r.campaign } : {}) },
      },
    ],
    ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}),
  };
}

export async function sendLead(r: NewRequest, c: LeadContext): Promise<void> {
  const pixel = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!pixel || !token || !/^\d{5,20}$/.test(pixel)) return;
  const version = process.env.META_GRAPH_VERSION || "v24.0";
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${pixel}/events`, {
      method: "POST",
      // The token goes in the body, never the URL, so it stays out of access logs.
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...leadPayload(r, c), access_token: token }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) console.error("[meta] lead not accepted", { status: res.status });
  } catch (err) {
    console.error("[meta] lead not sent", { name: (err as Error)?.name });
  }
}

const cookie = (header: string | null, name: string) =>
  header
    ?.split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${name}=`))
    ?.slice(name.length + 1) ?? null;

/** What the Lead event needs from the request that saved the form. */
export function leadContext(req: Request, ip: string): LeadContext {
  const ck = req.headers.get("cookie");
  const ref = req.headers.get("referer");
  let sourceUrl: string | null = null;
  try {
    // The page address only ever holds the night and campaign tags, never a name or number.
    sourceUrl = ref ? new URL(ref).href : null;
  } catch {}
  return {
    ip: /^[0-9a-f.:]+$/i.test(ip) ? ip : null,
    userAgent: req.headers.get("user-agent")?.slice(0, 400) ?? null,
    fbp: cookie(ck, "_fbp"),
    fbc: cookie(ck, "_fbc"),
    sourceUrl,
  };
}
