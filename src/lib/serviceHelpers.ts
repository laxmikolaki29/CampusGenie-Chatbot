/**
 * Pure helpers for CampusGenie College Services validation, CSV export,
 * date overlap detection, and status badge styling.
 */

export const MAX_SERVICE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const NOTICE_CATEGORIES = [
  'General',
  'Examination',
  'Academic',
  'Departmental',
  'Events',
  'Placement',
  'Administrative',
] as const;

export const ACADEMIC_CATEGORIES = [
  'Semester',
  'Examination',
  'Holiday',
  'Assignment Deadline',
  'Registration Deadline',
  'College Event',
  'Academic',
] as const;

export const CERTIFICATE_TYPES = [
  'Bonafide Certificate',
  'Transfer Certificate',
  'Character Certificate',
  'Study Certificate',
  'Course Completion Certificate',
  'Other',
] as const;

export const CERTIFICATE_STATUSES = [
  'Submitted',
  'Under Review',
  'Processing',
  'Approved',
  'Rejected',
  'Ready for Collection',
  'Completed',
] as const;

export const COMPLAINT_CATEGORIES = [
  'Infrastructure',
  'Hostel',
  'Transportation',
  'Academics',
  'Faculty',
  'Library',
  'IT Services',
  'Other',
] as const;

export const COMPLAINT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

export const COMPLAINT_STATUSES = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Resolved',
  'Closed',
  'Rejected',
] as const;

export const LOST_FOUND_CATEGORIES = [
  'Electronics',
  'Books & Notes',
  'ID / Cards',
  'Keys',
  'Clothing',
  'Bags',
  'Accessories',
  'Other',
] as const;

export const LOST_FOUND_STATUSES = [
  'Pending Approval',
  'Published',
  'Claim Requested',
  'Under Verification',
  'Returned',
  'Closed',
] as const;

export const PLACEMENT_APP_STATUSES = [
  'Applied',
  'Under Review',
  'Shortlisted',
  'Interview Scheduled',
  'Selected',
  'Rejected',
] as const;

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
): Promise<{ valid: true; ext: string; mimeType: string; safeName: string } | { valid: false; error: string }> {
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
  if (/(approved|published|selected|resolved|completed|verified|returned|ready for collection|registered)/.test(s)) {
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  if (/(rejected|closed|cancelled|expired)/.test(s)) {
    return 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
  }
  if (/(pending|processing|under review|under verification|assigned|in progress|shortlisted|interview|claim|requested)/.test(s)) {
    return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
  }
  return 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300';
}
