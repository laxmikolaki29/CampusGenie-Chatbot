import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock3,
  Download,
  FileCode2,
  FileText,
  Languages,
  Loader2,
  Menu,
  PanelLeftOpen,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatMode,
  Citation,
  RetrievalScope,
} from '../../types/chat';
import type { DocumentRecord } from '../../types/database';
import { ON_DEVICE_LANGUAGES } from '../../lib/indianLanguages';
import { getExportableMessages, type ExportFormat } from '../../lib/exportFormatters';
import {
  downloadConversationAsMarkdown,
  downloadConversationAsPdf,
  downloadConversationAsTxt,
} from '../../lib/exportPdf';
import type {
  EngineAvailability,
  TranslationProgress,
} from '../../lib/onDeviceTranslation';
import type { TranslatedEntry } from '../../hooks/useLocalTranslation';
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis';
import { WelcomeState } from './WelcomeState';
import { MessageBubble } from './MessageBubble';
import { Composer, type SelectedChatImage } from './Composer';

interface ChatViewProps {
  title: string;
  messages: ChatMessage[];
  isTemporaryChat: boolean;
  onToggleTemporaryChat: () => void;
  chatMode: ChatMode;
  onChatModeChange: (mode: ChatMode) => void;
  scope: RetrievalScope;
  onScopeChange: (scope: RetrievalScope) => void;
  availableDocuments?: DocumentRecord[];
  onSendMessage: (content: string, image?: SelectedChatImage | null) => void;
  isSending?: boolean;
  loadingLabel?: string;
  onAttachClick: () => void;
  onExplainMore?: (message: ChatMessage) => void;
  onSelectCitation?: (citation: Citation) => void;
  onFeedback?: (message: ChatMessage, rating: 'up' | 'down', comment?: string) => void;
  // On-device Indian language translation props
  selectedLanguage: string;
  onSelectedLanguageChange: (code: string) => void;
  translationAvailability?: EngineAvailability | null;
  translations?: Record<string, TranslatedEntry>;
  translatingMessageId?: string | null;
  translationProgress?: TranslationProgress | null;
  translationNotice?: string | null;
  onDismissTranslationNotice?: () => void;
  hasPendingModelDownload?: boolean;
  onConfirmModelDownload?: () => void;
  onCancelModelDownload?: () => void;
  onTranslate?: (message: ChatMessage, targetLanguage: string) => void;
  onToggleOriginal?: (messageId: string) => void;
  onRegenerateImage?: (message: ChatMessage) => void;
  onOpenMobileMenu: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebarCollapse: () => void;
}

