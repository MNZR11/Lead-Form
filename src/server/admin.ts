import "server-only";
import { and, asc, desc, eq, ilike, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  events,
  nights,
  requests,
  settings,
  staff,
  type NightId,
  type RequestSource,
  type RequestStatus,
} from "@/db/schema";
import { NOTES_MAX } from "@/lib/constants";
import { cleanName } from "@/lib/name";
import { formatPhone, normalizePhone, whatsappLink } from "@/lib/phone";
import { PICKS, pickFromFlags, safeCommunityUrl, type Pick } from "@/lib/picks";
import type { StaffUser } from "./auth";
import { purgeStale } from "./retention";

export type Filters = {
  night?: NightId;
  status?: RequestStatus;
  source?: RequestSource;
  /** Dubai calendar days, YYYY-MM-DD, both inclusive. */
  from?: string;
  to?: string;
};

export type Fail<E extends string = string> = { ok: false; error: E; id?: string };
const fail = <E extends string>(error: E, extra: { id?: string } = {}): Fail<E> => ({ ok: false, error, ...extra });

export const PAGE_SIZE = 50;
const EXPORT_MAX = 10_000;
/** Recorded on requests staff add by hand: the player never saw the form's contact note. */
const STAFF_NOTICE = "staff-entry";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isAdmin = (u: StaffUser) => u.role === "admin";
const staffEvent = (u: StaffUser) => ({ actor: "staff" as const, staffId: u.id });

/* ---------------------------------------------------------------- reading */

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
const asciiDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0));

/** Name search for text, number search when the term is mostly digits ("050 555", "+97150…"). */
function searchClause(q: string): SQL | undefined {
  const term = q.normalize("NFC").trim().slice(0, 60);
  if (!term) return undefined;
  const digits = asciiDigits(term).replace(/\D/g, "");
  if (digits.length >= 3 && !/\p{L}/u.test(term)) {
    const core = digits.startsWith("00") ? digits.slice(2) : digits.replace(/^0+/, "");
    return sql`${requests.phoneE164} like ${"%" + core + "%"}`;
  }
  return ilike(requests.fullName, `%${escapeLike(term)}%`);
}

function whereOf(f: Filters, q?: string): SQL | undefined {
  const c: SQL[] = [];
  if (f.night === "tue") c.push(eq(requests.wantsTue, true));
  if (f.night === "fri") c.push(eq(requests.wantsFri, true));
  if (f.status) c.push(eq(requests.status, f.status));
  if (f.source) c.push(eq(requests.source, f.source));
  if (f.from) c.push(sql`${requests.createdAt} >= (${f.from}::date)::timestamp at time zone 'Asia/Dubai'`);
  if (f.to) c.push(sql`${requests.createdAt} < ((${f.to}::date + 1)::timestamp at time zone 'Asia/Dubai')`);
  const s = q ? searchClause(q) : undefined;
  if (s) c.push(s);
  return c.length ? and(...c) : undefined;
}

const rowFields = {
  id: requests.id,
  fullName: requests.fullName,
  phone: requests.phoneE164,
  wantsTue: requests.wantsTue,
  wantsFri: requests.wantsFri,
  status: requests.status,
  source: requests.source,
  utmCampaign: requests.utmCampaign,
  utmContent: requests.utmContent,
  createdAt: requests.createdAt,
  updatedAt: requests.updatedAt,
};

type RawRow = {
  id: string;
  fullName: string;
  phone: string;
  wantsTue: boolean;
  wantsFri: boolean;
  status: RequestStatus;
  source: RequestSource;
  utmCampaign: string | null;
  utmContent: string | null;
  createdAt: Date;
  updatedAt: Date;
};

const flags = (pick: Pick) => {
  const ns: readonly NightId[] = PICKS[pick];
  return { wantsTue: ns.includes("tue"), wantsFri: ns.includes("fri") };
};

