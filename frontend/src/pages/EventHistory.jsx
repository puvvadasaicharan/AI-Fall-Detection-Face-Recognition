import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { api } from '../services/api';
import { StatusBadge } from '../components/StatusBadge';

export function EventHistory({ initialSearch = '' }) {
  const [events, setEvents] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(initialSearch);
  const [eventType, setEventType] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setSearch(initialSearch);
    setPage(1);
  }, [initialSearch]);

  const fetchEvents = async (targetPage = page, searchTerm = search) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getEvents({
        search: searchTerm,
        eventType,
        status,
        page: targetPage,
        pageSize: 15,
      });
      setEvents(res.items || []);
      setTotal(res.total || 0);
      setTotalPages(res.total_pages || 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents(page, initialSearch || search);
  }, [page, eventType, status, initialSearch]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchEvents(1);
  };

  const formatDate = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
  };

  const formatTime = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">
            Event History
          </h2>
          <p className="text-sm text-slate-400">
            Searchable, paginated audit trail of SQLite detections, posture checks, and falls.
          </p>
        </div>

        <a
          href={api.getEventsExportUrl({ search, eventType, status })}
          className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/15 px-4 py-2.5 text-sm font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </a>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleSearchSubmit}
        className="glass-panel rounded-2xl p-4 grid grid-cols-1 gap-3 md:grid-cols-4"
      >
        <div className="relative md:col-span-2">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search person name, event, or details..."
            className="w-full rounded-xl border border-slate-700 bg-slate-900/80 pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>

        <select
          value={eventType}
          onChange={(e) => {
            setEventType(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
        >
          <option value="">All Event Types</option>
          <option value="fall_confirmed">Fall Confirmed</option>
          <option value="possible_fall">Possible Fall</option>
          <option value="person_detected">Person Detected</option>
          <option value="normal_activity">Normal Activity</option>
          <option value="person_registered">Person Registered</option>
          <option value="monitoring_started">Monitoring Started</option>
          <option value="monitoring_stopped">Monitoring Stopped</option>
        </select>

        <div className="flex gap-2">
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="flex-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="confirmed_fall">Confirmed Fall</option>
            <option value="checking_posture">Checking Posture</option>
            <option value="recognized">Recognized</option>
            <option value="unknown">Unknown</option>
            <option value="normal">Normal</option>
          </select>
          <button
            type="submit"
            className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500"
          >
            Go
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="glass-panel rounded-2xl p-5 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-3 pr-4 font-semibold">Person</th>
                <th className="pb-3 pr-4 font-semibold">Event Type</th>
                <th className="pb-3 pr-4 font-semibold">Date</th>
                <th className="pb-3 pr-4 font-semibold">Time</th>
                <th className="pb-3 pr-4 font-semibold">Status</th>
                <th className="pb-3 pr-4 font-semibold">Metrics / Confidence</th>
                <th className="pb-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Loading events...
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No events recorded matching your criteria.
                  </td>
                </tr>
              ) : (
                events.map((ev) => {
                  const metrics = [];
                  if (ev.confidence != null)
                    metrics.push(`conf ${(ev.confidence * 100).toFixed(0)}%`);
                  if (ev.torso_angle != null) metrics.push(`${ev.torso_angle}°`);
                  if (ev.aspect_ratio != null) metrics.push(`AR ${ev.aspect_ratio}`);
                  if (ev.face_distance != null) metrics.push(`dist ${ev.face_distance}`);
                  return (
                    <tr key={ev.id} className="hover:bg-slate-800/30">
                      <td className="py-3 pr-4 font-semibold text-white">
                        {ev.person_name}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-300">
                        {ev.event_type}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-400">
                        {formatDate(ev.created_at)}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-400">
                        {formatTime(ev.created_at)}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={ev.status} />
                      </td>
                      <td className="py-3 pr-4 font-mono text-cyan-300">
                        {metrics.length ? metrics.join(' · ') : '—'}
                      </td>
                      <td className="py-3 text-slate-400 max-w-xs truncate">
                        {ev.details || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400">
          <span>
            Showing page {page} of {totalPages} ({total} total events)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-slate-200 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
