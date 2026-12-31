/**
 * Pure helpers for CampusGenie's 4 active College Services:
 *   1. Notice Board
 *   2. Academic Calendar
 *   3. Complaint Management
 *   4. Library Services
 */

export const MAX_SERVICE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const NOTICE_CATEGORIES = [
  'General',
  'Examination',
  'Academic',
  'Events',
  'Important Announcements',
] as const;

export const ACADEMIC_CATEGORIES = [
  'Examination',
  'Internal Assessment',
  'Semester',
  'Holiday',
  'College Events',
  'Assignment Deadline',
  'Registration',
  'Other Academic Activities',
] as const;

export const COMPLAINT_CATEGORIES = [
  'Infrastructure',
  'Academics',
  'Transportation',
  'Hostel',
  'Library',
  'IT Services',
  'Other',
] as const;

export const COMPLAINT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

export const COMPLAINT_STATUSES = [
  'Submitted',
  'Under Review',
  'In Progress',
  'Resolved',
  'Rejected',
] as const;

export const LIBRARY_AVAILABILITY_STATUSES = [
  'Available',
  'Limited',
  'Unavailable',
] as const;

export function deriveLibraryAvailabilityStatus(
  availableCopies: number,
  explicitStatus?: string | null,
): 'Available' | 'Limited' | 'Unavailable' {
  if (
    explicitStatus === 'Available' ||
    explicitStatus === 'Limited' ||
    explicitStatus === 'Unavailable'
  ) {
    return explicitStatus;
  }
  if (availableCopies <= 0) return 'Unavailable';
  if (availableCopies <= 2) return 'Limited';
  return 'Available';
}

export function sanitizeServiceFileName(name: string): string {
  const cleaned = name
    .replace(/[/\\]/g, '_')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 80);
  return cleaned || 'attachment';
}

export async function validateServiceUploadFile(
  file: File,
  allowedExtensions: readonly string[] = ['pdf', 'jpg', 'jpeg', 'png'],
): Promise<
  | { valid: true; ext: string; mimeType: string; safeName: string }
  | { valid: false; error: string }
> {
  const lower = file.name.trim().toLowerCase();
  const ext = lower.split('.').pop() ?? '';
  if (!allowedExtensions.includes(ext)) {
    return {
      valid: false,
      error: `Unsupported file type (.${ext || '?'}). Allowed: ${allowedExtensions.join(', ').toUpperCase()}.`,
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'File is empty.' };
  }
  if (file.size > MAX_SERVICE_FILE_BYTES) {
    return {
      valid: false,
      error: `File exceeds the 10 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`,
    };
  }

  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  let mimeType = 'application/pdf';
  if (ext === 'pdf') {
    const sig = String.fromCharCode(...bytes.slice(0, 5));
    if (sig !== '%PDF-') {
      return { valid: false, error: 'File header does not match a valid PDF.' };
    }
    mimeType = 'application/pdf';
  } else if (ext === 'jpg' || ext === 'jpeg') {
    if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
      return { valid: false, error: 'File header does not match a valid JPEG image.' };
    }
    mimeType = 'image/jpeg';
  } else if (ext === 'png') {
    if (!(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)) {
      return { valid: false, error: 'File header does not match a valid PNG image.' };
    }
    mimeType = 'image/png';
  } else if (ext === 'webp') {
    const riff = String.fromCharCode(...bytes.slice(0, 4));
    const webp = String.fromCharCode(...bytes.slice(8, 12));
    if (riff !== 'RIFF' || webp !== 'WEBP') {
      return { valid: false, error: 'File header does not match a valid WEBP image.' };
    }
    mimeType = 'image/webp';
  }

  return {
    valid: true,
    ext,
    mimeType,
    safeName: sanitizeServiceFileName(file.name),
  };
}

/** Checks whether two date ranges overlap (inclusive of boundaries). */
export function hasDateOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  const a1 = Date.parse(startA);
  const a2 = Date.parse(endA);
  const b1 = Date.parse(startB);
  const b2 = Date.parse(endB);
  if ([a1, a2, b1, b2].some((v) => Number.isNaN(v))) return false;
  return a1 <= b2 && b1 <= a2;
}

