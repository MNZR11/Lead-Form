import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/db/client";
import {
  SESSION_COOKIE,
  adminAccountId,
  adminSignInReady,
  createSession,
  endSession,
  passwordMatches,
  sameOrigin,
  sessionCookie,
} from "@/server/auth";
import { badRequest, clientKey, json, logError, readJson, serverError } from "@/server/http";
import { hit } from "@/server/rate-limit";

const Body = z.object({ password: z.string().min(1).max(200) });

/** Tries per minute: per connection, and across everyone, so guessing can't be spread out. */
const PER_CONNECTION = 5;
const OVERALL = 20;

/** Admin sign-in with the ADMIN_PASSWORD setting. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "bad_origin" }, 403);
  if (!adminSignInReady()) return json({ ok: false, error: "sign_in_not_set_up" }, 404);
  const parsed = Body.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  try {
    const db = getDb();
    if ((await hit(db, "signin", clientKey(req))) > PER_CONNECTION || (await hit(db, "signin", "all")) > OVERALL) {
      return json({ ok: false, error: "rate_limited" }, 429);
    }
    if (!passwordMatches(parsed.data.password)) return json({ ok: false, error: "wrong_password" }, 403);
    const { token, expires } = await createSession(await adminAccountId());
    (await cookies()).set(sessionCookie(token, expires));
    return json({ ok: true });
  } catch (err) {
    logError("admin/session", err);
    return serverError();
  }
}

/** Sign out: ends the session on the server and clears the cookie. */
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "bad_origin" }, 403);
  const jar = await cookies();
  try {
    await endSession(jar.get(SESSION_COOKIE)?.value);
  } catch (err) {
    logError("admin/session", err);
  }
  jar.delete(SESSION_COOKIE);
  return json({ ok: true });
}
