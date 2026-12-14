import { eq, isNull, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { events, requests, staff } from "@/db/schema";
import { csvCell, toCsv } from "@/lib/csv";
import {
  addRequest,
  deleteRequest,
  exportRequests,
  getRequest,
  listRequests,
  setNightStatus,
  updateRequest,
  updateSettings,
} from "@/server/admin";
import {
  adminAccountId,
  adminSignInReady,
  createSession,
  endSession,
  passwordMatches,
  staffFromToken,
  type StaffUser,
} from "@/server/auth";
import { submitInterest } from "@/server/interest";
import { ctx, input, resetDb } from "./helpers";

async function makeStaff(role: "admin" | "staff", name = role === "admin" ? "Test Admin" : "Test Staff"): Promise<StaffUser> {
  const [s] = await getDb()
    .insert(staff)
    .values({ email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`, displayName: name, role })
    .returning();
  return { id: s.id, name: s.displayName, email: s.email, role: s.role };
}

const add = (user: StaffUser, over: Partial<Parameters<typeof addRequest>[1]> = {}) =>
  addRequest(user, { fullName: "Omar Siddiqui", countryCode: "971", phone: "055 000 0102", nights: "tue", ...over });

let admin: StaffUser;
let member: StaffUser;

beforeEach(async () => {
  await resetDb();
  admin = await makeStaff("admin");
  member = await makeStaff("staff");
});

describe("requests list", () => {
  it("counts per night, filters and pages", async () => {
    await submitInterest(input({ pick: "both", phone: "050 555 0101" }), ctx());
    await submitInterest(input({ pick: "fri", phone: "050 555 0102", source: "link", utm: {} }), ctx());
    await add(member, { phone: "050 555 0103", status: "opted_out", nights: "tue" });

    const all = await listRequests({});
    expect(all.total).toBe(3);
    // Opted-out players don't count towards a night.
    expect(all.counts).toEqual({ tue: 1, fri: 2, fresh: 2, all: 3 });
    expect(all.rows[0].phoneDisplay).toBe("+971 50 555 0103");

    expect((await listRequests({ night: "tue" })).total).toBe(2);
    expect((await listRequests({ source: "link" })).total).toBe(1);
    expect((await listRequests({ status: "opted_out" })).total).toBe(1);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
    expect((await listRequests({ from: today, to: today })).total).toBe(3);
    expect((await listRequests({ to: "2020-01-01" })).total).toBe(0);
    expect((await listRequests({}, { page: 2 })).rows).toHaveLength(0);
  });

  it("searches by part of a name, or by a number typed the local way", async () => {
    await submitInterest(input({ fullName: "Aleksandra Wiśniewska-Kowalczyk", phone: "050 555 0101" }), ctx());
    await submitInterest(input({ fullName: "يوسف الحمادي", phone: "050 555 0199" }), ctx());
    expect((await listRequests({}, { q: "wiśniewska" })).rows.map((r) => r.fullName)).toEqual(["Aleksandra Wiśniewska-Kowalczyk"]);
    expect((await listRequests({}, { q: "الحمادي" })).total).toBe(1);
    expect((await listRequests({}, { q: "050 555 0199" })).rows[0].fullName).toBe("يوسف الحمادي");
    expect((await listRequests({}, { q: "%" })).total).toBe(0);
  });
});

describe("adding and changing requests", () => {
  it("adds by hand with source staff, and refuses a number already on the list", async () => {
    const r = await add(member, { notes: "Signed up at the pitch." });
    expect(r.ok).toBe(true);
    const id = (r as { id: string }).id;
    const d = await getRequest(id);
    expect(d).toMatchObject({ source: "staff", createdByName: "Test Staff", noticeVersion: "staff-entry", notes: "Signed up at the pitch." });
    expect(d?.history.map((h) => h.action)).toEqual(["created"]);

    expect(await add(member, { phone: "+971550000102" })).toEqual({ ok: false, error: "exists", id });
    expect(await add(member, { phone: "12" })).toMatchObject({ error: "invalid_phone" });
  });

  it("records each kind of change in History, without names, numbers or note text", async () => {
    const { id } = (await add(member)) as { id: string };
    expect(await updateRequest(member, id, { status: "contacted" })).toEqual({ ok: true });
    expect(await updateRequest(member, id, { notes: "Prefers Fridays, call after 6" })).toEqual({ ok: true });
    expect(await updateRequest(member, id, { fullName: "Omar S.", phone: "+971550000999", nights: "both" })).toEqual({ ok: true });
    expect(await updateRequest(member, id, { status: "contacted" })).toMatchObject({ error: "nothing_to_change" });
    expect(await updateRequest(member, id, { notes: "x".repeat(1001) })).toMatchObject({ error: "invalid_notes" });

    const d = await getRequest(id);
    expect(d).toMatchObject({ fullName: "Omar S.", phone: "+971550000999", nights: "both", status: "contacted" });
    expect(d?.history.map((h) => h.action)).toEqual(["edited", "note_added", "status_changed", "created"]);
    const blob = JSON.stringify(d?.history.map((h) => h.detail));
    expect(blob).not.toMatch(/Omar|550000|Fridays/);
  });

  it("won't move a request onto another player's number", async () => {
    const { id } = (await add(member)) as { id: string };
    const other = (await add(member, { fullName: "Tom Becker", phone: "055 000 0108" })) as { id: string };
    expect(await updateRequest(member, id, { phone: "055 000 0108" })).toEqual({ ok: false, error: "exists", id: other.id });
  });
});

describe("Admin-only actions", () => {
  it("only an Admin deletes; History keeps an entry with no name or number", async () => {
    const { id } = (await add(member)) as { id: string };
    expect(await deleteRequest(member, id)).toEqual({ ok: false, error: "admin_only" });
    expect(await deleteRequest(admin, id)).toEqual({ ok: true });
    expect(await getRequest(id)).toBeNull();
    const [gone] = await getDb().select().from(events).where(eq(events.action, "deleted"));
    expect(gone).toMatchObject({ requestId: null, staffId: admin.id, detail: { request_id: id } });
    expect(await getDb().select().from(requests)).toHaveLength(0);
  });

  it("logs every export with who and how many", async () => {
    await add(member);
    const rows = await exportRequests(member, { night: "tue" });
    expect(rows).toHaveLength(1);
    const [log] = await getDb().select().from(events).where(eq(events.action, "exported"));
    expect(log).toMatchObject({ staffId: member.id, requestId: null, detail: { count: 1, filters: { night: "tue" } } });
  });

  it("a paused night closes it on the form", async () => {
    expect(await setNightStatus(member, "fri", "paused")).toEqual({ ok: true });
    expect(await submitInterest(input({ pick: "fri" }), ctx())).toMatchObject({ ok: false, error: "night_paused", open: ["tue"] });
    expect(await getDb().select().from(events).where(isNull(events.requestId))).toHaveLength(1);
  });

  it("only takes WhatsApp community links, and only from an Admin", async () => {
    const link = "https://chat.whatsapp.com/AbCdEf123";
    expect(await updateSettings(member, { communityUrl: link })).toEqual({ ok: false, error: "admin_only" });
    expect(await updateSettings(admin, { communityUrl: "http://chat.whatsapp.com/x" })).toMatchObject({ error: "invalid_link" });
    expect(await updateSettings(admin, { communityUrl: "https://evil.example/chat.whatsapp.com" })).toMatchObject({ error: "invalid_link" });
    expect(await updateSettings(admin, { communityUrl: link })).toEqual({ ok: true });
    const r = await submitInterest(input(), ctx());
    expect(r.ok && r.communityUrl).toBe(link);
  });
});

describe("Admin sign-in and sessions", () => {
  const saved = process.env.ADMIN_PASSWORD;
  afterEach(() => {
    process.env.ADMIN_PASSWORD = saved;
  });

  it("stays off until ADMIN_PASSWORD is at least 12 characters, then takes only that password", () => {
    delete process.env.ADMIN_PASSWORD;
    expect(adminSignInReady()).toBe(false);
    expect(passwordMatches("")).toBe(false);
    process.env.ADMIN_PASSWORD = "short-pass";
    expect(adminSignInReady()).toBe(false);
    expect(passwordMatches("short-pass")).toBe(false);
    process.env.ADMIN_PASSWORD = "a-long-test-password-1";
    expect(adminSignInReady()).toBe(true);
    expect(passwordMatches("a-long-test-password-1")).toBe(true);
    expect(passwordMatches("a-long-test-password-2")).toBe(false);
    expect(passwordMatches("A-LONG-TEST-PASSWORD-1")).toBe(false);
  });

  it("keeps one Admin account across sign-ins, named Admin", async () => {
    const a = await adminAccountId();
    expect(await adminAccountId()).toBe(a);
    const [row] = await getDb().select().from(staff).where(eq(staff.id, a));
    expect(row).toMatchObject({ displayName: "Admin", role: "admin", active: true });
    const { token } = await createSession(a);
    expect(await staffFromToken(token)).toMatchObject({ id: a, name: "Admin", role: "admin" });
  });

  it("reads the role fresh, refuses switched-off accounts, and signs out", async () => {
    const { token } = await createSession(member.id);
    expect(await staffFromToken(token)).toMatchObject({ id: member.id, role: "staff" });
    expect(await staffFromToken("not-a-real-token-xxxxxxxx")).toBeNull();
    expect(await staffFromToken(undefined)).toBeNull();

    // A role change shows up on the next request, without signing in again.
    await getDb().update(staff).set({ role: "admin" }).where(eq(staff.id, member.id));
    expect((await staffFromToken(token))?.role).toBe("admin");

    await getDb().update(staff).set({ active: false }).where(eq(staff.id, member.id));
    expect(await staffFromToken(token)).toBeNull();

    const s2 = await createSession(admin.id);
    await endSession(s2.token);
    expect(await staffFromToken(s2.token)).toBeNull();
  });
});

describe("keeping data", () => {
  it("deletes never-played requests 12 months after they last changed, and keeps Played ones", async () => {
    const db = getDb();
    const base = { wantsTue: true, source: "ad" as const, noticeVersion: "test" };
    const rows = await db
      .insert(requests)
      .values([
        { ...base, fullName: "Old New", phoneE164: "+971550000201", status: "new" },
        { ...base, fullName: "Old Contacted", phoneE164: "+971550000202", status: "contacted" },
        { ...base, fullName: "Old Opted Out", phoneE164: "+971550000203", status: "opted_out" },
        { ...base, fullName: "Old Played", phoneE164: "+971550000204", status: "played" },
        { ...base, fullName: "Eleven Months", phoneE164: "+971550000205", status: "new" },
      ])
      .returning({ id: requests.id, name: requests.fullName });
    await db.insert(events).values({ requestId: rows[0].id, actor: "player", action: "created", detail: {} });
    await db.execute(sql`update ${requests} set updated_at = now() - interval '13 months' where full_name like 'Old %'`);
    await db.execute(sql`update ${requests} set updated_at = now() - interval '11 months' where full_name = 'Eleven Months'`);

    const before = (await listRequests({})).counts.all;
    expect(before).toBe(2); // listing runs the clean-up first
    const left = (await db.select({ name: requests.fullName }).from(requests)).map((r) => r.name).sort();
    expect(left).toEqual(["Eleven Months", "Old Played"]);

    const log = await db.select().from(events).where(isNull(events.requestId));
    expect(log.map((e) => e.detail)).toContainEqual({ reason: "retention", count: 3 });
    expect(JSON.stringify(log)).not.toMatch(/Old|\+971/);
  });
});

describe("CSV export", () => {
  it("defuses spreadsheet formulas and quotes what needs quoting", () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(csvCell("-1+2")).toBe("'-1+2");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("+971501234567", { safe: true })).toBe("+971501234567");
    expect(csvCell("Smith, Jo")).toBe('"Smith, Jo"');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe("");
    expect(toCsv(["a"], [[{ value: "يوسف" }]])).toBe("﻿a\r\nيوسف\r\n");
  });
});
