import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookMarked, Download, Search } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { deriveLibraryAvailabilityStatus } from '../../lib/serviceHelpers';
import type { LibraryBookRecord, LibraryInfoRecord } from '../../types/collegeServices';
import {
  isTableMissingError,
  MissingMigrationBanner,
  openSignedServiceFile,
  ServiceEmpty,
  ServiceLoading,
  ServiceShell,
  StatusPill,
  type ServiceViewNavProps,
} from './ServiceShared';

export function LibraryServicesView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [books, setBooks] = useState<LibraryBookRecord[]>([]);
  const [info, setInfo] = useState<LibraryInfoRecord | null>(null);
  const [tab, setTab] = useState<'catalog' | 'info'>('catalog');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const [bRes, iRes] = await Promise.all([
        supabase.from('library_books').select('*').order('title', { ascending: true }),
        supabase.from('library_info').select('*').eq('id', 1).maybeSingle(),
      ]);
      if (isTableMissingError(bRes.error)) {
        setMissingTable(true);
        return;
      }
      if (bRes.data) setBooks(bRes.data as LibraryBookRecord[]);
      if (iRes.data) setInfo(iRes.data as LibraryInfoRecord);
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(() => {
    const vals = new Set<string>();
    for (const b of books) {
      if (b.subject) vals.add(b.subject);
      if (b.category && b.category !== b.subject) vals.add(b.category);
    }
    return ['All', ...Array.from(vals).sort()];
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      if (category !== 'All' && b.subject !== category && b.category !== category) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.isbn.toLowerCase().includes(q)
      );
    });
  }, [books, search, category]);

  const hasLibraryInfo = Boolean(
    info &&
      (info.timings ||
        info.rules ||
        info.borrowing_guidelines ||
        info.resources ||
        info.announcement ||
        info.guideline_path),
  );

  return (
    <ServiceShell
      title="Library Services"
      subtitle="Search the library catalogue, check availability, and view opening hours & guidelines"
      icon={BookMarked}
      loading={loading}
      onRefresh={() => void load()}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      {...props}
    >
      <div className="space-y-4">
        {missingTable && <MissingMigrationBanner />}

        <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-1 text-xs font-medium">
          {([
            { id: 'catalog', label: 'Search Books' },
            { id: 'info', label: 'Library Information' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1 transition ${
                tab === t.id ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <ServiceLoading label="Loading library data..." />
        ) : tab === 'catalog' ? (
          <div className="space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by book title, author, or ISBN..."
                  className="w-full rounded-xl border border-border bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink"
                />
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Filter by subject or category"
                className="rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink"
              >
                {categories.map((s) => (
                  <option key={s} value={s}>{s === 'All' ? 'All subjects / categories' : s}</option>
                ))}
              </select>
            </div>

            {filteredBooks.length === 0 ? (
              <ServiceEmpty
                message={books.length === 0 ? 'No books have been added to the library catalogue yet' : 'No matching books found'}
                hint="Only verified book records and availability maintained by the administrator appear here."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredBooks.map((book) => {
                  const status = deriveLibraryAvailabilityStatus(
                    book.available_copies,
                    book.availability_status,
                  );
                  return (
                    <article key={book.id} className="rounded-2xl border border-border bg-surface-elevated p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-ink">{book.title}</h3>
                          <p className="text-xs text-ink-muted">{book.author}</p>
                        </div>
                        <StatusPill status={status} />
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-subtle">
                        <span>{book.subject || book.category || 'General'}</span>
                        {book.isbn && <span>ISBN: {book.isbn}</span>}
                        <span>
                          Copies available: <strong className="text-ink">{book.available_copies}</strong> / {book.total_copies}
                        </span>
                        {book.shelf_location && <span>Shelf: {book.shelf_location}</span>}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : !hasLibraryInfo || !info ? (
          <ServiceEmpty
            message="Library information has not been published yet"
            hint="The administrator can add library opening hours, rules, borrowing guidelines, resources, announcements, and PDF guidelines from the Admin Console."
          />
        ) : (
          <div className="space-y-4 rounded-2xl border border-border bg-surface-elevated p-5 text-sm">
            {info.announcement && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                <span className="font-semibold">Announcement: </span>
                {info.announcement}
              </div>
            )}
            {info.timings && (
              <div>
                <h3 className="font-semibold text-ink">Library Opening Hours</h3>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink-muted">{info.timings}</p>
              </div>
            )}
            {info.rules && (
              <div>
                <h3 className="font-semibold text-ink">Library Rules</h3>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink-muted">{info.rules}</p>
              </div>
            )}
            {info.borrowing_guidelines && (
              <div>
                <h3 className="font-semibold text-ink">Borrowing Guidelines</h3>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink-muted">{info.borrowing_guidelines}</p>
              </div>
            )}
            {info.resources && (
              <div>
                <h3 className="font-semibold text-ink">Available Library Resources</h3>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink-muted">{info.resources}</p>
              </div>
            )}
            {info.guideline_path && (
              <button
                type="button"
                onClick={async () => {
                  const url = await openSignedServiceFile('service-public-assets', info.guideline_path!);
                  if (!url) {
                    setNotice({ kind: 'error', text: 'Could not open library guidelines PDF.' });
                    return;
                  }
                  window.open(url, '_blank', 'noopener,noreferrer');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download {info.guideline_name ?? 'Library Guidelines PDF'}
              </button>
            )}
          </div>
        )}
      </div>
    </ServiceShell>
  );
}
