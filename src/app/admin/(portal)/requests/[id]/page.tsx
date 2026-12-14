import type { Metadata } from "next";
import { Suspense } from "react";
import { RequestView } from "./request-view";

// The player's name stays out of the tab title, so it doesn't land in browser history.
export const metadata: Metadata = { title: "Request" };

export default function RequestPage({ params }: PageProps<"/admin/requests/[id]">) {
  return (
    <Suspense fallback={<p className="muted" aria-busy="true">Loading…</p>}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: PageProps<"/admin/requests/[id]">["params"] }) {
  const { id } = await params;
  return <RequestView key={id} id={id} />;
}
