"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import type { RequestSource, RequestStatus } from "@/db/schema";
import type { RequestRow } from "@/server/admin";
import {
  AlertIcon,
  DownloadIcon,
  NIGHTS_LABEL,
  PlusIcon,
  SOURCE_LABEL,
  STATUSES,
  STATUS_LABEL,
  StatusChip,
  api,
  errorText,
  plural,
  when,
} from "../ui";

export type ListFilters = {
  night?: "tue" | "fri";
  status?: RequestStatus;
  source?: RequestSource;
  from?: string;
  to?: string;
};
type ListData = {
  rows: RequestRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: { tue: number; fri: number; fresh: number; all: number };
};

const toQuery = (f: ListFilters, page?: number) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  if (page && page > 1) p.set("page", String(page));
  return p.toString();
};

export function RequestsView({ initial, initialPage }: { initial: ListFilters; initialPage: number }) {
  const [filters, setFilters] = useState<ListFilters>(initial);
  const [page, setPage] = useState(initialPage);
  const [query, setQuery] = useState(""); // what is typed in the box
  const [search, setSearch] = useState(""); // the search that is applied
  const [data, setData] = useState<ListData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Filters are not personal, so they live in the address and survive a reload. Search terms never do.
    const qs = toQuery(filters, page);
    window.history.replaceState(window.history.state, "", qs ? `/admin?${qs}` : "/admin");
    let live = true;
    const req = search
      ? api<ListData>("/api/admin/requests/search", { method: "POST", body: { ...filters, page, q: search } })
      : api<ListData>(`/api/admin/requests?${qs}`);
    req.then((r) => {
      if (!live) return; // a newer request has started
      setLoading(false);
      if (r.ok) {
        setData(r);
        setError("");
      } else setError(errorText(r));
    });
    return () => {
      live = false;
    };
  }, [filters, page, search]);

  const setFilter = <K extends keyof ListFilters>(k: K, v: ListFilters[K] | "") => {
    setLoading(true);
    setFilters((f) => ({ ...f, [k]: v || undefined }));
    setPage(1);
  };
  const goToPage = (p: number) => {
    setLoading(true);
    setPage(p);
  };
  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setSearch(query.trim());
    setPage(1);
  };
  const clearAll = () => {
    setLoading(true);
    setFilters({});
    setQuery("");
    setSearch("");
    setPage(1);
  };

  const filtered = Object.values(filters).some(Boolean) || !!search;
  const c = data?.counts;
  const first = data ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = data ? Math.min(data.total, data.page * data.pageSize) : 0;

  return (
    <>
      <div className="adm-head">
        <h1>Requests</h1>
        <div className="acts">
          <a className="abtn" href={`/api/admin/requests.csv?${toQuery(filters)}`} download>
            <DownloadIcon />
            Export CSV
          </a>
          <Link className="abtn red" href="/admin/new">
            <PlusIcon />
            Add request
          </Link>
        </div>
      </div>

      <div className="stats" aria-live="polite">
        <div className="stat"><b>{c?.tue ?? "–"}</b><span>Tuesday</span></div>
        <div className="stat"><b>{c?.fri ?? "–"}</b><span>Friday</span></div>
        <div className="stat"><b>{c?.fresh ?? "–"}</b><span>New, to contact</span></div>
        <div className="stat"><b>{c?.all ?? "–"}</b><span>All requests</span></div>
      </div>

      <div className="filters">
        <form className="search" role="search" onSubmit={onSearch}>
          <label className="f">
            Name or number
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={100}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button type="submit" className="abtn">Search</button>
        </form>
        <label className="f">
          Night
          <select value={filters.night ?? ""} onChange={(e) => setFilter("night", e.target.value as ListFilters["night"])}>
            <option value="">Any</option>
            <option value="tue">Tuesday</option>
            <option value="fri">Friday</option>
          </select>
        </label>
        <label className="f">
          Status
          <select value={filters.status ?? ""} onChange={(e) => setFilter("status", e.target.value as RequestStatus)}>
            <option value="">Any</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </label>
        <label className="f">
          Source
          <select value={filters.source ?? ""} onChange={(e) => setFilter("source", e.target.value as RequestSource)}>
            <option value="">Any</option>
            {(Object.keys(SOURCE_LABEL) as RequestSource[]).map((s) => (
              <option key={s} value={s}>{SOURCE_LABEL[s]}</option>
            ))}
          </select>
        </label>
        <label className="f">
          From
          <input type="date" value={filters.from ?? ""} max={filters.to} onChange={(e) => setFilter("from", e.target.value)} />
        </label>
        <label className="f">
          To
          <input type="date" value={filters.to ?? ""} min={filters.from} onChange={(e) => setFilter("to", e.target.value)} />
        </label>
        {filtered && (
          <button type="button" className="abtn" onClick={clearAll}>Clear</button>
        )}
      </div>

      {search && (
        <p className="muted" style={{ marginBottom: 10, fontSize: 14 }}>
          Export CSV includes everything that matches the filters, not just this search.
        </p>
      )}
      {error && (
        <p className="alert" role="alert" style={{ marginBottom: 12 }}><AlertIcon /><span>{error}</span></p>
      )}

      <div className="tbl-wrap" aria-busy={loading}>
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">WhatsApp</th>
              <th scope="col">Nights</th>
              <th scope="col">Status</th>
              <th scope="col">Source</th>
              <th scope="col">Submitted</th>
            </tr>
          </thead>
          <tbody>
            {!data &&
              [0, 1, 2, 3].map((i) => (
                <tr key={i} className="skel-row">
                  {[0, 1, 2, 3, 4, 5].map((j) => <td key={j}><span /></td>)}
                </tr>
              ))}
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td className="nm">
                  <Link href={`/admin/requests/${r.id}`}><bdi>{r.fullName}</bdi></Link>
                </td>
                <td className="ph"><span className="ltr tnum">{r.phoneDisplay}</span></td>
                <td className="ni">{NIGHTS_LABEL[r.nights]}</td>
                <td className="st"><StatusChip status={r.status} /></td>
                <td className="src">
                  {SOURCE_LABEL[r.source]}
                  {r.utmContent ? <span className="muted"> · {r.utmContent}</span> : null}
                </td>
                <td className="at tnum">{when(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.rows.length === 0 && (
          <div className="empty">
            {filtered ? (
              <>
                <b>No requests match.</b>Try a different search or clear the filters.
              </>
            ) : (
              <>
                <b>No requests yet.</b>They show up here as soon as someone sends the form.
              </>
            )}
          </div>
        )}
      </div>

      {data && data.total > 0 && (
        <div className="pager">
          <span className="tnum">
            {data.total > data.pageSize ? `${first}–${last} of ${plural(data.total, "request", "requests")}` : plural(data.total, "request", "requests")}
          </span>
          {data.total > data.pageSize && (
            <div>
              <button type="button" className="abtn" disabled={page <= 1 || loading} onClick={() => goToPage(page - 1)}>
                Previous
              </button>
              <button type="button" className="abtn" disabled={last >= data.total || loading} onClick={() => goToPage(page + 1)}>
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
