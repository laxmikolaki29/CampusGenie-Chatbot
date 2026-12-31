import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, Download } from 'lucide-react';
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

type ViewMode = 'month' | 'week' | 'list';

export function AcademicCalendarView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [events, setEvents] = useState<AcademicEventRecord[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [category, setCategory] = useState('All');
  const [department, setDepartment] = useState('All');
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

  const departments = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const ev of events) {
      if (ev.department && ev.department !== 'All') set.add(ev.department);
    }
    return Array.from(set);
  }, [events]);

  const filtered = useMemo(
    () =>
      events.filter(
        (ev) =>
          (category === 'All' || ev.category === category) &&
          (department === 'All' || ev.department === 'All' || ev.department === department),
      ),
    [events, category, department],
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

  // Week range calculation
  const weekStart = new Date(cursor);
  weekStart.setDate(cursor.getDate() - cursor.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(weekStart.getDate() + i);
    return d;
  });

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

  return (
    <ServiceShell
      title="Academic Calendar"
      subtitle="Semester dates, examinations, holidays, and deadlines"
      icon={CalendarRange}
      loading={loading}
      onRefresh={() => void load()}
      {...props}
    >
      <div className="space-y-4">
        {missingTable && <MissingMigrationBanner />}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-1 text-xs font-medium">
            {(['month', 'week', 'list'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setViewMode(m)}
                className={`rounded-lg px-3 py-1 capitalize transition ${
                  viewMode === m ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Filter by category"
              className="rounded-xl border border-border bg-surface-elevated px-3 py-1.5 text-xs text-ink"
            >
              <option value="All">All categories</option>
              {ACADEMIC_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              aria-label="Filter by department"
              className="rounded-xl border border-border bg-surface-elevated px-3 py-1.5 text-xs text-ink"
            >
              {departments.map((d) => (
                <option key={d} value={d}>{d === 'All' ? 'All departments' : d}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <ServiceLoading label="Loading academic calendar..." />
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
                        <div
                          key={ev.id}
                          title={`${ev.title} (${ev.category})`}
                          className="truncate rounded bg-blue-600/15 px-1 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300"
                        >
                          {ev.title}
                        </div>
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
        ) : viewMode === 'week' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const next = new Date(cursor);
                  next.setDate(cursor.getDate() - 7);
                  setCursor(next);
                }}
                className="rounded-lg border border-border px-2.5 py-1 text-xs text-ink-muted hover:text-ink"
              >
                Previous week
              </button>
              <span className="text-xs font-semibold text-ink">
                {weekDays[0].toLocaleDateString()} – {weekDays[6].toLocaleDateString()}
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = new Date(cursor);
                  next.setDate(cursor.getDate() + 7);
                  setCursor(next);
                }}
                className="rounded-lg border border-border px-2.5 py-1 text-xs text-ink-muted hover:text-ink"
              >
                Next week
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
              {weekDays.map((d) => {
                const dayEvents = eventsOnDay(d);
                return (
                  <div key={d.toISOString()} className="rounded-xl border border-border bg-surface-elevated p-3">
                    <p className="text-xs font-semibold text-ink">
                      {d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {dayEvents.length === 0 ? (
                        <p className="text-[11px] text-ink-subtle">No events</p>
                      ) : (
                        dayEvents.map((ev) => (
                          <div key={ev.id} className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-2 text-[11px]">
                            <p className="font-semibold text-ink">{ev.title}</p>
                            <p className="text-ink-subtle">{ev.category}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <ServiceEmpty
            message="No academic calendar entries published yet"
            hint="Administrators can add semester dates, exams, holidays, and upload calendar PDFs from the Admin Console."
          />
        ) : (
          <div className="space-y-2.5">
            {filtered.map((ev) => (
              <article key={ev.id} className="rounded-2xl border border-border bg-surface-elevated p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">{ev.title}</h3>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      {new Date(ev.start_at).toLocaleDateString()} – {new Date(ev.end_at).toLocaleDateString()} · {ev.department}
                    </p>
                  </div>
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent">
                    {ev.category}
                  </span>
                </div>
                {ev.description && <p className="mt-2 text-xs text-ink-muted">{ev.description}</p>}
                {ev.attachment_path && (
                  <button
                    type="button"
                    onClick={() => void openAttachment(ev)}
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
    </ServiceShell>
  );
}
