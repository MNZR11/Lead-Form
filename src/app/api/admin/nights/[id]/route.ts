import { setNightStatus } from "@/server/admin";
import { NightBody, failure } from "@/server/admin-http";
import { guard } from "@/server/auth";
import { badRequest, json, logError, readJson, serverError } from "@/server/http";

/** Open or pause a night. */
export async function PATCH(req: Request, ctx: RouteContext<"/api/admin/nights/[id]">) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const parsed = NightBody.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  try {
    const r = await setNightStatus(g.staff, (await ctx.params).id, parsed.data.status);
    return r.ok ? json(r) : failure(r);
  } catch (err) {
    logError("admin/nights", err);
    return serverError();
  }
}
