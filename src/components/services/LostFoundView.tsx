import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Search, SearchCheck, Upload } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { LOST_FOUND_CATEGORIES } from '../../lib/serviceHelpers';
import type {
  LostFoundCategory,
  LostFoundItemRecord,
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

export function LostFoundView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [items, setItems] = useState<LostFoundItemRecord[]>([]);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [catFilter, setCatFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Submission form state
  const [itemType, setItemType] = useState<'lost' | 'found'>('lost');
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<LostFoundCategory>('Electronics');
  const [description, setDescription] = useState('');
  const [approxDate, setApproxDate] = useState('');
  const [location, setLocation] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);

  // Claim state
  const [claimItemId, setClaimItemId] = useState<string | null>(null);
  const [claimProof, setClaimProof] = useState('');

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const { data, error } = await supabase
        .from('lost_found_items')
        .select('*')
        .order('created_at', { ascending: false });
      if (isTableMissingError(error)) {
        setMissingTable(true);
        return;
      }
      if (data) {
        const list = data as LostFoundItemRecord[];
        setItems(list);
        const map: Record<string, string> = {};
        await Promise.all(
          list
            .filter((i) => i.photo_path)
            .map(async (i) => {
              const url = await openSignedServiceFile('service-public-assets', i.photo_path!);
              if (url) map[i.id] = url;
            }),
        );
        setPhotoUrls(map);
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    setSubmitting(true);
    setNotice(null);
    try {
      let photoPath: string | null = null;
      if (photo) {
        const up = await uploadServiceAttachment({
          bucket: 'service-public-assets',
          ownerId: user.id,
          folder: 'lost-found',
          file: photo,
          allowedExtensions: ['jpg', 'jpeg', 'png', 'webp'],
        });
        if ('error' in up) {
          setNotice({ kind: 'error', text: up.error });
          return;
        }
        photoPath = up.path;
      }

      const { error } = await supabase.from('lost_found_items').insert({
        user_id: user.id,
        item_type: itemType,
        item_name: itemName.trim(),
        category,
        description: description.trim(),
        approx_date: approxDate,
        location: location.trim(),
        photo_path: photoPath,
        status: 'Pending Approval',
      });

      if (error) {
        setNotice({ kind: 'error', text: error.message });
        return;
      }
      setItemName('');
      setDescription('');
      setApproxDate('');
      setLocation('');
      setPhoto(null);
      setShowForm(false);
      setNotice({ kind: 'success', text: 'Report submitted for admin approval.' });
      await load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaim = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !claimItemId) return;
    const { error } = await supabase.from('lost_found_claims').insert({
      item_id: claimItemId,
      claimant_id: user.id,
      proof_description: claimProof.trim(),
      status: 'Pending',
    });
    if (error) {
      setNotice({
        kind: 'error',
        text: error.code === '23505' ? 'You already submitted a claim for this item.' : error.message,
      });
      return;
    }
    setClaimItemId(null);
    setClaimProof('');
    setNotice({ kind: 'success', text: 'Claim submitted for admin verification.' });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => {
      if (typeFilter !== 'all' && i.item_type !== typeFilter) return false;
      if (catFilter !== 'All' && i.category !== catFilter) return false;
      if (!q) return true;
      return (
        i.item_name.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.location.toLowerCase().includes(q)
      );
    });
  }, [items, typeFilter, catFilter, search]);

  return (
    <ServiceShell
      title="Lost & Found"
      subtitle="Report misplaced belongings or claim found items safely"
      icon={SearchCheck}
      loading={loading}
      onRefresh={() => void load()}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      headerAction={
        user && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
          >
            {showForm ? 'Close Form' : 'Report Item'}
          </button>
        )
      }
      {...props}
    >
      <div className="space-y-4">
        {missingTable && <MissingMigrationBanner />}

        {showForm && (
          <form
            onSubmit={(e) => void handleReport(e)}
            className="space-y-3 rounded-2xl border border-border bg-surface-elevated p-5"
          >
            <h2 className="text-sm font-semibold text-ink">Report Lost or Found Item</h2>
            <p className="text-xs text-ink-subtle">
              Submissions are moderated by admins before appearing publicly. Do not include sensitive personal numbers.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={itemType}
                onChange={(e) => setItemType(e.target.value as 'lost' | 'found')}
                aria-label="Report type"
                className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              >
                <option value="lost">I Lost an Item</option>
                <option value="found">I Found an Item</option>
              </select>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as LostFoundCategory)}
                aria-label="Item category"
                className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              >
                {LOST_FOUND_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Item name (e.g., Blue water bottle)"
                className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
              <input
                required
                type="date"
                value={approxDate}
                onChange={(e) => setApproxDate(e.target.value)}
                className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
              <input
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Campus location (e.g., BCA Lab 2)"
                className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink sm:col-span-2"
              />
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe visible details without exposing private IDs..."
                className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink sm:col-span-2"
              />
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-surface px-3 py-2 text-xs text-ink-muted sm:col-span-2">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{photo ? photo.name : 'Upload item photo (optional — JPG/PNG/WEBP, max 10 MB)'}</span>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp"
                  className="sr-only"
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Submit for Approval
            </button>
          </form>
        )}

        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-1 text-xs font-medium">
            {(['all', 'lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-lg px-3 py-1 capitalize transition ${
                  typeFilter === t ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl border border-border bg-surface-elevated px-3 py-1.5 text-xs text-ink"
          >
            <option value="All">All categories</option>
            {LOST_FOUND_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items or locations..."
              className="w-full rounded-xl border border-border bg-surface-elevated py-1.5 pl-9 pr-3 text-xs text-ink"
            />
          </div>
        </div>

        {loading ? (
          <ServiceLoading />
        ) : filtered.length === 0 ? (
          <ServiceEmpty message="No lost or found listings match your filter" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((item) => (
              <article key={item.id} className="flex flex-col rounded-2xl border border-border bg-surface-elevated p-4">
                {photoUrls[item.id] && (
                  <img
                    src={photoUrls[item.id]}
                    alt={item.item_name}
                    referrerPolicy="no-referrer"
                    className="mb-3 h-36 w-full rounded-xl object-cover"
                  />
                )}
                <div className="flex items-start justify-between gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${item.item_type === 'lost' ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300' : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'}`}>
                    {item.item_type}
                  </span>
                  <StatusPill status={item.status} />
                </div>
                <h3 className="mt-2 text-sm font-semibold text-ink">{item.item_name}</h3>
                <p className="text-[11px] text-ink-subtle">
                  {item.category} · {item.location} · {item.approx_date}
                </p>
                <p className="mt-2 flex-1 text-xs text-ink-muted">{item.description}</p>
                {item.item_type === 'found' && item.status === 'Published' && item.user_id !== user?.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setClaimItemId(item.id);
                      setClaimProof('');
                    }}
                    className="mt-3 w-full rounded-lg border border-accent/40 bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent hover:text-white"
                  >
                    Submit Claim
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>

      {claimItemId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setClaimItemId(null)}
        >
          <form
            onSubmit={(e) => void handleClaim(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-xl"
          >
            <h2 className="text-base font-semibold text-ink">Submit Ownership Claim</h2>
            <p className="text-xs text-ink-muted">
              Describe unique details that prove this item belongs to you. Claims are verified privately by admins.
            </p>
            <textarea
              required
              rows={3}
              value={claimProof}
              onChange={(e) => setClaimProof(e.target.value)}
              placeholder="e.g., Sticker color, initials inside, lock screen description..."
              className="w-full rounded-xl border border-border bg-surface-elevated p-3 text-sm text-ink"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setClaimItemId(null)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-ink-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white"
              >
                Send Claim
              </button>
            </div>
          </form>
        </div>
      )}
    </ServiceShell>
  );
}
