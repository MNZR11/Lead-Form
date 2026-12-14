import { addRequest, listRequests } from "@/server/admin";
import { AddBody, failure, filtersFrom } from "@/server/admin-http";
import { guard } from "@/server/auth";
import { badRequest, json, logError, readJson, serverError } from "@/server/http";

/** Paged list, filtered by night, status, source and date. */
export async function GET(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const f = filtersFrom(req.url);
  if (!f) return badRequest();
  try {
    const { page, ...filters } = f;
    return json({ ok: true, ...(await listRequests(filters, { page })) });
  } catch (err) {
    logError("admin/requests", err);
    return serverError();
  }
}

/** Add a request by hand (source: staff). */
export async function POST(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const parsed = AddBody.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  try {
    const r = await addRequest(g.staff, parsed.data);
    return r.ok ? json(r, 201) : failure(r);
  } catch (err) {
    logError("admin/requests", err);
    return serverError();
  }
}
