import { getSettings, listNightsAdmin, updateSettings } from "@/server/admin";
import { SettingsBody, failure } from "@/server/admin-http";
import { guard } from "@/server/auth";
import { badRequest, json, logError, readJson, serverError } from "@/server/http";

/** The community link and both nights, for the Nights and Settings screens. */
export async function GET(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  try {
    const [settings, nights] = await Promise.all([getSettings(), listNightsAdmin()]);
    return json({ ok: true, settings, nights });
  } catch (err) {
    logError("admin/settings", err);
    return serverError();
  }
}

/** Admin only: set the community invite link. */
export async function PUT(req: Request) {
  const g = await guard(req, { admin: true });
  if (!g.ok) return g.response;
  const parsed = SettingsBody.safeParse(await readJson(req));
  if (!parsed.success) return badRequest();
  try {
    const r = await updateSettings(g.staff, parsed.data);
    return r.ok ? json({ ok: true, settings: await getSettings() }) : failure(r);
  } catch (err) {
    logError("admin/settings", err);
    return serverError();
  }
}
