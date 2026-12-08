'use client';

import {
  CATEGORIES,
  ExportTextBlock,
  NotePage,
  NotebookPrintColorMode,
  getFontById,
  getThemeByColor,
  parseHtmlToExportBlocks,
} from './notebookCatalog';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  font: string
): string[] {
  ctx.save();
  ctx.font = font;
  const cleaned = text.trim();
  if (!cleaned) {
    ctx.restore();
    return [''];
  }
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      if (ctx.measureText(word).width > maxWidth) {
        let slice = '';
        for (const ch of word) {
          if (ctx.measureText(slice + ch).width > maxWidth && slice) {
            lines.push(slice);
            slice = ch;
          } else {
            slice += ch;
          }
        }
        currentLine = slice;
      } else {
        currentLine = word;
      }
    }
  }
  if (currentLine) lines.push(currentLine);
  ctx.restore();
  return lines.length > 0 ? lines : [''];
}

function isMainlyLatin(text: string): boolean {
  const arabicCount = (text.match(/[\u0600-\u06FF]/g) || []).length;
  const latinCount = (text.match(/[A-Za-z]/g) || []).length;
  return latinCount > arabicCount;
}

function drawPaperTexture(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  style: string,
  bw: boolean
) {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 24);
  ctx.clip();

  if (bw) {
    ctx.fillStyle = '#ffffff';
  } else if (style === 'cream') {
    ctx.fillStyle = '#fdfbf2';
  } else if (style === 'english' || style === 'ruled') {
    ctx.fillStyle = '#fffef9';
  } else {
    ctx.fillStyle = '#ffffff';
  }
  ctx.fillRect(x, y, w, h);

  if (style === 'grid') {
    ctx.strokeStyle = bw ? 'rgba(15,23,42,0.08)' : 'rgba(148,163,184,0.18)';
    ctx.lineWidth = 1;
    for (let gx = x; gx <= x + w; gx += 28) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
      ctx.stroke();
    }
    for (let gy = y; gy <= y + h; gy += 28) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }
  } else if (style === 'dots') {
    ctx.fillStyle = bw ? 'rgba(15,23,42,0.2)' : 'rgba(100,116,139,0.26)';
    for (let gx = x + 18; gx < x + w; gx += 24) {
      for (let gy = y + 18; gy < y + h; gy += 24) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (style === 'ruled' || style === 'english') {
    ctx.strokeStyle = bw
      ? 'rgba(15,23,42,0.12)'
      : style === 'english'
      ? 'rgba(99,102,241,0.16)'
      : 'rgba(59,130,246,0.16)';
    ctx.lineWidth = 1;
    for (let gy = y + 128; gy < y + h - 44; gy += 34) {
      ctx.beginPath();
      ctx.moveTo(x + 48, gy);
      ctx.lineTo(x + w - 28, gy);
      ctx.stroke();
    }
    if (style === 'english') {
      ctx.strokeStyle = bw ? 'rgba(15,23,42,0.28)' : 'rgba(244,63,94,0.34)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 76, y + 84);
      ctx.lineTo(x + 76, y + h - 30);
      ctx.stroke();
    }
  }

  // Spiral rings along the left edge
  const ringCount = Math.max(6, Math.floor((h - 120) / 88));
  for (let i = 0; i < ringCount; i++) {
    const ry = y + 90 + i * ((h - 170) / Math.max(1, ringCount - 1));
    ctx.fillStyle = bw ? '#334155' : '#94a3b8';
    drawRoundedRect(ctx, x - 6, ry, 28, 12, 6);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.restore();
}

export async function downloadNotePageImage(
  page: NotePage,
  mode: NotebookPrintColorMode,
  options?: {
    studentName?: string;
    pageNumber?: number;
    totalPages?: number;
  }
): Promise<boolean> {
  if (typeof document === 'undefined') return false;

  const isBw = mode === 'bw';
  const theme = getThemeByColor(page.color);
  const accentColor = isBw ? '#0f172a' : page.accentHex || theme.swatch;
  const fontCfg = getFontById(page.fontId);
  const fontFamily = fontCfg.cssFont;

  const pageWidth = 1120;
  const outerPad = 36;
  const innerLeftPad = 100;
  const innerRightPad = 56;
  const contentMaxWidth = pageWidth - innerLeftPad - innerRightPad;

  const tempCanvas = document.createElement('canvas');
  const mctx = tempCanvas.getContext('2d');
  if (!mctx) return false;

  const titleFont = `900 32px ${fontFamily}`;
  const bodyFont = `600 20px ${fontFamily}`;
  const tableFont = `700 17px ${fontFamily}`;
  const metaFont = `700 15px ${fontFamily}`;

  const titleLines = wrapTextLines(mctx, `${page.icon || '📝'}  ${page.title}`, contentMaxWidth - 40, titleFont);
  const blocks: ExportTextBlock[] = parseHtmlToExportBlocks(page.content || '');

  interface LayoutLine {
    kind: 'paragraph' | 'bullet' | 'tableRow';
    lines: string[];
    cells?: string[];
    isHeader?: boolean;
  }

  const laidOut: LayoutLine[] = [];
  let contentHeight = 0;

  if (blocks.length === 0) {
    laidOut.push({
      kind: 'paragraph',
      lines: ['لا توجد ملاحظات مكتوبة داخل هذه الصفحة بعد.'],
    });
    contentHeight += 40;
  } else {
    for (const blk of blocks) {
      if (blk.kind === 'tableRow' && blk.cells) {
        laidOut.push({ kind: 'tableRow', lines: [blk.text], cells: blk.cells, isHeader: blk.isHeader });
        contentHeight += 44;
      } else {
        const wrapped = wrapTextLines(mctx, blk.text, contentMaxWidth - 10, bodyFont);
        laidOut.push({ kind: blk.kind, lines: wrapped });
        contentHeight += wrapped.length * 34 + 14;
      }
    }
  }

  const sideNoteText = (page.sideNote || '').trim();
  const sideNoteLines = sideNoteText
    ? wrapTextLines(mctx, sideNoteText, contentMaxWidth - 40, metaFont)
    : [];
  const sideNoteHeight = sideNoteLines.length > 0 ? 52 + sideNoteLines.length * 26 : 0;

  const cards = page.vocabCards || [];
  const cardsRows = Math.ceil(cards.length / 2);
  const cardsHeight = cards.length > 0 ? 58 + cardsRows * 86 : 0;

  const headerHeight = 148 + titleLines.length * 42;
  const footerHeight = 86;
  const totalHeight = Math.max(
    860,
    outerPad * 2 + headerHeight + contentHeight + sideNoteHeight + cardsHeight + footerHeight + 60
  );

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = pageWidth * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.scale(scale, scale);

  // Backdrop
  ctx.fillStyle = isBw ? '#f8fafc' : '#e2e8f0';
  ctx.fillRect(0, 0, pageWidth, totalHeight);

  const sheetX = outerPad;
  const sheetY = outerPad;
  const sheetW = pageWidth - outerPad * 2;
  const sheetH = totalHeight - outerPad * 2;

  // Sheet border & texture
  drawPaperTexture(ctx, sheetX, sheetY, sheetW, sheetH, page.paperStyle || 'english', isBw);

  ctx.save();
  drawRoundedRect(ctx, sheetX, sheetY, sheetW, sheetH, 24);
  ctx.lineWidth = isBw ? 2.5 : 2;
  ctx.strokeStyle = isBw ? '#0f172a' : '#cbd5e1';
  ctx.stroke();
  ctx.restore();

  // Top accent ribbon
  ctx.save();
  drawRoundedRect(ctx, sheetX, sheetY, sheetW, 14, 10);
  ctx.fillStyle = accentColor;
  ctx.fill();
  ctx.restore();

  // Brand + Page Number Bar
  const catLabel =
    CATEGORIES.find((c) => c.id === (page.category || 'general'))?.label || 'عام';
  const pageNumLabel =
    options?.pageNumber && options?.totalPages
      ? `صفحة ${options.pageNumber} من ${options.totalPages}`
      : page.date;

  ctx.font = `800 14px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#0f172a' : '#64748b';
  ctx.textAlign = 'right';
  ctx.fillText(
    `Easy English • مفكرة مستر محمد رضوان${options?.studentName ? ` (${options.studentName})` : ''}`,
    sheetX + sheetW - innerRightPad,
    sheetY + 52
  );

  ctx.textAlign = 'left';
  ctx.fillStyle = isBw ? '#0f172a' : accentColor;
  ctx.fillText(`${catLabel}  •  ${pageNumLabel}`, sheetX + innerLeftPad, sheetY + 52);

  // Divider line
  ctx.strokeStyle = isBw ? '#0f172a' : '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sheetX + innerLeftPad, sheetY + 72);
  ctx.lineTo(sheetX + sheetW - innerRightPad, sheetY + 72);
  ctx.stroke();

  // Page Title
  let cursorY = sheetY + 122;
  ctx.font = titleFont;
  ctx.fillStyle = '#0f172a';
  for (const tLine of titleLines) {
    ctx.textAlign = isMainlyLatin(tLine) ? 'left' : 'right';
    const tx = ctx.textAlign === 'left' ? sheetX + innerLeftPad : sheetX + sheetW - innerRightPad;
    ctx.fillText(tLine, tx, cursorY);
    cursorY += 42;
  }

  ctx.font = `700 14px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#334155' : '#64748b';
  ctx.textAlign = 'right';
  ctx.fillText(`التاريخ: ${page.date}`, sheetX + sheetW - innerRightPad, cursorY - 6);
  cursorY += 28;

  // Body Content Blocks
  for (const item of laidOut) {
    if (item.kind === 'tableRow' && item.cells && item.cells.length > 0) {
      const colW = contentMaxWidth / item.cells.length;
      const rowX = sheetX + innerLeftPad;
      ctx.save();
      ctx.fillStyle = item.isHeader
        ? isBw
          ? '#e2e8f0'
          : '#f1f5f9'
        : isBw
        ? '#ffffff'
        : 'rgba(255,255,255,0.85)';
      ctx.fillRect(rowX, cursorY - 22, contentMaxWidth, 38);
      ctx.strokeStyle = isBw ? '#0f172a' : '#94a3b8';
      ctx.lineWidth = 1;
      ctx.strokeRect(rowX, cursorY - 22, contentMaxWidth, 38);

      item.cells.forEach((cellText, ci) => {
        const cx = rowX + contentMaxWidth - ci * colW - colW / 2;
        if (ci > 0) {
          ctx.beginPath();
          ctx.moveTo(rowX + contentMaxWidth - ci * colW, cursorY - 22);
          ctx.lineTo(rowX + contentMaxWidth - ci * colW, cursorY + 16);
          ctx.stroke();
        }
        ctx.font = item.isHeader ? `800 16px ${fontFamily}` : tableFont;
        ctx.fillStyle = '#0f172a';
        ctx.textAlign = 'center';
        const trimmed = cellText.length > 34 ? `${cellText.slice(0, 32)}..` : cellText;
        ctx.fillText(trimmed, cx, cursorY + 2);
      });
      ctx.restore();
      cursorY += 44;
    } else {
      ctx.font = bodyFont;
      ctx.fillStyle = '#0f172a';
      for (const line of item.lines) {
        const latin = isMainlyLatin(line);
        ctx.textAlign = latin ? 'left' : 'right';
        const lx = latin ? sheetX + innerLeftPad : sheetX + sheetW - innerRightPad;
        ctx.fillText(line, lx, cursorY);
        cursorY += 34;
      }
      cursorY += 12;
    }
  }

  // Side Note Box
  if (sideNoteLines.length > 0) {
    cursorY += 10;
    const boxH = 44 + sideNoteLines.length * 26;
    ctx.save();
    drawRoundedRect(ctx, sheetX + innerLeftPad, cursorY, contentMaxWidth, boxH, 14);
    ctx.fillStyle = isBw ? '#f8fafc' : '#fffbeb';
    ctx.fill();
    ctx.strokeStyle = isBw ? '#0f172a' : '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `900 15px ${fontFamily}`;
    ctx.fillStyle = isBw ? '#0f172a' : '#b45309';
    ctx.textAlign = 'right';
    ctx.fillText('📌 ملاحظة الهامش السريعة:', sheetX + sheetW - innerRightPad - 16, cursorY + 26);

    ctx.font = metaFont;
    ctx.fillStyle = '#0f172a';
    let sy = cursorY + 52;
    for (const sLine of sideNoteLines) {
      ctx.textAlign = isMainlyLatin(sLine) ? 'left' : 'right';
      const sx = ctx.textAlign === 'left' ? sheetX + innerLeftPad + 16 : sheetX + sheetW - innerRightPad - 16;
      ctx.fillText(sLine, sx, sy);
      sy += 26;
    }
    ctx.restore();
    cursorY += boxH + 18;
  }

  // Flashcards Summary Grid
  if (cards.length > 0) {
    cursorY += 8;
    ctx.font = `900 17px ${fontFamily}`;
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'right';
    ctx.fillText(`🃏 بطاقات المراجعة (${cards.length})`, sheetX + sheetW - innerRightPad, cursorY + 14);
    cursorY += 32;

    const cardW = (contentMaxWidth - 18) / 2;
    cards.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = col === 0 ? sheetX + innerLeftPad + cardW + 18 : sheetX + innerLeftPad;
      const cy = cursorY + row * 82;

      ctx.save();
      drawRoundedRect(ctx, cx, cy, cardW, 70, 12);
      ctx.fillStyle = isBw ? '#ffffff' : c.mastered ? '#ecfdf5' : '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = isBw ? '#0f172a' : c.mastered ? '#10b981' : '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = `800 16px ${fontFamily}`;
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.fillText(c.front.slice(0, 34), cx + cardW / 2, cy + 28);

      ctx.font = `600 14px ${fontFamily}`;
      ctx.fillStyle = isBw ? '#334155' : '#475569';
      ctx.fillText(c.back.slice(0, 38), cx + cardW / 2, cy + 52);
      ctx.restore();
    });
  }

  // Bottom signature
  ctx.font = `700 13px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#334155' : '#64748b';
  ctx.textAlign = 'center';
  ctx.fillText(
    'دفتر الطالب الإلكتروني • منصة Easy English مع مستر محمد رضوان',
    pageWidth / 2,
    sheetY + sheetH - 24
  );

  const link = document.createElement('a');
  const cleanTitle = (page.title || 'notebook-page').replace(/[\\/:*?"<>|]/g, '-').slice(0, 50);
  link.download = `notebook-${cleanTitle}-${isBw ? 'bw' : 'color'}.png`;
  link.href = canvas.toDataURL('image/png', 1.0);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}
