import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  fillDailyTimeline,
  formatCompactNumber,
  formatDateTick,
  formatRequestTypeLabel,
  getRangeStartIso,
  normalizeRoleComparison,
  parseAdminUsageAnalytics,
} from '../../src/lib/adminAnalytics.ts';

const FIXED_NOW = new Date('2026-12-30T12:00:00.000Z');

test('getRangeStartIso computes exact UTC start bounds for every filter', () => {
  assert.equal(getRangeStartIso('all', FIXED_NOW), null);
  assert.equal(getRangeStartIso('today', FIXED_NOW), '2026-12-30T00:00:00.000Z');
  assert.equal(getRangeStartIso('7d', FIXED_NOW), '2026-12-24T00:00:00.000Z');
  assert.equal(getRangeStartIso('30d', FIXED_NOW), '2026-12-01T00:00:00.000Z');
  assert.equal(getRangeStartIso('90d', FIXED_NOW), '2026-10-02T00:00:00.000Z');
});

test('fillDailyTimeline preserves real DB counts and fills missing days with strict zeros', () => {
  const filled7d = fillDailyTimeline(
    [
      {
        day: '2026-12-28',
        requests: 12,
        queries: 7,
        active_users: 4,
        uploads: 2,
        input_tokens: 1500,
        output_tokens: 600,
      },
    ],
    '7d',
    FIXED_NOW,
  );
  assert.equal(filled7d.length, 7);
  const d28 = filled7d.find((d) => d.day === '2026-12-28');
  assert.equal(d28?.queries, 7);
  assert.equal(d28?.requests, 12);
  assert.equal(d28?.uploads, 2);

  const d29 = filled7d.find((d) => d.day === '2026-12-29');
  assert.equal(d29?.queries, 0);
  assert.equal(d29?.requests, 0);

  // All Time with zero DB rows must return empty array (never fabricate history)
  assert.deepEqual(fillDailyTimeline([], 'all', FIXED_NOW), []);
});

test('normalizeRoleComparison outputs ONLY Admin and Student buckets without fake values', () => {
  const normalized = normalizeRoleComparison([
    {
      role: 'student',
      requests: 20,
      queries: 14,
      active_users: 5,
      input_tokens: 4000,
      output_tokens: 1200,
      total_tokens: 5200,
    },
    {
      role: 'admin',
      requests: 6,
      queries: 4,
      active_users: 1,
      input_tokens: 800,
      output_tokens: 300,
      total_tokens: 1100,
    },
  ]);
  assert.deepEqual(
    normalized.map((r) => r.role),
    ['Admin', 'Student'],
  );
  assert.equal(normalized[0].requests, 6);
  assert.equal(normalized[1].requests, 20);

  // Any legacy non-admin role row folds into Student (never creates a Faculty bucket)
  const folded = normalizeRoleComparison([
    {
      role: 'faculty',
      requests: 3,
      queries: 2,
      active_users: 1,
      input_tokens: 500,
      output_tokens: 200,
      total_tokens: 700,
    },
  ]);
  assert.deepEqual(
    folded.map((r) => r.role),
    ['Admin', 'Student'],
  );
  assert.equal(folded[0].requests, 0);
  assert.equal(folded[1].requests, 3);
});

test('parseAdminUsageAnalytics and formatters handle empty/null safely', () => {
  const parsed = parseAdminUsageAnalytics(null);
  assert.equal(parsed.summary.total_requests, 0);
  assert.equal(parsed.summary.active_users, 0);
  assert.deepEqual(parsed.daily, []);
  assert.equal(formatRequestTypeLabel('chat'), 'RAG Chat');
  assert.equal(formatRequestTypeLabel('pyq'), 'Smart PYQ');
  assert.equal(formatDateTick('2026-12-30'), 'Dec 30');
  assert.equal(formatCompactNumber(1540), '1.5k');
});

test('migration 0009 enforces admin-only guard, privacy, no email/content exposure, and anon REVOKE', () => {
  const sql = fs.readFileSync(
    path.resolve('supabase/migrations/0009_admin_usage_analytics_rpc.sql'),
    'utf8',
  );
  assert.match(sql, /is_admin\(auth\.uid\(\)\)/i);
  assert.match(sql, /set\s+local\s+lock_timeout\s*=\s*'3s'/i);
  assert.match(sql, /revoke\s+all\s+on\s+function\s+public\.get_admin_usage_analytics\(timestamptz\)\s+from\s+public,\s*anon/i);
  assert.equal(/chat_messages/i.test(sql), false, 'RPC must never query private chat_messages');
  assert.equal(/\.email\b/i.test(sql), false, 'RPC must never select user emails');
  assert.equal(
    fs.existsSync(path.resolve('supabase/rollbacks/0009_down.sql')),
    true,
    'Missing rollback script 0009_down.sql',
  );
});

test('migration 0014 classifies only admin/student, includes closed_book_chat, and UI has zero Faculty labels', () => {
  const sql = fs.readFileSync(
    path.resolve('supabase/migrations/0014_analytics_admin_student_only.sql'),
    'utf8',
  );
  const codeOnly = sql.replace(/--.*$/gm, '');
  assert.equal(/faculty/i.test(codeOnly), false, '0014 must not reference faculty role');
  assert.match(sql, /closed_book_chat/i);
  assert.match(sql, /is_admin\(auth\.uid\(\)\)/i);
  assert.match(sql, /revoke\s+all\s+on\s+function\s+public\.get_admin_usage_analytics/i);

  const charts = fs.readFileSync(
    path.resolve('src/components/admin/AggregateUsageCharts.tsx'),
    'utf8',
  );
  assert.equal(/faculty/i.test(charts), false, 'AggregateUsageCharts must not mention Faculty');
  assert.match(charts, /Admin vs Student/i);
});
