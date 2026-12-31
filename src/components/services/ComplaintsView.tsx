import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ClipboardList, Loader2, Upload } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { COMPLAINT_CATEGORIES, formatServiceError } from '../../lib/serviceHelpers';
import type { ComplaintCategory, ComplaintRecord } from '../../types/collegeServices';
import {
  isTableMissingError,
  MissingMigrationBanner,
  openSignedServiceFile,
  ServiceEmpty,
  ServiceLoading,
  ServiceShell,
  StatusPill,
  uploadServiceAttachment,
  type ServiceViewNavProps,
} from './ServiceShared';

export function ComplaintsView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [items, setItems] = useState<ComplaintRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ComplaintCategory>('Infrastructure');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [followupDrafts, setFollowupDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const { data, error } = await supabase
        .from('complaints')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (isTableMissingError(error)) {
        setMissingTable(true);
        return;
      }
      if (data) setItems(data as ComplaintRecord[]);
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    setSubmitting(true);
    setNotice(null);
    try {
      let attachmentPath: string | null = null;
      let attachmentName: string | null = null;
      if (file) {
        const up = await uploadServiceAttachment({
          bucket: 'service-private-docs',
          ownerId: user.id,
          folder: 'complaints',
          file,
          allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png'],
        });
        if ('error' in up) {
          setNotice({ kind: 'error', text: up.error });
          return;
        }
        attachmentPath = up.path;
        attachmentName = up.name;
      }

      const { error } = await supabase.from('complaints').insert({
        user_id: user.id,
        title: title.trim(),
        category,
        priority: 'Medium',
        description: description.trim(),
        attachment_path: attachmentPath,
        attachment_name: attachmentName,
        status: 'Submitted',
      });

      if (error) {
        setNotice({ kind: 'error', text: formatServiceError(error, 'Could not submit complaint.') });
        return;
      }
      setTitle('');
      setDescription('');
      setFile(null);
      setNotice({
        kind: 'success',
        text: 'Complaint submitted securely. Only you and the administrator can view it.',
      });
      await load();
    } finally {
      setSubmitting(false);
    }
  };

  const submitFollowup = async (item: ComplaintRecord) => {
    const note = (followupDrafts[item.id] ?? '').trim();
    if (!supabase || !user || !note) return;
    const combined = item.student_followup
      ? `${item.student_followup}\n\n[${new Date().toLocaleDateString()}] ${note}`
      : `[${new Date().toLocaleDateString()}] ${note}`;
    const { error } = await supabase
      .from('complaints')
      .update({ student_followup: combined })
      .eq('id', item.id)
      .eq('user_id', user.id);
    if (error) {
      setNotice({ kind: 'error', text: formatServiceError(error, 'Could not add follow-up information.') });
      return;
    }
    setFollowupDrafts((p) => ({ ...p, [item.id]: '' }));
    setNotice({ kind: 'success', text: 'Additional information added to your complaint.' });
    await load();
  };

  return (
    <ServiceShell
      title="Complaint Management"
      subtitle="Submit complaints directly to the Admin and track responses securely"
      icon={ClipboardList}
      loading={loading}
      onRefresh={() => void load()}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      {...props}
    >
      <div className="space-y-6">
        {missingTable && <MissingMigrationBanner />}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3 rounded-2xl border border-border bg-surface-elevated p-5"
        >
          <h2 className="text-sm font-semibold text-ink">Submit a Complaint</h2>
          <p className="text-xs text-ink-subtle">
            Privacy protected: complaints are visible strictly to you and the administrator.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Complaint title"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
                aria-label="Complaint category"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              >
                {COMPLAINT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center">
              <label className="flex w-full cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-border bg-surface px-3 py-2 text-xs text-ink-muted hover:border-accent/40">
                <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{file ? file.name : 'Upload supporting image/PDF (optional)'}</span>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="sr-only"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
            <div className="sm:col-span-2">
              <textarea
                required
                minLength={5}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the problem clearly..."
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Submit Complaint
          </button>
        </form>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">My Submitted Complaints</h2>
          {loading ? (
            <ServiceLoading />
          ) : items.length === 0 ? (
            <ServiceEmpty
              message="No complaints submitted yet"
              hint="Submit a complaint above to notify the administrator."
            />
          ) : (
            items.map((item) => (
              <article key={item.id} className="space-y-2.5 rounded-2xl border border-border bg-surface-elevated p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                    <p className="text-xs text-ink-subtle">
                      {item.category} · Submitted {new Date(item.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusPill status={item.status} />
                </div>

                <p className="whitespace-pre-wrap text-xs leading-relaxed text-ink-muted">{item.description}</p>

                {item.attachment_path && (
                  <button
                    type="button"
                    onClick={async () => {
                      const url = await openSignedServiceFile('service-private-docs', item.attachment_path!);
                      if (url) window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    View attachment ({item.attachment_name ?? 'file'})
                  </button>
                )}

                {item.status === 'Rejected' && item.rejection_reason?.trim() && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3 text-xs text-ink">
                    <p className="font-semibold text-rose-700 dark:text-rose-300">Rejection Explanation</p>
                    <p className="mt-1 whitespace-pre-wrap text-ink-muted">{item.rejection_reason}</p>
                  </div>
                )}

                {item.admin_response && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-ink">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">Admin Response</p>
                    <p className="mt-1 whitespace-pre-wrap text-ink-muted">{item.admin_response}</p>
                  </div>
                )}

                {item.student_followup && (
                  <div className="rounded-xl border border-border bg-surface p-3 text-xs">
                    <p className="font-semibold text-ink">Additional Information You Provided</p>
                    <p className="mt-1 whitespace-pre-wrap text-ink-muted">{item.student_followup}</p>
                  </div>
                )}

                {!['Resolved', 'Rejected'].includes(item.status) && (
                  <div className="flex gap-2 pt-1">
                    <input
                      value={followupDrafts[item.id] ?? ''}
                      onChange={(e) => setFollowupDrafts((p) => ({ ...p, [item.id]: e.target.value }))}
                      placeholder="Provide additional information..."
                      className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => void submitFollowup(item)}
                      className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent/40 hover:text-accent"
                    >
                      Add Info
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      </div>
    </ServiceShell>
  );
}
