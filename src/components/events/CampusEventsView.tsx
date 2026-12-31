import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, MapPin, Search, Users } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type { EnhancedEventRecord } from '../../types/collegeServices';
import {
  openSignedServiceFile,
  ServiceEmpty,
  ServiceLoading,
  ServiceShell,
  type ServiceViewNavProps,
} from '../services/ServiceShared';

export function CampusEventsView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();

  const [events, setEvents] = useState<EnhancedEventRecord[]>([]);
  const [bannerUrls, setBannerUrls] = useState<Record<string, string>>({});
  const [regCounts, setRegCounts] = useState<Record<string, number>>({});
  const [myRegisteredIds, setMyRegisteredIds] = useState<Set<string>>(new Set());
  const [timeTab, setTimeTab] = useState<'upcoming' | 'past' | 'registered'>('upcoming');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const loadEvents = useCallback(async () => {
    if (!supabase || !user) {
      setEvents([]);
      return;
    }
    setLoading(true);
    try {
      const [evRes, regRes, countRes] = await Promise.all([
        supabase
          .from('events')
          .select('*')
          .eq('status', 'published')
          .order('event_date', { ascending: true }),
        supabase
          .from('event_registrations')
          .select('event_id, status')
          .eq('user_id', user.id)
          .eq('status', 'registered'),
        supabase.rpc('get_event_registration_counts'),
      ]);

      if (evRes.data) {
        const list = evRes.data as EnhancedEventRecord[];
        setEvents(list);
        const bMap: Record<string, string> = {};
        await Promise.all(
          list
            .filter((ev) => ev.banner_path)
            .map(async (ev) => {
              const url = await openSignedServiceFile('service-public-assets', ev.banner_path!);
              if (url) bMap[ev.id] = url;
            }),
        );
        setBannerUrls(bMap);
      }

      if (regRes.data) {
        setMyRegisteredIds(new Set(regRes.data.map((r) => r.event_id as string)));
      }
      if (Array.isArray(countRes.data)) {
        const cMap: Record<string, number> = {};
        for (const row of countRes.data as Array<{ event_id: string; registered_count: number }>) {
          cMap[row.event_id] = Number(row.registered_count) || 0;
        }
        setRegCounts(cMap);
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleRegister = async (eventId: string) => {
    if (!supabase || !user) return;
    setBusyEventId(eventId);
    setNotice(null);
    try {
      const { error } = await supabase.rpc('register_for_event', { p_event_id: eventId });
      if (error) {
        setNotice({ kind: 'error', text: error.message });
        return;
      }
      setNotice({ kind: 'success', text: 'Registration confirmed!' });
      await loadEvents();
    } finally {
      setBusyEventId(null);
    }
  };

  const handleCancel = async (eventId: string) => {
    if (!supabase || !user) return;
    setBusyEventId(eventId);
    setNotice(null);
    try {
      const { error } = await supabase
        .from('event_registrations')
        .delete()
        .eq('event_id', eventId)
        .eq('user_id', user.id);
      if (error) {
        setNotice({ kind: 'error', text: error.message });
        return;
      }
      setNotice({ kind: 'success', text: 'Registration cancelled.' });
      await loadEvents();
    } finally {
      setBusyEventId(null);
    }
  };

  const now = Date.now();
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      const evTime = Date.parse(ev.event_date);
      if (timeTab === 'upcoming' && evTime < now) return false;
      if (timeTab === 'past' && evTime >= now) return false;
      if (timeTab === 'registered' && !myRegisteredIds.has(ev.id)) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.venue.toLowerCase().includes(q)
      );
    });
  }, [events, timeTab, search, now, myRegisteredIds]);

  return (
    <ServiceShell
      title="Campus Events"
      subtitle="Browse upcoming events, register with live capacity tracking, and view past programs"
      icon={CalendarDays}
      loading={loading}
      onRefresh={() => void loadEvents()}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      {...props}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-1 text-xs font-medium">
            {([
              { id: 'upcoming', label: 'Upcoming' },
              { id: 'past', label: 'Past' },
              { id: 'registered', label: `My Events (${myRegisteredIds.size})` },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTimeTab(t.id)}
                className={`rounded-lg px-3 py-1 transition ${
                  timeTab === t.id ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, venue..."
              className="w-full rounded-xl border border-border bg-surface-elevated py-1.5 pl-9 pr-3 text-xs text-ink"
            />
          </div>
        </div>

        {loading ? (
          <ServiceLoading label="Loading campus events..." />
        ) : filtered.length === 0 ? (
          <ServiceEmpty
            message={
              timeTab === 'registered'
                ? 'You have not registered for any events yet'
                : 'No published events match this view'
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filtered.map((ev) => {
              const isRegistered = myRegisteredIds.has(ev.id);
              const registeredCount = regCounts[ev.id] ?? 0;
              const isFull = Boolean(ev.capacity && registeredCount >= ev.capacity);
              const deadlinePassed = Boolean(
                ev.registration_deadline && Date.parse(ev.registration_deadline) < now,
              );
              const canRegister =
                Boolean(ev.registration_enabled) &&
                !isFull &&
                !deadlinePassed &&
                Date.parse(ev.event_date) >= now;

              return (
                <article
                  key={ev.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface-elevated"
                >
                  {bannerUrls[ev.id] && (
                    <img
                      src={bannerUrls[ev.id]}
                      alt={ev.title}
                      referrerPolicy="no-referrer"
                      className="h-40 w-full object-cover"
                    />
                  )}
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h2 className="text-base font-semibold text-ink">{ev.title}</h2>
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent">
                        <CalendarDays className="h-3 w-3" aria-hidden="true" />
                        {new Date(ev.event_date).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-subtle">
                      {new Date(ev.event_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      {ev.organizer ? ` · Organized by ${ev.organizer}` : ''}
                    </p>
                    <p className="mt-2 flex-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
                      {ev.description}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-subtle">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                        {ev.venue}
                      </span>
                      {ev.registration_enabled && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                          {registeredCount}
                          {ev.capacity ? ` / ${ev.capacity}` : ''} registered
                        </span>
                      )}
                    </div>
                    {ev.registration_deadline && (
                      <p className="mt-1 text-[11px] text-ink-subtle">
                        Deadline: {new Date(ev.registration_deadline).toLocaleString()}
                      </p>
                    )}

                    {ev.registration_enabled && (
                      <div className="mt-4">
                        {isRegistered ? (
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              Registered
                            </span>
                            {Date.parse(ev.event_date) >= now && (
                              <button
                                type="button"
                                disabled={busyEventId === ev.id}
                                onClick={() => void handleCancel(ev.id)}
                                className="rounded-lg border border-rose-500/40 px-3 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={!canRegister || busyEventId === ev.id}
                            onClick={() => void handleRegister(ev.id)}
                            className="w-full rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isFull
                              ? 'Full Capacity'
                              : deadlinePassed
                                ? 'Registration Closed'
                                : busyEventId === ev.id
                                  ? 'Registering...'
                                  : 'Register Now'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </ServiceShell>
  );
}
