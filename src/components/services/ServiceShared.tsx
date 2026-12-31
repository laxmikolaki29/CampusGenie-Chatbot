import type { ReactNode } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogIn,
  Menu,
  PanelLeftOpen,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { statusBadgeTone, validateServiceUploadFile } from '../../lib/serviceHelpers';

export interface ServiceViewNavProps {
  onOpenMobileMenu: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
}

interface ServiceShellProps extends ServiceViewNavProps {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  loading?: boolean;
  onRefresh?: () => void;
  headerAction?: ReactNode;
  notice?: { kind: 'success' | 'error'; text: string } | null;
  onDismissNotice?: () => void;
  requireAuth?: boolean;
  children: ReactNode;
}

export function ServiceShell({
  title,
  subtitle,
  icon: Icon,
  loading = false,
  onRefresh,
  headerAction,
  notice,
  onDismissNotice,
  requireAuth = true,
  onOpenMobileMenu,
  isSidebarCollapsed,
  onToggleSidebarCollapse,
  children,
}: ServiceShellProps) {
  const { user, openAuthModal } = useAuth();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
          {isSidebarCollapsed && (
            <button
              type="button"
              onClick={onToggleSidebarCollapse}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink lg:flex"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <Icon className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-ink sm:text-[15px]">
              {title}
            </h1>
            <p className="hidden truncate text-[11px] text-ink-subtle sm:block">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {headerAction}
          {user && onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label={`Refresh ${title}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink-muted transition hover:text-ink disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>
      </header>

      {notice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
            notice.kind === 'success'
              ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-500/25 bg-rose-500/5 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {notice.kind === 'success' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{notice.text}</span>
          </span>
          {onDismissNotice && (
            <button
              type="button"
              onClick={onDismissNotice}
              className="font-medium opacity-80 hover:opacity-100"
            >
              Dismiss
            </button>
          )}
        </div>
      )}

      <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
        <div className="mx-auto w-full max-w-5xl">
          {requireAuth && !user ? (
            <section className="mx-auto mt-10 max-w-md rounded-2xl border border-border bg-surface-elevated p-7 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent">
                <Icon className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-ink">
                Sign in to access {title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                College Services require authentication so records and student requests remain protected.
              </p>
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Sign in
              </button>
            </section>
          ) : (
            children
          )}
        </div>
      </main>
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusBadgeTone(status)}`}
    >
      {status}
    </span>
  );
}

export function ServiceLoading({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center rounded-2xl border border-border bg-surface-elevated p-10 text-xs text-ink-muted">
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-accent" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ServiceEmpty({
  message,
  hint,
}: {
  message: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-surface-elevated/40 p-10 text-center">
      <p className="text-sm font-medium text-ink">{message}</p>
      {hint && <p className="mx-auto mt-1 max-w-md text-xs text-ink-subtle">{hint}</p>}
    </div>
  );
}

export function MissingMigrationBanner({ detail }: { detail?: string }) {
  return (
    <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-3 text-xs text-amber-800 dark:text-amber-200">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        {detail ??
          'College Services database tables are not applied yet. Run supabase/migrations/0012_college_services.sql in Supabase Dashboard → SQL Editor to connect live records.'}
      </span>
    </div>
  );
}

export async function uploadServiceAttachment(params: {
  bucket: 'service-public-assets' | 'service-private-docs';
  ownerId: string;
  folder: string;
  file: File;
  allowedExtensions?: readonly string[];
}): Promise<{ path: string; name: string } | { error: string }> {
  const supabase = getSupabaseClient();
  if (!supabase) return { error: 'Supabase is not configured.' };

  const validation = await validateServiceUploadFile(
    params.file,
    params.allowedExtensions ?? ['pdf', 'jpg', 'jpeg', 'png'],
  );
  if (!validation.valid) return { error: validation.error };

  const uniqueId = crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Date.now().toString();
  const path = `${params.ownerId}/${params.folder}/${uniqueId}_${validation.safeName}`;

  const { error } = await supabase.storage.from(params.bucket).upload(path, params.file, {
    contentType: validation.mimeType,
    upsert: false,
  });

  if (error) {
    return { error: error.message || 'Upload failed. Confirm migration 0012 storage buckets exist.' };
  }

  return { path, name: validation.safeName };
}

export async function openSignedServiceFile(
  bucket: 'service-public-assets' | 'service-private-docs',
  path: string,
): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase || !path) return null;
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 300);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export function triggerCsvDownload(fileName: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function isTableMissingError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    Boolean(err.message && /relation .* does not exist|schema cache/i.test(err.message))
  );
}
