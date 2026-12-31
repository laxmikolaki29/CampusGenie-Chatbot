import {
  buildExportFileName,
  cleanMarkdownForPlainText,
  formatCitationLine,
  formatConversationAsMarkdown,
  formatConversationAsTxt,
  formatExportTimestamp,
  type ExportableMessage,
} from './exportFormatters';

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadConversationAsTxt(params: {
  title: string;
  messages: ExportableMessage[];
}): string {
  const fileName = buildExportFileName(params.title, 'txt');
  const content = formatConversationAsTxt(params);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, fileName);
  return fileName;
}

export function downloadConversationAsMarkdown(params: {
  title: string;
  messages: ExportableMessage[];
}): string {
  const fileName = buildExportFileName(params.title, 'md');
  const content = formatConversationAsMarkdown(params);
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, fileName);
  return fileName;
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const resp = await fetch('/campusgenie-icon.png');
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('logo read failed'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Generates a styled, multi-page PDF study document lazily using jsPDF.
 * Loaded on demand so the main chat bundle stays lightweight.
 */
export async function downloadConversationAsPdf(params: {
  title: string;
  messages: ExportableMessage[];
}): Promise<string> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 44;
  const contentWidth = pageWidth - marginX * 2;
  const footerReserve = 42;
  const maxY = pageHeight - footerReserve;

  const BRAND_BLUE: [number, number, number] = [37, 99, 235]; // #2563eb
  const BRAND_PURPLE: [number, number, number] = [124, 58, 237]; // #7c3aed
  const INK_DARK: [number, number, number] = [15, 23, 42]; // #0f172a
  const INK_MUTED: [number, number, number] = [71, 85, 105]; // #475569
  const USER_BG: [number, number, number] = [239, 246, 255]; // blue-50
  const AI_BG: [number, number, number] = [245, 243, 255]; // violet-50
  const BORDER_LIGHT: [number, number, number] = [226, 232, 240]; // slate-200

  let y = 0;

  const drawTopAccentBar = () => {
    doc.setFillColor(...BRAND_BLUE);
    doc.rect(0, 0, pageWidth * 0.55, 6, 'F');
    doc.setFillColor(...BRAND_PURPLE);
    doc.rect(pageWidth * 0.55, 0, pageWidth * 0.45, 6, 'F');
  };

  // First-page branded header
  drawTopAccentBar();
  y = 28;

  const logoDataUrl = await loadLogoDataUrl();
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX, y, 36, 36);
    } catch {
      // Skip logo cleanly if browser canvas/PNG encode fails
    }
  }

  const textStartX = logoDataUrl ? marginX + 46 : marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...BRAND_BLUE);
  doc.text('Campus', textStartX, y + 17);
  const campusWidth = doc.getTextWidth('Campus');
  doc.setTextColor(...BRAND_PURPLE);
  doc.text('Genie', textStartX + campusWidth, y + 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK_MUTED);
  doc.text('Assistance  ·  Ask · Learn · Achieve', textStartX, y + 32);

  y += 50;

  // Conversation title & export metadata
  const safeTitle = (params.title || 'CampusGenie Conversation').trim();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...INK_DARK);
  const titleLines = doc.splitTextToSize(safeTitle, contentWidth) as string[];
  doc.text(titleLines, marginX, y);
  y += titleLines.length * 18 + 2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...INK_MUTED);
  doc.text(`Exported on: ${formatExportTimestamp(new Date())}`, marginX, y);
  y += 12;

  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(1);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 18;

  const ensureSpace = (needed: number) => {
    if (y + needed > maxY) {
      doc.addPage();
      drawTopAccentBar();
      y = 32;
    }
  };

  for (const msg of params.messages) {
    const isUser = msg.role === 'user';
    const roleLabel = isUser
      ? 'You'
      : msg.sourceType === 'generated_image'
        ? 'CampusGenie AI (Generated Illustration)'
        : msg.sourceType === 'image'
          ? 'CampusGenie AI (Image Analysis)'
          : 'CampusGenie AI';

    const pillColor = isUser ? USER_BG : AI_BG;
    const roleTextColor = isUser ? BRAND_BLUE : BRAND_PURPLE;

    // Keep role badge together with at least 2 lines of content
    ensureSpace(56);

    doc.setFillColor(...pillColor);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.roundedRect(marginX, y - 10, contentWidth, 22, 4, 4, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...roleTextColor);
    doc.text(roleLabel, marginX + 10, y + 4);
    y += 26;

    if (isUser && msg.imageName) {
      ensureSpace(16);
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(9);
      doc.setTextColor(...INK_MUTED);
      doc.text(`[Attached image: ${msg.imageName}]`, marginX + 8, y);
      y += 14;
    }

    // Body rendering preserving paragraphs, headings, bullets, numbers, and code indentation
    const plainLines = cleanMarkdownForPlainText(msg.content).split('\n');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...INK_DARK);

    for (const rawLine of plainLines) {
      if (!rawLine.trim()) {
        y += 6;
        continue;
      }

      const isCodeLine = rawLine.startsWith('  ') && !rawLine.trim().startsWith('•');
      const isBullet = rawLine.trim().startsWith('• ');
      const indent = isCodeLine ? 16 : isBullet ? 14 : 8;
      const lineWidth = contentWidth - indent - 6;

      if (isCodeLine) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(9);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
      }

      const safeText = isBullet
        ? `- ${rawLine.trim().slice(2)}` // ASCII dash renders cleanly across all jsPDF built-in fonts
        : rawLine;
      const wrapped = doc.splitTextToSize(safeText, lineWidth) as string[];
      for (const wl of wrapped) {
        ensureSpace(15);
        doc.text(wl, marginX + indent, y);
        y += isCodeLine ? 12.5 : 14;
      }
    }

    // Verified sources footer per AI message
    if (!isUser && msg.citations.length > 0) {
      y += 6;
      ensureSpace(24);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...INK_MUTED);
      doc.text('Sources:', marginX + 8, y);
      y += 12;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      for (const citation of msg.citations) {
        const line = `- ${formatCitationLine(citation)}`;
        const wrapped = doc.splitTextToSize(line, contentWidth - 20) as string[];
        for (const wl of wrapped) {
          ensureSpace(12);
          doc.text(wl, marginX + 14, y);
          y += 11.5;
        }
      }
    }

    y += 14;
  }

  // Add consistent page numbers & brand footer across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 30, pageWidth - marginX, pageHeight - 30);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...INK_MUTED);
    doc.text('CampusGenie Assistance — Study Export', marginX, pageHeight - 16);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 16, {
      align: 'right',
    });
  }

  const fileName = buildExportFileName(params.title, 'pdf');
  doc.save(fileName);
  return fileName;
}