function toRow(r: RawRow) {
  return {
    id: r.id,
    fullName: r.fullName,
    phone: r.phone,
    phoneDisplay: formatPhone(r.phone),
    nights: pickFromFlags(r.wantsTue, r.wantsFri),
    status: r.status,
    source: r.source,
    utmCampaign: r.utmCampaign,
    utmContent: r.utmContent,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
export type RequestRow = ReturnType<typeof toRow>;

/** Requests newest first, one page at a time, with the counts shown above the list. */
export async function listRequests(f: Filters, opts: { q?: string; page?: number } = {}) {
  const db = getDb();
  // Old requests leave before the list is counted, even in weeks with no new sign-ups.
  await purgeStale(db);
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const where = whereOf(f, opts.q);
  const [rows, [{ total }], [counts]] = await Promise.all([
    db
      .select(rowFields)
      .from(requests)
      .where(where)
      .orderBy(desc(requests.createdAt), desc(requests.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ total: sql<number>`count(*)::int` }).from(requests).where(where),
    db
      .select({
        tue: sql<number>`count(*) filter (where ${requests.wantsTue} and ${requests.status} <> 'opted_out')::int`,
        fri: sql<number>`count(*) filter (where ${requests.wantsFri} and ${requests.status} <> 'opted_out')::int`,
        fresh: sql<number>`count(*) filter (where ${requests.status} = 'new')::int`,
        all: sql<number>`count(*)::int`,
      })
      .from(requests),
  ]);
  return { rows: rows.map(toRow), total, page, pageSize: PAGE_SIZE, counts };
}

/** One request with every field and its history, newest first. */
export async function getRequest(id: string) {
  if (!UUID.test(id)) return null;
  const db = getDb();
  const [r] = await db
    .select({
      ...rowFields,
      notes: requests.notes,
      utmSource: requests.utmSource,
      noticeVersion: requests.noticeVersion,
      createdByName: staff.displayName,
    })
    .from(requests)
    .leftJoin(staff, eq(staff.id, requests.createdBy))
    .where(eq(requests.id, id));
  if (!r) return null;
  const history = await db
    .select({
      id: events.id,
      action: events.action,
      actor: events.actor,
      staffName: staff.displayName,
      detail: events.detail,
      at: events.createdAt,
    })
    .from(events)
    .leftJoin(staff, eq(staff.id, events.staffId))
    .where(eq(events.requestId, id))
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(200);
  return {
    ...toRow(r),
    notes: r.notes ?? "",
    utmSource: r.utmSource,
    noticeVersion: r.noticeVersion,
    createdByName: r.createdByName,
    whatsappUrl: whatsappLink(r.phone),
    history: history.map((h) => ({ ...h, at: h.at.toISOString() })),
  };
}
export type RequestDetail = NonNullable<Awaited<ReturnType<typeof getRequest>>>;

/* ---------------------------------------------------------------- writing */

/** Staff notes: keep line breaks, drop other control characters, trim, at most 1,000 characters. */
function cleanNotes(v: unknown): string | null | undefined {
  if (v == null) return null;
  const s = String(v).normalize("NFC").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").replace(/\r\n?/g, "\n").trim();
  if (s.length > NOTES_MAX) return undefined;
  return s || null;
}

export type AddInput = {
  fullName: string;
  countryCode: string;
  phone: string;
  nights: Pick;
  status?: RequestStatus;
  notes?: string | null;
};

type AddError = "invalid_name" | "invalid_phone" | "invalid_notes" | "exists";

/** Record a player who signed up by phone or in person. */
export async function addRequest(user: StaffUser, input: AddInput): Promise<{ ok: true; id: string } | Fail<AddError>> {
  const name = cleanName(input.fullName);
  if (!name) return fail("invalid_name");
  const phone = normalizePhone(input.countryCode, input.phone);
  if (!phone) return fail("invalid_phone");
  const notes = cleanNotes(input.notes);
  if (notes === undefined) return fail("invalid_notes");
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .insert(requests)
      .values({
        fullName: name,
        phoneE164: phone,
        ...flags(input.nights),
        status: input.status ?? "new",
        notes,
        source: "staff",
        noticeVersion: STAFF_NOTICE,
        createdBy: user.id,
      })
      .onConflictDoNothing({ target: requests.phoneE164 })
      .returning({ id: requests.id });
    if (!row) {
      const [existing] = await tx.select({ id: requests.id }).from(requests).where(eq(requests.phoneE164, phone));
      return fail("exists", { id: existing?.id });
    }
    await tx.insert(events).values({
      requestId: row.id,
      ...staffEvent(user),
      action: "created",
      detail: { source: "staff", nights: input.nights, status: input.status ?? "new" },
    });
    return { ok: true as const, id: row.id };
  });
}

