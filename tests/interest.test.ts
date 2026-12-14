import { asc, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db/client";
import { events, nights, requests } from "@/db/schema";
import { readReceipt, submitInterest, type InterestOk } from "@/server/interest";
import { ctx, input, resetDb } from "./helpers";

const rows = () =>
  getDb()
    .select({
      name: requests.fullName,
      phone: requests.phoneE164,
      tue: requests.wantsTue,
      fri: requests.wantsFri,
      source: requests.source,
    })
    .from(requests)
    .orderBy(asc(requests.createdAt));

const ok = async (...args: Parameters<typeof submitInterest>) => {
  const r = await submitInterest(...args);
  expect(r.ok).toBe(true);
  return r as InterestOk;
};

beforeEach(resetDb);
afterAll(closeDb);

describe("submitInterest", () => {
  it("saves a new request and returns a receipt, the first name and the community link", async () => {
    const r = await ok(input({ pick: "both", fullName: "Dr. Sara Al Mansoori" }), ctx());
    expect(r.firstName).toBe("Sara");
    expect(r.pick).toBe("both");
    expect(r.communityUrl).toMatch(/^https:\/\/chat\.whatsapp\.com\//);
    expect(await rows()).toEqual([
      { name: "Dr. Sara Al Mansoori", phone: "+971501234567".replace("1234567", "5550123"), tue: true, fri: true, source: "ad" },
    ]);
    const log = await getDb().select({ action: events.action }).from(events);
    expect(log.map((e) => e.action)).toEqual(["created"]);
  });

  it("adds nights to an existing number, keeps the stored name and reveals nothing", async () => {
    await ok(input({ pick: "tue", fullName: "Layla Haddad" }), ctx());
    const r = await ok(input({ pick: "fri", fullName: "Someone Else", phone: "+971 50 555 0123" }), ctx());
    expect(r.firstName).toBe("Someone"); // echoes only what this person typed
    expect(await rows()).toEqual([
      { name: "Layla Haddad", phone: "+971505550123", tue: true, fri: true, source: "ad" },
    ]);
  });

  it("returns the first answer to a retried submit and saves once", async () => {
    const i = input();
    const a = await ok(i, ctx());
    const b = await ok(i, ctx());
    expect(b.receipt).toBe(a.receipt);
    expect(await rows()).toHaveLength(1);
  });

  it("rejects a bad name or number", async () => {
    expect(await submitInterest(input({ fullName: "   " }), ctx())).toEqual({ ok: false, error: "invalid_name" });
    expect(await submitInterest(input({ phone: "04 123 4567" }), ctx())).toEqual({
      ok: false,
      error: "invalid_phone",
      uae: true,
    });
    expect(await rows()).toHaveLength(0);
  });

  it("refuses a paused night and lists what is still open", async () => {
    await getDb().update(nights).set({ status: "paused" }).where(eq(nights.id, "tue"));
    expect(await submitInterest(input({ pick: "both" }), ctx())).toEqual({
      ok: false,
      error: "night_paused",
      open: ["fri"],
    });
    expect(await rows()).toHaveLength(0);
  });

  it("limits each connection to 6 submits a minute", async () => {
    const c = { clientKey: "203.0.113.7" };
    for (let i = 0; i < 6; i++) {
      await ok(input({ phone: `050 555 01${String(i).padStart(2, "0")}` }), c);
    }
    expect(await submitInterest(input({ phone: "050 555 0199" }), c)).toEqual({ ok: false, error: "rate_limited" });
  });

  it("limits each number to 6 submits a minute across connections", async () => {
    for (let i = 0; i < 6; i++) await ok(input(), ctx());
    expect(await submitInterest(input(), ctx())).toEqual({ ok: false, error: "rate_limited" });
  });
});

describe("editing after Back from Join", () => {
  it("updates the same request instead of adding a second one", async () => {
    const first = await ok(input({ pick: "tue", fullName: "Layla Haddad", phone: "050 555 0123" }), ctx());
    const edited = await ok(
      input({ pick: "fri", fullName: "Layla Haddad-Khoury", phone: "050 555 0199", editReceipt: first.receipt }),
      ctx(),
    );
    expect(edited.firstName).toBe("Layla");
    expect(await rows()).toEqual([
      { name: "Layla Haddad-Khoury", phone: "+971505550199", tue: false, fri: true, source: "ad" },
    ]);
    // the edit can be repeated with the new receipt, not the spent one
    expect(await readReceipt(first.receipt)).toBeNull();
    expect((await readReceipt(edited.receipt))?.canEdit).toBe(true);
  });

  it("never lets someone who typed another player's number change that player's details", async () => {
    await ok(input({ fullName: "Layla Haddad", phone: "050 555 0123", pick: "tue" }), ctx());
    const intruder = await ok(input({ fullName: "Intruder", phone: "050 555 0123", pick: "tue" }), ctx());
    expect((await readReceipt(intruder.receipt))?.canEdit).toBe(false);

    await ok(input({ fullName: "Intruder", phone: "050 555 0777", pick: "fri", editReceipt: intruder.receipt }), ctx());
    expect(await rows()).toEqual([
      { name: "Layla Haddad", phone: "+971505550123", tue: true, fri: false, source: "ad" },
      { name: "Intruder", phone: "+971505550777", tue: false, fri: true, source: "ad" },
    ]);
  });

  it("folds into the existing request when the corrected number is already on the list", async () => {
    await ok(input({ fullName: "Omar Siddiqui", phone: "050 555 0200", pick: "fri" }), ctx());
    const mine = await ok(input({ fullName: "Omar S", phone: "050 555 0201", pick: "tue" }), ctx());
    await ok(input({ fullName: "Omar S", phone: "050 555 0200", pick: "tue", editReceipt: mine.receipt }), ctx());
    expect(await rows()).toEqual([
      { name: "Omar Siddiqui", phone: "+971505550200", tue: true, fri: true, source: "ad" },
    ]);
  });
});
