import type { ChatMessage, Citation, MessageSourceType } from '../types/chat';

export interface ExportableMessage {
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  createdAt: string;
  sourceType?: MessageSourceType;
  imageName?: string | null;
}

export type ExportFormat = 'pdf' | 'txt' | 'md';

/**
 * Generates a clean, filesystem-safe export filename matching:
 * `CampusGenie_Python_Unit_2_Notes.pdf`
 */
export function buildExportFileName(title: string, ext: ExportFormat): string {
  const raw = (title || 'Conversation').trim();
  const safe = raw
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60);
  const stem = safe || 'Conversation';
  return `CampusGenie_${stem}.${ext}`;
}

/**
 * Filters out UI-only transient system notices and preserves chronological order.
 * Reuses translated display text when the user is currently viewing a translation.
 */
export function getExportableMessages(
  messages: ChatMessage[],
  getDisplayedText?: (message: ChatMessage) => string,
): ExportableMessage[] {
  return messages
    .filter((m) => m.role === 'user' || m.status !== 'system_notice')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map((m) => ({
      role: m.role,
      content: (getDisplayedText ? getDisplayedText(m) : m.content).trim(),
      citations: Array.isArray(m.citations) ? m.citations : [],
      createdAt: m.createdAt,
      sourceType: m.sourceType,
      imageName: m.imageName ?? null,
    }))
    .filter((m) => m.content.length > 0 || Boolean(m.imageName));
}

export function formatCitationLine(citation: Citation): string {
  const loc = citation.pageNumber
    ? `p. ${citation.pageNumber}`
    : citation.sectionTitle
      ? citation.sectionTitle
      : null;
  return loc ? `${citation.title} (${loc})` : citation.title;
}

export function formatExportTimestamp(date: Date = new Date()): string {
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Converts Markdown into clean plain text while keeping headings, paragraphs,
 * bullets, numbered lists, table rows, and code lines readable.
 */
export function cleanMarkdownForPlainText(markdown: string): string {
  if (!markdown || !markdown.trim()) return '';
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCode = false;

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (/^```/.test(trimmed)) {
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(`  ${raw}`);
      continue;
    }
    if (!trimmed) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      continue;
    }
    if (/^([-*_])\1{2,}$/.test(trimmed)) continue;
    if (/^\|?[\s:\-|]+\|?$/.test(trimmed) && trimmed.includes('-')) continue;

    let line = trimmed.replace(/<[^>]+>/g, '');
    if (/^#{1,6}\s+/.test(line)) {
      line = line.replace(/^#{1,6}\s+/, '').trim();
    } else if (/^>\s*/.test(line)) {
      line = line.replace(/^>\s*/, '').trim();
    } else if (/^\|.+\|$/.test(line)) {
      line = line
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean)
        .join(' | ');
    } else if (/^[-*+]\s+/.test(line)) {
      line = `• ${line.replace(/^[-*+]\s+/, '').trim()}`;
    } else if (/^\d+[.)]\s+/.test(line)) {
      line = line.replace(/^(\d+)[.)]\s+/, '$1. ').trim();
    }

    line = line
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt: string) => alt.trim())
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 ($2)')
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

export function formatConversationAsTxt(params: {
  title: string;
  messages: ExportableMessage[];
  exportedAt?: Date;
}): string {
  const safeTitle = (params.title || 'CampusGenie Conversation').trim();
  const stamp = formatExportTimestamp(params.exportedAt);
  const divider = '='.repeat(60);
  const sep = '-'.repeat(60);

  const sections: string[] = [
    divider,
    'CampusGenie Assistance — Conversation Export',
    `Title: ${safeTitle}`,
    `Exported: ${stamp}`,
    divider,
    '',
  ];

  for (let i = 0; i < params.messages.length; i++) {
    const msg = params.messages[i];
    const roleLabel =
      msg.role === 'user'
        ? 'You'
        : msg.sourceType === 'generated_image'
          ? 'CampusGenie AI (Generated Illustration)'
          : msg.sourceType === 'image'
            ? 'CampusGenie AI (Image Analysis)'
            : 'CampusGenie AI';

    sections.push(roleLabel);
    if (msg.role === 'user' && msg.imageName) {
      sections.push(`[Attached image: ${msg.imageName}]`);
    }
    sections.push(cleanMarkdownForPlainText(msg.content));

    if (msg.role === 'assistant' && msg.citations.length > 0) {
      sections.push('');
      sections.push('Sources:');
      for (const c of msg.citations) {
        sections.push(`  - ${formatCitationLine(c)}`);
      }
    }

    if (i < params.messages.length - 1) {
      sections.push('');
      sections.push(sep);
      sections.push('');
    }
  }

  return sections.join('\n').trim() + '\n';
}

export function formatConversationAsMarkdown(params: {
  title: string;
  messages: ExportableMessage[];
  exportedAt?: Date;
}): string {
  const safeTitle = (params.title || 'CampusGenie Conversation').trim();
  const stamp = formatExportTimestamp(params.exportedAt);

  const parts: string[] = [
    `# ${safeTitle}`,
    '',
    `**Exported from:** CampusGenie Assistance  `,
    `**Exported on:** ${stamp}`,
    '',
    '---',
    '',
  ];

  for (let i = 0; i < params.messages.length; i++) {
    const msg = params.messages[i];
    const heading =
      msg.role === 'user'
        ? '## You'
        : msg.sourceType === 'generated_image'
          ? '## CampusGenie AI *(Generated Illustration)*'
          : msg.sourceType === 'image'
            ? '## CampusGenie AI *(Image Analysis)*'
            : '## CampusGenie AI';

    parts.push(heading);
    parts.push('');
    if (msg.role === 'user' && msg.imageName) {
      parts.push(`*Attached image: ${msg.imageName}*`);
      parts.push('');
    }
    parts.push(msg.content);

    if (msg.role === 'assistant' && msg.citations.length > 0) {
      parts.push('');
      parts.push('**Sources:**');
      for (const c of msg.citations) {
        parts.push(`- ${formatCitationLine(c)}`);
      }
    }

    if (i < params.messages.length - 1) {
      parts.push('');
      parts.push('---');
      parts.push('');
    }
  }

  return parts.join('\n').trim() + '\n';
}

