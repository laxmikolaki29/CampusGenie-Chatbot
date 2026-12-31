import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Download, FileText, Megaphone, Pin, Search, X } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { NOTICE_CATEGORIES, isNoticeCurrentlyVisible } from '../../lib/serviceHelpers';
import type { NoticeRecord } from '../../types/collegeServices';
import {
  isTableMissingError,
  MissingMigrationBanner,
  openSignedServiceFile,
  ServiceEmpty,
  ServiceLoading,
  ServiceShell,
  type ServiceViewNavProps,
} from './ServiceShared';

function isImageAttachment(nameOrPath: string | null): boolean {
  if (!nameOrPath) return false;
  return /\.(jpg|jpeg|png|webp)$/i.test(nameOrPath);
}

export function NoticeBoardView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [notices, setNotices] = useState<NoticeRecord[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<NoticeRecord | null>(null);
  const [selectedAttachmentUrl, setSelectedAttachmentUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const [nRes, rRes] = await Promise.all([
        supabase
          .from('notices')
          .select('*')
          .eq('status', 'published')
          .order('is_pinned', { ascending: false })
          .order('publish_at', { ascending: false }),
        supabase.from('notice_reads').select('notice_id').eq('user_id', user.id),
      ]);
      if (isTableMissingError(nRes.error)) {
        setMissingTable(true);
        return;
      }
      if (nRes.data) {
        setNotices((nRes.data as NoticeRecord[]).filter((n) => isNoticeCurrentlyVisible(n)));
      }
      if (rRes.data) {
        setReadIds(new Set(rRes.data.map((row) => row.notice_id as string)));
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const openNoticeDetails = async (item: NoticeRecord) => {
    setSelected(item);
    setSelectedAttachmentUrl(null);
    if (item.attachment_path) {
      const url = await openSignedServiceFile('service-public-assets', item.attachment_path);
      if (url) setSelectedAttachmentUrl(url);
    }
    if (!supabase || !user || readIds.has(item.id)) return;
    const { error } = await supabase
      .from('notice_reads')
      .upsert({ notice_id: item.id, user_id: user.id }, { onConflict: 'notice_id,user_id' });
    if (!error) {
      setReadIds((prev) => new Set(prev).add(item.id));
    }
  };

  const openAttachment = async (item: NoticeRecord) => {
    if (!item.attachment_path) return;
    const url = await openSignedServiceFile('service-public-assets', item.attachment_path);
    if (!url) {
      setNotice({ kind: 'error', text: 'Could not open attachment. Try refreshing.' });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notices.filter((n) => {
      if (category !== 'All' && n.category !== category) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.department_target.toLowerCase().includes(q)
      );
    });
  }, [notices, category, search]);

  const pinnedCount = useMemo(
    () => notices.filter((n) => n.is_pinned || n.category === 'Important Announcements').length,
    [notices],
  );

  return (
    <ServiceShell
      title="Notice Board"
      subtitle="Official published announcements, circulars, and pinned college notices"
      icon={Megaphone}
      loading={loading}
      onRefresh={() => void load()}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      {...props}
    >
      <div className="space-y-4">
        {missingTable && <MissingMigrationBanner />}

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notices by title, description, or department..."
              className="w-full rounded-xl border border-border bg-surface-elevated py-2 pl-9 pr-3 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter notices by category"
            className="rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="All">All categories</option>
            {NOTICE_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        {pinnedCount > 0 && category === 'All' && !search.trim() && (
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 px-3.5 py-2 text-xs text-blue-800 dark:text-blue-200">
            Showing {pinnedCount} pinned / important announcement{pinnedCount === 1 ? '' : 's'} at the top.
          </div>
        )}

        {loading ? (
          <ServiceLoading label="Loading published notices..." />
        ) : filtered.length === 0 ? (
          <ServiceEmpty
            message="No published notices available"
            hint="Only active, non-expired official notices published by the administrator appear here."
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const isRead = readIds.has(item.id);
              const isImportant = item.is_pinned || item.category === 'Important Announcements';
              return (
                <article
                  key={item.id}
                  onClick={() => void openNoticeDetails(item)}
                  className={`cursor-pointer rounded-2xl border p-4 transition hover:border-accent/40 sm:p-5 ${
                    isImportant
                      ? 'border-blue-500/35 bg-blue-500/5'
                      : 'border-border bg-surface-elevated'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.is_pinned && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-600/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-blue-700 dark:text-blue-300">
                          <Pin className="h-3 w-3" aria-hidden="true" />
                          Pinned
                        </span>
                      )}
                      {!isRead && (
                        <span className="h-2 w-2 rounded-full bg-accent" title="Unread" aria-label="Unread notice" />
                      )}
                      <h2 className="text-sm font-semibold text-ink sm:text-base">{item.title}</h2>
                    </div>
                    <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
                      {item.category}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-ink-muted sm:text-sm">
                    {item.content}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-subtle">
                    <span>
                      Published {new Date(item.publish_at).toLocaleDateString()}
                      {item.expires_at ? ` · Expires ${new Date(item.expires_at).toLocaleDateString()}` : ''}
                      {item.department_target !== 'All' ? ` · ${item.department_target}` : ''}
                    </span>
                    <div className="flex items-center gap-3">
                      {isRead && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Read
                        </span>
                      )}
                      {item.attachment_path && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void openAttachment(item);
                          }}
                          className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                        >
                          {isImageAttachment(item.attachment_name ?? item.attachment_path) ? (
                            <FileText className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Download className="h-3 w-3" aria-hidden="true" />
                          )}
                          {isImageAttachment(item.attachment_name ?? item.attachment_path) ? 'View Image' : 'Download PDF'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setSelected(null);
            setSelectedAttachmentUrl(null);
          }}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent">
                    {selected.category}
                  </span>
                  {selected.is_pinned && (
                    <span className="rounded-full bg-blue-600/15 px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                      Pinned
                    </span>
                  )}
                </div>
                <h2 className="mt-2 text-lg font-semibold text-ink">{selected.title}</h2>
                <p className="mt-1 text-xs text-ink-subtle">
                  Published: {new Date(selected.publish_at).toLocaleString()}
                  {selected.expires_at ? ` · Valid until: ${new Date(selected.expires_at).toLocaleDateString()}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setSelectedAttachmentUrl(null);
                }}
                aria-label="Close notice"
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-elevated hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-ink">
              {selected.content}
            </div>

            {selected.attachment_path && (
              <div className="mt-5 space-y-3 border-t border-border pt-4">
                {selectedAttachmentUrl && isImageAttachment(selected.attachment_name ?? selected.attachment_path) && (
                  <img
                    src={selectedAttachmentUrl}
                    alt={selected.attachment_name ?? selected.title}
                    className="max-h-80 w-full rounded-xl border border-border object-contain bg-surface-elevated"
                  />
                )}
                <button
                  type="button"
                  onClick={() => void openAttachment(selected)}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Open / Download {selected.attachment_name ?? 'Attachment'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </ServiceShell>
  );
}
