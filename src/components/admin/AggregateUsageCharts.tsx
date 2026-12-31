import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, ArrowRight, BarChart3, Loader2 } from 'lucide-react';
import {
  DATE_RANGE_OPTIONS,
  fillDailyTimeline,
  formatCompactNumber,
  formatDateTick,
  formatRequestTypeLabel,
  normalizeRoleComparison,
  type AdminUsageAnalytics,
  type DateRangeKey,
} from '../../lib/adminAnalytics';

// CampusGenie professional blue & purple palette
const PALETTE = {
  blue: '#2563eb',
  indigo: '#4f46e5',
  violet: '#7c3aed',
  purple: '#9333ea',
  sky: '#0ea5e9',
  lavender: '#818cf8',
  fuchsia: '#a855f7',
  cyan: '#06b6d4',
};

const PIE_COLORS = [
  PALETTE.blue,
  PALETTE.violet,
  PALETTE.indigo,
  PALETTE.purple,
  PALETTE.sky,
  PALETTE.lavender,
  PALETTE.fuchsia,
  PALETTE.cyan,
];

interface CompactDailyUsageChartProps {
  analytics: AdminUsageAnalytics | null;
  loading: boolean;
  error: string | null;
  dateRange: DateRangeKey;
  onViewDetailed: () => void;
}

function ChartEmptyState({ message }: { message: string }) {
  return (
    <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-elevated/40 px-4 text-center">
      <BarChart3 className="h-6 w-6 text-ink-subtle" aria-hidden="true" />
      <p className="mt-2 text-xs text-ink-muted">{message}</p>
    </div>
  );
}

function ChartLoadingState({ heightClass = 'h-64' }: { heightClass?: string }) {
  return (
    <div
      className={`flex ${heightClass} items-center justify-center rounded-xl border border-border bg-surface-elevated/40 text-xs text-ink-muted`}
    >
      <Loader2 className="mr-2 h-4 w-4 animate-spin text-accent" aria-hidden="true" />
      Loading real usage analytics...
    </div>
  );
}

const tooltipContentStyle = {
  backgroundColor: 'var(--color-surface, #ffffff)',
  borderColor: 'var(--color-border, #e2e8f0)',
  borderRadius: '0.75rem',
  fontSize: '12px',
  color: 'var(--color-ink, #0f172a)',
  boxShadow: '0 10px 25px -5px rgb(15 23 42 / 0.15)',
};

/**
 * Compact Daily Chatbot Query Trend card rendered inside the existing Admin Overview tab.
 * Uses the exact same aggregate analytics dataset as the Aggregate Usage tab.
 */
