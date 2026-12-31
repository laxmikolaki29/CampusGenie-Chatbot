import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Mail, MapPin, Search, Users, X } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type { FacultyRecord } from '../../types/collegeServices';
import {
  isTableMissingError,
  MissingMigrationBanner,
  openSignedServiceFile,
  ServiceEmpty,
  ServiceLoading,
  ServiceShell,
  type ServiceViewNavProps,
} from './ServiceShared';

export function FacultyDirectoryView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [faculty, setFaculty] = useState<FacultyRecord[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('All');
  const [desig, setDesig] = useState('All');
  const [selected, setSelected] = useState<FacultyRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [missingTable, setMissingTable] = useState(false);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const { data, error } = await supabase
        .from('faculty_directory')
        .select('*')
        .eq('is_active', true)
        .order('full_name', { ascending: true });
      if (isTableMissingError(error)) {
        setMissingTable(true);
        return;
      }
      if (data) {
        const list = data as FacultyRecord[];
        setFaculty(list);
        const urlMap: Record<string, string> = {};
        await Promise.all(
          list
            .filter((f) => f.photo_path)
            .map(async (f) => {
              const url = await openSignedServiceFile('service-public-assets', f.photo_path!);
              if (url) urlMap[f.id] = url;
            }),
        );
        setPhotoUrls(urlMap);
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const departments = useMemo(
    () => ['All', ...Array.from(new Set(faculty.map((f) => f.department).filter(Boolean))).sort()],
    [faculty],
  );
  const designations = useMemo(
    () => ['All', ...Array.from(new Set(faculty.map((f) => f.designation).filter(Boolean))).sort()],
    [faculty],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faculty.filter((f) => {
      if (dept !== 'All' && f.department !== dept) return false;
      if (desig !== 'All' && f.designation !== desig) return false;
      if (!q) return true;
      return (
        f.full_name.toLowerCase().includes(q) ||
        f.department.toLowerCase().includes(q) ||
        f.specialization.toLowerCase().includes(q)
      );
    });
  }, [faculty, search, dept, desig]);

  return (
    <ServiceShell
      title="Faculty Directory"
      subtitle="Verified department faculty profiles and consultation hours"
      icon={Users}
      loading={loading}
      onRefresh={() => void load()}
      {...props}
    >
      <div className="space-y-4">
        {missingTable && <MissingMigrationBanner />}

        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or specialization..."
              className="w-full rounded-xl border border-border bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink"
            />
          </div>
          <select
            value={dept}
            onChange={(e) => setDept(e.target.value)}
            aria-label="Filter by department"
            className="rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink"
          >
            {departments.map((d) => (
              <option key={d} value={d}>{d === 'All' ? 'All departments' : d}</option>
            ))}
          </select>
          <select
            value={desig}
            onChange={(e) => setDesig(e.target.value)}
            aria-label="Filter by designation"
            className="rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink"
          >
            {designations.map((d) => (
              <option key={d} value={d}>{d === 'All' ? 'All designations' : d}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <ServiceLoading />
        ) : filtered.length === 0 ? (
          <ServiceEmpty
            message="No faculty profiles published yet"
            hint="Only institution-approved faculty information added by administrators appears here."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((f) => (
              <article
                key={f.id}
                onClick={() => setSelected(f)}
                className="cursor-pointer rounded-2xl border border-border bg-surface-elevated p-4 transition hover:border-accent/40"
              >
                <div className="flex items-center gap-3">
                  {photoUrls[f.id] ? (
                    <img
                      src={photoUrls[f.id]}
                      alt={f.full_name}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-border"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
                      {f.full_name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-ink">{f.full_name}</h2>
                    <p className="truncate text-xs text-accent">{f.designation}</p>
                    <p className="truncate text-[11px] text-ink-subtle">{f.department}</p>
                  </div>
                </div>
                {f.specialization && (
                  <p className="mt-3 line-clamp-2 text-xs text-ink-muted">{f.specialization}</p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                {photoUrls[selected.id] ? (
                  <img
                    src={photoUrls[selected.id]}
                    alt={selected.full_name}
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 rounded-full object-cover ring-1 ring-border"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent">
                    {selected.full_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="text-base font-semibold text-ink">{selected.full_name}</h2>
                  <p className="text-xs font-medium text-accent">{selected.designation}</p>
                  <p className="text-xs text-ink-subtle">{selected.department}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-1 text-ink-muted hover:text-ink"
                aria-label="Close profile"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 space-y-2 text-xs text-ink-muted">
              {selected.qualification && (
                <p><strong className="text-ink">Qualification:</strong> {selected.qualification}</p>
              )}
              {selected.specialization && (
                <p><strong className="text-ink">Specialization:</strong> {selected.specialization}</p>
              )}
              {selected.official_email && (
                <p className="flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  {selected.official_email}
                </p>
              )}
              {selected.office_location && (
                <p className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  {selected.office_location}
                </p>
              )}
              {selected.consultation_hours && (
                <p className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  {selected.consultation_hours}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </ServiceShell>
  );
}
