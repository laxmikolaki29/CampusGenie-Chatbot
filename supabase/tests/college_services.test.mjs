import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ACADEMIC_CATEGORIES,
  buildCsvContent,
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  deriveLibraryAvailabilityStatus,
  escapeCsvCell,
  formatServiceError,
  hasDateOverlap,
  isNoticeCurrentlyVisible,
  LIBRARY_AVAILABILITY_STATUSES,
  MAX_SERVICE_FILE_BYTES,
  NOTICE_CATEGORIES,
  sanitizeServiceFileName,
  statusBadgeTone,
  validateNoticeFields,
  validateServiceUploadFile,
} from '../../src/lib/serviceHelpers.ts';

function makeFile(name, bytes, type = 'application/octet-stream') {
  return new File([bytes], name, { type });
}

test('exactly four College Services constants match the required categories and statuses', () => {
  assert.deepEqual([...NOTICE_CATEGORIES], [
    'General',
    'Examination',
    'Academic',
    'Events',
    'Important Announcements',
  ]);
  assert.deepEqual([...ACADEMIC_CATEGORIES], [
    'Examination',
    'Internal Assessment',
    'Semester',
    'Holiday',
    'College Events',
    'Assignment Deadline',
    'Registration',
    'Other Academic Activities',
  ]);
  assert.deepEqual([...COMPLAINT_CATEGORIES], [
    'Infrastructure',
    'Academics',
    'Transportation',
    'Hostel',
    'Library',
    'IT Services',
    'Other',
  ]);
  assert.equal(COMPLAINT_CATEGORIES.includes('Faculty'), false);
  assert.deepEqual([...COMPLAINT_STATUSES], [
    'Submitted',
    'Under Review',
    'In Progress',
    'Resolved',
    'Rejected',
  ]);
  assert.deepEqual([...LIBRARY_AVAILABILITY_STATUSES], [
    'Available',
    'Limited',
    'Unavailable',
  ]);
});

test('deriveLibraryAvailabilityStatus handles explicit overrides and copy counts', () => {
  assert.equal(deriveLibraryAvailabilityStatus(0), 'Unavailable');
  assert.equal(deriveLibraryAvailabilityStatus(2), 'Limited');
  assert.equal(deriveLibraryAvailabilityStatus(5), 'Available');
  assert.equal(deriveLibraryAvailabilityStatus(5, 'Limited'), 'Limited');
  assert.equal(deriveLibraryAvailabilityStatus(0, 'Unavailable'), 'Unavailable');
});

test('sanitizeServiceFileName strips path separators and unsafe characters', () => {
  assert.equal(sanitizeServiceFileName('../../etc/passwd'), 'etc_passwd');
  assert.equal(sanitizeServiceFileName('My Notice (Final)! .pdf'), 'My_Notice_Final_.pdf');
  assert.equal(sanitizeServiceFileName('///'), 'attachment');
});

test('validateServiceUploadFile accepts valid PDF, JPEG, PNG, and WEBP magic bytes', async () => {
  const pdf = makeFile('notice.pdf', new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]));
  const jpg = makeFile('photo.jpg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));
  const png = makeFile('banner.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = makeFile(
    'item.webp',
    new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
  );

  assert.equal((await validateServiceUploadFile(pdf)).mimeType, 'application/pdf');
  assert.equal((await validateServiceUploadFile(jpg)).mimeType, 'image/jpeg');
  assert.equal((await validateServiceUploadFile(png)).mimeType, 'image/png');
  assert.equal(
    (await validateServiceUploadFile(webp, ['pdf', 'jpg', 'jpeg', 'png', 'webp'])).mimeType,
    'image/webp',
  );
});

test('validateServiceUploadFile rejects spoofed headers, empty, unsupported, and oversized files', async () => {
  assert.equal((await validateServiceUploadFile(makeFile('evil.pdf', new TextEncoder().encode('<html></html>')))).valid, false);
  assert.equal((await validateServiceUploadFile(makeFile('empty.pdf', new Uint8Array([])))).valid, false);
  assert.equal((await validateServiceUploadFile(makeFile('run.exe', new Uint8Array([0x4d, 0x5a])))).valid, false);
  const oversized = new File([new Uint8Array(MAX_SERVICE_FILE_BYTES + 1)], 'huge.pdf', { type: 'application/pdf' });
  const rHuge = await validateServiceUploadFile(oversized);
  assert.equal(rHuge.valid, false);
  assert.match(rHuge.error, /10 MB/i);
});