export type UpdateInput = {
  status?: RequestStatus;
  notes?: string | null;
  fullName?: string;
  countryCode?: string;
  phone?: string;
  nights?: Pick;
};

type UpdateError = "not_found" | "invalid_name" | "invalid_phone" | "invalid_notes" | "exists" | "nothing_to_change";

/** Change status, notes, name, number or nights. Each kind of change gets its own History entry. */
export async function updateRequest(
  user: StaffUser,
  id: string,
  input: UpdateInput,
): Promise<{ ok: true } | Fail<UpdateError>> {
  if (!UUID.test(id)) return fail("not_found");
  const db = getDb();
  try {
    return await db.transaction(async (tx) => {
      const [cur] = await tx.select().from(requests).where(eq(requests.id, id)).for("update");
      if (!cur) return fail("not_found");

      const set: Partial<typeof requests.$inferInsert> = {};
      const log: (typeof events.$inferInsert)[] = [];
      const edited: string[] = [];

      if (input.status && input.status !== cur.status) {
        set.status = input.status;
        log.push({ requestId: id, ...staffEvent(user), action: "status_changed", detail: { from: cur.status, to: input.status } });
      }
      if (input.notes !== undefined) {
        const notes = cleanNotes(input.notes);
        if (notes === undefined) return fail("invalid_notes");
        if (notes !== cur.notes) {
          set.notes = notes;
          log.push({ requestId: id, ...staffEvent(user), action: "note_added", detail: { chars: notes?.length ?? 0 } });
        }
      }
      if (input.fullName !== undefined) {
        const name = cleanName(input.fullName);
        if (!name) return fail("invalid_name");
        if (name !== cur.fullName) {
          set.fullName = name;
          edited.push("name");
        }
      }
      if (input.phone !== undefined) {
        const phone = normalizePhone(input.countryCode ?? "971", input.phone);
        if (!phone) return fail("invalid_phone");
        if (phone !== cur.phoneE164) {
          const [other] = await tx.select({ id: requests.id }).from(requests).where(eq(requests.phoneE164, phone));
          if (other) return fail("exists", { id: other.id });
          set.phoneE164 = phone;
          edited.push("number");
        }
      }
      if (input.nights) {
        const f = flags(input.nights);
        if (f.wantsTue !== cur.wantsTue || f.wantsFri !== cur.wantsFri) {
          Object.assign(set, f);
          edited.push("nights");
        }
      }
      if (edited.length) {
        log.push({
          requestId: id,
          ...staffEvent(user),
          action: "edited",
          detail: { fields: edited, ...(edited.includes("nights") ? { nights: input.nights } : {}) },
        });
      }
      if (!log.length) return fail("nothing_to_change");

      await tx.update(requests).set({ ...set, updatedAt: sql`now()` }).where(eq(requests.id, id));
      await tx.insert(events).values(log);
      return { ok: true as const };
    });
  } catch (err) {
    // Two staff saving the same new number at once: the unique index catches the second.
    if ((err as { code?: string })?.code === "23505") return fail("exists");
    throw err;
  }
}

