import { deleteRequest, getRequest, updateRequest } from "@/server/admin";
import { PatchBody, failure } from "@/server/admin-http";
import { guard } from "@/server/auth";
import { badRequest, json, logError, readJson, serverError } from "@/server/http";

type Ctx = RouteContext<"/api/admin/requests/[id]">;

/** One request with its history. */
export async function GET(req: Request, ctx: Ctx) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  try {
    const r = await getRequest((await ctx.params).id);
    return r ? json({ ok: true, request: r }) : json({ ok: false, error: "not_found" }, 404);
  } catch (err) {
    logError("admin/request", err);
    return serverError();
  }
}

/** Change status, notes, name, number or nights. */
export async function PATCH(req: Request, ctx: Ctx) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const parsed = PatchBody.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  try {
    const id = (await ctx.params).id;
    const r = await updateRequest(g.staff, id, parsed.data);
    if (!r.ok) return failure(r);
    return json({ ok: true, request: await getRequest(id) });
  } catch (err) {
    logError("admin/request", err);
    return serverError();
  }
}

/** Admin only: remove a request when the player asks. */
export async function DELETE(req: Request, ctx: Ctx) {
  const g = await guard(req, { admin: true });
  if (!g.ok) return g.response;
  try {
    const r = await deleteRequest(g.staff, (await ctx.params).id);
    return r.ok ? json(r) : failure(r);
  } catch (err) {
    logError("admin/request", err);
    return serverError();
  }
}
