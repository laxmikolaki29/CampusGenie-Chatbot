import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookMarked, Download, Search } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type {
  BookReservationRecord,
  LibraryBookRecord,
  LibraryInfoRecord,
} from '../../types/collegeServices';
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
  const [reservations, setReservations] = useState<BookReservationRecord[]>([]);
  const [info, setInfo] = useState<LibraryInfoRecord | null>(null);
  const [tab, setTab] = useState<'catalog' | 'reservations' | 'rules'>('catalog');
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('All');
  const [loading, setLoading] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const [bRes, rRes, iRes] = await Promise.all([
        supabase.from('library_books').select('*').order('title', { ascending: true }),
        supabase
          .from('book_reservations')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        supabase.from('library_info').select('*').eq('id', 1).maybeSingle(),
      ]);
      if (isTableMissingError(bRes.error)) {
        setMissingTable(true);
        return;
      }
      if (bRes.data) setBooks(bRes.data as LibraryBookRecord[]);
      if (rRes.data) setReservations(rRes.data as BookReservationRecord[]);
      if (iRes.data) setInfo(iRes.data as LibraryInfoRecord);
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReserve = async (book: LibraryBookRecord) => {
    if (!supabase || !user) return;
    const { error } = await supabase.from('book_reservations').insert({
      book_id: book.id,
      user_id: user.id,
      status: 'Requested',
    });
    if (error) {
      setNotice({ kind: 'error', text: error.message });
      return;
    }
    setNotice({ kind: 'success', text: `Reservation request submitted for "${book.title}".` });
    await load();
  };

  const handleCancelReservation = async (id: string) => {
    if (!supabase || !user) return;
    const { error } = await supabase
      .from('book_reservations')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);
    if (!error) {
      setNotice({ kind: 'success', text: 'Reservation cancelled.' });
      await load();
    }
  };

  const subjects = useMemo(
    () => ['All', ...Array.from(new Set(books.map((b) => b.subject).filter(Boolean))).sort()],
    [books],
  );
  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books.filter((b) => {
      if (subject !== 'All' && b.subject !== subject) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.isbn.toLowerCase().includes(q)
      );
    });
  }, [books, search, subject]);

  return (
    <ServiceShell
      title="Library Services"
      subtitle="Search verified catalog availability, reserve books, and view library rules"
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
            { id: 'catalog', label: 'Book Catalog' },
            { id: 'reservations', label: `My Reservations (${reservations.length})` },
            { id: 'rules', label: 'Timings & Rules' },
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
          <ServiceLoading />
        ) : tab === 'catalog' ? (
          <div className="space-y-4">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by title, author, or ISBN..."
                  className="w-full rounded-xl border border-border bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink"
                />
              </div>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                aria-label="Filter by subject"
                className="rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink"
              >
                {subjects.map((s) => (
                  <option key={s} value={s}>{s === 'All' ? 'All subjects' : s}</option>
                ))}
              </select>
            </div>

            {filteredBooks.length === 0 ? (
              <ServiceEmpty
                message="No books in catalog yet"
                hint="Book availability is strictly pulled from verified database records added by library admins."
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {filteredBooks.map((book) => (
                  <article key={book.id} className="rounded-2xl border border-border bg-surface-elevated p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-ink">{book.title}</h3>
                        <p className="text-xs text-ink-muted">{book.author}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          book.available_copies > 0
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {book.available_copies} / {book.total_copies} available
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-ink-subtle">
                      {book.subject || 'General'} · {book.category}
                      {book.isbn ? ` · ISBN: ${book.isbn}` : ''}
                      {book.shelf_location ? ` · Shelf: ${book.shelf_location}` : ''}
                    </p>
                    <button
                      type="button"
                      disabled={book.available_copies <= 0}
                      onClick={() => void handleReserve(book)}
                      className="mt-3 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {book.available_copies > 0 ? 'Request Reservation' : 'Currently Unavailable'}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : tab === 'reservations' ? (
          reservations.length === 0 ? (
            <ServiceEmpty message="No reservations or issued books found" />
          ) : (
            <div className="space-y-2.5">
              {reservations.map((res) => {
                const book = bookById.get(res.book_id);
                return (
                  <article key={res.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface-elevated p-4">
                    <div>
                      <p className="text-sm font-semibold text-ink">{book?.title ?? 'Library Book'}</p>
                      <p className="text-xs text-ink-subtle">
                        Requested {new Date(res.created_at).toLocaleDateString()}
                        {res.due_date ? ` · Due: ${res.due_date}` : ''}
                      </p>
                      {res.admin_note && <p className="mt-1 text-xs text-ink-muted">{res.admin_note}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusPill status={res.status} />
                      {res.status === 'Requested' && (
                        <button
                          type="button"
                          onClick={() => void handleCancelReservation(res.id)}
                          className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] text-rose-600"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : !info || (!info.timings && !info.rules && !info.announcement && !info.guideline_path) ? (
          <ServiceEmpty
            message="Library timings & rules have not been published yet"
            hint="Library administrators can publish official timings, borrowing rules, and guideline PDFs from the Admin Console."
          />
        ) : (
          <div className="space-y-3 rounded-2xl border border-border bg-surface-elevated p-5 text-sm">
            {info.announcement && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                {info.announcement}
              </div>
            )}
            {info.timings && (
              <div>
                <h3 className="font-semibold text-ink">Library Timings</h3>
                <p className="mt-1 whitespace-pre-wrap text-xs text-ink-muted">{info.timings}</p>
              </div>
            )}
            {info.rules && (
              <div>
                <h3 className="font-semibold text-ink">Borrowing Rules</h3>
                <p className="mt-1 whitespace-pre-wrap text-xs text-ink-muted">{info.rules}</p>
              </div>
            )}
            {info.guideline_path && (
              <button
                type="button"
                onClick={async () => {
                  const url = await openSignedServiceFile('service-public-assets', info.guideline_path!);
                  if (url) window.open(url, '_blank', 'noopener,noreferrer');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {info.guideline_name ?? 'Download Guidelines PDF'}
              </button>
            )}
          </div>
        )}
      </div>
    </ServiceShell>
  );
}
