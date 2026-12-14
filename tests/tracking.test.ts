import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leadPayload, sendLead, type LeadContext } from "@/server/meta";
import { submitInterest, type NewRequest } from "@/server/interest";
import { ctx, input, resetDb } from "./helpers";

const browser: LeadContext = {
  ip: "198.51.100.7",
  userAgent: "Mozilla/5.0 (iPhone)",
  fbp: "fb.1.1700000000000.123456789",
  fbc: null,
  sourceUrl: "https://jvc.example/?utm_source=meta&utm_campaign=jvc-launch",
};

describe("request_saved fires once per new request", () => {
  beforeEach(resetDb);

  it("not for a number already on the list, a retry, or a correction after Back", async () => {
    const seen: NewRequest[] = [];
    const c = () => ({ ...ctx(), onNewRequest: (r: NewRequest) => seen.push(r) });

    const first = input({ pick: "tue", phone: "050 555 0101" });
    const r1 = await submitInterest(first, c());
    expect(seen).toEqual([{ requestId: expect.any(String), pick: "tue", source: "ad", campaign: "jvc-launch" }]);

    await submitInterest(first, c()); // same idempotency key: a retry
    await submitInterest(input({ pick: "fri", phone: "050 555 0101" }), c()); // known number
    await submitInterest(input({ fullName: "Layla H", editReceipt: r1.ok ? r1.receipt : null }), c()); // Back, then Submit
    expect(seen).toHaveLength(1);

    await submitInterest(input({ phone: "050 555 0102" }), c());
    expect(seen).toHaveLength(2);
  });
});

describe("browser and server Leads match", () => {
  beforeEach(resetDb);

  it("gives the browser the server's event id, the same whether the number is new or known", async () => {
    const seen: NewRequest[] = [];
    const first = await submitInterest(input({ phone: "050 555 0103" }), { ...ctx(), onNewRequest: (r) => seen.push(r) });
    const again = await submitInterest(input({ pick: "fri", phone: "050 555 0103" }), ctx());
    expect(first.ok && again.ok).toBe(true);
    if (!first.ok || !again.ok) return;
    expect(first.leadId).toBe(leadPayload(seen[0], browser).data[0].event_id);
    // Same id for a known number, so the reply doesn't reveal whether it was already on the list.
    expect(again.leadId).toBe(first.leadId);
    expect(first.leadId).not.toContain(seen[0].requestId);
  });
});

describe("Meta Lead event", () => {
  const r: NewRequest = { requestId: "7d0c4f7e-1111-4222-8333-944455556666", pick: "both", source: "ad", campaign: "jvc-launch" };
  const env = { ...process.env };
  afterEach(() => {
    process.env = { ...env };
    vi.unstubAllGlobals();
  });

  it("carries no name or number, and the same id every time for the same request", () => {
    const a = leadPayload(r, browser, 1_800_000_000_000);
    const b = leadPayload(r, browser, 1_800_000_100_000);
    expect(a.data[0].event_id).toBe(b.data[0].event_id);
    expect(a.data[0]).toMatchObject({
      event_name: "Lead",
      action_source: "website",
      custom_data: { nights: "both", source: "ad", campaign: "jvc-launch" },
      user_data: { client_ip_address: "198.51.100.7", client_user_agent: "Mozilla/5.0 (iPhone)", fbp: browser.fbp },
    });
    expect(a.data[0].user_data).not.toHaveProperty("fbc");
    expect(JSON.stringify(a)).not.toMatch(/"(ph|fn|ln|em)"|Layla|\+971|050/);
  });

  it("sends nothing until the Pixel id and token are set", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
    delete process.env.META_CAPI_TOKEN;
    await sendLead(r, browser);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts to the Conversions API with the token in the body, not the URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    process.env.NEXT_PUBLIC_META_PIXEL_ID = "123456789012345";
    process.env.META_CAPI_TOKEN = "test-token";
    await sendLead(r, browser);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://graph.facebook.com/v24.0/123456789012345/events");
    expect(url).not.toContain("test-token");
    expect(JSON.parse(init.body)).toMatchObject({ access_token: "test-token", data: [{ event_name: "Lead" }] });
  });

  it("never throws when Meta is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.NEXT_PUBLIC_META_PIXEL_ID = "123456789012345";
    process.env.META_CAPI_TOKEN = "test-token";
    await expect(sendLead(r, browser)).resolves.toBeUndefined();
  });
});
