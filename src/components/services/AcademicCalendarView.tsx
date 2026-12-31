import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { ACADEMIC_CATEGORIES } from '../../lib/serviceHelpers';
import type { AcademicEventRecord } from '../../types/collegeServices';
import {
  isTableMissingError,
  MissingMigrationBanner,
  openSignedServiceFile,
  ServiceEmpty,
  ServiceLoading,
  ServiceShell,
  type ServiceViewNavProps,
} from './ServiceShared';

type ViewMode = 'month' | 'list';

export function AcademicCalendarView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [events, setEvents] = useState<AcademicEventRecord[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [category, setCategory] = useState('All');
  const [selectedEvent, setSelectedEvent] = useState<AcademicEventRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [missingTable, setMissingTable] = useState(false);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const { data, error } = await supabase
        .from('academic_events')
        .select('*')
        .eq('status', 'published')
        .order('start_at', { ascending: true });
      if (isTableMissingError(error)) {
        setMissingTable(true);
        return;
      }
      if (data) setEvents(data as AcademicEventRecord[]);
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(
    () => events.filter((ev) => category === 'All' || ev.category === category),
    [events, category],
  );

  const upcomingEvents = useMemo(() => {
    const now = Date.now();
    return filtered.filter((ev) => Date.parse(ev.end_at) >= now).slice(0, 5);
  }, [filtered]);

  const officialPdfEvent = useMemo(
    () => events.find((ev) => ev.attachment_path) ?? null,
    [events],
  );

  // Month grid calculation
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthCells: Array<number | null> = [
    ...Array.from({ length: firstDay }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const eventsOnDay = (date: Date) => {
    const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0).getTime();
    const dayEnd = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).getTime();
    return filtered.filter((ev) => {
      const s = Date.parse(ev.start_at);
      const e = Date.parse(ev.end_at);
      return s <= dayEnd && e >= dayStart;
    });
  };

  const openAttachment = async (ev: AcademicEventRecord) => {
    if (!ev.attachment_path) return;
    const url = await openSignedServiceFile('service-public-assets', ev.attachment_path);
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  const formatRange = (ev: AcademicEventRecord) => {
    const start = new Date(ev.start_at);
    const end = new Date(ev.end_at);
    if (start.toDateString() === end.toDateString()) {
      return `${start.toLocaleDateString()} · ${start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    }
    return `${start.toLocaleDateString()} – ${end.toLocaleDateString()}`;
  };

  return (
    <ServiceShell
      title="Academic Calendar"
      subtitle="Published examination dates, internal assessments, holidays, and academic schedules"
      icon={CalendarRange}
      loading={loading}
      onRefresh={() => void load()}
      {...props}
    >
      <div className="space-y-5">
        {missingTable && <MissingMigrationBanner />}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-1 text-xs font-medium">
            {([
              { id: 'month', label: 'Calendar View' },
              { id: 'list', label: 'List View' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`rounded-lg px-3 py-1 transition ${
                  viewMode === m.id ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter academic events by category"
              className="rounded-xl border border-border bg-surface-elevated px-3 py-1.5 text-xs text-ink"
            >
              <option value="All">All categories</option>
              {ACADEMIC_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            {officialPdfEvent && (
              <button
                type="button"
                onClick={() => void openAttachment(officialPdfEvent)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Official Calendar PDF
              </button>
            )}
          </div>
        </div>

        {/* Upcoming Events Summary */}
        {!loading && upcomingEvents.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              Upcoming Academic Events
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {upcomingEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className="rounded-xl border border-border bg-surface-elevated p-3 text-left transition hover:border-accent/40"
                >
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                    {ev.category}
                  </span>
                  <p className="mt-1.5 truncate text-xs font-semibold text-ink">{ev.title}</p>
                  <p className="mt-0.5 text-[11px] text-ink-subtle">{formatRange(ev)}</p>
                </button>
              ))}
            </div>
          </section>
        )}

        {loading ? (
          <ServiceLoading label="Loading academic calendar..." />
        ) : filtered.length === 0 ? (
          <ServiceEmpty
            message="No academic calendar events published yet"
            hint="Only verified dates and schedules uploaded and published by the administrator appear here."
          />
        ) : viewMode === 'month' ? (
          <div className="rounded-2xl border border-border bg-surface-elevated p-4">
            <div className="mb-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCursor(new Date(year, month - 1, 1))}
                aria-label="Previous month"
                className="rounded-lg border border-border p-1.5 text-ink-muted hover:text-ink"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <h2 className="text-sm font-semibold text-ink">
                {cursor.toLocaleString('en-IN', { month: 'long', year: 'numeric' })}
              </h2>
              <button
                type="button"
                onClick={() => setCursor(new Date(year, month + 1, 1))}
                aria-label="Next month"
                className="rounded-lg border border-border p-1.5 text-ink-muted hover:text-ink"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-ink-subtle">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">{d}</div>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {monthCells.map((day, idx) => {
                if (!day) return <div key={`empty-${idx}`} className="min-h-[72px] rounded-lg bg-surface/40" />;
                const dateObj = new Date(year, month, day);
                const dayEvents = eventsOnDay(dateObj);
                const isToday = new Date().toDateString() === dateObj.toDateString();
                return (
                  <div
                    key={day}
                    className={`min-h-[72px] rounded-lg border p-1.5 text-left ${
                      isToday ? 'border-accent bg-accent-soft/40' : 'border-border bg-surface'
                    }`}
                  >
                    <p className={`text-[11px] font-semibold ${isToday ? 'text-accent' : 'text-ink-muted'}`}>
                      {day}
                    </p>
                    <div className="mt-1 space-y-0.5">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => setSelectedEvent(ev)}
                          title={`${ev.title} (${ev.category})`}
                          className="block w-full truncate rounded bg-blue-600/15 px-1 py-0.5 text-left text-[10px] font-medium text-blue-700 hover:bg-blue-600/25 dark:text-blue-300"
                        >
                          {ev.title}
                        </button>
                      ))}
                      {dayEvents.length > 2 && (
                        <p className="text-[9px] text-ink-subtle">+{dayEvents.length - 2} more</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((ev) => (
              <article
                key={ev.id}
                onClick={() => setSelectedEvent(ev)}
                className="cursor-pointer rounded-2xl border border-border bg-surface-elevated p-4 transition hover:border-accent/40"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">{ev.title}</h3>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      {formatRange(ev)}
                      {ev.department && ev.department !== 'All' ? ` · ${ev.department}` : ''}
                    </p>
                  </div>
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent">
                    {ev.category}
                  </span>
                </div>
                {ev.description && <p className="mt-2 line-clamp-2 text-xs text-ink-muted">{ev.description}</p>}
                {ev.attachment_path && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void openAttachment(ev);
                    }}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {ev.attachment_name ?? 'Download Calendar PDF'}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Event Details Modal */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent">
                  {selectedEvent.category}
                </span>
                <h2 className="mt-2 text-lg font-semibold text-ink">{selectedEvent.title}</h2>
                <p className="mt-1 text-xs text-ink-subtle">
                  {new Date(selectedEvent.start_at).toLocaleString()} – {new Date(selectedEvent.end_at).toLocaleString()}
                </p>
                {selectedEvent.department && selectedEvent.department !== 'All' && (
                  <p className="mt-0.5 text-xs text-ink-subtle">Department: {selectedEvent.department}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="Close event details"
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-elevated hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-ink-muted">
              {selectedEvent.description || 'No additional description provided.'}
            </p>

            {selectedEvent.attachment_path && (
              <div className="mt-5 border-t border-border pt-4">
                <button
                  type="button"
                  onClick={() => void openAttachment(selectedEvent)}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Download {selectedEvent.attachment_name ?? 'Calendar PDF'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </ServiceShell>
  );
}