/** Admin only. Removes the request; History keeps a deletion entry with no name or number. */
export async function deleteRequest(user: StaffUser, id: string): Promise<{ ok: true } | Fail<"admin_only" | "not_found">> {
  if (!isAdmin(user)) return fail("admin_only");
  if (!UUID.test(id)) return fail("not_found");
  return getDb().transaction(async (tx) => {
    const [gone] = await tx.delete(requests).where(eq(requests.id, id)).returning({ id: requests.id });
    if (!gone) return fail("not_found");
    await tx.insert(events).values({ requestId: null, ...staffEvent(user), action: "deleted", detail: { request_id: id } });
    return { ok: true as const };
  });
}

/** Every request matching the filters, for the CSV. The export itself goes in History. */
export async function exportRequests(user: StaffUser, f: Filters) {
  const db = getDb();
  const rows = await db
    .select({ ...rowFields, notes: requests.notes, utmSource: requests.utmSource, noticeVersion: requests.noticeVersion })
    .from(requests)
    .where(whereOf(f))
    .orderBy(desc(requests.createdAt), desc(requests.id))
    .limit(EXPORT_MAX);
  await db.insert(events).values({
    requestId: null,
    ...staffEvent(user),
    action: "exported",
    detail: { count: rows.length, filters: f },
  });
  return rows;
}

/* ---------------------------------------------------------------- nights */

export async function listNightsAdmin() {
  const rows = await getDb()
    .select({
      id: nights.id,
      label: nights.label,
      kickoff: nights.kickoff,
      priceAed: nights.priceAed,
      status: nights.status,
      updatedAt: nights.updatedAt,
      updatedByName: staff.displayName,
    })
    .from(nights)
    .leftJoin(staff, eq(staff.id, nights.updatedBy))
    .orderBy(asc(nights.id));
  return rows.map((n) => ({ ...n, kickoff: n.kickoff.slice(0, 5), updatedAt: n.updatedAt.toISOString() }));
}

/** Open or pause a night. The next visitor to the form sees the change. */
export async function setNightStatus(
  user: StaffUser,
  id: string,
  status: "open" | "paused",
): Promise<{ ok: true } | Fail<"not_found">> {
  if (id !== "tue" && id !== "fri") return fail("not_found");
  return getDb().transaction(async (tx) => {
    const [cur] = await tx.select({ status: nights.status }).from(nights).where(eq(nights.id, id)).for("update");
    if (!cur) return fail("not_found");
    if (cur.status === status) return { ok: true as const };
    await tx.update(nights).set({ status, updatedBy: user.id, updatedAt: sql`now()` }).where(eq(nights.id, id));
    await tx.insert(events).values({
      requestId: null,
      ...staffEvent(user),
      action: "night_status_changed",
      detail: { night: id, from: cur.status, to: status },
    });
    return { ok: true as const };
  });
}

/* ---------------------------------------------------------------- settings */

export async function getSettings() {
  const [s] = await getDb()
    .select({
      communityUrl: settings.communityUrl,
      noticeVersion: settings.noticeVersion,
      updatedAt: settings.updatedAt,
      updatedByName: staff.displayName,
    })
    .from(settings)
    .leftJoin(staff, eq(staff.id, settings.updatedBy))
    .where(eq(settings.id, 1));
  return s ? { ...s, updatedAt: s.updatedAt.toISOString() } : null;
}

/** Admin only. The community link must be an https invite on chat.whatsapp.com. */
export async function updateSettings(
  user: StaffUser,
  input: { communityUrl: string },
): Promise<{ ok: true } | Fail<"admin_only" | "invalid_link">> {
  if (!isAdmin(user)) return fail("admin_only");
  const url = safeCommunityUrl(input.communityUrl.trim());
  if (!url) return fail("invalid_link");
  await getDb().transaction(async (tx) => {
    await tx.update(settings).set({ communityUrl: url, updatedBy: user.id, updatedAt: sql`now()` }).where(eq(settings.id, 1));
    await tx.insert(events).values({ requestId: null, ...staffEvent(user), action: "settings_changed", detail: { field: "community_url" } });
  });
  return { ok: true };
}