export function ChatView({
  title,
  messages,
  isTemporaryChat,
  onToggleTemporaryChat,
  chatMode,
  onChatModeChange,
  scope,
  onScopeChange,
  availableDocuments,
  onSendMessage,
  isSending = false,
  loadingLabel = 'Searching authorized documents...',
  onAttachClick,
  onExplainMore,
  onSelectCitation,
  onFeedback,
  selectedLanguage,
  onSelectedLanguageChange,
  translationAvailability,
  translations = {},
  translatingMessageId,
  translationProgress,
  translationNotice,
  onDismissTranslationNotice,
  hasPendingModelDownload = false,
  onConfirmModelDownload,
  onCancelModelDownload,
  onTranslate,
  onToggleOriginal,
  onRegenerateImage,
  onOpenMobileMenu,
  isSidebarCollapsed,
  onToggleSidebarCollapse,
}: ChatViewProps) {
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [exportNotice, setExportNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const speech = useSpeechSynthesis();
  const stopSpeech = speech.stop;

  useEffect(() => {
    if (!showExportMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowExportMenu(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEscape);
    };
  }, [showExportMenu]);

  useEffect(() => {
    if (!exportNotice) return;
    const t = window.setTimeout(() => setExportNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [exportNotice]);

  const exportableMessages = getExportableMessages(messages, (msg) => {
    const tr = translations[msg.id];
    return tr && !tr.showOriginal ? tr.text : msg.content;
  });

  const handleExport = async (format: ExportFormat) => {
    setShowExportMenu(false);
    if (exportableMessages.length === 0) {
      setExportNotice({
        kind: 'error',
        text: 'No conversation messages to export yet. Start a chat first.',
      });
      return;
    }

    setExportingFormat(format);
    setExportNotice(null);
    try {
      let fileName = '';
      if (format === 'pdf') {
        fileName = await downloadConversationAsPdf({ title, messages: exportableMessages });
      } else if (format === 'txt') {
        fileName = downloadConversationAsTxt({ title, messages: exportableMessages });
      } else {
        fileName = downloadConversationAsMarkdown({ title, messages: exportableMessages });
      }
      setExportNotice({ kind: 'success', text: `Downloaded ${fileName}` });
    } catch {
      setExportNotice({
        kind: 'error',
        text: `Could not export as ${format.toUpperCase()}. Please try again.`,
      });
    } finally {
      setExportingFormat(null);
    }
  };

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Stop speech cleanly if the user clears the chat or starts a new conversation
  useEffect(() => {
    if (messages.length === 0) {
      stopSpeech();
    }
  }, [messages.length, stopSpeech]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Top minimal chat header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition hover:bg-surface-elevated hover:text-ink lg:hidden"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          {isSidebarCollapsed && (
            <button
              type="button"
              onClick={onToggleSidebarCollapse}
              className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition hover:bg-surface-elevated hover:text-ink lg:flex"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <h2 className="truncate text-sm font-semibold text-ink sm:text-[15px]">
            {title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Native-script on-device Indian language selector */}
          <label htmlFor="chat-lang-selector" className="sr-only">
            Select on-device translation language
          </label>
          <div className="relative flex items-center">
            <Languages
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-accent"
              aria-hidden="true"
            />
            <select
              id="chat-lang-selector"
              value={selectedLanguage}
              onChange={(e) => onSelectedLanguageChange(e.target.value)}
              title={
                translationAvailability
                  ? `${translationAvailability.label}: ${translationAvailability.detail}`
                  : '100% on-device translation (no cloud API)'
              }
              className="h-8 max-w-[130px] rounded-full border border-border bg-surface pl-7 pr-2.5 text-xs font-medium text-ink transition hover:border-accent/40 sm:max-w-[160px]"
            >
              {ON_DEVICE_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeName}
                </option>
              ))}
            </select>
          </div>

          {/* Export conversation dropdown (PDF / TXT / Markdown) */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              disabled={Boolean(exportingFormat)}
              onClick={() => {
                if (exportableMessages.length === 0) {
                  setExportNotice({
                    kind: 'error',
                    text: 'No conversation messages to export yet. Start a chat first.',
                  });
                  return;
                }
                setShowExportMenu((prev) => !prev);
              }}
              aria-expanded={showExportMenu}
              aria-haspopup="menu"
              aria-label="Export conversation"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-indigo-500/30 bg-gradient-to-r from-blue-600/10 to-violet-600/10 px-2.5 text-xs font-medium text-ink transition hover:border-indigo-500/60 hover:from-blue-600/15 hover:to-violet-600/15 disabled:opacity-60 sm:px-3"
            >
              {exportingFormat ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {exportingFormat === 'pdf' ? 'Exporting...' : 'Export'}
              </span>
            </button>

            {showExportMenu && (
              <div
                role="menu"
                aria-label="Export chat format"
                className="absolute right-0 top-10 z-30 w-52 rounded-xl border border-border bg-surface p-1 shadow-lg"
              >
                <p className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                  Export conversation ({exportableMessages.length})
                </p>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleExport('pdf')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-elevated"
                >
                  <FileText className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                  <span>Download as PDF</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleExport('txt')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-elevated"
                >
                  <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>Download as TXT</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleExport('md')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-ink hover:bg-surface-elevated"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                  <span>Download as Markdown (.md)</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleTemporaryChat}
            aria-pressed={isTemporaryChat}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
              isTemporaryChat
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-border bg-surface text-ink-muted hover:bg-surface-elevated hover:text-ink'
            }`}
          >
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">
              {isTemporaryChat ? 'Temp chat on' : 'Temporary'}
            </span>
          </button>
        </div>
      </header>

      {/* Temporary chat notice banner */}
      {isTemporaryChat && (
        <div
          role="status"
          className="border-b border-amber-500/20 bg-amber-500/5 px-4 py-2 text-center text-xs text-amber-800 dark:text-amber-200"
        >
          Temporary Chat is active: messages are not saved to history and temporary uploads/images are deleted when the session ends or expires.
        </div>
      )}

      {/* Local translation progress / model confirmation banner */}
      {(translationProgress || translationNotice) && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-elevated px-4 py-2 text-xs text-ink"
        >
          <span className="flex items-center gap-2">
            {translationProgress && (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" aria-hidden="true" />
            )}
            <span>{translationProgress?.message ?? translationNotice}</span>
          </span>

          <div className="flex items-center gap-2">
            {hasPendingModelDownload && (
              <>
                <button
                  type="button"
                  onClick={onConfirmModelDownload}
                  className="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-accent-hover"
                >
                  Download model locally
                </button>
                <button
                  type="button"
                  onClick={onCancelModelDownload}
                  className="rounded-lg border border-border px-2.5 py-1 text-[11px] text-ink-muted hover:text-ink"
                >
                  Cancel
                </button>
              </>
            )}
            {!hasPendingModelDownload && translationNotice && onDismissTranslationNotice && (
              <button
                type="button"
                onClick={onDismissTranslationNotice}
                className="font-medium text-ink-muted hover:text-ink"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {exportNotice && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
            exportNotice.kind === 'success'
              ? 'border-emerald-500/25 bg-emerald-500/5 text-emerald-800 dark:text-emerald-200'
              : 'border-amber-500/25 bg-amber-500/5 text-amber-800 dark:text-amber-200'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {exportNotice.kind === 'success' && (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{exportNotice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="font-medium opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {speech.notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-b border-border bg-surface-elevated px-4 py-2 text-xs text-ink"
        >
          <span>{speech.notice}</span>
          <button
            type="button"
            onClick={speech.clearNotice}
            className="font-medium text-ink-muted hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Conversation area */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {messages.length === 0 ? (
          <WelcomeState
            onSelectPrompt={(prompt) => onSendMessage(prompt)}
            isTemporaryChat={isTemporaryChat}
            chatMode={chatMode}
            onChatModeChange={onChatModeChange}
          />
        ) : (
          <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-6 sm:px-6">
            {messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                translation={translations[message.id]}
                isTranslating={translatingMessageId === message.id}
                onExplainMore={onExplainMore}
                onSelectCitation={onSelectCitation}
                onFeedback={onFeedback}
                onTranslate={onTranslate}
                onToggleOriginal={onToggleOriginal}
                speechStatus={
                  speech.activeMessageId === message.id ? speech.status : 'idle'
                }
                onListen={speech.play}
                onPauseSpeech={speech.pause}
                onResumeSpeech={speech.resume}
                onStopSpeech={speech.stop}
                onReplaySpeech={speech.replay}
                onRegenerateImage={onRegenerateImage}
              />
            ))}
            {isSending && (
              <div className="flex items-center gap-2.5 text-sm text-ink-muted" role="status">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                </span>
                <span>{loadingLabel}</span>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="shrink-0 bg-surface">
        <Composer
          onSend={onSendMessage}
          chatMode={chatMode}
          onChatModeChange={onChatModeChange}
          scope={scope}
          onScopeChange={onScopeChange}
          availableDocuments={availableDocuments}
          onAttachClick={onAttachClick}
          disabled={isSending}
          isTemporaryChat={isTemporaryChat}
        />
      </div>
    </div>
  );
}
