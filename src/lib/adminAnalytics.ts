export type DateRangeKey = 'today' | '7d' | '30d' | '90d' | 'all';

export interface DateRangeOption {
  key: DateRangeKey;
  label: string;
  shortLabel: string;
}

export const DATE_RANGE_OPTIONS: readonly DateRangeOption[] = [
  { key: 'today', label: 'Today', shortLabel: 'Today' },
  { key: '7d', label: 'Last 7 Days', shortLabel: '7D' },
  { key: '30d', label: 'Last 30 Days', shortLabel: '30D' },
  { key: '90d', label: 'Last 3 Months', shortLabel: '3M' },
  { key: 'all', label: 'All Time', shortLabel: 'All' },
] as const;

export interface AdminUsageSummary {
  total_requests: number;
  total_queries: number;
  active_users: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
  document_uploads: number;
}

export interface DailyUsagePoint {
  day: string; // YYYY-MM-DD (UTC)
  requests: number;
  queries: number;
  active_users: number;
  uploads: number;
  input_tokens: number;
  output_tokens: number;
}

export interface RoleUsagePoint {
  role: string;
  requests: number;
  queries: number;
  active_users: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
}

export interface TypeUsagePoint {
  request_type: string;
  count: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
}

export interface AdminUsageAnalytics {
  summary: AdminUsageSummary;
  daily: DailyUsagePoint[];
  by_role: RoleUsagePoint[];
  by_type: TypeUsagePoint[];
}

export const EMPTY_ADMIN_USAGE_SUMMARY: AdminUsageSummary = {
  total_requests: 0,
  total_queries: 0,
  active_users: 0,
  total_input_tokens: 0,
  total_output_tokens: 0,
  total_tokens: 0,
  document_uploads: 0,
};

function toUtcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Computes the UTC ISO lower bound for the selected date range filter.
 * Returns null for "All Time".
 */
export function getRangeStartIso(range: DateRangeKey, now: Date = new Date()): string | null {
  if (range === 'all') return null;

  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
  );

  if (range === 'today') {
    return start.toISOString();
  }
  const daysBack = range === '7d' ? 6 : range === '30d' ? 29 : 89;
  start.setUTCDate(start.getUTCDate() - daysBack);
  return start.toISOString();
}

/**
 * Inserts explicit zero-count days strictly between the start/end window so
 * line graphs accurately represent days with zero usage (never random/dummy data).
 * Returns [] when range is 'all' and there are no real DB records.
 */
export function fillDailyTimeline(
  points: DailyUsagePoint[],
  range: DateRangeKey,
  now: Date = new Date(),
): DailyUsagePoint[] {
  const byDay = new Map<string, DailyUsagePoint>();
  for (const pt of points) {
    byDay.set(pt.day, {
      day: pt.day,
      requests: Number(pt.requests) || 0,
      queries: Number(pt.queries) || 0,
      active_users: Number(pt.active_users) || 0,
      uploads: Number(pt.uploads) || 0,
      input_tokens: Number(pt.input_tokens) || 0,
      output_tokens: Number(pt.output_tokens) || 0,
    });
  }

  let startKey: string;
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  let endUtc = todayUtc;

  if (range === 'all') {
    if (byDay.size === 0) return [];
    const sortedKeys = Array.from(byDay.keys()).sort();
    startKey = sortedKeys[0];
    const lastKey = sortedKeys[sortedKeys.length - 1];
    const lastDate = new Date(`${lastKey}T00:00:00.000Z`);
    if (lastDate > endUtc) endUtc = lastDate;
  } else {
    const startIso = getRangeStartIso(range, now);
    startKey = startIso ? startIso.slice(0, 10) : toUtcDayKey(todayUtc);
  }

  const cursor = new Date(`${startKey}T00:00:00.000Z`);
  const filled: DailyUsagePoint[] = [];
  let guard = 0;

  while (cursor <= endUtc && guard < 400) {
    const key = toUtcDayKey(cursor);
    filled.push(
      byDay.get(key) ?? {
        day: key,
        requests: 0,
        queries: 0,
        active_users: 0,
        uploads: 0,
        input_tokens: 0,
        output_tokens: 0,
      },
    );
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }

  return filled;
}

/**
 * Ensures ONLY Admin and Student role buckets appear in the comparison bar chart
 * (zero if no usage logged — never fake counts). Any non-admin role row returned
 * by an older DB RPC is cleanly folded into Student so only two roles exist.
 */
export function normalizeRoleComparison(roles: RoleUsagePoint[]): RoleUsagePoint[] {
  const totals: Record<'admin' | 'student', RoleUsagePoint> = {
    admin: {
      role: 'Admin',
      requests: 0,
      queries: 0,
      active_users: 0,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
    },
    student: {
      role: 'Student',
      requests: 0,
      queries: 0,
      active_users: 0,
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
    },
  };

  for (const row of roles) {
    const targetKey = row.role.toLowerCase() === 'admin' ? 'admin' : 'student';
    totals[targetKey].requests += Number(row.requests) || 0;
    totals[targetKey].queries += Number(row.queries) || 0;
    totals[targetKey].active_users += Number(row.active_users) || 0;
    totals[targetKey].input_tokens += Number(row.input_tokens) || 0;
    totals[targetKey].output_tokens += Number(row.output_tokens) || 0;
    totals[targetKey].total_tokens += Number(row.total_tokens) || 0;
  }

  return [totals.admin, totals.student];
}

export function formatRequestTypeLabel(type: string): string {
  const map: Record<string, string> = {
    chat: 'RAG Chat',
    closed_book_chat: 'General AI (Closed-Book)',
    image: 'Image Analysis',
    image_gen: 'AI Image Generation',
    study: 'Smart Study',
    pyq: 'Smart PYQ',
    planner: 'Study Planner',
    translate: 'Translate',
    embed: 'Embeddings',
    upload: 'Doc Uploads',
  };
  return map[type.toLowerCase()] ?? type;
}

export function formatDateTick(isoDay: string): string {
  const parts = isoDay.split('-');
  if (parts.length !== 3) return isoDay;
  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const monthIdx = Number(parts[1]) - 1;
  const dayNum = Number(parts[2]);
  if (!Number.isInteger(monthIdx) || monthIdx < 0 || monthIdx > 11) return isoDay;
  return `${monthNames[monthIdx]} ${dayNum}`;
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
}

export function parseAdminUsageAnalytics(raw: unknown): AdminUsageAnalytics {
  if (!raw || typeof raw !== 'object') {
    return {
      summary: { ...EMPTY_ADMIN_USAGE_SUMMARY },
      daily: [],
      by_role: [],
      by_type: [],
    };
  }
  const obj = raw as Record<string, unknown>;
  const s = (obj.summary && typeof obj.summary === 'object'
    ? obj.summary
    : {}) as Record<string, unknown>;

  return {
    summary: {
      total_requests: Number(s.total_requests) || 0,
      total_queries: Number(s.total_queries) || 0,
      active_users: Number(s.active_users) || 0,
      total_input_tokens: Number(s.total_input_tokens) || 0,
      total_output_tokens: Number(s.total_output_tokens) || 0,
      total_tokens: Number(s.total_tokens) || 0,
      document_uploads: Number(s.document_uploads) || 0,
    },
    daily: Array.isArray(obj.daily) ? (obj.daily as DailyUsagePoint[]) : [],
    by_role: Array.isArray(obj.by_role) ? (obj.by_role as RoleUsagePoint[]) : [],
    by_type: Array.isArray(obj.by_type) ? (obj.by_type as TypeUsagePoint[]) : [],
  };
}
