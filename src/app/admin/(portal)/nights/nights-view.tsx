"use client";

import { useEffect, useState } from "react";
import { AlertIcon, api, errorText, when } from "../../ui";

type NightRow = {
  id: "tue" | "fri";
  label: string;
  kickoff: string;
  priceAed: number;
  status: "open" | "paused";
  updatedAt: string;
  updatedByName: string | null;
};

const time12 = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

const fetchNights = () => api<{ nights: NightRow[] }>("/api/admin/settings");

/** Open or pause Tuesday and Friday. The form shows the change to the next visitor. */
export function NightsView() {
  const [nights, setNights] = useState<NightRow[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const show = (r: Awaited<ReturnType<typeof fetchNights>>) => {
    if (r.ok) setNights(r.nights);
    else setError(errorText(r));
  };
  useEffect(() => {
    let live = true;
    fetchNights().then((r) => {
      if (!live) return;
      if (r.ok) setNights(r.nights);
      else setError(errorText(r));
    });
    return () => {
      live = false;
    };
  }, []);

  async function toggle(n: NightRow) {
    setBusy(n.id);
    setError("");
    const r = await api(`/api/admin/nights/${n.id}`, {
      method: "PATCH",
      body: { status: n.status === "open" ? "paused" : "open" },
    });
    if (!r.ok) setError(errorText(r));
    show(await fetchNights());
    setBusy(null);
  }

  return (
    <>
      <div className="adm-head">
        <div>
          <h1>Nights</h1>
          <p className="muted" style={{ marginTop: 8, maxWidth: 620 }}>
            A paused night shows as Paused on the form and can’t be picked. “Both nights” is hidden while either night is paused.
          </p>
        </div>
      </div>
      {error && <p className="alert" role="alert" style={{ marginBottom: 12 }}><AlertIcon /><span>{error}</span></p>}
      <div className="nights">
        {!nights && <p className="muted">Loading…</p>}
        {nights?.map((n) => (
          <section key={n.id} className="card night" aria-labelledby={`n-${n.id}`}>
            <div className="top-row">
              <h2 id={`n-${n.id}`}>{n.label}</h2>
              <span className={`chip ${n.status === "open" ? "ok" : "grey"}`}>{n.status === "open" ? "Open" : "Paused"}</span>
            </div>
            <p className="muted">
              {time12(n.kickoff)} · AED {n.priceAed} per game
            </p>
            <p className="muted tnum" style={{ fontSize: 13 }}>
              {n.updatedByName ? `Last changed by ${n.updatedByName}, ${when(n.updatedAt)}` : `Since ${when(n.updatedAt)}`}
            </p>
            <div>
              <button
                type="button"
                className={`abtn ${n.status === "open" ? "" : "red"}`}
                disabled={busy !== null}
                onClick={() => toggle(n)}
              >
                {busy === n.id ? "Saving…" : n.status === "open" ? `Pause ${n.label.split(" ")[0]}` : `Open ${n.label.split(" ")[0]}`}
              </button>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
