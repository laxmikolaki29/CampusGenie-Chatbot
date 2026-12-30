import { FileCheck2, ShieldCheck } from 'lucide-react';
import { STARTER_PROMPTS } from '../../lib/constants';
import type { ChatMode } from '../../types/chat';
import { ModeSelector } from './ModeSelector';

interface WelcomeStateProps {
  onSelectPrompt: (prompt: string) => void;
  isTemporaryChat: boolean;
  chatMode: ChatMode;
  onChatModeChange: (mode: ChatMode) => void;
}

const GENERAL_STARTER_PROMPTS = [
  {
    title: 'Explain a programming concept',
    prompt: 'Explain the difference between HTML and CSS with a simple example.',
  },
  {
    title: 'Learn JavaScript fundamentals',
    prompt: 'Explain JavaScript closures with a beginner-friendly code example.',
  },
  {
    title: 'Understand CS concepts',
    prompt: 'What is the difference between a process and a thread in operating systems?',
  },
  {
    title: 'Quick Python practice',
    prompt: 'Explain how Python list comprehensions work with 2 short examples.',
  },
] as const;

export function WelcomeState({
  onSelectPrompt,
  isTemporaryChat,
  chatMode,
  onChatModeChange,
}: WelcomeStateProps) {
  const prompts = chatMode === 'closed-book' ? GENERAL_STARTER_PROMPTS : STARTER_PROMPTS;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-10 sm:px-6">
      <div className="flex items-center justify-center rounded-2xl px-4 py-1 dark:bg-white/95 dark:px-5 dark:py-2.5 dark:shadow-md">
        <img
          src="/campusgenie-logo.png"
          alt="CampusGenie — Ask, Learn, Achieve"
          className="h-28 w-auto object-contain sm:h-36"
        />
      </div>

      <h1 className="mt-5 text-center text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        {isTemporaryChat ? 'Temporary chat' : 'Ask your campus documents'}
      </h1>

      <p className="mt-2.5 max-w-xl text-center text-sm leading-relaxed text-ink-muted sm:text-[15px]">
        {isTemporaryChat
          ? 'This session is not saved to history. Temporary uploads will be cleaned up when the session ends or expires.'
          : 'Get concise, grounded answers strictly from your private files and approved shared college resources — with verified citations.'}
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-ink-subtle">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1">
          <FileCheck2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          PDF, DOCX, TXT, MD (max 20 MB)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated px-3 py-1">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          No answer? Exact fallback, never guessed
        </span>
      </div>

      <ModeSelector
        mode={chatMode}
        onChange={onChatModeChange}
        variant="cards"
      />

      <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
        {prompts.map((item) => (
          <button
            key={item.title}
            type="button"
            onClick={() => onSelectPrompt(item.prompt)}
            className="group rounded-xl border border-border bg-surface p-3.5 text-left transition hover:border-accent/40 hover:bg-surface-elevated"
          >
            <p className="text-sm font-medium text-ink group-hover:text-accent">
              {item.title}
            </p>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-muted">
              {item.prompt}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
}