test('hasDateOverlap, isNoticeCurrentlyVisible, escapeCsvCell, and statusBadgeTone behave correctly', () => {
  assert.equal(hasDateOverlap('2026-01-10', '2026-01-15', '2026-01-12', '2026-01-20'), true);
  assert.equal(hasDateOverlap('2026-01-10', '2026-01-15', '2026-01-16', '2026-01-20'), false);

  const now = Date.parse('2026-06-15T12:00:00Z');
  assert.equal(isNoticeCurrentlyVisible({ status: 'draft', publish_at: '2026-06-01T00:00:00Z', expires_at: null }, now), false);
  assert.equal(isNoticeCurrentlyVisible({ status: 'published', publish_at: '2026-06-20T00:00:00Z', expires_at: null }, now), false);
  assert.equal(isNoticeCurrentlyVisible({ status: 'published', publish_at: '2026-06-01T00:00:00Z', expires_at: '2026-06-10T00:00:00Z' }, now), false);
  assert.equal(isNoticeCurrentlyVisible({ status: 'published', publish_at: '2026-06-01T00:00:00Z', expires_at: '2026-06-30T00:00:00Z' }, now), true);

  assert.equal(escapeCsvCell('=SUM(A1:A5)'), `"'=SUM(A1:A5)"`);
  assert.equal(buildCsvContent(['Name', 'Note'], [['Alice', '=1+1']]), `"Name","Note"\n"Alice","'=1+1"\n`);

  assert.match(statusBadgeTone('Available'), /emerald/);
  assert.match(statusBadgeTone('Unavailable'), /rose/);
  assert.match(statusBadgeTone('Limited'), /amber/);
  assert.match(statusBadgeTone('In Progress'), /amber/);
  assert.match(statusBadgeTone('Resolved'), /emerald/);
  assert.match(statusBadgeTone('Rejected'), /rose/);
});

test('Sidebar and App expose ONLY the four College Services routes while keeping top-level /events', () => {
  const sidebar = fs.readFileSync(path.resolve('src/components/layout/Sidebar.tsx'), 'utf8');
  const app = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

  const kept = [
    '/college-services/notices',
    '/college-services/academic-calendar',
    '/college-services/complaints',
    '/college-services/library',
  ];
  const removed = [
    '/college-services/certificate-requests',
    '/college-services/faculty',
    '/college-services/lost-found',
    '/college-services/events',
    '/college-services/transport',
    '/college-services/placements',
  ];

  for (const r of kept) {
    assert.ok(sidebar.includes(r), `Sidebar missing ${r}`);
    assert.ok(app.includes(r), `App missing ${r}`);
  }
  for (const r of removed) {
    assert.equal(sidebar.includes(r), false, `Sidebar must NOT contain ${r}`);
    assert.equal(app.includes(r), false, `App must NOT contain ${r}`);
  }
  // Top-level /events must be preserved
  assert.ok(sidebar.includes("to: '/events'"), 'Top-level /events missing from Sidebar');
  assert.ok(app.includes('path="/events"'), 'Top-level /events missing from App');
});

test('0013_four_college_services.sql is forward-only, data-safe, and enforces admin RPC guard', () => {
  const sql = fs.readFileSync(path.resolve('supabase/migrations/0013_four_college_services.sql'), 'utf8');
  const downPath = path.resolve('supabase/rollbacks/0013_down.sql');
  const codeOnly = sql.replace(/--.*$/gm, '');

  assert.equal(fs.existsSync(downPath), true, '0013_down.sql must exist');
  assert.equal(/\bdrop\s+table\b/i.test(codeOnly), false, 'Must never drop tables');
  assert.equal(/\btruncate\b/i.test(codeOnly), false, 'Must never truncate tables');
  assert.equal(/\bcurrent_user\b/i.test(codeOnly), false, 'Must never use current_user');
  assert.match(sql, /get_college_services_overview_stats/i);
  assert.match(sql, /if\s+not\s+public\.is_admin\(auth\.uid\(\)\)/i);
  assert.match(sql, /revoke\s+all\s+on\s+function\s+public\.get_college_services_overview_stats\(\)\s+from\s+public,\s*anon/i);
  assert.match(sql, /not\s+valid/i);
  assert.match(sql, /validate\s+constraint/i);
});

test('validateNoticeFields and formatServiceError handle validation, RLS, auth, constraint, and network errors', () => {
  assert.match(validateNoticeFields({ title: '   ', content: 'Body' }) ?? '', /title/i);
  assert.match(validateNoticeFields({ title: 'Exam', content: '   ' }) ?? '', /content/i);
  assert.match(
    validateNoticeFields({
      title: 'Exam',
      content: 'Details',
      publishAt: '2026-06-20T10:00:00Z',
      expiresAt: '2026-06-10T10:00:00Z',
    }) ?? '',
    /expiry/i,
  );
  assert.equal(validateNoticeFields({ title: 'Exam', content: 'Details' }), null);

  assert.match(formatServiceError({ code: '42501', message: 'permission denied' }), /admin/i);
  assert.match(formatServiceError({ code: 'PGRST301', message: 'JWT expired' }), /session/i);
  assert.match(
    formatServiceError({ code: '23514', message: 'violates check constraint "notices_category_check"' }),
    /0013_four_college_services\.sql/i,
  );
  assert.match(formatServiceError({ message: 'TypeError: Failed to fetch' }), /network/i);
});
