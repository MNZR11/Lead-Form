import { listRequests } from "@/server/admin";
import { SearchBody } from "@/server/admin-http";
import { guard } from "@/server/auth";
import { badRequest, json, logError, readJson, serverError } from "@/server/http";

/** Search by name or number. The term is in the body so it never lands in a URL or access log. */
export async function POST(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const parsed = SearchBody.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  try {
    const { q, page, ...filters } = parsed.data;
    return json({ ok: true, ...(await listRequests(filters, { q, page })) });
  } catch (err) {
    logError("admin/requests/search", err);
    return serverError();
  }
}
