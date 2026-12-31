import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ClipboardList, Loader2, Upload } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { COMPLAINT_CATEGORIES, COMPLAINT_PRIORITIES } from '../../lib/serviceHelpers';
import type {
  ComplaintCategory,
  ComplaintPriority,
  ComplaintRecord,
} from '../../types/collegeServices';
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
  const [priority, setPriority] = useState<ComplaintPriority>('Medium');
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
        priority,
        description: description.trim(),
        attachment_path: attachmentPath,
        attachment_name: attachmentName,
        status: 'Submitted',
      });

      if (error) {
        setNotice({ kind: 'error', text: error.message });
        return;
      }
      setTitle('');
      setDescription('');
      setFile(null);
      setNotice({ kind: 'success', text: 'Complaint submitted privately. Only you and authorized admins can view it.' });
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
      setNotice({ kind: 'error', text: error.message });
      return;
    }
    setFollowupDrafts((p) => ({ ...p, [item.id]: '' }));
    setNotice({ kind: 'success', text: 'Additional information added.' });
    await load();
  };

  return (
    <ServiceShell
      title="Complaint Management"
      subtitle="Submit and track private campus grievances securely"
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
            Strict privacy: complaints are visible only to you and authorized administrators.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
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
            <div>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ComplaintPriority)}
                aria-label="Complaint priority"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              >
                {COMPLAINT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p} Priority</option>
                ))}
              </select>
            </div>
            <div className="flex items-center">
              <label className="flex w-full cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-border bg-surface px-3 py-2 text-xs text-ink-muted hover:border-accent/40">
                <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{file ? file.name : 'Attach evidence (optional)'}</span>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="sr-only"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
            <div className="sm:col-span-3">
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the issue clearly..."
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
          <h2 className="text-sm font-semibold text-ink">My Complaints</h2>
          {loading ? (
            <ServiceLoading />
          ) : items.length === 0 ? (
            <ServiceEmpty message="No complaints submitted" />
          ) : (
            items.map((item) => (
              <article key={item.id} className="rounded-2xl border border-border bg-surface-elevated p-4 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                    <p className="text-xs text-ink-subtle">
                      {item.category} · {item.priority} Priority
                      {item.assigned_department ? ` · Assigned: ${item.assigned_department}` : ''}
                      {' · '}
                      {new Date(item.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusPill status={item.status} />
                </div>
                <p className="text-xs leading-relaxed text-ink-muted">{item.description}</p>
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
                {item.admin_response && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-ink">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">Admin Response</p>
                    <p className="mt-1 whitespace-pre-wrap text-ink-muted">{item.admin_response}</p>
                  </div>
                )}
                {item.student_followup && (
                  <div className="rounded-xl border border-border bg-surface p-3 text-xs">
                    <p className="font-semibold text-ink">Your Follow-up Notes</p>
                    <p className="mt-1 whitespace-pre-wrap text-ink-muted">{item.student_followup}</p>
                  </div>
                )}
                {!['Closed', 'Rejected'].includes(item.status) && (
                  <div className="flex gap-2 pt-1">
                    <input
                      value={followupDrafts[item.id] ?? ''}
                      onChange={(e) => setFollowupDrafts((p) => ({ ...p, [item.id]: e.target.value }))}
                      placeholder="Add additional information..."
                      className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => void submitFollowup(item)}
                      className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent/40 hover:text-accent"
                    >
                      Add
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