export function CompactDailyUsageChart({
  analytics,
  loading,
  error,
  dateRange,
  onViewDetailed,
}: CompactDailyUsageChartProps) {
  const timeline = analytics ? fillDailyTimeline(analytics.daily, dateRange) : [];
  const hasAnyActivity = timeline.some((d) => d.queries > 0 || d.requests > 0);
  const activeRangeLabel =
    DATE_RANGE_OPTIONS.find((o) => o.key === dateRange)?.label ?? 'All Time';
  const totalQueries = analytics?.summary.total_queries ?? 0;

  return (
    <section className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Daily Chatbot Query Trend
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {analytics ? (
              <>
                <strong className="font-semibold text-ink">{totalQueries.toLocaleString()}</strong> total queries ({activeRangeLabel}) from live usage records — no private chat content.
              </>
            ) : (
              <>Aggregate queries ({activeRangeLabel}) from live usage records — no private chat content.</>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onViewDetailed}
          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:from-blue-700 hover:to-violet-700"
        >
          <span>View Detailed Analytics</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-3 text-xs text-amber-800 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : loading && !analytics ? (
          <ChartLoadingState heightClass="h-48" />
        ) : !hasAnyActivity ? (
          <ChartEmptyState message={`No chatbot queries logged for ${activeRangeLabel.toLowerCase()} yet.`} />
        ) : (
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeline} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <defs>
                  <linearGradient id="cgQueriesGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={PALETTE.indigo} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={PALETTE.violet} stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border" opacity={0.5} />
                <XAxis
                  dataKey="day"
                  tickFormatter={formatDateTick}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipContentStyle}
                  labelFormatter={(label) => `Date: ${String(label)}`}
                  formatter={(value: unknown, name: unknown) => [
                    Number(value ?? 0).toLocaleString(),
                    name === 'queries' ? 'Chatbot Queries' : 'All Requests',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="queries"
                  name="queries"
                  stroke={PALETTE.blue}
                  strokeWidth={2.5}
                  fill="url(#cgQueriesGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}

interface AggregateUsageSectionProps {
  analytics: AdminUsageAnalytics | null;
  fallbackTotals: {
    totalRequests: number;
    totalInputTokens: number;
    totalOutputTokens: number;
  };
  dateRange: DateRangeKey;
  onDateRangeChange: (next: DateRangeKey) => void;
  loading: boolean;
  error: string | null;
}

/**
 * Enhanced interactive visualization suite inside the EXISTING Aggregate Usage tab.
 * Reuses live database totals only — never renders dummy, static, or random values.
 */
export function AggregateUsageSection({
  analytics,
  fallbackTotals,
  dateRange,
  onDateRangeChange,
  loading,
  error,
}: AggregateUsageSectionProps) {
  const summary = analytics?.summary;
  const totalRequests = summary ? summary.total_requests : fallbackTotals.totalRequests;
  const totalInputTokens = summary ? summary.total_input_tokens : fallbackTotals.totalInputTokens;
  const totalOutputTokens = summary ? summary.total_output_tokens : fallbackTotals.totalOutputTokens;
  const totalQueries = summary?.total_queries ?? 0;
  const activeUsers = summary?.active_users ?? 0;
  const documentUploads = summary?.document_uploads ?? 0;

  const dailyData = analytics ? fillDailyTimeline(analytics.daily, dateRange) : [];
  const hasDailyActivity = dailyData.some(
    (d) => d.requests > 0 || d.queries > 0 || d.uploads > 0,
  );

  const roleData = analytics ? normalizeRoleComparison(analytics.by_role) : [];
  const hasRoleActivity = roleData.some((r) => r.requests > 0);

  const featurePieData = (analytics?.by_type ?? [])
    .filter((t) => Number(t.count) > 0)
    .map((t) => ({
      name: formatRequestTypeLabel(t.request_type),
      value: Number(t.count),
      tokens: Number(t.total_tokens),
    }));

  const tokenPieData = [
    { name: 'Input Tokens', value: totalInputTokens },
    { name: 'Output Tokens', value: totalOutputTokens },
  ].filter((item) => item.value > 0);

  const activeRangeLabel =
    DATE_RANGE_OPTIONS.find((o) => o.key === dateRange)?.label ?? 'All Time';

  return (
    <div className="space-y-4">
      {/* Date Range Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-3 sm:px-4">
        <div>
          <h2 className="text-sm font-semibold text-ink">Aggregate Usage Analytics</h2>
          <p className="text-[11px] text-ink-subtle">
            Showing live aggregate metrics for <span className="font-medium text-ink">{activeRangeLabel}</span> (UTC)
          </p>
        </div>
        <div
          role="group"
          aria-label="Filter analytics by date range"
          className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface-elevated p-1"
        >
          {DATE_RANGE_OPTIONS.map((opt) => {
            const active = dateRange === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => onDateRangeChange(opt.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span className="hidden sm:inline">{opt.label}</span>
                <span className="sm:hidden">{opt.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-3 text-xs text-amber-800 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Preserved KPI Cards + Existing Aggregate Metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Total logged requests</p>
          <p className="mt-2 text-2xl font-semibold text-ink">
            {totalRequests.toLocaleString()}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Total input tokens</p>
          <p className="mt-2 text-2xl font-semibold text-blue-600 dark:text-blue-400">
            {totalInputTokens.toLocaleString()}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Total output tokens</p>
          <p className="mt-2 text-2xl font-semibold text-violet-600 dark:text-violet-400">
            {totalOutputTokens.toLocaleString()}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Chatbot queries</p>
          <p className="mt-2 text-2xl font-semibold text-indigo-600 dark:text-indigo-400">
            {summary ? totalQueries.toLocaleString() : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Active users</p>
          <p className="mt-2 text-2xl font-semibold text-ink">
            {summary ? activeUsers.toLocaleString() : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-ink-muted">Document uploads</p>
          <p className="mt-2 text-2xl font-semibold text-ink">
            {summary ? documentUploads.toLocaleString() : '—'}
          </p>
        </div>
      </div>

      {/* Interactive Charts Grid */}
      {loading && !analytics ? (
        <ChartLoadingState heightClass="h-72" />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* 1. Interactive Line Graph: Daily Aggregate Chatbot Usage */}
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-2">
            <h3 className="text-sm font-semibold text-ink">Daily Aggregate Chatbot Usage</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Tracks daily chatbot queries, total logged requests, and document uploads.
            </p>
            <div className="mt-4">
              {!hasDailyActivity ? (
                <ChartEmptyState message={`No daily usage data found for ${activeRangeLabel.toLowerCase()}.`} />
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={dailyData} margin={{ top: 10, right: 16, left: -10, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border" opacity={0.5} />
                      <XAxis
                        dataKey="day"
                        tickFormatter={formatDateTick}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={tooltipContentStyle}
                        labelFormatter={(label) => `Date: ${String(label)}`}
                        formatter={(value: unknown, name: unknown) => [
                          Number(value ?? 0).toLocaleString(),
                          name === 'queries'
                            ? 'Chatbot Queries'
                            : name === 'requests'
                              ? 'Total Requests'
                              : 'Document Uploads',
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Line
                        type="monotone"
                        dataKey="requests"
                        name="Total Requests"
                        stroke={PALETTE.violet}
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                        activeDot={{ r: 5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="queries"
                        name="Chatbot Queries"
                        stroke={PALETTE.blue}
                        strokeWidth={2.5}
                        dot={{ r: 3 }}
                        activeDot={{ r: 5 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="uploads"
                        name="Document Uploads"
                        stroke={PALETTE.sky}
                        strokeWidth={2}
                        strokeDasharray="4 4"
                        dot={{ r: 2.5 }}
                        activeDot={{ r: 4 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* 2. Interactive Bar Graph: Admin vs Student Usage */}
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-ink">Usage by Role (Admin vs Student)</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Aggregate comparison across Admin and Student accounts — individual users are never identified.
            </p>
            <div className="mt-4">
              {!hasRoleActivity ? (
                <ChartEmptyState message="No role-level usage recorded for this date range." />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={roleData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border" opacity={0.5} />
                      <XAxis
                        dataKey="role"
                        tick={{ fontSize: 12, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={tooltipContentStyle}
                        formatter={(value: unknown, name: unknown) => [
                          Number(value ?? 0).toLocaleString(),
                          name === 'queries'
                            ? 'Chatbot Queries'
                            : name === 'active_users'
                              ? 'Active Users'
                              : 'Total Requests',
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar
                        dataKey="requests"
                        name="Total Requests"
                        fill={PALETTE.indigo}
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="queries"
                        name="Chatbot Queries"
                        fill={PALETTE.blue}
                        radius={[6, 6, 0, 0]}
                      />
                      <Bar
                        dataKey="active_users"
                        name="Active Users"
                        fill={PALETTE.purple}
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* 3. Interactive Doughnut Chart: Feature / Request Type Distribution */}
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <h3 className="text-sm font-semibold text-ink">Usage Distribution by Feature</h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Breakdown of logged requests across CampusGenie tools.
            </p>
            <div className="mt-4">
              {featurePieData.length === 0 ? (
                <ChartEmptyState message="No feature usage distribution available for this range." />
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={featurePieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={84}
                        paddingAngle={2}
                      >
                        {featurePieData.map((entry, idx) => (
                          <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={tooltipContentStyle}
                        formatter={(value: unknown, name: unknown) => [
                          `${Number(value ?? 0).toLocaleString()} requests`,
                          String(name),
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* 4. Interactive Doughnut Chart: Token Consumption */}
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-ink">Token Consumption Split</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Combined total: <strong className="text-ink">{(totalInputTokens + totalOutputTokens).toLocaleString()}</strong> tokens ({formatCompactNumber(totalInputTokens + totalOutputTokens)})
                </p>
              </div>
            </div>
            <div className="mt-4">
              {tokenPieData.length === 0 ? (
                <ChartEmptyState message="No token consumption recorded for this date range." />
              ) : (
                <div className="h-60 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={tokenPieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={54}
                        outerRadius={82}
                        paddingAngle={3}
                      >
                        <Cell fill={PALETTE.blue} />
                        <Cell fill={PALETTE.violet} />
                      </Pie>
                      <Tooltip
                        contentStyle={tooltipContentStyle}
                        formatter={(value: unknown, name: unknown) => [
                          `${Number(value ?? 0).toLocaleString()} tokens`,
                          String(name),
                        ]}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-ink-subtle">
        Privacy note: Admin metrics display aggregate counts and token totals only. Individual student identities, private chat content, and API secrets are never exposed here.
      </p>
    </div>
  );
}
