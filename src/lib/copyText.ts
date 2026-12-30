/**
 * Converts a Markdown AI response into clean, readable plain text for copying.
 * Strips unnecessary Markdown syntax while preserving headings, paragraphs,
 * bullet points, numbered lists, code content, and meaningful structure.
 */
export function formatMarkdownForCopy(markdown: string): string {
  if (!markdown || !markdown.trim()) return '';

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCodeBlock = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    // Toggle fenced code blocks: keep code lines cleanly without ``` markers
    if (/^```/.test(trimmed)) {
      inCodeBlock = !inCodeBlock;
      continue;
    }

    if (inCodeBlock) {
      out.push(rawLine);
      continue;
    }

    if (!trimmed) {
      // Collapse consecutive blank lines
      if (out.length > 0 && out[out.length - 1] !== '') {
        out.push('');
      }
      continue;
    }

    // Skip horizontal rules and markdown table separator rows
    if (/^([-*_])\1{2,}$/.test(trimmed)) continue;
    if (/^\|?[\s:\-|]+\|?$/.test(trimmed) && trimmed.includes('-')) continue;

    let line = trimmed;

    // Strip HTML tags safely
    line = line.replace(/<[^>]+>/g, '');

    // Headings -> plain readable heading line (preserving spacing)
    if (/^#{1,6}\s+/.test(line)) {
      line = line.replace(/^#{1,6}\s+/, '').trim();
    } else if (/^>\s*/.test(line)) {
      line = line.replace(/^>\s*/, '').trim();
    } else if (/^\|.+\|$/.test(line)) {
      line = line
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((cell) => cell.trim())
        .filter(Boolean)
        .join(' | ');
    } else if (/^[-*+]\s+/.test(line)) {
      line = `• ${line.replace(/^[-*+]\s+/, '').trim()}`;
    } else if (/^\d+[.)]\s+/.test(line)) {
      // Keep numbered list marker intact (e.g., "1. First step")
      line = line.replace(/^(\d+)[.)]\s+/, '$1. ').trim();
    }

    // Markdown images -> alt text if present
    line = line.replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt: string) => alt.trim());

    // Markdown links [label](url) -> "label (url)" only if label differs meaningfully, else label
    line = line.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 ($2)');

    // Strip inline emphasis & backtick formatting symbols
    line = line
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/_([^_]+)_/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .trim();

    if (line) out.push(line);
  }

  return out.join('\n').trim();
}

/**
 * Copies text to clipboard using the modern Clipboard API with a safe textarea
 * fallback for restricted HTTP or older mobile browsers. Never throws.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy attempt below
    }
  }

  if (typeof document === 'undefined') return false;

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const copied = document.execCommand('copy');
    textarea.remove();
    return Boolean(copied);
  } catch {
    return false;
  }
}
