import type { ChatMode } from '../../types/chat';

interface ModeSelectorProps {
  mode: ChatMode;
  onChange: (mode: ChatMode) => void;
  variant?: 'cards' | 'compact';
  disabled?: boolean;
}

const MODE_META: Array<{
  id: ChatMode;
  emoji: string;
  title: string;
  shortTitle: string;
  badge: string;
  description: string;
  tooltip: string;
  activeClass: string;
  badgeClass: string;
}> = [
  {
    id: 'rag',
    emoji: '📚',
    title: 'College Knowledge Mode',
    shortTitle: 'College Knowledge',
    badge: 'RAG-Based',
    description:
      'Ask questions about college rules, policies, academics and official documents.',
    tooltip:
      'RAG-Based (Open Book): Searches your authorized college documents via Supabase pgvector and cites real sources.',
    activeClass:
      'border-blue-600/60 bg-blue-500/10 ring-2 ring-blue-500/20 shadow-xs',
    badgeClass:
      'bg-blue-600/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  },
  {
    id: 'closed-book',
    emoji: '🧠',
    title: 'General AI Mode',
    shortTitle: 'General AI',
    badge: 'Closed-Book',
    description:
      'Ask general questions, learn programming and understand academic concepts.',
    tooltip:
      'Closed-Book (Parametric AI): Answers directly from Gemini pretrained knowledge — skips college document search completely.',
    activeClass:
      'border-violet-600/60 bg-violet-500/10 ring-2 ring-violet-500/20 shadow-xs',
    badgeClass:
      'bg-violet-600/15 text-violet-700 dark:text-violet-300 border-violet-500/30',
  },
];

export function ModeSelector({
  mode,
  onChange,
  variant = 'cards',
  disabled = false,
}: ModeSelectorProps) {
  if (variant === 'compact') {
    return (
      <div
        role="radiogroup"
        aria-label="Select AI answering mode"
        className="mb-2 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start"
      >
        {MODE_META.map((item) => {
          const active = mode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              title={item.tooltip}
              onClick={() => onChange(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all duration-150 disabled:opacity-60 ${
                active
                  ? item.id === 'rag'
                    ? 'border-blue-600/60 bg-blue-600 text-white shadow-xs'
                    : 'border-violet-600/60 bg-violet-600 text-white shadow-xs'
                  : 'border-border bg-surface text-ink-muted hover:border-accent/40 hover:text-ink'
              }`}
            >
              <span aria-hidden="true">{item.emoji}</span>
              <span>{item.shortTitle}</span>
              <span
                className={`hidden rounded-full px-1.5 py-0.5 text-[10px] font-semibold sm:inline ${
                  active ? 'bg-white/20 text-white' : 'bg-surface-elevated text-ink-subtle'
                }`}
              >
                {item.badge}
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Select AI answering mode"
      className="mt-6 grid w-full grid-cols-1 gap-3 sm:grid-cols-2"
    >
      {MODE_META.map((item) => {
        const active = mode === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            title={item.tooltip}
            onClick={() => onChange(item.id)}
            className={`group flex flex-col items-start rounded-2xl border p-4 text-left transition-all duration-200 disabled:opacity-60 ${
              active
                ? item.activeClass
                : 'border-border bg-surface hover:border-accent/40 hover:bg-surface-elevated'
            }`}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-lg" aria-hidden="true">
                  {item.emoji}
                </span>
                <span className="text-sm font-semibold text-ink">{item.title}</span>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${item.badgeClass}`}
              >
                {item.badge}
              </span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              {item.description}
            </p>
          </button>
        );
      })}
    </div>
  );
}
