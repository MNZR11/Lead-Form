"use client";

import type { RequestStatus, RequestSource } from "@/db/schema";
import { COUNTRY_CODES } from "@/lib/country-codes";
import type { Pick } from "@/lib/picks";

export const STATUSES: RequestStatus[] = ["new", "contacted", "played", "opted_out"];
export const STATUS_LABEL: Record<RequestStatus, string> = {
  new: "New",
  contacted: "Contacted",
  played: "Played",
  opted_out: "Opted out",
};
const STATUS_CHIP: Record<RequestStatus, string> = { new: "warn", contacted: "info", played: "ok", opted_out: "grey" };
export const SOURCE_LABEL: Record<RequestSource, string> = { ad: "Meta ad", link: "Shared link", staff: "Added by staff" };
export const NIGHTS_LABEL: Record<Pick, string> = { tue: "Tuesday", fri: "Friday", both: "Tuesday and Friday" };

const dateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dubai",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
/** Dubai time, e.g. "13 Dec 2026, 21:04". */
export const when = (iso: string) => dateTime.format(new Date(iso));
export const plural = (n: number, one: string, many: string) =>
  `${new Intl.NumberFormat("en-US").format(n)} ${n === 1 ? one : many}`;

export function StatusChip({ status }: { status: RequestStatus }) {
  return <span className={`chip ${STATUS_CHIP[status]}`}>{STATUS_LABEL[status]}</span>;
}

export type Fail = { ok: false; error: string; id?: string; status: number };
export type ApiResult<T> = ({ ok: true } & T) | Fail;

/** Calls the portal API. A signed-out reply sends the browser to sign-in. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? "GET",
      headers: init.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    return { ok: false, error: "network", status: 0 };
  }
  if (res.status === 401) {
    // A full page load on purpose, so nothing cached from the session stays in the page.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/admin/sign-in");
    return { ok: false, error: "signed_out", status: 401 };
  }
  const data = await res.json().catch(() => null);
  if (!data) return { ok: false, error: "server_error", status: res.status };
  return data.ok ? data : { ...data, ok: false, status: res.status };
}

const ERRORS: Record<string, string> = {
  network: "Couldn’t reach the server. Check your connection and try again.",
  server_error: "Something went wrong on our side. Try again.",
  bad_request: "Some of those details aren’t valid.",
  invalid_name: "Use letters for the name.",
  invalid_phone: "Check the country code and number.",
  invalid_notes: "Notes can be up to 1,000 characters.",
  exists: "That WhatsApp number is already on the list.",
  not_found: "This request no longer exists.",
  admin_only: "Only an Admin can do that.",
  invalid_link: "Use a WhatsApp community invite link that starts with https://chat.whatsapp.com/.",
  wrong_password: "That password isn’t right.",
  rate_limited: "Too many tries. Wait a minute, then try again.",
  sign_in_not_set_up: "Admin sign-in isn’t set up on this site yet.",
  nothing_to_change: "Nothing has changed.",
  bad_origin: "That request was blocked. Reload the page and try again.",
};
export const errorText = (f: { error: string }) => ERRORS[f.error] ?? ERRORS.server_error;

export function CountrySelect(props: { id?: string; value: string; onChange: (v: string) => void }) {
  return (
    <select
      id={props.id}
      aria-label="Country code"
      autoComplete="off"
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    >
      {COUNTRY_CODES.map(([c, n]) => (
        <option key={c} value={c}>
          {n} +{c}
        </option>
      ))}
    </select>
  );
}

/** Tuesday and Friday as two checkboxes; at least one must stay ticked. */
export function NightsField({ value, onChange }: { value: Pick; onChange: (p: Pick) => void }) {
  const tue = value === "tue" || value === "both";
  const fri = value === "fri" || value === "both";
  const set = (t: boolean, f: boolean) => {
    if (t || f) onChange(t && f ? "both" : t ? "tue" : "fri");
  };
  return (
    <fieldset className="fld">
      <legend className="lbl">Nights</legend>
      <div className="checks">
        <label>
          <input type="checkbox" checked={tue} onChange={(e) => set(e.target.checked, fri)} />
          Tuesday
        </label>
        <label>
          <input type="checkbox" checked={fri} onChange={(e) => set(tue, e.target.checked)} />
          Friday
        </label>
      </div>
    </fieldset>
  );
}

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
    {children}
  </svg>
);
export const BackIcon = () => <Svg><path d="M15 6l-6 6 6 6" /></Svg>;
export const AlertIcon = () => <Svg><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></Svg>;
export const PlusIcon = () => <Svg><path d="M12 5v14M5 12h14" /></Svg>;
export const DownloadIcon = () => <Svg><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></Svg>;
export const ChatIcon = () => (
  <Svg>
    <path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.1L4 20z" />
  </Svg>
);
