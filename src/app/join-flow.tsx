"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PRIVACY_URL } from "@/lib/constants";
import { COUNTRY_CODES } from "@/lib/country-codes";
import { PICKS, pickLabel, type Pick } from "@/lib/picks";
import { track, trackLead } from "@/lib/track";
import { Venue } from "./venue";

type NightState = "open" | "paused";
export type NightInfo = { id: "tue" | "fri"; status: NightState };
export type Entry = {
  night: Pick | null;
  badNight: boolean;
  source: "ad" | "link";
  utm: { source?: string; campaign?: string; content?: string };
};
type Result = { receipt: string; firstName: string | null; pick: Pick; communityUrl: string | null };
type Screen = 1 | 2 | 3;
type Errors = { name?: string; phone?: string; form?: string };

const RKEY = "hawi-jvc-receipt";
const TITLES = ["Step 1 of 3: pick your night", "Step 2 of 3: add your details", "Step 3 of 3: join the community"];
const LOST = "We couldn’t confirm that your spot was saved. Check your connection and try again.";

// Only an opaque receipt is kept in the browser, for this tab's session. Never a name or number.
const receiptStore = {
  get: () => { try { return sessionStorage.getItem(RKEY); } catch { return null; } },
  set: (v: string) => { try { sessionStorage.setItem(RKEY, v); } catch {} },
  clear: () => { try { sessionStorage.removeItem(RKEY); } catch {} },
};

const historyStep = (): number | undefined => (window.history.state as { hawi?: number } | null)?.hawi;
const pushStep = (n: Screen) => { try { window.history.pushState({ hawi: n }, ""); } catch {} };
const replaceStep = (n: Screen) => {
  try { window.history.replaceState({ ...(window.history.state ?? {}), hawi: n }, ""); } catch {}
};
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const newKey = () => {
  const a = new Uint8Array(18);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
};

