"use client";

import { useEffect, useRef, useState, type TouchEvent } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, Search, ShieldAlert, X } from "lucide-react";
import { useAuth } from "../../../components/AuthProvider";
import { DashboardActivityRows } from "../../../components/DashboardActivityFeed";
import { inventoryService } from "../../../src/lib/inventory-service";
import type { DashboardActivityCategory, DashboardActivityPage } from "../../../src/lib/dashboard-activity";

export default function DashboardActivityPage() {
  const { user } = useAuth();
  const [feed, setFeed] = useState<DashboardActivityPage | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (user?.role !== "director-finance" && user?.role !== "head-of-stores") return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true); setError(false);
      inventoryService.getDashboardActivity({ search, category, dateFrom, dateTo, page, pageSize: 12 })
        .then((result) => { if (active) setFeed(result); })
        .catch(() => { if (active) setError(true); })
        .finally(() => { if (active) setLoading(false); });
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [user?.role, search, category, dateFrom, dateTo, page]);

  if (user?.role !== "director-finance" && user?.role !== "head-of-stores") return <section className="surface placeholder-page"><h1>Access restricted</h1><p>Activity history is available to the Finance Director and Head of Stores demo roles.</p></section>;

  const hasFilters = Boolean(search || category !== "all" || dateFrom || dateTo);
  const clearFilters = () => { setSearch(""); setCategory("all"); setDateFrom(""); setDateTo(""); setPage(1); };
  const totalPages = feed?.totalPages ?? 1;
  const changePage = (nextPage: number) => setPage(Math.max(1, Math.min(totalPages, nextPage)));
  const handleSwipeEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current === null) return;
    const distance = event.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(distance) < 45) return;
    changePage(page + (distance < 0 ? 1 : -1));
  };

  return <div className="dashboard-page dashboard-activity-page">
    <Link className="back-link" href="/dashboard"><ArrowLeft size={15} /> Back to dashboard</Link>
    <div className="page-heading"><div><p className="eyebrow-label">{user.role === "director-finance" ? "Finance oversight" : "Stores operations"}</p><h1>Activity History</h1><p>Search and filter recorded activity available to your demo role.</p></div></div>
    <div className="dashboard-activity-demo-note"><ShieldAlert size={16} /><span>This activity feed is demo-only: it is derived from in-memory records and resets when the app reloads. Role filtering runs in the browser and is not a security boundary.</span></div>
    <section className="surface dashboard-activity-browser">
      <div className="dashboard-activity-filters">
        <label className="dashboard-activity-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search activity, user or reference" aria-label="Search activity" /></label>
        <label><span>Category</span><select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}><option value="all">All categories</option>{(feed?.categories ?? []).map((entry: DashboardActivityCategory) => <option value={entry} key={entry}>{entry}</option>)}</select></label>
        <label><span>From</span><input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} /></label>
        <label><span>To</span><input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} /></label>
        {hasFilters && <button className="button button-secondary dashboard-activity-clear" type="button" onClick={clearFilters}><X size={14} /> Clear filters</button>}
      </div>
      <div className="dashboard-activity-count">{loading ? "Loading activity..." : `${feed?.total ?? 0} ${(feed?.total ?? 0) === 1 ? "activity" : "activities"}`}</div>
      {error ? <div className="state-message error-state">Activity history could not be loaded. Refresh the page and try again.</div>
        : loading && !feed ? <div className="state-message" role="status">Loading activity history...</div>
          : <>
            <div className="dashboard-activity-slide" key={page} onTouchStart={(event) => { touchStartX.current = event.touches[0].clientX; }} onTouchEnd={handleSwipeEnd}>
              <DashboardActivityRows activities={feed?.activities ?? []} />
            </div>
            {(feed?.totalPages ?? 0) > 1 && <nav className="dashboard-activity-pagination" aria-label="Activity pages">
              <div className="activity-page-segments" aria-label={`Page ${page} of ${totalPages}`}>
                {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => <button key={pageNumber} className={`activity-page-segment${pageNumber === page ? " is-current" : ""}`} type="button" aria-label={`Go to page ${pageNumber}`} aria-current={pageNumber === page ? "page" : undefined} onClick={() => changePage(pageNumber)} />)}
              </div>
              <div className="activity-page-arrows"><button className="activity-page-arrow" type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => changePage(page - 1)}><ChevronLeft size={20} /></button><button className="activity-page-arrow" type="button" aria-label="Next page" disabled={page >= totalPages} onClick={() => changePage(page + 1)}><ChevronRight size={20} /></button></div>
            </nav>}
          </>}
    </section>
  </div>;
}