export function isNoticeCurrentlyVisible(
  notice: { status: string; publish_at: string; expires_at: string | null },
  nowMs: number = Date.now(),
): boolean {
  if (notice.status !== 'published') return false;
  const pubMs = Date.parse(notice.publish_at);
  if (Number.isNaN(pubMs) || pubMs > nowMs) return false;
  if (notice.expires_at) {
    const expMs = Date.parse(notice.expires_at);
    if (!Number.isNaN(expMs) && expMs <= nowMs) return false;
  }
  return true;
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Neutralize spreadsheet formula injection (=, +, -, @)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return lines.join('\n') + '\n';
}

export function statusBadgeTone(status: string): string {
  const s = status.toLowerCase();
  if (/(approved|published|resolved|available)/.test(s) && !s.includes('unavailable')) {
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  if (/(rejected|unpublished|unavailable|expired)/.test(s)) {
    return 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
  }
  if (/(under review|in progress|limited|draft)/.test(s)) {
    return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
  }
  return 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300';
}

export function formatServiceError(err: unknown, fallback = 'Operation failed.'): string {
  if (!err) return fallback;
  const obj = typeof err === 'object' ? (err as { code?: string; message?: string; status?: number }) : null;
  const code = obj?.code ?? '';
  const msg = obj?.message ?? (typeof err === 'string' ? err : '');

  if (code === '42501' || /permission denied|row-level security|not authorized/i.test(msg)) {
    return 'Permission denied. Only authenticated Admin accounts can publish or modify notices.';
  }
  if (code === 'PGRST301' || /jwt expired|invalid jwt|auth session missing|token has expired/i.test(msg) || obj?.status === 401) {
    return 'Your session has expired. Please sign out and sign back in as Admin.';
  }
  if (code === '23514') {
    if (/notices_category_check/i.test(msg)) {
      return 'Database constraint mismatch for this notice category. Run supabase/migrations/0013_four_college_services.sql in Supabase SQL Editor, or choose General / Examination / Academic / Events.';
    }
    if (/academic_events_category_check/i.test(msg)) {
      return 'Database constraint mismatch for this academic event category. Run supabase/migrations/0013_four_college_services.sql in Supabase SQL Editor.';
    }
    if (/notices_valid_dates/i.test(msg)) {
      return 'Expiry date cannot be earlier than the publication date.';
    }
    return `Validation failed: ${msg}`;
  }
  if (code === '42703' || /column .*rejection_reason.* does not exist/i.test(msg)) {
    return 'Database column is missing (migration 0013 not yet applied). Run supabase/migrations/0013_four_college_services.sql in Supabase SQL Editor and reload the schema cache.';
  }
  if (code === 'PGRST204' || /could not find the '.*' column .* schema cache/i.test(msg)) {
    return 'Database schema cache is outdated (missing column from migration 0013). Run supabase/migrations/0013_four_college_services.sql in Supabase SQL Editor to add the column and reload PostgREST schema cache.';
  }
  if (code === '42P01' || code === 'PGRST205') {
    return 'Notice Board table not found. Run supabase/migrations/0012_college_services.sql and 0013_four_college_services.sql in Supabase SQL Editor.';
  }
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return 'Network error while connecting to Supabase. Check your internet connection and try again.';
  }
  return msg || fallback;
}

export function validateNoticeFields(input: {
  title: string;
  content: string;
  publishAt?: string | null;
  expiresAt?: string | null;
}): string | null {
  const title = input.title.trim();
  const content = input.content.trim();
  if (!title) return 'Notice title is required.';
  if (title.length > 200) return 'Notice title must be 200 characters or fewer.';
  if (!content) return 'Notice description/content is required.';
  if (input.publishAt && input.expiresAt) {
    const pubMs = Date.parse(input.publishAt);
    const expMs = Date.parse(input.expiresAt);
    if (!Number.isNaN(pubMs) && !Number.isNaN(expMs) && expMs < pubMs) {
      return 'Expiry date cannot be earlier than the publication date.';
    }
  }
  return null;
}
