import type { Metadata } from "next";
import { Suspense } from "react";
import { FiltersSchema } from "@/server/admin-http";
import { RequestsView } from "./requests-view";

export const metadata: Metadata = { title: "Requests" };

export default function RequestsPage({ searchParams }: PageProps<"/admin">) {
  return (
    <Suspense fallback={<p className="muted" aria-busy="true">Loading…</p>}>
      <List searchParams={searchParams} />
    </Suspense>
  );
}

/** Filters in the address (night, status, source, dates) survive a reload. */
async function List({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  const parsed = FiltersSchema.safeParse(await searchParams);
  const { page, ...filters } = parsed.success ? parsed.data : {};
  return <RequestsView initial={filters} initialPage={page ?? 1} />;
}
