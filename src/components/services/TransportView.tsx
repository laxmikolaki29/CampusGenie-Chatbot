import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bus, Clock, Info, MapPin, Search } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type { TransportRouteRecord, TransportStopRecord } from '../../types/collegeServices';
import {
  isTableMissingError,
  MissingMigrationBanner,
  ServiceEmpty,
  ServiceLoading,
  ServiceShell,
  type ServiceViewNavProps,
} from './ServiceShared';

export function TransportView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [routes, setRoutes] = useState<TransportRouteRecord[]>([]);
  const [stopsByRoute, setStopsByRoute] = useState<Record<string, TransportStopRecord[]>>({});
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('All');
  const [loading, setLoading] = useState(false);
  const [missingTable, setMissingTable] = useState(false);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const [rRes, sRes] = await Promise.all([
        supabase
          .from('transport_routes')
          .select('*')
          .eq('is_active', true)
          .order('route_number', { ascending: true }),
        supabase
          .from('transport_stops')
          .select('*')
          .order('stop_order', { ascending: true }),
      ]);
      if (isTableMissingError(rRes.error)) {
        setMissingTable(true);
        return;
      }
      if (rRes.data) setRoutes(rRes.data as TransportRouteRecord[]);
      if (sRes.data) {
        const grouped: Record<string, TransportStopRecord[]> = {};
        for (const s of sRes.data as TransportStopRecord[]) {
          grouped[s.route_id] = [...(grouped[s.route_id] ?? []), s];
        }
        setStopsByRoute(grouped);
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const areas = useMemo(
    () => ['All', ...Array.from(new Set(routes.map((r) => r.area).filter(Boolean))).sort()],
    [routes],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return routes.filter((r) => {
      if (area !== 'All' && r.area !== area) return false;
      if (!q) return true;
      const stopText = (stopsByRoute[r.id] ?? []).map((s) => s.stop_name).join(' ').toLowerCase();
      return (
        r.route_number.toLowerCase().includes(q) ||
        r.route_name.toLowerCase().includes(q) ||
        r.pickup_location.toLowerCase().includes(q) ||
        r.drop_location.toLowerCase().includes(q) ||
        stopText.includes(q)
      );
    });
  }, [routes, stopsByRoute, search, area]);

  return (
    <ServiceShell
      title="Transport Information"
      subtitle="Admin-managed college bus routes, stops, and daily schedules"
      icon={Bus}
      loading={loading}
      onRefresh={() => void load()}
      {...props}
    >
      <div className="space-y-4">
        {missingTable && <MissingMigrationBanner />}

        <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-elevated px-3.5 py-2.5 text-xs text-ink-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span>
            Displays official schedules published by transport administrators. Live GPS bus tracking is not connected.
          </span>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search route number, stop, pickup, or drop location..."
              className="w-full rounded-xl border border-border bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink"
            />
          </div>
          <select
            value={area}
            onChange={(e) => setArea(e.target.value)}
            aria-label="Filter routes by area"
            className="rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink"
          >
            {areas.map((a) => (
              <option key={a} value={a}>{a === 'All' ? 'All areas' : a}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <ServiceLoading />
        ) : filtered.length === 0 ? (
          <ServiceEmpty
            message="No bus routes published yet"
            hint="Transport routes and stop timings added by administrators will appear here."
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((r) => {
              const stops = stopsByRoute[r.id] ?? [];
              return (
                <article key={r.id} className="rounded-2xl border border-border bg-surface-elevated p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="rounded-full bg-blue-600/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                        Route {r.route_number}
                      </span>
                      <h2 className="mt-1.5 text-base font-semibold text-ink">{r.route_name}</h2>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        <MapPin className="mr-1 inline h-3 w-3 text-accent" aria-hidden="true" />
                        {r.pickup_location} → {r.drop_location}
                        {r.area ? ` · ${r.area}` : ''}
                      </p>
                    </div>
                    {r.bus_info && (
                      <span className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-ink-muted">
                        {r.bus_info}
                      </span>
                    )}
                  </div>

                  {r.schedule_note && (
                    <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                      {r.schedule_note}
                    </p>
                  )}

                  {r.announcement && (
                    <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-200">
                      {r.announcement}
                    </p>
                  )}

                  {stops.length > 0 && (
                    <div className="border-t border-border pt-3">
                      <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
                        Stop Sequence
                      </p>
                      <ol className="flex flex-wrap gap-2">
                        {stops.map((s) => (
                          <li
                            key={s.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs"
                          >
                            <span className="font-semibold text-ink">{s.stop_name}</span>
                            {s.stop_time && <span className="text-ink-subtle">({s.stop_time})</span>}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </ServiceShell>
  );
}
