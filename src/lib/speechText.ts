/**
 * Pure text-preparation helpers for 100% browser-local Web Speech API TTS.
 * Strips Markdown symbols, code formatting, raw URLs, and HTML tags so AI
 * responses sound natural when read aloud.
 */

const TTS_LANG_MAP: Record<string, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  kn: 'kn-IN',
  te: 'te-IN',
  ta: 'ta-IN',
  ml: 'ml-IN',
  mr: 'mr-IN',
  bn: 'bn-IN',
  gu: 'gu-IN',
  pa: 'pa-IN',
  ur: 'ur-PK',
};

export interface VoiceLike {
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export function getTtsLangTag(code: string): string {
  const normalized = (code || 'en').trim().toLowerCase();
  return TTS_LANG_MAP[normalized] ?? 'en-US';
}

/**
 * Converts Markdown-formatted AI responses into clean, natural spoken prose.
 */
export function stripMarkdownForSpeech(markdown: string): string {
  if (!markdown || !markdown.trim()) return '';

  let text = markdown;

  // Replace fenced code blocks with a brief spoken cue
  text = text.replace(/```[\s\S]*?```/g, ' Code block omitted. ');

  // Remove HTML tags (defense in depth)
  text = text.replace(/<[^>]+>/g, ' ');

  // Markdown images -> alt text if meaningful, else omit
  text = text.replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt: string) =>
    alt.trim() ? ` ${alt.trim()}. ` : ' ',
  );

  // Markdown links [label](url) -> label only
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');

  // Remove raw standalone URLs
  text = text.replace(/https?:\/\/\S+/gi, '');

  // Unwrap inline code backticks while keeping identifier/word readable
  text = text.replace(/`([^`]+)`/g, '$1');

  // Process line-by-line for headings, lists, blockquotes, and tables
  const lines = text.split(/\r?\n/);
  const spokenLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Skip horizontal rules and markdown table separator rows
    if (/^([-*_])\1{2,}$/.test(line)) continue;
    if (/^\|?[\s:\-|]+\|?$/.test(line) && line.includes('-')) continue;

    let clean = line;

    // Heading -> strip '#' and ensure sentence pause
    if (/^#{1,6}\s+/.test(clean)) {
      clean = clean.replace(/^#{1,6}\s+/, '').trim();
      if (clean && !/[.!?।:]$/.test(clean)) clean += '.';
    } else if (/^>\s*/.test(clean)) {
      clean = clean.replace(/^>\s*/, '').trim();
    } else if (/^\|.+\|$/.test(clean)) {
      // Table row -> comma-separated cells ending with period
      clean = clean
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(', ');
      if (clean && !/[.!?।]$/.test(clean)) clean += '.';
    } else if (/^[-*+•]\s+/.test(clean) || /^\d+[.)]\s+/.test(clean)) {
      clean = clean.replace(/^[-*+•]\s+/, '').replace(/^\d+[.)]\s+/, '').trim();
      if (clean && !/[.!?।,;]$/.test(clean)) clean += '.';
    }

    // Strip bold / italic / strikethrough formatting characters
    clean = clean
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (clean) spokenLines.push(clean);
  }

  return spokenLines.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Splits long spoken text into sentence-aligned chunks so browser SpeechSynthesis
 * engines read complete long answers reliably without silent cutoffs.
 */
export function splitSpeechIntoChunks(text: string, maxChunkLength = 220): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChunkLength) return [cleaned];

  // Split on English and Indic sentence terminators
  const sentences = cleaned.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = '';

  const pushLongSegment = (segment: string) => {
    const words = segment.split(/\s+/);
    let buf = '';
    for (const word of words) {
      if (!buf) {
        buf = word;
      } else if (buf.length + 1 + word.length <= maxChunkLength) {
        buf += ` ${word}`;
      } else {
        chunks.push(buf);
        buf = word;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const sentence of sentences) {
    const s = sentence.trim();
    if (!s) continue;

    if (s.length > maxChunkLength) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      pushLongSegment(s);
      continue;
    }

    if (!current) {
      current = s;
    } else if (current.length + 1 + s.length <= maxChunkLength) {
      current += ` ${s}`;
    } else {
      chunks.push(current);
      current = s;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

/**
 * Selects the best available browser voice for the requested BCP-47 language tag.
 * Prefers exact locale match and local-service voices for privacy & reliability.
 */
export function pickBestVoiceForLanguage<T extends VoiceLike>(
  voices: readonly T[],
  targetTag: string,
): { voice: T | null; matched: boolean } {
  if (!voices || voices.length === 0) {
    return { voice: null, matched: false };
  }

  const target = targetTag.toLowerCase();
  const base = target.split('-')[0];

  const rank = (v: T): number => {
    const vLang = (v.lang || '').toLowerCase();
    let score = 0;
    if (vLang === target) score += 100;
    else if (vLang.startsWith(`${base}-`) || vLang === base) score += 60;
    else return -1;

    if (v.localService) score += 10;
    if (v.default) score += 2;
    return score;
  };

  let best: T | null = null;
  let bestScore = -1;

  for (const v of voices) {
    const s = rank(v);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }

  if (best) {
    return { voice: best, matched: true };
  }

  return { voice: null, matched: false };
}
