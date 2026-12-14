"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { RequestStatus } from "@/db/schema";
import { NOTES_MAX } from "@/lib/constants";
import type { Pick } from "@/lib/picks";
import { AlertIcon, BackIcon, CountrySelect, NightsField, STATUSES, STATUS_LABEL, api, errorText } from "../../ui";

/** Record a player who signed up by phone or in person. */
export function AddForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [cc, setCc] = useState("971");
  const [phone, setPhone] = useState("");
  const [nights, setNights] = useState<Pick>("tue");
  const [status, setStatus] = useState<RequestStatus>("new");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; field?: "name" | "phone"; id?: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError({ text: "Enter the player’s full name.", field: "name" });
      nameRef.current?.focus();
      return;
    }
    if (!phone.trim()) {
      setError({ text: "Enter their WhatsApp number.", field: "phone" });
      phoneRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    const r = await api<{ id: string }>("/api/admin/requests", {
      method: "POST",
      body: { fullName: name, countryCode: cc, phone, nights, status, notes: notes.trim() || null },
    });
    if (r.ok) {
      router.push(`/admin/requests/${r.id}`);
      return;
    }
    setBusy(false);
    const field = r.error === "invalid_name" ? "name" : r.error === "invalid_phone" || r.error === "exists" ? "phone" : undefined;
    setError({ text: errorText(r), field, id: r.id });
    (field === "name" ? nameRef : field === "phone" ? phoneRef : null)?.current?.focus();
  }

  return (
    <>
      <Link className="adm-back" href="/admin"><BackIcon />All requests</Link>
      <div className="adm-head">
        <div>
          <h1>Add request</h1>
          <p className="muted" style={{ marginTop: 8 }}>For a player who signed up by phone or in person. It’s saved with source “Added by staff”.</p>
        </div>
      </div>
      <form className="form card" noValidate onSubmit={submit}>
        <div className="fld">
          <label htmlFor="a-nm">Full name</label>
          <input
            id="a-nm"
            ref={nameRef}
            value={name}
            maxLength={60}
            autoComplete="off"
            aria-invalid={error?.field === "name"}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="fld">
          <label htmlFor="a-ph">WhatsApp number</label>
          <div className="tel">
            <CountrySelect value={cc} onChange={setCc} />
            <input
              id="a-ph"
              ref={phoneRef}
              type="tel"
              inputMode="tel"
              placeholder="50 123 4567"
              value={phone}
              maxLength={24}
              autoComplete="off"
              aria-invalid={error?.field === "phone"}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
        </div>
        <NightsField value={nights} onChange={setNights} />
        <div className="fld">
          <label htmlFor="a-st">Status</label>
          <select id="a-st" value={status} onChange={(e) => setStatus(e.target.value as RequestStatus)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </div>
        <div className="fld">
          <label htmlFor="a-no">Notes <span className="muted">(optional)</span></label>
          <textarea id="a-no" value={notes} maxLength={NOTES_MAX} onChange={(e) => setNotes(e.target.value)} />
        </div>
        {error && (
          <p className="alert" role="alert">
            <AlertIcon />
            <span>
              {error.text} {error.id && <Link href={`/admin/requests/${error.id}`}>Open that request</Link>}
            </span>
          </p>
        )}
        <div>
          <button type="submit" className="abtn red" disabled={busy} style={{ minHeight: 46 }}>
            {busy ? "Saving…" : "Save request"}
          </button>
        </div>
      </form>
    </>
  );
}
