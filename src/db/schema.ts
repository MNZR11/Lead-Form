import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  time,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Every table lives in its own Postgres schema, "jvc", so this app can share a database
 * with another app (for example the main Hawi site) without touching its tables.
 */
export const jvc = pgSchema("jvc");

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const nightId = jvc.enum("night_id", ["tue", "fri"]);
export const nightStatus = jvc.enum("night_status", ["open", "paused"]);
export const requestStatus = jvc.enum("request_status", [
  "new",
  "contacted",
  "played",
  "opted_out",
]);
export const requestSource = jvc.enum("request_source", ["ad", "link", "staff"]);
export const staffRole = jvc.enum("staff_role", ["admin", "staff"]);
export const eventActor = jvc.enum("event_actor", ["player", "staff", "system"]);
export const eventAction = jvc.enum("event_action", [
  "created",
  "nights_added",
  "edited",
  "status_changed",
  "note_added",
  "exported",
  "deleted",
  "night_status_changed",
  "settings_changed",
  "staff_changed",
]);

/** Who can sign in to the admin portal: today a single "Admin" account (see src/server/auth.ts). */
export const staff = jvc.table("staff", {
  id: uuid("id").primaryKey().defaultRandom(),
  authUserId: text("auth_user_id").unique(),
  email: text("email").notNull().unique(),
  displayName: text("display_name").notNull(),
  role: staffRole("role").notNull().default("staff"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/**
 * Signed-in portal sessions. The browser holds an opaque token in an HttpOnly cookie;
 * only its keyed hash is stored. Signing out or deactivating a staff member ends them.
 */
export const staffSessions = jvc.table(
  "staff_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("staff_sessions_staff_idx").on(t.staffId), index("staff_sessions_expires_idx").on(t.expiresAt)],
);

/** The two weekly nights. Kickoff is local Dubai time. */
export const nights = jvc.table("nights", {
  id: nightId("id").primaryKey(),
  label: text("label").notNull(),
  kickoff: time("kickoff").notNull(),
  priceAed: integer("price_aed").notNull(),
  status: nightStatus("status").notNull().default("open"),
  updatedBy: uuid("updated_by").references(() => staff.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
});

/** One row per WhatsApp number: the player's interest in Tuesday, Friday or both. */
export const requests = jvc.table(
  "requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fullName: text("full_name").notNull(),
    phoneE164: text("phone_e164").notNull().unique(),
    wantsTue: boolean("wants_tue").notNull().default(false),
    wantsFri: boolean("wants_fri").notNull().default(false),
    status: requestStatus("status").notNull().default("new"),
    notes: text("notes"),
    source: requestSource("source").notNull(),
    utmSource: text("utm_source"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    noticeVersion: text("notice_version").notNull(),
    createdBy: uuid("created_by").references(() => staff.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("requests_one_night", sql`${t.wantsTue} or ${t.wantsFri}`),
    check("requests_name_length", sql`char_length(${t.fullName}) between 1 and 60`),
    check(
      "requests_notes_length",
      sql`${t.notes} is null or char_length(${t.notes}) <= 1000`,
    ),
    check("requests_phone_format", sql`${t.phoneE164} ~ '^\\+[1-9][0-9]{7,14}$'`),
    index("requests_created_idx").on(t.createdAt),
    index("requests_status_idx").on(t.status),
    index("requests_updated_idx").on(t.updatedAt),
  ],
);

/** History shown in the admin portal. Detail never holds names or numbers. */
export const events = jvc.table(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").references(() => requests.id, { onDelete: "set null" }),
    actor: eventActor("actor").notNull(),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "set null" }),
    action: eventAction("action").notNull(),
    detail: jsonb("detail").notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index("events_request_idx").on(t.requestId, t.createdAt),
    index("events_created_idx").on(t.createdAt),
  ],
);

/** A single row of portal-wide settings. */
export const settings = jvc.table(
  "settings",
  {
    id: integer("id").primaryKey().default(1),
    communityUrl: text("community_url"),
    noticeVersion: text("notice_version").notNull(),
    updatedBy: uuid("updated_by").references(() => staff.id, { onDelete: "set null" }),
    updatedAt: updatedAt(),
  },
  (t) => [check("settings_single_row", sql`${t.id} = 1`)],
);

/**
 * Opaque receipts held in the player's browser session (only the hash is stored).
 * A receipt restores the Join screen after a refresh. It can edit its request only
 * when that same submit created the request, so typing someone else's number never
 * lets you change their details. Rows expire after 24 hours.
 */
export const receipts = jvc.table(
  "receipts",
  {
    tokenHash: text("token_hash").primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    pick: text("pick").notNull(),
    canEdit: boolean("can_edit").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    check("receipts_pick", sql`${t.pick} in ('tue', 'fri', 'both')`),
    index("receipts_created_idx").on(t.createdAt),
  ],
);

/** A retried submit with the same key gets the first answer back. Rows expire after 24 hours. */
export const idempotencyKeys = jvc.table(
  "idempotency_keys",
  {
    key: text("key").primaryKey(),
    response: jsonb("response").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("idempotency_created_idx").on(t.createdAt)],
);

/** Fixed-window rate limit counters. Keys are salted hashes, never raw IPs or numbers. */
export const rateLimits = jvc.table(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    hits: integer("hits").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

export type Night = typeof nights.$inferSelect;
export type Request = typeof requests.$inferSelect;
export type Staff = typeof staff.$inferSelect;
export type StaffRole = (typeof staffRole.enumValues)[number];
export type NightId = (typeof nightId.enumValues)[number];
export type RequestStatus = (typeof requestStatus.enumValues)[number];
export type RequestSource = (typeof requestSource.enumValues)[number];
