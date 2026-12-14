import { exportRequests } from "@/server/admin";
import { filtersFrom } from "@/server/admin-http";
import { guard } from "@/server/auth";
import { badRequest, logError, serverError } from "@/server/http";
import { toCsv } from "@/lib/csv";
import { whatsappLink } from "@/lib/phone";
import { pickFromFlags, pickLabel } from "@/lib/picks";

const dubai = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dubai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const stamp = (d: Date) => dubai.format(d).replace(",", "");

/** The filtered list as CSV. Every export is logged with who and when. */
export async function GET(req: Request) {
  const g = await guard(req);
  if (!g.ok) return g.response;
  const f = filtersFrom(req.url);
  if (!f) return badRequest();
  try {
    const { page: _page, ...filters } = f;
    void _page;
    const rows = await exportRequests(g.staff, filters);
    const csv = toCsv(
      ["submitted", "full_name", "whatsapp", "whatsapp_link", "nights", "status", "source", "utm_source", "utm_campaign", "utm_content", "notes", "updated", "contact_note"],
      rows.map((r) => [
        { value: stamp(r.createdAt), safe: true },
        { value: r.fullName },
        // Always digits after "+", checked by the database, so it can't carry a formula.
        { value: r.phone, safe: true },
        { value: whatsappLink(r.phone), safe: true },
        { value: pickLabel(pickFromFlags(r.wantsTue, r.wantsFri)), safe: true },
        { value: r.status, safe: true },
        { value: r.source, safe: true },
        { value: r.utmSource },
        { value: r.utmCampaign },
        { value: r.utmContent },
        { value: r.notes },
        { value: stamp(r.updatedAt), safe: true },
        { value: r.noticeVersion },
      ]),
    );
    const today = stamp(new Date()).slice(0, 10);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="hawi-jvc-requests-${today}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logError("admin/export", err);
    return serverError();
  }
}
