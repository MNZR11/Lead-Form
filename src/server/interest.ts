import { and, asc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import {
  events,
  idempotencyKeys,
  nights,
  receipts,
  requests,
  settings,
  type NightId,
} from "@/db/schema";
import { NOTICE_VERSION, RATE_LIMIT_PER_MINUTE } from "@/lib/constants";
import { hmac, newToken } from "@/lib/hash";
import { cleanName, greetName } from "@/lib/name";
import { normalizePhone } from "@/lib/phone";
import { PICKS, safeCommunityUrl, type Pick } from "@/lib/picks";
import { hit, sweep } from "./rate-limit";
import { leadEventId } from "./meta";

export type InterestInput = {
  pick: Pick;
  fullName: string;
  countryCode: string;
  phone: string;
  source: "ad" | "link";
  utm: { source?: string; campaign?: string; content?: string };
  idempotencyKey: string;
  /** The receipt from an earlier submit in this browser session, when the player came Back from Join. */
  editReceipt?: string | null;
};

export type InterestOk = {
  ok: true;
  receipt: string;
  firstName: string | null;
  pick: Pick;
  communityUrl: string | null;
  /** For the browser's Pixel Lead, so Meta matches it with the server's and counts one. */
  leadId: string;
};

export type InterestError =
  | { ok: false; error: "invalid_name" }
  | { ok: false; error: "invalid_phone"; uae: boolean }
  | { ok: false; error: "night_paused"; open: NightId[] }
  | { ok: false; error: "rate_limited" };

export type InterestResult = InterestOk | InterestError;

const fresh = (col: typeof receipts.createdAt | typeof idempotencyKeys.createdAt) =>
  gt(col, sql`now() - interval '24 hours'`);

export async function listNights() {
  return getDb()
    .select({
      id: nights.id,
      label: nights.label,
      kickoff: nights.kickoff,
      priceAed: nights.priceAed,
      status: nights.status,
    })
    .from(nights)
    .orderBy(asc(nights.id));
}

/**
 * Save a player's interest. One request per WhatsApp number: a number already on the
 * list gets the new nights added and keeps its stored name. The reply only ever echoes
 * what this player typed, so it never reveals anything about an existing request.
 */
export type NewRequest = { requestId: string; pick: Pick; source: "ad" | "link"; campaign: string | null };

export async function submitInterest(
  input: InterestInput,
  ctx: {
    clientKey: string;
    /** Runs once, after the save commits, only when this submit created a brand-new request. */
    onNewRequest?: (r: NewRequest) => void;
  },
): Promise<InterestResult> {
  const db = getDb();

  // A retry of the same submit (double tap, lost response) gets the first answer back.
  const idemKey = hmac("idem", input.idempotencyKey);
  const [prior] = await db
    .select({ response: idempotencyKeys.response })
    .from(idempotencyKeys)
    .where(and(eq(idempotencyKeys.key, idemKey), fresh(idempotencyKeys.createdAt)));
  if (prior) return prior.response as InterestOk;

  await sweep(db);
  if ((await hit(db, "ip", ctx.clientKey)) > RATE_LIMIT_PER_MINUTE) {
    return { ok: false, error: "rate_limited" };
  }

  const name = cleanName(input.fullName);
  if (!name) return { ok: false, error: "invalid_name" };
  const phone = normalizePhone(input.countryCode, input.phone);
  if (!phone) return { ok: false, error: "invalid_phone", uae: input.countryCode === "971" };
  if ((await hit(db, "phone", phone)) > RATE_LIMIT_PER_MINUTE) {
    return { ok: false, error: "rate_limited" };
  }

  const wanted = [...PICKS[input.pick]];
  const tue = wanted.includes("tue");
  const fri = wanted.includes("fri");

  let created: string | null = null;
  const result = await db.transaction(async (tx): Promise<InterestResult> => {
    // Share-lock the nights so a pause can't slip in between this check and the save.
    const rows = await tx
      .select({ id: nights.id, status: nights.status })
      .from(nights)
      .where(inArray(nights.id, wanted))
      .for("share");
    if (wanted.some((n) => rows.find((r) => r.id === n)?.status !== "open")) {
      const open = await tx.select({ id: nights.id }).from(nights).where(eq(nights.status, "open"));
      return { ok: false, error: "night_paused", open: open.map((r) => r.id) };
    }

    let requestId: string;
    let canEdit: boolean;

    const [editable] = input.editReceipt
      ? await tx
          .select({ tokenHash: receipts.tokenHash, requestId: receipts.requestId })
          .from(receipts)
          .where(
            and(
              eq(receipts.tokenHash, hmac("receipt", input.editReceipt)),
              eq(receipts.canEdit, true),
              fresh(receipts.createdAt),
            ),
          )
          .for("update")
      : [];

    if (editable) {
      // Back from Join, then Submit again: change the request this session created.
      const [other] = await tx
        .select({ id: requests.id, wantsTue: requests.wantsTue, wantsFri: requests.wantsFri })
        .from(requests)
        .where(and(eq(requests.phoneE164, phone), ne(requests.id, editable.requestId)))
        .for("update");
      if (other) {
        // The corrected number is already on the list: add the nights there and drop the old request.
        await tx
          .update(requests)
          .set({ wantsTue: other.wantsTue || tue, wantsFri: other.wantsFri || fri, updatedAt: sql`now()` })
          .where(eq(requests.id, other.id));
        await tx.insert(events).values([
          { requestId: other.id, actor: "player", action: "nights_added", detail: { nights: wanted } },
          { requestId: null, actor: "player", action: "deleted", detail: { reason: "merged_on_edit" } },
        ]);
        await tx.delete(requests).where(eq(requests.id, editable.requestId));
        requestId = other.id;
        canEdit = false;
      } else {
        await tx
          .update(requests)
          .set({ fullName: name, phoneE164: phone, wantsTue: tue, wantsFri: fri, updatedAt: sql`now()` })
          .where(eq(requests.id, editable.requestId));
        await tx.insert(events).values({
          requestId: editable.requestId,
          actor: "player",
          action: "edited",
          detail: { nights: wanted },
        });
        await tx.delete(receipts).where(eq(receipts.tokenHash, editable.tokenHash));
        requestId = editable.requestId;
        canEdit = true;
      }
    } else {
      const [row] = await tx
        .insert(requests)
        .values({
          fullName: name,
          phoneE164: phone,
          wantsTue: tue,
          wantsFri: fri,
          source: input.source,
          utmSource: input.utm.source || null,
          utmCampaign: input.utm.campaign || null,
          utmContent: input.utm.content || null,
          noticeVersion: NOTICE_VERSION,
        })
        .onConflictDoUpdate({
          target: requests.phoneE164,
          set: {
            wantsTue: sql`${requests.wantsTue} or excluded.wants_tue`,
            wantsFri: sql`${requests.wantsFri} or excluded.wants_fri`,
            updatedAt: sql`now()`,
          },
        })
        .returning({ id: requests.id, isNew: sql<boolean>`(xmax = 0)` });
      requestId = row.id;
      canEdit = row.isNew;
      if (row.isNew) created = row.id;
      await tx.insert(events).values({
        requestId,
        actor: "player",
        action: row.isNew ? "created" : "nights_added",
        detail: { nights: wanted, source: input.source },
      });
    }

    const receipt = newToken();
    await tx.insert(receipts).values({ tokenHash: hmac("receipt", receipt), requestId, pick: input.pick, canEdit });
    const [cfg] = await tx
      .select({ communityUrl: settings.communityUrl })
      .from(settings)
      .where(eq(settings.id, 1));
    return {
      ok: true,
      receipt,
      firstName: greetName(name),
      pick: input.pick,
      communityUrl: safeCommunityUrl(cfg?.communityUrl),
      leadId: leadEventId(requestId),
    };
  });

  if (result.ok) {
    await db.insert(idempotencyKeys).values({ key: idemKey, response: result }).onConflictDoNothing();
    if (created) {
      ctx.onNewRequest?.({
        requestId: created,
        pick: input.pick,
        source: input.source,
        campaign: input.utm.campaign || null,
      });
    }
  }
  return result;
}

/** What the Join screen needs after a refresh. Holds no name or number. */
export async function readReceipt(token: string) {
  const db = getDb();
  const [row] = await db
    .select({ pick: receipts.pick, canEdit: receipts.canEdit })
    .from(receipts)
    .where(and(eq(receipts.tokenHash, hmac("receipt", token)), fresh(receipts.createdAt)));
  if (!row) return null;
  const [cfg] = await db.select({ communityUrl: settings.communityUrl }).from(settings).where(eq(settings.id, 1));
  return { pick: row.pick as Pick, canEdit: row.canEdit, communityUrl: safeCommunityUrl(cfg?.communityUrl) };
}
