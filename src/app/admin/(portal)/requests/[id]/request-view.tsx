"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { RequestStatus } from "@/db/schema";
import { NOTES_MAX } from "@/lib/constants";
import type { Pick } from "@/lib/picks";
import type { RequestDetail } from "@/server/admin";
import { useStaff } from "../../shell";
import {
  AlertIcon,
  BackIcon,
  ChatIcon,
  CountrySelect,
  NIGHTS_LABEL,
  NightsField,
  SOURCE_LABEL,
  STATUSES,
  STATUS_LABEL,
  StatusChip,
  api,
  errorText,
  when,
  type Fail,
} from "../../../ui";

type History = RequestDetail["history"][number];

const FIELD: Record<string, string> = { name: "name", number: "WhatsApp number", nights: "nights" };
/** The form stores nights as ["tue", "fri"], staff changes as "both". */
function nightsText(v: unknown): string | null {
  const list = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  const pick = list.includes("both") || (list.includes("tue") && list.includes("fri")) ? "both" : list[0];
  return typeof pick === "string" && pick in NIGHTS_LABEL ? NIGHTS_LABEL[pick as Pick] : null;
}
const statusText = (s: unknown) => (typeof s === "string" && s in STATUS_LABEL ? STATUS_LABEL[s as RequestStatus] : String(s));

/** One History line in plain words. Details never hold names or numbers. */
function describe(h: History): string {
  const d = (h.detail ?? {}) as Record<string, unknown>;
  const nights = nightsText(d.nights);
  switch (h.action) {
    case "created":
      if (d.seed) return "Added as sample data";
      if (d.source === "staff") return `Added by hand${nights ? ` for ${nights}` : ""}`;
      return `Sent the form${nights ? ` for ${nights}` : ""}`;
    case "nights_added":
      return `Sent the form again${nights ? ` for ${nights}` : ""}`;
    case "edited":
      if (h.actor === "player") return `Went back and changed their details${nights ? ` (${nights})` : ""}`;
      return `Changed the ${((d.fields as string[]) ?? []).map((f) => FIELD[f] ?? f).join(", ")}`;
    case "status_changed":
      return `Status: ${statusText(d.from)} → ${statusText(d.to)}`;
    case "note_added":
      return d.chars ? "Updated the notes" : "Cleared the notes";
    default:
      return h.action.replace(/_/g, " ");
  }
}
const actorName = (h: History) =>
  h.actor === "player" ? "Player" : h.actor === "system" ? "System" : (h.staffName ?? "Former staff");

