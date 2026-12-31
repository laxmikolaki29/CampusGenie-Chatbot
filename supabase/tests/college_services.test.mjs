import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildCsvContent,
  escapeCsvCell,
  hasDateOverlap,
  isNoticeCurrentlyVisible,
  MAX_SERVICE_FILE_BYTES,
  sanitizeServiceFileName,
  statusBadgeTone,
  validateServiceUploadFile,
} from '../../src/lib/serviceHelpers.ts';

function makeFile(name, bytes, type = 'application/octet-stream') {
  return new File([bytes], name, { type });
}

test('sanitizeServiceFileName strips path separators and unsafe characters', () => {
  assert.equal(sanitizeServiceFileName('../../etc/passwd'), 'etc_passwd');
  assert.equal(sanitizeServiceFileName('My Resume (Final)! .pdf'), 'My_Resume_Final_.pdf');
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

  const rPdf = await validateServiceUploadFile(pdf);
  assert.equal(rPdf.valid, true);
  assert.equal(rPdf.mimeType, 'application/pdf');

  const rJpg = await validateServiceUploadFile(jpg);
  assert.equal(rJpg.valid, true);
  assert.equal(rJpg.mimeType, 'image/jpeg');

  const rPng = await validateServiceUploadFile(png);
  assert.equal(rPng.valid, true);
  assert.equal(rPng.mimeType, 'image/png');

  const rWebp = await validateServiceUploadFile(webp, ['pdf', 'jpg', 'jpeg', 'png', 'webp']);
  assert.equal(rWebp.valid, true);
  assert.equal(rWebp.mimeType, 'image/webp');
});

test('validateServiceUploadFile rejects spoofed headers, empty files, unsupported extensions, and oversized files', async () => {
  const fakePdf = makeFile('evil.pdf', new TextEncoder().encode('<html>not a pdf</html>'));
  assert.equal((await validateServiceUploadFile(fakePdf)).valid, false);

  const fakePng = makeFile('evil.png', new Uint8Array([0x00, 0x01, 0x02, 0x03]));
  assert.equal((await validateServiceUploadFile(fakePng)).valid, false);

  const emptyPdf = makeFile('empty.pdf', new Uint8Array([]));
  assert.equal((await validateServiceUploadFile(emptyPdf)).valid, false);

  const exe = makeFile('script.exe', new Uint8Array([0x4d, 0x5a]));
  assert.equal((await validateServiceUploadFile(exe)).valid, false);

  const oversized = new File([new Uint8Array(MAX_SERVICE_FILE_BYTES + 1)], 'huge.pdf', {
    type: 'application/pdf',
  });
  const rHuge = await validateServiceUploadFile(oversized);
  assert.equal(rHuge.valid, false);
  assert.match(rHuge.error, /10 MB/i);
});

test('hasDateOverlap detects overlapping, boundary-touching, disjoint, and invalid ranges', () => {
  assert.equal(hasDateOverlap('2026-01-10', '2026-01-15', '2026-01-12', '2026-01-20'), true);
  assert.equal(hasDateOverlap('2026-01-10', '2026-01-15', '2026-01-15', '2026-01-20'), true);
  assert.equal(hasDateOverlap('2026-01-10', '2026-01-15', '2026-01-16', '2026-01-20'), false);
  assert.equal(hasDateOverlap('invalid', '2026-01-15', '2026-01-12', '2026-01-20'), false);
});

test('isNoticeCurrentlyVisible enforces published status, publish_at, and expires_at windows', () => {
  const now = Date.parse('2026-06-15T12:00:00Z');
  assert.equal(
    isNoticeCurrentlyVisible({ status: 'draft', publish_at: '2026-06-01T00:00:00Z', expires_at: null }, now),
    false,
  );
  assert.equal(
    isNoticeCurrentlyVisible({ status: 'published', publish_at: '2026-06-20T00:00:00Z', expires_at: null }, now),
    false,
  );
  assert.equal(
    isNoticeCurrentlyVisible(
      { status: 'published', publish_at: '2026-06-01T00:00:00Z', expires_at: '2026-06-10T00:00:00Z' },
      now,
    ),
    false,
  );
  assert.equal(
    isNoticeCurrentlyVisible(
      { status: 'published', publish_at: '2026-06-01T00:00:00Z', expires_at: '2026-06-30T00:00:00Z' },
      now,
    ),
    true,
  );
});

test('escapeCsvCell and buildCsvContent neutralize spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A5)'), `"'=SUM(A1:A5)"`);
  assert.equal(escapeCsvCell('+cmd|"/C calc"'), `"'` + `+cmd|""/C calc"""`);
  assert.equal(escapeCsvCell('-1+1'), `"'-1+1"`);
  assert.equal(escapeCsvCell('@HYPERLINK("http://x")'), `"'@HYPERLINK(""http://x"")"`);
  const csv = buildCsvContent(['Name', 'Note'], [['Alice', '=1+1']]);
  assert.equal(csv, `"Name","Note"\n"Alice","'=1+1"\n`);
});

test('statusBadgeTone maps statuses to expected semantic color classes', () => {
  assert.match(statusBadgeTone('Approved'), /emerald/);
  assert.match(statusBadgeTone('Rejected'), /rose/);
  assert.match(statusBadgeTone('Under Review'), /amber/);
  assert.match(statusBadgeTone('Submitted'), /blue/);
});

test('0012_college_services.sql enforces RLS, safe actor checks, isolated notes, and atomic event registration', () => {
  const sqlPath = path.resolve('supabase/migrations/0012_college_services.sql');
  const downPath = path.resolve('supabase/rollbacks/0012_down.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const codeOnly = sql.replace(/--.*$/gm, '');

  assert.equal(fs.existsSync(downPath), true, '0012_down.sql must exist');
  assert.equal(/\bcurrent_user\b/i.test(codeOnly), false, 'Must never use current_user');
  assert.match(sql, /create\s+or\s+replace\s+function\s+public\.is_trusted_actor\(\)/i);
  assert.match(sql, /complaint_admin_notes/i);
  assert.match(sql, /on\s+public\.complaint_admin_notes\s+for\s+all\s+to\s+authenticated\s+using\s*\(\s*public\.is_admin\(auth\.uid\(\)\)\s*\)/i);
  assert.match(sql, /create\s+or\s+replace\s+function\s+public\.register_for_event/i);
  assert.match(sql, /for\s+update/i);
  assert.match(sql, /service-private-docs/i);
  assert.match(sql, /service-public-assets/i);
});
