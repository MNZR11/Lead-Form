import Image from "next/image";
import { Suspense } from "react";
import { PICK_IDS, type Pick } from "@/lib/picks";
import { listNights } from "@/server/interest";
import { JoinFlow, type Entry } from "./join-flow";
import { MetaPixel } from "./meta-pixel";
import { Venue } from "./venue";

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <div className="stage">
      <main className="app">
        <header className="top">
          <div className="brand" role="img" aria-label="Hawi">
            <Image src="/img/runner.png" alt="" width={280} height={268} preload />
            <span className="wm" aria-hidden="true">
              <span className="ar" lang="ar">هاويّ</span>
              <span className="en">Hawi</span>
            </span>
          </div>
        </header>
        <Suspense fallback={<Loading />}>
          <Flow searchParams={searchParams} />
        </Suspense>
      </main>
      <MetaPixel />
    </div>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

/** Reads the nights (uncached, so a paused night shows at once) and the landing link's parameters. */
async function Flow({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const [sp, rows] = await Promise.all([searchParams, listNights()]);
  const night = one(sp.night);
  const entry: Entry = {
    night: night && (PICK_IDS as string[]).includes(night) ? (night as Pick) : null,
    badNight: Boolean(night) && !(PICK_IDS as string[]).includes(night ?? ""),
    source: one(sp.utm_source) ? "ad" : "link",
    utm: {
      source: one(sp.utm_source)?.slice(0, 100),
      campaign: one(sp.utm_campaign)?.slice(0, 100),
      content: one(sp.utm_content)?.slice(0, 100),
    },
  };
  return <JoinFlow nights={rows.map((n) => ({ id: n.id, status: n.status }))} entry={entry} />;
}

/** The static shell shown while the nights load. */
function Loading() {
  return (
    <>
      <ol className="steps" aria-label="Progress">
        <li aria-current="step">Game</li>
        <li>Details</li>
        <li>Join</li>
      </ol>
      <section className="screen" id="s1" aria-busy="true">
        <h1>Play weekly football near JVC</h1>
        <Venue />
        <fieldset disabled>
          <legend>Which night works for you?</legend>
          {[0, 1, 2].map((i) => (
            <div key={i} className="tix skel">
              <span className="stub" aria-hidden="true" />
              <span className="tb">
                <span className="when" />
              </span>
            </div>
          ))}
        </fieldset>
      </section>
    </>
  );
}
