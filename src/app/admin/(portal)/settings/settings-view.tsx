"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useStaff } from "../shell";
import { AlertIcon, api, errorText, when } from "../../ui";

type Settings = { communityUrl: string | null; noticeVersion: string; updatedAt: string; updatedByName: string | null };

export function SettingsView() {
  const me = useStaff();
  const admin = me.role === "admin";
  return (
    <>
      <div className="adm-head">
        <h1>Settings</h1>
      </div>
      <CommunityLink admin={admin} />
      <section className="card" aria-labelledby="dt-h">
        <h2 id="dt-h">Keeping data</h2>
        <p className="muted">
          Requests from players who never played are deleted automatically 12 months after they last changed. Requests
          marked Played are kept.
        </p>
      </section>
    </>
  );
}

function CommunityLink({ admin }: { admin: boolean }) {
  const [s, setS] = useState<Settings | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    api<{ settings: Settings }>("/api/admin/settings").then((r) => {
      if (r.ok) {
        setS(r.settings);
        setUrl(r.settings.communityUrl ?? "");
      } else setError(errorText(r));
    });
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved("");
    const r = await api<{ settings: Settings }>("/api/admin/settings", { method: "PUT", body: { communityUrl: url } });
    setBusy(false);
    if (r.ok) {
      setS(r.settings);
      setUrl(r.settings.communityUrl ?? "");
      setSaved("Saved. New sign-ups get this link.");
    } else setError(errorText(r));
  }

  return (
    <section className="card" aria-labelledby="cl-h">
      <h2 id="cl-h">WhatsApp community link</h2>
      <p className="muted" style={{ marginBottom: 12 }}>Players see this on the last screen as “Join WhatsApp Community”.</p>
      {!s && !error && <p className="muted">Loading…</p>}
      {s && (
        <form className="form" style={{ maxWidth: 720 }} onSubmit={save}>
          <div className="fld">
            <label htmlFor="cl">Invite link</label>
            <input
              id="cl"
              type="url"
              inputMode="url"
              value={url}
              readOnly={!admin}
              spellCheck={false}
              autoComplete="off"
              placeholder="https://chat.whatsapp.com/…"
              onChange={(e) => {
                setUrl(e.target.value);
                setSaved("");
                setError("");
              }}
            />
          </div>
          <p className="muted tnum" style={{ fontSize: 13 }}>
            {s.updatedByName ? `Last changed by ${s.updatedByName}, ${when(s.updatedAt)}` : `Set ${when(s.updatedAt)}`}
            {!admin && " · Only an Admin can change it."}
          </p>
          {admin && (
            <div className="row-end" style={{ justifyContent: "flex-start", marginTop: 0 }}>
              <button type="submit" className="abtn red" disabled={busy || url.trim() === (s.communityUrl ?? "")}>
                {busy ? "Saving…" : "Save link"}
              </button>
              <span className="msg" role="status">{saved}</span>
            </div>
          )}
        </form>
      )}
      {error && <p className="alert" role="alert" style={{ marginTop: 12 }}><AlertIcon /><span>{error}</span></p>}
    </section>
  );
}
