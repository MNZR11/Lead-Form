import "server-only";
import { timingSafeEqual } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db/client";
import { staff, staffSessions, type StaffRole } from "@/db/schema";
import { hmac, newToken } from "@/lib/hash";

export const SESSION_COOKIE = "hawi_staff";
const SESSION_HOURS = 12;

/** What the portal knows about whoever is signed in. Role is read fresh on every request. */
export type StaffUser = { id: string; name: string; email: string; role: StaffRole };

/**
 * The portal has one account, "Admin", whose password is the ADMIN_PASSWORD setting.
 * Sign-in stays switched off until it is set to at least 12 characters.
 */
export const ADMIN_PASSWORD_MIN = 12;
const ADMIN_KEY = "admin";
export const ADMIN_NAME = "Admin";

export const adminSignInReady = () => (process.env.ADMIN_PASSWORD ?? "").length >= ADMIN_PASSWORD_MIN;

/** Compares keyed hashes of equal length, so the time taken says nothing about the password. */
export function passwordMatches(given: string): boolean {
  const expected = process.env.ADMIN_PASSWORD ?? "";
  if (expected.length < ADMIN_PASSWORD_MIN) return false;
  return timingSafeEqual(Buffer.from(hmac("admin-password", given)), Buffer.from(hmac("admin-password", expected)));
}

/** The Admin's row, made on first sign-in. History entries point at it. */
export async function adminAccountId(): Promise<string> {
  const [row] = await getDb()
    .insert(staff)
    .values({ email: ADMIN_KEY, displayName: ADMIN_NAME, role: "admin" })
    .onConflictDoUpdate({ target: staff.email, set: { role: "admin", active: true, displayName: ADMIN_NAME } })
    .returning({ id: staff.id });
  return row.id;
}

const tokenHash = (token: string) => hmac("staff-session", token);
const validToken = (v: string | undefined): v is string => !!v && /^[A-Za-z0-9_-]{20,100}$/.test(v);

export async function createSession(staffId: string): Promise<{ token: string; expires: Date }> {
  const db = getDb();
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_HOURS * 3600_000);
  await db.delete(staffSessions).where(lt(staffSessions.expiresAt, sql`now()`));
  await db.insert(staffSessions).values({ tokenHash: tokenHash(token), staffId, expiresAt: expires });
  return { token, expires };
}

export async function endSession(token: string | undefined) {
  if (!validToken(token)) return;
  await getDb().delete(staffSessions).where(eq(staffSessions.tokenHash, tokenHash(token)));
}

/** The active staff member a session token belongs to, or null. */
export async function staffFromToken(token: string | undefined): Promise<StaffUser | null> {
  if (!validToken(token)) return null;
  const [row] = await getDb()
    .select({ id: staff.id, name: staff.displayName, email: staff.email, role: staff.role })
    .from(staffSessions)
    .innerJoin(staff, eq(staff.id, staffSessions.staffId))
    .where(
      and(
        eq(staffSessions.tokenHash, tokenHash(token)),
        gt(staffSessions.expiresAt, sql`now()`),
        eq(staff.active, true),
      ),
    );
  return row ?? null;
}

/** For Server Components: the signed-in staff member, or null. Call it inside a Suspense boundary. */
export async function currentStaff(): Promise<StaffUser | null> {
  return staffFromToken((await cookies()).get(SESSION_COOKIE)?.value);
}

export const sessionCookie = (token: string, expires: Date) => ({
  name: SESSION_COOKIE,
  value: token,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  expires,
});

/** Same-origin check for requests that change data, on top of the SameSite cookie. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

type Guard = { ok: true; staff: StaffUser } | { ok: false; response: Response };

const deny = (status: number, error: string): Guard => ({
  ok: false,
  response: Response.json({ ok: false, error }, { status, headers: { "Cache-Control": "no-store" } }),
});

/** For Route Handlers: checks the session, the origin on writes, and the role if one is needed. */
export async function guard(req: Request, opts: { admin?: boolean } = {}): Promise<Guard> {
  if (req.method !== "GET" && req.method !== "HEAD" && !sameOrigin(req)) return deny(403, "bad_origin");
  const user = await currentStaff();
  if (!user) return deny(401, "signed_out");
  if (opts.admin && user.role !== "admin") return deny(403, "admin_only");
  return { ok: true, staff: user };
}