export function JoinFlow({ nights, entry }: { nights: NightInfo[]; entry: Entry }) {
  const [status, setStatus] = useState<Record<NightInfo["id"], NightState>>(() => ({
    tue: nights.find((n) => n.id === "tue")?.status ?? "paused",
    fri: nights.find((n) => n.id === "fri")?.status ?? "paused",
  }));
  const isOpen = (p: Pick) => PICKS[p].every((n) => status[n] === "open");
  const anyOpen = status.tue === "open" || status.fri === "open";

  const [screen, setScreen] = useState<Screen>(1);
  const [pick, setPick] = useState<Pick | null>(null);
  const [friend] = useState<Pick | null>(() =>
    entry.night && PICKS[entry.night].every((n) => nights.find((x) => x.id === n)?.status === "open") ? entry.night : null,
  );
  const [notice, setNotice] = useState(() =>
    entry.badNight || (entry.night && !friend) ? "That game isn’t open right now. Pick a night below." : "",
  );
  const [form, setForm] = useState({ name: "", cc: "971", phone: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [announce, setAnnounce] = useState("");

  const idem = useRef<{ sig: string; key: string } | null>(null);
  const moving = useRef(false);
  const headings = useRef<Record<Screen, HTMLHeadingElement | null>>({ 1: null, 2: null, 3: null });
  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const current = useRef({ screen, pick, result });
  const landRef = useRef<(n: number) => void>(() => {});
  const moved = useRef(false);

  useEffect(() => {
    current.current = { screen, pick, result };
  });

  function show(n: Screen) {
    moved.current = true;
    if (n !== 3) setCelebrate(false);
    if (n === 2) setErrors({});
    setAnnounce(n === 3 ? "" : TITLES[n - 1]);
    setScreen(n);
  }

  /** Where a Back (button or the phone's gesture) arrives. Entries are kept. */
  function land(n: number) {
    const { pick: p, result: r } = current.current;
    if (n === 3 && r) return show(3);
    if (n === 2 && (p || r)) {
      if (!p && r) setPick(r.pick);
      return show(2);
    }
    show(1);
  }
  useEffect(() => {
    landRef.current = land;
  });

  /** The on-screen Back does exactly what the phone's back gesture does. */
  function stepBack(to: Screen) {
    if (current.current.screen > 1 && historyStep() === current.current.screen) {
      window.history.back();
      setTimeout(() => {
        if (current.current.screen !== to) landRef.current(to);
      }, 400);
      return;
    }
    land(to);
  }

  // Back and forward gestures.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const n = (e.state as { hawi?: number } | null)?.hawi ?? 1;
      if (n !== current.current.screen) landRef.current(n);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // First load: restore the Join screen after a refresh, otherwise start clean on Game.
  useEffect(() => {
    track("landing_viewed", { source: entry.source, campaign: entry.utm.campaign, creative: entry.utm.content });
    const token = receiptStore.get();
    if (!token) {
      if ((historyStep() ?? 1) !== 1) replaceStep(1);
      return;
    }
    let cancelled = false;
    fetch("/api/interest/me", { headers: { "x-receipt": token } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled) return;
        if (!d?.ok) {
          receiptStore.clear();
          if ((historyStep() ?? 1) !== 1) replaceStep(1);
          return;
        }
        setResult({ receipt: token, firstName: null, pick: d.nights, communityUrl: d.community_url });
        setPick(d.nights);
        if (historyStep() !== 3) replaceStep(3);
        setScreen(3);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [entry]);

  // Move focus to the new screen's heading so screen readers and keyboards follow along.
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo(0, 0);
    headings.current[screen]?.focus({ preventScroll: true });
  }, [screen]);

  function choose(p: Pick) {
    if (!isOpen(p) || moving.current) return;
    moving.current = true;
    setPick(p);
    setNotice("");
    track("night_selected", { night: p });
    setTimeout(() => {
      moving.current = false;
      pushStep(2);
      show(2);
      track("details_viewed", { night: p });
    }, reducedMotion() ? 0 : 150); // a beat so the tap registers
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !pick) return;
    const name = form.name.trim();
    const digits = form.phone.replace(/\D/g, "");
    const local: Errors = {
      name: name ? undefined : "Enter your full name.",
      phone: !digits ? "Enter your WhatsApp number." : digits.length < 7 ? "That number looks too short." : undefined,
    };
    if (local.name || local.phone) {
      setErrors(local);
      (local.name ? nameRef : phoneRef).current?.focus();
      return;
    }
    setErrors({});

    // Same details → same key, so a retry after a lost response can't save twice.
    const sig = JSON.stringify([pick, name, form.cc, digits]);
    if (!idem.current || idem.current.sig !== sig) idem.current = { sig, key: newKey() };

    const editing = result?.receipt ?? null;
    setBusy(true);
    setAnnounce("Saving…");
    let data: Record<string, unknown> | null = null;
    try {
      const res = await fetch(editing ? "/api/interest/me" : "/api/interest", {
        method: editing ? "PUT" : "POST",
        headers: { "content-type": "application/json", ...(editing ? { "x-receipt": editing } : {}) },
        body: JSON.stringify({
          nights: pick,
          full_name: form.name,
          country_code: form.cc,
          phone: form.phone,
          source: entry.source,
          utm_source: entry.utm.source,
          utm_campaign: entry.utm.campaign,
          utm_content: entry.utm.content,
          idempotency_key: idem.current.key,
        }),
      });
      data = await res.json();
    } catch {
      data = null;
    }
    setBusy(false);

    if (!data) {
      setErrors({ form: LOST });
      submitRef.current?.focus();
      return;
    }
    if (data.ok) {
      idem.current = null;
      const r: Result = {
        receipt: String(data.receipt),
        firstName: (data.first_name as string | null) ?? null,
        pick: data.nights as Pick,
        communityUrl: (data.community_url as string | null) ?? null,
      };
      setResult(r);
      receiptStore.set(r.receipt);
      // A first submit is the Lead; fixing a typo after Back is not a second one.
      if (!editing && typeof data.lead_id === "string") trackLead(data.lead_id, r.pick);
      setCelebrate(true);
      pushStep(3); // Back from Join reopens Details, so a typo can be fixed
      moved.current = true;
      setAnnounce("");
      setScreen(3);
      return;
    }
    switch (data.error) {
      case "invalid_name":
        setErrors({ name: "Use letters for your name." });
        nameRef.current?.focus();
        break;
      case "invalid_phone":
        setErrors({ phone: data.uae ? "Enter a UAE mobile number, like 50 123 4567." : "Check the country code and number." });
        phoneRef.current?.focus();
        break;
      case "rate_limited":
        setErrors({ form: "Too many attempts. Wait a minute, then try again." });
        break;
      case "night_paused": {
        const open = new Set((data.open as string[]) ?? []);
        setStatus({ tue: open.has("tue") ? "open" : "paused", fri: open.has("fri") ? "open" : "paused" });
        setNotice("That night just paused. Pick another one below.");
        setPick(null);
        stepBack(1);
        break;
      }
      default:
        setErrors({ form: LOST });
    }
  }

  const edit = (k: "name" | "cc" | "phone", v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((er) => ({ ...er, ...(k === "name" ? { name: undefined } : k === "phone" ? { phone: undefined } : {}), form: undefined }));
  };

  const message = anyOpen ? notice : "No games are open right now.";

  return (
    <>
      <ol className="steps" aria-label="Progress">
        {["Game", "Details", "Join"].map((s, i) => (
          <li key={s} className={i < screen - 1 ? "done" : undefined} aria-current={i === screen - 1 ? "step" : undefined}>
            {s}
          </li>
        ))}
      </ol>

      {screen === 1 && (
        <section className="screen in" id="s1" aria-labelledby="h1">
          <h1 id="h1" tabIndex={-1} ref={(el) => { headings.current[1] = el; }}>
            Play weekly football near JVC
          </h1>
          <Venue />
          {message && (
            <div className="note" role="status">
              <AlertIcon />
              <span>{message}</span>
            </div>
          )}
          <fieldset>
            <legend>Which night works for you?</legend>
            <div>
              {(["tue", "fri", "both"] as Pick[])
                .filter((p) => p !== "both" || isOpen("both"))
                .map((p) => {
                  const open = isOpen(p);
                  const on = open && pick === p;
                  const fr = open && !on && friend === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      className={`tix${on ? " on" : ""}${open ? "" : " off"}`}
                      disabled={!open}
                      aria-current={on ? "true" : undefined}
                      onClick={() => choose(p)}
                    >
                      <Stub pick={p} />
                      <span className="tb">
                        <span className="when">{p === "both" ? "Both nights" : pickLabel(p)}</span>
                        {!open ? (
                          <span className="row"><span className="chip grey">Paused</span></span>
                        ) : fr ? (
                          <span className="row"><span className="chip you">Your friend’s pick</span></span>
                        ) : null}
                      </span>
                      <span className="arr" aria-hidden="true">{on ? <CheckIcon /> : <ChevronIcon />}</span>
                    </button>
                  );
                })}
            </div>
          </fieldset>
          <div className="foot">
            <p><CardIcon />No payment on this form.</p>
            {anyOpen && <p><SoloIcon />Coming solo? We’ll put you on a team.</p>}
          </div>
        </section>
      )}

      {screen === 2 && pick && (
        <section className="screen in" id="s2" aria-labelledby="h2">
          <button className="back" type="button" onClick={() => !busy && stepBack(1)}>
            <BackIcon />Back
          </button>
          <h1 id="h2" tabIndex={-1} ref={(el) => { headings.current[2] = el; }}>
            Let’s lock in your next game
          </h1>
          <figure className="shot strip">
            <Image src="/img/match.webp" alt="A five-a-side game under the floodlights" fill sizes="(max-width: 480px) 100vw, 440px" />
          </figure>
          <div className="tix static sum">
            <Stub pick={pick} />
            <span className="tb"><span className="when">{pickLabel(pick)}</span></span>
          </div>
          <form noValidate onSubmit={submit} style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div className="fld">
              <label htmlFor="nm">Full name</label>
              <input
                id="nm"
                ref={nameRef}
                name="name"
                autoComplete="name"
                autoCapitalize="words"
                spellCheck={false}
                enterKeyHint="next"
                maxLength={60}
                aria-describedby="nm-e"
                aria-invalid={errors.name ? "true" : "false"}
                value={form.name}
                onChange={(e) => edit("name", e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    phoneRef.current?.focus();
                  }
                }}
              />
              <p className="ferr" id="nm-e">{errors.name && <><AlertIcon /><span>{errors.name}</span></>}</p>
            </div>
            <div className="fld">
              <label htmlFor="ph">WhatsApp number</label>
              <div className="tel">
                <select id="cc" autoComplete="tel-country-code" aria-label="Country code" value={form.cc} onChange={(e) => edit("cc", e.target.value)}>
                  {COUNTRY_CODES.map(([c, n]) => (
                    <option key={c} value={c}>{n} +{c}</option>
                  ))}
                </select>
                <input
                  id="ph"
                  ref={phoneRef}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  enterKeyHint="done"
                  placeholder="50 123 4567"
                  maxLength={20}
                  aria-describedby="ph-e"
                  aria-invalid={errors.phone ? "true" : "false"}
                  value={form.phone}
                  onChange={(e) => edit("phone", e.target.value)}
                />
              </div>
              <p className="ferr" id="ph-e">{errors.phone && <><AlertIcon /><span>{errors.phone}</span></>}</p>
            </div>
            <p className="fine">We’ll message you on WhatsApp to share with you more details about our next game.</p>
            <p className="fine">
              <a href={PRIVACY_URL} target="_blank" rel="noopener">Privacy policy</a>
            </p>
            <div className="dock">
              <div className="alert" role="alert">{errors.form && <><AlertIcon /><span>{errors.form}</span></>}</div>
              <button ref={submitRef} className="btn" type="submit" aria-busy={busy} aria-disabled={busy}>
                <span className="spin" aria-hidden="true" />
                <span>{busy ? "Saving…" : "Submit My Request"}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {screen === 3 && result && (
        <section className="screen s3 in" id="s3" aria-labelledby="h3">
          <button className="back" type="button" onClick={() => stepBack(2)}>
            <BackIcon />Back
          </button>
          <figure className="shot close">
            <Image src="/img/dribble.webp" alt="A player dribbling at a defender during a night game" fill loading="eager" sizes="(max-width: 480px) 100vw, 440px" />
          </figure>
          <Burst play={celebrate} />
          <h1 id="h3" tabIndex={-1} ref={(el) => { headings.current[3] = el; }}>
            {result.firstName ? <>You’re on the list, <bdi>{result.firstName}</bdi>!</> : "You’re on the list!"}
          </h1>
          <div className="acts">
            {result.communityUrl ? (
              <a
                className="btn"
                href={result.communityUrl}
                target="_blank"
                rel="noopener"
                onClick={() => track("community_tapped", { nights: result.pick })}
              >
                <PeopleIcon />Join WhatsApp Community
              </a>
            ) : (
              <p className="join-later">We’ll send you the community link on WhatsApp.</p>
            )}
          </div>
        </section>
      )}

      <p className="sr" aria-live="polite">{announce}</p>
    </>
  );
}

function Stub({ pick }: { pick: Pick }) {
  return pick === "both" ? (
    <span className="stub two" aria-hidden="true"><span>Tue</span><span>Fri</span></span>
  ) : (
    <span className="stub" aria-hidden="true">{pick === "tue" ? "Tue" : "Fri"}</span>
  );
}

const CRUMBS: [number, number, string, number][] = [
  [74, 2, "#F7F7F3", 2.6], [58, 44, "#6B6B6B", 2.2], [20, 70, "#F7F7F3", 2.6], [-24, 66, "#6B6B6B", 2.2],
  [-60, 40, "#F7F7F3", 2.6], [-72, -4, "#6B6B6B", 2.2], [-56, -44, "#F7F7F3", 2.6], [-20, -70, "#6B6B6B", 2.2],
  [24, -66, "#F7F7F3", 2.6], [60, -40, "#6B6B6B", 2.2],
];

/** One-time check-mark strike after a save; a quiet fade otherwise and under reduced motion. */
function Burst({ play }: { play: boolean }) {
  return (
    <div className={`burst ${play ? "go" : "still"}`} aria-hidden="true">
      <svg viewBox="-44 -44 88 88">
        <circle className="ring" r="38" />
        <circle className="disc" r="30" />
        <path className="tick" d="M-12 1l8 8 16-17" />
        <g className="crumbs">
          {CRUMBS.map(([x, y, fill, r]) => (
            <circle key={`${x},${y}`} r={r} fill={fill} style={{ "--x": `${x}px`, "--y": `${y}px` } as React.CSSProperties} />
          ))}
        </g>
      </svg>
    </div>
  );
}

const Svg = ({ children }: { children: React.ReactNode }) => (
  <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{children}</svg>
);
const AlertIcon = () => <Svg><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></Svg>;
const CheckIcon = () => <Svg><path d="M5 12.5l4.5 4.5L19 7.5" /></Svg>;
const ChevronIcon = () => <Svg><path d="M9 6l6 6-6 6" /></Svg>;
const BackIcon = () => <Svg><path d="M15 6l-6 6 6 6" /></Svg>;
const CardIcon = () => <Svg><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="M3 10h18" /></Svg>;
const SoloIcon = () => (
  <Svg><circle cx="9" cy="8" r="3.5" /><path d="M3 19v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1M19 8v6M16 11h6" /></Svg>
);
const PeopleIcon = () => (
  <Svg>
    <path d="M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19" />
    <circle cx="10" cy="7.5" r="3.5" />
    <path d="M20 19v-1.5a3.5 3.5 0 0 0-2.5-3.35M15.5 4.2a3.5 3.5 0 0 1 0 6.6" />
  </Svg>
);