export function RequestView({ id }: { id: string }) {
  const me = useStaff();
  const router = useRouter();
  const [r, setR] = useState<RequestDetail | null>(null);
  const [loadError, setLoadError] = useState<Fail | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ text: string; id?: string } | null>(null);
  const [saved, setSaved] = useState("");
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let live = true;
    api<{ request: RequestDetail }>(`/api/admin/requests/${id}`).then((res) => {
      if (!live) return;
      if (res.ok) {
        setR(res.request);
        setNotes(res.request.notes);
      } else setLoadError(res);
    });
    return () => {
      live = false;
    };
  }, [id]);

  async function patch(body: Record<string, unknown>, what: string, done?: string): Promise<boolean> {
    setBusy(what);
    setError(null);
    setSaved("");
    const res = await api<{ request: RequestDetail }>(`/api/admin/requests/${id}`, { method: "PATCH", body });
    setBusy(null);
    if (res.ok) {
      setR(res.request);
      setNotes(res.request.notes);
      if (done) setSaved(done);
      return true;
    }
    if (res.error !== "nothing_to_change") setError({ text: errorText(res), id: res.id });
    return false;
  }

  async function remove() {
    setBusy("delete");
    const res = await api(`/api/admin/requests/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.replace("/admin");
      return;
    }
    setBusy(null);
    setError({ text: errorText(res) });
  }

  if (loadError) {
    return (
      <>
        <Link className="adm-back" href="/admin"><BackIcon />All requests</Link>
        <p className="alert" role="alert"><AlertIcon /><span>{errorText(loadError)}</span></p>
      </>
    );
  }
  if (!r) return <p className="muted" aria-busy="true">Loading…</p>;

  const notesDirty = notes.trim() !== r.notes.trim();

  return (
    <>
      <Link className="adm-back" href="/admin"><BackIcon />All requests</Link>
      <div className="adm-head" style={{ marginBottom: 0 }}>
        <div>
          <h1><bdi>{r.fullName}</bdi></h1>
          <div className="who-line">
            <span className="ltr tnum">{r.phoneDisplay}</span>
            <StatusChip status={r.status} />
          </div>
        </div>
        <div className="acts">
          <a className="abtn wa" href={r.whatsappUrl} target="_blank" rel="noopener noreferrer">
            <ChatIcon />
            Message on WhatsApp
          </a>
        </div>
      </div>

      <div className="seg-status" role="group" aria-label="Status">
        {STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={r.status === s}
            disabled={busy !== null}
            onClick={() => r.status !== s && patch({ status: s }, "status", `Status set to ${STATUS_LABEL[s]}.`)}
          >
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      <p className="msg" role="status" style={{ minHeight: 22 }}>{saved}</p>
      {error && (
        <p className="alert" role="alert" style={{ margin: "4px 0 12px" }}>
          <AlertIcon />
          <span>
            {error.text}{" "}
            {error.id && <Link href={`/admin/requests/${error.id}`}>Open that request</Link>}
          </span>
        </p>
      )}

      <div className="cols" style={{ marginTop: 8 }}>
        <div>
          <section className="card" aria-labelledby="det-h">
            <div className="row-end" style={{ margin: "0 0 4px" }}>
              <h2 id="det-h" style={{ marginRight: "auto", marginBottom: 0 }}>Details</h2>
              {!editing && (
                <button type="button" className="abtn" onClick={() => setEditing(true)}>Edit</button>
              )}
            </div>
            {editing ? (
              <EditForm
                r={r}
                busy={busy === "edit"}
                onCancel={() => setEditing(false)}
                onSave={async (body) => {
                  if (await patch(body, "edit", "Details saved.")) setEditing(false);
                }}
              />
            ) : (
              <dl className="kv" style={{ marginTop: 10 }}>
                <dt>Nights</dt>
                <dd>{NIGHTS_LABEL[r.nights]}</dd>
                <dt>Source</dt>
                <dd>{SOURCE_LABEL[r.source]}{r.createdByName ? ` (${r.createdByName})` : ""}</dd>
                <dt>Campaign</dt>
                <dd>{[r.utmSource, r.utmCampaign].filter(Boolean).join(" · ") || <span className="muted">None</span>}</dd>
                <dt>Creative</dt>
                <dd>{r.utmContent || <span className="muted">None</span>}</dd>
                <dt>Contact note</dt>
                <dd>{r.noticeVersion === "staff-entry" ? <span className="muted">Not shown (added by staff)</span> : r.noticeVersion}</dd>
                <dt>Submitted</dt>
                <dd className="tnum">{when(r.createdAt)}</dd>
                <dt>Last updated</dt>
                <dd className="tnum">{when(r.updatedAt)}</dd>
              </dl>
            )}
          </section>

          <section className="card notes" aria-labelledby="notes-h">
            <h2 id="notes-h">Notes</h2>
            <label className="sr" htmlFor="notes">Notes for staff</label>
            <textarea
              id="notes"
              value={notes}
              maxLength={NOTES_MAX}
              placeholder="For staff only, for example: prefers Fridays, bringing a friend."
              onChange={(e) => {
                setNotes(e.target.value);
                setSaved("");
              }}
            />
            <div className="row-end">
              <span className="count tnum">{notes.length}/{NOTES_MAX}</span>
              {notesDirty && (
                <button type="button" className="abtn" disabled={busy !== null} onClick={() => setNotes(r.notes)}>
                  Discard
                </button>
              )}
              <button
                type="button"
                className="abtn red"
                disabled={!notesDirty || busy !== null}
                onClick={() => patch({ notes: notes.trim() || null }, "notes", "Notes saved.")}
              >
                {busy === "notes" ? "Saving…" : "Save notes"}
              </button>
            </div>
          </section>

          {me.role === "admin" && (
            <section className="card danger-zone" aria-labelledby="del-h">
              <h2 id="del-h">Delete request</h2>
              <p>Use this when the player asks to be removed. Their name and number are erased; History keeps a record that a request was deleted.</p>
              {confirmDelete ? (
                <div className="row-end" style={{ justifyContent: "flex-start" }}>
                  <button type="button" className="abtn red" disabled={busy !== null} onClick={remove}>
                    {busy === "delete" ? "Deleting…" : "Delete for good"}
                  </button>
                  <button type="button" className="abtn" disabled={busy !== null} onClick={() => setConfirmDelete(false)}>
                    Keep it
                  </button>
                </div>
              ) : (
                <button type="button" className="abtn danger" onClick={() => setConfirmDelete(true)}>
                  Delete request
                </button>
              )}
            </section>
          )}
        </div>

        <section className="card" aria-labelledby="hist-h">
          <h2 id="hist-h">History</h2>
          {r.history.length === 0 ? (
            <p className="muted">Nothing recorded yet.</p>
          ) : (
            <ol className="hist">
              {r.history.map((h) => (
                <li key={h.id}>
                  <span>{describe(h)}</span>
                  <small className="tnum">{actorName(h)} · {when(h.at)}</small>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}

function EditForm({
  r,
  busy,
  onSave,
  onCancel,
}: {
  r: RequestDetail;
  busy: boolean;
  onSave: (body: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(r.fullName);
  const [cc, setCc] = useState("971");
  const [phone, setPhone] = useState(r.phone);
  const [nights, setNights] = useState<Pick>(r.nights);

  function submit(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    if (name.trim() !== r.fullName) body.fullName = name;
    if (phone.trim() !== r.phone) Object.assign(body, { phone, countryCode: cc });
    if (nights !== r.nights) body.nights = nights;
    if (Object.keys(body).length === 0) return onCancel();
    onSave(body);
  }

  return (
    <form className="form" onSubmit={submit} style={{ marginTop: 12 }}>
      <div className="fld">
        <label htmlFor="e-nm">Full name</label>
        <input id="e-nm" value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="fld">
        <label htmlFor="e-ph">WhatsApp number</label>
        <div className="tel">
          <CountrySelect value={cc} onChange={setCc} />
          <input id="e-ph" type="tel" inputMode="tel" value={phone} maxLength={24} autoComplete="off" onChange={(e) => setPhone(e.target.value)} />
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 6 }}>A number that starts with + keeps its own country code.</p>
      </div>
      <NightsField value={nights} onChange={setNights} />
      <div className="row-end" style={{ justifyContent: "flex-start", marginTop: 0 }}>
        <button type="submit" className="abtn red" disabled={busy}>{busy ? "Saving…" : "Save details"}</button>
        <button type="button" className="abtn" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
