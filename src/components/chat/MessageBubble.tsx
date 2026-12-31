import { useEffect, useRef, useState } from 'react';
import {
  BookOpenCheck,
  Check,
  Copy,
  Download,
  Globe,
  Image as ImageIcon,
  Info,
  Languages,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from 'lucide-react';
import type { ChatMessage, Citation } from '../../types/chat';
import { getLanguageByCode, ON_DEVICE_LANGUAGES } from '../../lib/indianLanguages';
import { copyTextToClipboard, formatMarkdownForCopy } from '../../lib/copyText';
import type { TranslatedEntry } from '../../hooks/useLocalTranslation';
import type { SpeechStatus } from '../../hooks/useSpeechSynthesis';
import { MarkdownRenderer } from '../ui/MarkdownRenderer';

interface MessageBubbleProps {
  message: ChatMessage;
  translation?: TranslatedEntry;
  isTranslating?: boolean;
  onExplainMore?: (message: ChatMessage) => void;
  onSelectCitation?: (citation: Citation) => void;
  onFeedback?: (message: ChatMessage, rating: 'up' | 'down', comment?: string) => void;
  onTranslate?: (message: ChatMessage, targetLanguage: string) => void;
  onToggleOriginal?: (messageId: string) => void;
  speechStatus?: SpeechStatus;
  onListen?: (messageId: string, text: string, langCode: string) => void;
  onPauseSpeech?: () => void;
  onResumeSpeech?: () => void;
  onStopSpeech?: () => void;
  onReplaySpeech?: (messageId: string, text: string, langCode: string) => void;
  onRegenerateImage?: (message: ChatMessage) => void;
}

export function MessageBubble({
  message,
  translation,
  isTranslating = false,
  onExplainMore,
  onSelectCitation,
  onFeedback,
  onTranslate,
  onToggleOriginal,
  speechStatus = 'idle',
  onListen,
  onPauseSpeech,
  onResumeSpeech,
  onStopSpeech,
  onReplaySpeech,
  onRegenerateImage,
}: MessageBubbleProps) {
  const [selectedRating, setSelectedRating] = useState<'up' | 'down' | null>(null);
  const [showTranslateMenu, setShowTranslateMenu] = useState(false);
  const [showDownFeedbackForm, setShowDownFeedbackForm] = useState(false);
  const [downComment, setDownComment] = useState('');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');
  const [promptCopied, setPromptCopied] = useState(false);
  const [downloadingImage, setDownloadingImage] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const translateMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const cleanText = formatMarkdownForCopy(displayedText);
    const ok = await copyTextToClipboard(cleanText);
    setCopyState(ok ? 'copied' : 'error');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyState('idle');
    }, 2000);
  };

  useEffect(() => {
    if (!showTranslateMenu) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        translateMenuRef.current &&
        !translateMenuRef.current.contains(event.target as Node)
      ) {
        setShowTranslateMenu(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowTranslateMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showTranslateMenu]);

  const showingTranslated = Boolean(translation && !translation.showOriginal);
  const displayedText = showingTranslated ? translation!.text : message.content;
  const activeLangMeta = showingTranslated
    ? getLanguageByCode(translation!.targetLang)
    : getLanguageByCode('en');

  if (message.role === 'user') {
    return (
      <div className="flex flex-col items-end gap-1">
        <div
          dir={activeLangMeta.dir}
          className="max-w-[85%] space-y-2 rounded-2xl rounded-br-md bg-user-bubble px-4 py-2.5 text-[15px] leading-relaxed text-ink sm:max-w-[75%]"
        >
          {message.imagePreviewUrl && (
            <img
              src={message.imagePreviewUrl}
              alt={message.imageName ? `Uploaded image: ${message.imageName}` : 'Uploaded image'}
              referrerPolicy="no-referrer"
              className="max-h-60 w-auto rounded-xl object-contain ring-1 ring-border"
            />
          )}
          <p className="whitespace-pre-wrap break-words">{displayedText}</p>
        </div>

        {/* Allow translating user-visible message locally too */}
        {translation && (
          <div className="flex items-center gap-1.5 text-[10px] text-ink-subtle">
            <span>
              {showingTranslated
                ? `On-device (${activeLangMeta.nativeName})`
                : 'Original'}
            </span>
            <button
              type="button"
              onClick={() => onToggleOriginal?.(message.id)}
              className="font-medium text-accent hover:underline"
            >
              {showingTranslated ? 'Show original' : `Show ${getLanguageByCode(translation.targetLang).nativeName}`}
            </button>
          </div>
        )}
      </div>
    );
  }

  const isSystemNotice = message.status === 'system_notice';
  const hasCitations = Boolean(message.citations && message.citations.length > 0);
  const canShowActions = !isSystemNotice && message.status === 'answered';
  const isImageAnswer = message.sourceType === 'image';
  const isGeneratedImage = message.sourceType === 'generated_image';

  const handleDownloadGeneratedImage = async () => {
    if (!message.imagePreviewUrl) return;
    setDownloadingImage(true);
    try {
      const resp = await fetch(message.imagePreviewUrl);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (message.generatedPrompt ?? 'campusgenie_image')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 40) || 'image';
      a.download = `CampusGenie_${slug}.${blob.type.includes('jpeg') ? 'jpg' : 'png'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      window.open(message.imagePreviewUrl, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloadingImage(false);
    }
  };

  const handleCopyPrompt = async () => {
    const promptText = message.generatedPrompt ?? message.content;
    const ok = await copyTextToClipboard(promptText);
    if (ok) {
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 2000);
    }
  };

  return (
    <div className="flex items-start gap-3">
      <div
        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
          isSystemNotice
            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
            : 'bg-accent-soft text-accent'
        }`}
        aria-hidden="true"
      >
        {isSystemNotice ? (
          <Info className="h-4 w-4" />
        ) : isImageAnswer ? (
          <ImageIcon className="h-4 w-4" />
        ) : (
          <img
            src="/campusgenie-icon.png"
            alt=""
            className="h-7 w-7 rounded-lg bg-white/95 object-contain p-0.5"
          />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        {/* Source kind / answering mode label on every AI response */}
        {!isSystemNotice && isGeneratedImage && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/30 bg-gradient-to-r from-blue-500/10 to-purple-500/10 px-2.5 py-0.5 text-[11px] font-medium text-purple-700 dark:text-purple-300">
              <span aria-hidden="true">🎨</span>
              <span>AI Generated Illustration</span>
            </span>
            {message.generatedStyle && (
              <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                {message.generatedStyle}
              </span>
            )}
            {message.generatedAspectRatio && (
              <span className="rounded-full border border-border bg-surface-elevated px-2 py-0.5 text-[10px] text-ink-subtle">
                {message.generatedAspectRatio}
              </span>
            )}
          </div>
        )}
        {!isSystemNotice && isImageAnswer && (
          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/25 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent">
            <ImageIcon className="h-3 w-3" aria-hidden="true" />
            Image analysis
          </span>
        )}
        {!isSystemNotice && !isImageAnswer && !isGeneratedImage && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              message.mode === 'closed-book'
                ? 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                : 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300'
            }`}
          >
            <span aria-hidden="true">
              {message.mode === 'closed-book' ? '🧠' : '📚'}
            </span>
            <span>
              {message.mode === 'closed-book'
                ? 'Answered using General AI Knowledge (Closed-Book)'
                : 'Answered using College Knowledge (RAG)'}
            </span>
          </span>
        )}

        {/* Active on-device translation indicator */}
        {translation && (
          <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-2.5 py-1 text-[11px] text-emerald-800 dark:text-emerald-200">
            <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {showingTranslated
                ? `${activeLangMeta.nativeName} · On-device (${translation.engineUsed === 'chrome_builtin' ? 'Chrome AI' : 'Local NLLB-200'})`
                : 'Showing original English'}
            </span>
            <button
              type="button"
              onClick={() => onToggleOriginal?.(message.id)}
              className="font-semibold underline underline-offset-2 hover:opacity-80"
            >
              {showingTranslated ? 'Show original' : `Show ${getLanguageByCode(translation.targetLang).nativeName}`}
            </button>
          </div>
        )}

        {/* Inline AI-generated image card */}
        {isGeneratedImage && message.imagePreviewUrl && (
          <div className="space-y-2">
            <div className="overflow-hidden rounded-2xl border border-border bg-surface-elevated shadow-sm">
              <img
                src={message.imagePreviewUrl}
                alt={message.generatedPrompt ?? 'AI generated educational illustration'}
                referrerPolicy="no-referrer"
                className="max-h-[480px] w-full object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                disabled={downloadingImage}
                onClick={() => void handleDownloadGeneratedImage()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-medium text-ink transition hover:border-blue-500/50 hover:text-blue-600 disabled:opacity-60 dark:hover:text-blue-400"
              >
                {downloadingImage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Download Image
              </button>
              {onRegenerateImage && (
                <button
                  type="button"
                  onClick={() => onRegenerateImage(message)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 font-medium text-ink transition hover:border-violet-500/50 hover:text-violet-600 dark:hover:text-violet-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Regenerate
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                  promptCopied
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-border bg-surface text-ink hover:border-accent/50 hover:text-accent'
                }`}
              >
                {promptCopied ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {promptCopied ? 'Prompt Copied!' : 'Copy Prompt'}
              </button>
            </div>
          </div>
        )}

        <div dir={activeLangMeta.dir}>
          {isSystemNotice ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3.5 py-2.5 text-sm leading-relaxed text-ink">
              {message.content}
            </div>
          ) : (
            <MarkdownRenderer content={displayedText} />
          )}
        </div>

        {/* Helpful guidance below RAG not-found exact fallback string */}
        {!isSystemNotice &&
          !isImageAnswer &&
          message.mode !== 'closed-book' &&
          message.status === 'not_found' && (
            <p className="text-xs text-ink-muted">
              Please contact the college administration for confirmation, or switch to{' '}
              <span className="font-medium text-violet-700 dark:text-violet-300">
                General AI Mode (Closed-Book)
              </span>{' '}
              for non-college conceptual questions.
            </p>
          )}

        {/* Verified DB citations stay completely untouched even after translation (never shown for Closed-Book) */}
        {hasCitations && message.mode !== 'closed-book' && (
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-ink-subtle">
              Sources ({message.citations?.length})
            </p>
            <div className="flex flex-wrap gap-1.5" aria-label="Verified source citations">
              {message.citations?.map((citation) => {
                const locator = citation.pageNumber
                  ? `p. ${citation.pageNumber}`
                  : citation.sectionTitle
                    ? citation.sectionTitle
                    : null;
                const accessibleLabel = locator
                  ? `Open source ${citation.title}, ${locator}`
                  : `Open source ${citation.title}`;
                return (
                  <button
                    key={citation.chunkId}
                    type="button"
                    onClick={() => onSelectCitation?.(citation)}
                    aria-label={accessibleLabel}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-2.5 py-1 text-xs font-medium text-ink transition hover:border-accent/50 hover:text-accent"
                  >
                    <BookOpenCheck className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                    <span className="truncate">{citation.title}</span>
                    {locator && (
                      <span className="shrink-0 text-ink-subtle">· {locator}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {canShowActions && (
          <div className="flex flex-wrap items-center gap-1 pt-0.5 text-xs text-ink-subtle">
            <button
              type="button"
              onClick={() => onExplainMore?.(message)}
              className="rounded-md px-2 py-1 font-medium transition hover:bg-surface-elevated hover:text-ink"
            >
              Explain in detail
            </button>

            {onTranslate && (
              <div className="relative" ref={translateMenuRef}>
                <button
                  type="button"
                  disabled={isTranslating}
                  onClick={() => setShowTranslateMenu((prev) => !prev)}
                  aria-expanded={showTranslateMenu}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition hover:bg-surface-elevated hover:text-ink disabled:opacity-60"
                >
                  {isTranslating ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                  ) : (
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Translate locally
                </button>
                {showTranslateMenu && (
                  <div
                    role="menu"
                    aria-label="Translate on-device into Indian language"
                    className="absolute bottom-8 left-0 z-20 max-h-64 w-48 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg"
                  >
                    <p className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-ink-subtle">
                      On-device (private)
                    </p>
                    {ON_DEVICE_LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowTranslateMenu(false);
                          onTranslate(message, lang.code);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-surface-elevated"
                      >
                        <span className="font-medium">{lang.nativeName}</span>
                        <span className="text-[10px] text-ink-subtle">{lang.englishName}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {onListen && (
              <div className="inline-flex items-center gap-1">
                {speechStatus === 'idle' ? (
                  <button
                    type="button"
                    onClick={() => onListen(message.id, displayedText, activeLangMeta.code)}
                    aria-label="Listen to response aloud"
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition hover:bg-surface-elevated hover:text-ink"
                  >
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Listen
                  </button>
                ) : (
                  <div
                    role="group"
                    aria-label="Audio playback controls"
                    className="inline-flex items-center gap-0.5 rounded-lg border border-accent/30 bg-accent-soft px-1 py-0.5 text-accent"
                  >
                    {speechStatus === 'playing' ? (
                      <>
                        <span
                          className="ml-1 mr-0.5 h-1.5 w-1.5 animate-pulse rounded-full bg-accent"
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          onClick={onPauseSpeech}
                          className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium hover:bg-surface/60"
                          aria-label="Pause audio"
                        >
                          <Pause className="h-3 w-3" aria-hidden="true" />
                          Pause
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={onResumeSpeech}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium hover:bg-surface/60"
                        aria-label="Resume audio"
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onStopSpeech}
                      className="inline-flex items-center rounded-md p-1 hover:bg-surface/60"
                      aria-label="Stop audio"
                      title="Stop"
                    >
                      <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onReplaySpeech?.(message.id, displayedText, activeLangMeta.code)}
                      className="inline-flex items-center rounded-md p-1 hover:bg-surface/60"
                      aria-label="Replay audio from beginning"
                      title="Replay"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={copyState === 'copied' ? 'Copied response' : 'Copy response to clipboard'}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                copyState === 'copied'
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : copyState === 'error'
                    ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                    : 'hover:bg-surface-elevated hover:text-ink'
              }`}
            >
              {copyState === 'copied' ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {copyState === 'copied'
                  ? 'Copied!'
                  : copyState === 'error'
                    ? 'Copy failed'
                    : 'Copy'}
              </span>
            </button>

            <span className="mx-1 h-3 w-px bg-border" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                setSelectedRating('up');
                setShowDownFeedbackForm(false);
                onFeedback?.(message, 'up');
              }}
              aria-pressed={selectedRating === 'up'}
              className={`rounded-md p-1 transition ${
                selectedRating === 'up'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'hover:bg-surface-elevated hover:text-ink'
              }`}
              aria-label="Helpful response"
            >
              <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setShowDownFeedbackForm((prev) => !prev)}
              aria-pressed={selectedRating === 'down'}
              aria-expanded={showDownFeedbackForm}
              className={`rounded-md p-1 transition ${
                selectedRating === 'down'
                  ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                  : 'hover:bg-surface-elevated hover:text-ink'
              }`}
              aria-label="Unhelpful response"
            >
              <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {canShowActions && showDownFeedbackForm && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSelectedRating('down');
              setShowDownFeedbackForm(false);
              onFeedback?.(message, 'down', downComment.trim() || undefined);
              setDownComment('');
            }}
            className="flex max-w-md flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-elevated p-2"
          >
            <label htmlFor={`fb-${message.id}`} className="sr-only">
              Optional feedback comment
            </label>
            <input
              id={`fb-${message.id}`}
              type="text"
              maxLength={1000}
              value={downComment}
              onChange={(e) => setDownComment(e.target.value)}
              placeholder="Optional: what could be improved?"
              className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-ink"
            />
            <button
              type="submit"
              className="rounded-lg bg-accent px-2.5 py-1 text-xs font-medium text-white hover:bg-accent-hover"
            >
              Send
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDownFeedbackForm(false);
                setDownComment('');
              }}
              className="rounded-lg px-2 py-1 text-xs text-ink-muted hover:text-ink"
            >
              Cancel
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
