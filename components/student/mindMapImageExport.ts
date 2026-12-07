'use client';

import {
  MIND_MAP_FONTS,
  MindMapBranchItem,
  MindMapDocument,
  MindMapPrintColorMode,
  MindMapScope,
  MindMapSubjectNode,
  getPaletteById,
} from './mindMapCatalog';

const SCOPE_LABELS: Record<MindMapScope, string> = {
  daily: 'خطة يومية',
  weekly: 'خطة أسبوعية',
  monthly: 'خطة شهرية',
};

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
      // Fallback split for ultra-long single tokens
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

interface MeasuredBranchBlock {
  item: MindMapBranchItem;
  mainLines: string[];
  noteLines: string[];
  subBlocks: { text: string; completed: boolean; lines: string[] }[];
  blockHeight: number;
}

interface MeasuredSubjectCard {
  subject: MindMapSubjectNode;
  branches: MeasuredBranchBlock[];
  totalHeight: number;
  width: number;
}

function measureSubjectCard(
  ctx: CanvasRenderingContext2D,
  subject: MindMapSubjectNode,
  cardWidth: number,
  fontFamily: string
): MeasuredSubjectCard {
  const headerH = 54;
  const innerPadX = 18;
  const maxMainTextWidth = cardWidth - innerPadX * 2 - 34;
  const maxSubTextWidth = cardWidth - innerPadX * 2 - 58;

  const mainFontRegular = `600 16px ${fontFamily}`;
  const mainFontBold = `800 16px ${fontFamily}`;
  const noteFont = `500 13px ${fontFamily}`;
  const subFont = `600 14px ${fontFamily}`;

  let contentH = headerH + 16;
  const measuredBranches: MeasuredBranchBlock[] = [];

  if (subject.items.length === 0) {
    contentH += 44;
  } else {
    for (const item of subject.items) {
      const mainLines = wrapTextLines(
        ctx,
        item.text,
        maxMainTextWidth,
        item.bold ? mainFontBold : mainFontRegular
      );
      const noteLines = item.notes
        ? wrapTextLines(ctx, item.notes, maxMainTextWidth, noteFont)
        : [];
      const hasMeta =
        item.priority === 'high' || item.priority === 'quick';

      let blockH = mainLines.length * 24 + 8;
      if (noteLines.length > 0) {
        blockH += noteLines.length * 19 + 2;
      }
      if (hasMeta) {
        blockH += 18;
      }

      const subBlocks = (item.subItems || []).map((sub) => {
        const lines = wrapTextLines(ctx, sub.text, maxSubTextWidth, subFont);
        blockH += lines.length * 21 + 6;
        return {
          text: sub.text,
          completed: sub.completed,
          lines,
        };
      });

      if (subBlocks.length > 0) {
        blockH += 8;
      }

      measuredBranches.push({
        item,
        mainLines,
        noteLines,
        subBlocks,
        blockHeight: blockH,
      });
      contentH += blockH + 8;
    }
  }

  const footerProgressH = subject.items.length > 0 ? 34 : 14;
  return {
    subject,
    branches: measuredBranches,
    totalHeight: contentH + footerProgressH,
    width: cardWidth,
  };
}

function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  paper: MindMapDocument['paper'],
  width: number,
  height: number,
  isBw: boolean
) {
  let baseBg = '#ffffff';
  if (!isBw) {
    if (paper === 'cream') baseBg = '#fdfbf2';
    else if (paper === 'ruled') baseBg = '#fffef9';
    else if (paper === 'english') baseBg = '#fffdf8';
  }
  ctx.fillStyle = baseBg;
  ctx.fillRect(0, 0, width, height);

  if (paper === 'grid') {
    ctx.strokeStyle = isBw ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (paper === 'ruled') {
    ctx.strokeStyle = isBw ? 'rgba(15, 23, 42, 0.1)' : 'rgba(59, 130, 246, 0.16)';
    ctx.lineWidth = 1;
    for (let y = 32; y < height; y += 34) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (paper === 'english') {
    ctx.strokeStyle = isBw ? 'rgba(15, 23, 42, 0.1)' : 'rgba(99, 102, 241, 0.15)';
    ctx.lineWidth = 1;
    for (let y = 36; y < height; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (paper === 'dots') {
    ctx.fillStyle = isBw ? 'rgba(15, 23, 42, 0.16)' : 'rgba(100, 116, 139, 0.28)';
    for (let x = 16; x < width; x += 24) {
      for (let y = 16; y < height; y += 24) {
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawCheckIndicator(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  completed: boolean,
  color: string,
  showCheckboxes: boolean
) {
  if (!showCheckboxes) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(2.5, r * 0.45), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.save();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  if (completed) {
    ctx.fillStyle = color;
    ctx.fill();
    // Draw white checkmark
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.45, cy + r * 0.05);
    ctx.lineTo(cx - r * 0.1, cy + r * 0.4);
    ctx.lineTo(cx + r * 0.5, cy - r * 0.35);
    ctx.stroke();
  } else {
    ctx.stroke();
  }
  ctx.restore();
}

function drawSubjectCard(
  ctx: CanvasRenderingContext2D,
  measured: MeasuredSubjectCard,
  x: number,
  y: number,
  doc: MindMapDocument,
  fontFamily: string,
  stepIndex: number,
  isBw: boolean
) {
  const { subject, branches, totalHeight, width } = measured;
  const pal = getPaletteById(subject.colorId);
  const accentHex = isBw ? '#0f172a' : pal.hex;
  const headerSoftHex = isBw ? '#f1f5f9' : pal.softHex;
  const isLightHeader =
    isBw ||
    doc.shape === 'formal_sheet' ||
    doc.shape === 'kanban_board' ||
    doc.shape === 'cornell_grid' ||
    doc.shape === 'bullet_outline';

  const cardRadius =
    doc.shape === 'organic_clouds' ? 28 : doc.shape === 'sketchbook' ? 22 : 16;

  // Card Container
  ctx.save();
  drawRoundedRect(ctx, x, y, width, totalHeight, cardRadius);
  ctx.fillStyle = !isBw && doc.shape === 'organic_clouds' ? headerSoftHex : '#ffffff';
  ctx.fill();

  ctx.lineWidth = isBw ? 2 : doc.shape === 'sketchbook' ? 2 : 1.5;
  ctx.strokeStyle = isBw ? '#0f172a' : pal.hex;
  if (!isBw && doc.shape === 'sketchbook') {
    ctx.setLineDash([8, 5]);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Top accent bar for formal/kanban/cornell/bullet in color mode
  if (
    !isBw &&
    (doc.shape === 'formal_sheet' ||
      doc.shape === 'kanban_board' ||
      doc.shape === 'cornell_grid' ||
      doc.shape === 'bullet_outline')
  ) {
    ctx.fillStyle = accentHex;
    ctx.fillRect(x + 12, y, width - 24, 4);
  }

  // Header box inside card
  const hdrX = x + 10;
  const hdrY = y + 10;
  const hdrW = width - 20;
  const hdrH = 42;
  drawRoundedRect(ctx, hdrX, hdrY, hdrW, hdrH, 12);
  ctx.fillStyle = isBw ? '#f1f5f9' : isLightHeader ? '#f8fafc' : accentHex;
  ctx.fill();
  if (isBw || isLightHeader) {
    ctx.strokeStyle = isBw ? '#0f172a' : '#e2e8f0';
    ctx.lineWidth = isBw ? 1.5 : 1;
    ctx.stroke();
  }

  // Subject Name & Emoji (RTL right-aligned inside header)
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  let titleStartX = hdrX + hdrW - 14;
  if (doc.shape === 'timeline_roadmap' || doc.shape === 'bullet_outline') {
    const badgeLabel = String(stepIndex + 1).padStart(2, '0');
    drawRoundedRect(ctx, titleStartX - 28, hdrY + 8, 28, 26, 7);
    ctx.fillStyle = isLightHeader ? '#0f172a' : 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 13px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.fillText(badgeLabel, titleStartX - 14, hdrY + hdrH / 2 + 1);
    titleStartX -= 36;
    ctx.textAlign = 'right';
  }

  ctx.font = `800 18px ${fontFamily}`;
  ctx.fillStyle = isLightHeader ? '#0f172a' : '#ffffff';
  const headerLabel = `${subject.emoji}  ${subject.name}`;
  ctx.fillText(headerLabel, titleStartX, hdrY + hdrH / 2 + 1, hdrW - 54);

  // Branch Items
  let curY = y + 66;
  if (branches.length === 0) {
    ctx.font = `600 14px ${fontFamily}`;
    ctx.fillStyle = isBw ? '#475569' : '#64748b';
    ctx.textAlign = 'center';
    ctx.fillText('لا توجد فروع مضافة لهذه المادة بعد', x + width / 2, curY + 18);
  } else {
    for (const block of branches) {
      const { item, mainLines, noteLines, subBlocks } = block;
      const rightEdge = x + width - 18;
      const checkboxX = rightEdge - 8;
      const textRightX = rightEdge - 26;

      drawCheckIndicator(
        ctx,
        checkboxX,
        curY + 11,
        6.5,
        item.completed,
        accentHex,
        doc.showCheckboxesInPrint
      );

      // Highlight strip if whole line has highlight (color mode only)
      if (!isBw && item.lineHighlight) {
        drawRoundedRect(
          ctx,
          x + 18,
          curY - 1,
          width - 48,
          mainLines.length * 24 + 2,
          6
        );
        ctx.fillStyle = item.lineHighlight;
        ctx.fill();
      }

      ctx.textAlign = 'right';
      ctx.font = `${item.bold ? 800 : 600} 16px ${fontFamily}`;
      ctx.fillStyle = isBw
        ? item.completed
          ? '#64748b'
          : '#0f172a'
        : item.lineColor
        ? item.lineColor
        : item.completed
        ? '#94a3b8'
        : '#0f172a';

      for (const line of mainLines) {
        ctx.fillText(line, textRightX, curY + 12);
        if (item.completed) {
          const lineW = Math.min(ctx.measureText(line).width, width - 58);
          ctx.strokeStyle = isBw ? '#475569' : '#94a3b8';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(textRightX, curY + 12);
          ctx.lineTo(textRightX - lineW, curY + 12);
          ctx.stroke();
        }
        curY += 24;
      }

      if (noteLines.length > 0) {
        ctx.font = `500 13px ${fontFamily}`;
        ctx.fillStyle = isBw ? '#334155' : '#64748b';
        for (const nLine of noteLines) {
          ctx.fillText(nLine, textRightX, curY + 8);
          curY += 19;
        }
        curY += 2;
      }

      if (item.priority === 'high' || item.priority === 'quick') {
        ctx.font = `800 12px ${fontFamily}`;
        ctx.fillStyle = isBw
          ? '#0f172a'
          : item.priority === 'high'
          ? '#e11d48'
          : '#d97706';
        ctx.fillText(
          item.priority === 'high' ? '★ مهم جداً' : '⚡ مراجعة سريعة',
          textRightX,
          curY + 8
        );
        curY += 18;
      }

      // Sub-Branches Tree
      if (subBlocks.length > 0) {
        const treeLineX = rightEdge - 20;
        const subStartY = curY + 2;
        for (const sub of subBlocks) {
          const subDotX = treeLineX - 14;
          const subTextX = treeLineX - 28;

          // Horizontal branch tick
          ctx.strokeStyle = isBw ? '#475569' : '#cbd5e1';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(treeLineX, curY + 11);
          ctx.lineTo(subDotX + 6, curY + 11);
          ctx.stroke();

          drawCheckIndicator(
            ctx,
            subDotX,
            curY + 11,
            4.8,
            sub.completed,
            isBw ? '#334155' : accentHex,
            doc.showCheckboxesInPrint
          );

          ctx.textAlign = 'right';
          ctx.font = `600 14px ${fontFamily}`;
          ctx.fillStyle = sub.completed
            ? '#64748b'
            : isBw
            ? '#1e293b'
            : '#334155';

          for (const sLine of sub.lines) {
            ctx.fillText(sLine, subTextX, curY + 11);
            if (sub.completed) {
              const sw = Math.min(ctx.measureText(sLine).width, width - 84);
              ctx.strokeStyle = '#64748b';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.moveTo(subTextX, curY + 11);
              ctx.lineTo(subTextX - sw, curY + 11);
              ctx.stroke();
            }
            curY += 21;
          }
          curY += 6;
        }
        // Vertical trunk connecting all sub-items
        ctx.strokeStyle = isBw ? '#334155' : '#cbd5e1';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(treeLineX, subStartY - 4);
        ctx.lineTo(treeLineX, curY - 14);
        ctx.stroke();

        curY += 6;
      }

      curY += 12;
    }

    // Subject progress bar at bottom of card
    const done = subject.items.filter((i) => i.completed).length;
    const total = subject.items.length;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    const barY = y + totalHeight - 20;

    ctx.strokeStyle = isBw ? '#cbd5e1' : '#f1f5f9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 14, barY - 12);
    ctx.lineTo(x + width - 14, barY - 12);
    ctx.stroke();

    ctx.font = `700 12px ${fontFamily}`;
    ctx.fillStyle = isBw ? '#0f172a' : '#64748b';
    ctx.textAlign = 'left';
    ctx.fillText(`${done}/${total} · ${pct}%`, x + 16, barY);

    const trackX = x + 94;
    const trackW = width - 110;
    drawRoundedRect(ctx, trackX, barY - 3, trackW, 6, 3);
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();
    if (pct > 0) {
      drawRoundedRect(ctx, trackX, barY - 3, Math.max(8, (trackW * pct) / 100), 6, 3);
      ctx.fillStyle = accentHex;
      ctx.fill();
    }
  }

  ctx.restore();
}

export async function downloadMindMapImage(
  doc: MindMapDocument,
  mode: MindMapPrintColorMode = 'color'
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  try {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  } catch {}

  const isBw = mode === 'bw';
  const fontOpt =
    MIND_MAP_FONTS.find((f) => f.id === doc.fontId) || MIND_MAP_FONTS[0];
  const fontFamily = fontOpt.canvasFontFamily;

  const LOGICAL_WIDTH = 1520;
  const PADDING_X = 48;
  const HEADER_H = 92;
  const FOOTER_H = 74;

  // Scratch canvas for precise line-wrapping measurements
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) return false;

  const isRadialSplit =
    doc.shape === 'sketchbook' ||
    doc.shape === 'radial_tree' ||
    doc.shape === 'organic_clouds' ||
    doc.shape === 'formal_sheet' ||
    doc.shape === 'radial_orbit';

  const isHierarchical = doc.shape === 'hierarchical_org';
  const isBulletOutline = doc.shape === 'bullet_outline';
  const isCornell = doc.shape === 'cornell_grid';

  interface PlacedCard {
    measured: MeasuredSubjectCard;
    x: number;
    y: number;
    idx: number;
    side: 'right' | 'left' | 'below' | 'grid';
  }

  const placedCards: PlacedCard[] = [];
  let hubBox = { x: LOGICAL_WIDTH / 2 - 150, y: 150, w: 300, h: 170 };
  let bodyBottomY = HEADER_H + 220;

  if (doc.subjects.length === 0) {
    hubBox = { x: LOGICAL_WIDTH / 2 - 190, y: HEADER_H + 70, w: 380, h: 190 };
    bodyBottomY = hubBox.y + hubBox.h + 100;
  } else if (isRadialSplit) {
    const colW = 440;
    const rightColX = LOGICAL_WIDTH - PADDING_X - colW;
    const leftColX = PADDING_X;

    const rightMeasured: { m: MeasuredSubjectCard; idx: number }[] = [];
    const leftMeasured: { m: MeasuredSubjectCard; idx: number }[] = [];

    doc.subjects.forEach((subj, idx) => {
      const m = measureSubjectCard(mCtx, subj, colW, fontFamily);
      if (idx % 2 === 0) rightMeasured.push({ m, idx });
      else leftMeasured.push({ m, idx });
    });

    const rightTotalH =
      rightMeasured.reduce((acc, item) => acc + item.m.totalHeight + 22, 0) - 22;
    const leftTotalH =
      leftMeasured.reduce((acc, item) => acc + item.m.totalHeight + 22, 0) - 22;
    const maxSideH = Math.max(rightTotalH, leftTotalH, 240);

    const startY = HEADER_H + 36;
    hubBox = {
      x: LOGICAL_WIDTH / 2 - 145,
      y: startY + maxSideH / 2 - 90,
      w: 290,
      h: 180,
    };

    let ry = startY + (maxSideH - rightTotalH) / 2;
    for (const entry of rightMeasured) {
      placedCards.push({
        measured: entry.m,
        x: rightColX,
        y: ry,
        idx: entry.idx,
        side: 'right',
      });
      ry += entry.m.totalHeight + 22;
    }

    let ly = startY + (maxSideH - leftTotalH) / 2;
    for (const entry of leftMeasured) {
      placedCards.push({
        measured: entry.m,
        x: leftColX,
        y: ly,
        idx: entry.idx,
        side: 'left',
      });
      ly += entry.m.totalHeight + 22;
    }

    bodyBottomY = startY + maxSideH + 36;
  } else if (isHierarchical) {
    hubBox = {
      x: LOGICAL_WIDTH / 2 - 190,
      y: HEADER_H + 28,
      w: 380,
      h: 120,
    };
    const cols = Math.min(3, Math.max(1, doc.subjects.length));
    const gap = 24;
    const cardW = (LOGICAL_WIDTH - PADDING_X * 2 - gap * (cols - 1)) / cols;
    const startGridY = hubBox.y + hubBox.h + 68;

    const colYs = Array.from({ length: cols }, () => startGridY);
    doc.subjects.forEach((subj, idx) => {
      const m = measureSubjectCard(mCtx, subj, cardW, fontFamily);
      // RTL: col 0 is rightmost
      const col = idx % cols;
      const x = LOGICAL_WIDTH - PADDING_X - cardW - col * (cardW + gap);
      const y = colYs[col];
      placedCards.push({ measured: m, x, y, idx, side: 'below' });
      colYs[col] += m.totalHeight + 24;
    });
    bodyBottomY = Math.max(...colYs) + 20;
  } else if (isBulletOutline) {
    hubBox = {
      x: PADDING_X,
      y: HEADER_H + 20,
      w: LOGICAL_WIDTH - PADDING_X * 2,
      h: 96,
    };
    const cardW = LOGICAL_WIDTH - PADDING_X * 2;
    let curY = hubBox.y + hubBox.h + 26;
    doc.subjects.forEach((subj, idx) => {
      const m = measureSubjectCard(mCtx, subj, cardW, fontFamily);
      placedCards.push({ measured: m, x: PADDING_X, y: curY, idx, side: 'grid' });
      curY += m.totalHeight + 20;
    });
    bodyBottomY = curY + 12;
  } else if (isCornell) {
    hubBox = {
      x: PADDING_X,
      y: HEADER_H + 20,
      w: LOGICAL_WIDTH - PADDING_X * 2,
      h: 96,
    };
    const gap = 24;
    const mainAreaW = LOGICAL_WIDTH - PADDING_X * 2 - 340 - gap;
    const cols = doc.subjects.length === 1 ? 1 : 2;
    const cardW = (mainAreaW - gap * (cols - 1)) / cols;
    const startY = hubBox.y + hubBox.h + 28;
    const colYs = Array.from({ length: cols }, () => startY);

    doc.subjects.forEach((subj, idx) => {
      const m = measureSubjectCard(mCtx, subj, cardW, fontFamily);
      const col = idx % cols;
      const x = LOGICAL_WIDTH - PADDING_X - cardW - col * (cardW + gap);
      const y = colYs[col];
      placedCards.push({ measured: m, x, y, idx, side: 'grid' });
      colYs[col] += m.totalHeight + 22;
    });
    bodyBottomY = Math.max(...colYs, startY + 260) + 16;
  } else {
    // timeline_roadmap & kanban_board
    hubBox = {
      x: PADDING_X,
      y: HEADER_H + 20,
      w: LOGICAL_WIDTH - PADDING_X * 2,
      h: 96,
    };
    const cols = Math.min(3, Math.max(1, doc.subjects.length));
    const gap = 24;
    const cardW = (LOGICAL_WIDTH - PADDING_X * 2 - gap * (cols - 1)) / cols;
    const startY = hubBox.y + hubBox.h + 28;
    const colYs = Array.from({ length: cols }, () => startY);

    doc.subjects.forEach((subj, idx) => {
      const m = measureSubjectCard(mCtx, subj, cardW, fontFamily);
      const col = idx % cols;
      const x = LOGICAL_WIDTH - PADDING_X - cardW - col * (cardW + gap);
      const y = colYs[col];
      placedCards.push({ measured: m, x, y, idx, side: 'grid' });
      colYs[col] += m.totalHeight + 22;
    });
    bodyBottomY = Math.max(...colYs) + 16;
  }

  const LOGICAL_HEIGHT = Math.max(760, bodyBottomY + FOOTER_H);
  // Keep physical canvas safely within Chromium limits
  const DPR = LOGICAL_HEIGHT > 5000 ? 1.25 : 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(LOGICAL_WIDTH * DPR);
  canvas.height = Math.round(LOGICAL_HEIGHT * DPR);
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.scale(DPR, DPR);
  ctx.direction = 'rtl';

  // 1. Paper Texture Background
  drawPaperBackground(ctx, doc.paper, LOGICAL_WIDTH, LOGICAL_HEIGHT, isBw);

  // Outer Frame Border
  drawRoundedRect(ctx, 16, 16, LOGICAL_WIDTH - 32, LOGICAL_HEIGHT - 32, 24);
  ctx.strokeStyle = isBw ? '#0f172a' : '#cbd5e1';
  ctx.lineWidth = isBw ? 2 : 1.5;
  ctx.stroke();

  // 2. Sheet Top Identity Bar
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `700 13px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#334155' : '#64748b';
  ctx.fillText('خريطة الطالب / الطالبة الذهنية', LOGICAL_WIDTH - PADDING_X, 46);

  ctx.font = `900 20px ${fontFamily}`;
  ctx.fillStyle = '#0f172a';
  ctx.fillText(doc.studentName || 'طالب المنصة', LOGICAL_WIDTH - PADDING_X, 72);

  ctx.textAlign = 'left';
  ctx.font = `800 14px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#0f172a' : '#059669';
  ctx.fillText(
    `${SCOPE_LABELS[doc.scope]}  ·  Easy English مع مستر محمد رضوان`,
    PADDING_X,
    58
  );

  ctx.strokeStyle = isBw ? '#0f172a' : '#cbd5e1';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(PADDING_X, HEADER_H + 4);
  ctx.lineTo(LOGICAL_WIDTH - PADDING_X, HEADER_H + 4);
  ctx.stroke();
  ctx.setLineDash([]);

  // 3. Connectors Layer (Radial / Sketch / Hierarchical)
  if (isRadialSplit && placedCards.length > 0) {
    const hubCenterX = hubBox.x + hubBox.w / 2;
    const hubCenterY = hubBox.y + hubBox.h / 2;

    if (doc.shape === 'radial_orbit') {
      ctx.save();
      ctx.strokeStyle = isBw ? '#94a3b8' : 'rgba(16, 185, 129, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(hubCenterX, hubCenterY, 210, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hubCenterX, hubCenterY, 275, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const card of placedCards) {
      const pal = getPaletteById(card.measured.subject.colorId);
      const color = isBw ? '#0f172a' : pal.hex;
      const startX = card.side === 'right' ? hubBox.x + hubBox.w : hubBox.x;
      const startY = hubCenterY;
      const endX = card.side === 'right' ? card.x : card.x + card.measured.width;
      const endY = card.y + card.measured.totalHeight / 2;
      const dx = (endX - startX) * 0.55;
      const dy = (endY - startY) * 0.15;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = doc.shape === 'formal_sheet' ? 2.2 : 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (doc.shape === 'formal_sheet') {
        const midX = (startX + endX) / 2;
        ctx.moveTo(startX, startY);
        ctx.lineTo(midX, startY);
        ctx.lineTo(midX, endY);
        ctx.lineTo(endX, endY);
      } else {
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(
          startX + dx,
          startY + dy,
          endX - dx,
          endY - dy,
          endX,
          endY
        );
      }
      ctx.stroke();

      if (doc.shape === 'sketchbook') {
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(startX, startY + 5);
        ctx.bezierCurveTo(
          startX + dx,
          startY + dy + 6,
          endX - dx,
          endY - dy - 5,
          endX,
          endY + 4
        );
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      }

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(endX, endY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (isHierarchical && placedCards.length > 0) {
    const rootBottomX = hubBox.x + hubBox.w / 2;
    const rootBottomY = hubBox.y + hubBox.h;
    const railY = rootBottomY + 32;

    const xs = placedCards.map((c) => c.x + c.measured.width / 2);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);

    ctx.save();
    ctx.strokeStyle = isBw ? '#0f172a' : '#64748b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(rootBottomX, rootBottomY);
    ctx.lineTo(rootBottomX, railY);
    ctx.stroke();

    if (placedCards.length > 1) {
      ctx.beginPath();
      ctx.moveTo(minX, railY);
      ctx.lineTo(maxX, railY);
      ctx.stroke();
    }

    for (const card of placedCards) {
      const pal = getPaletteById(card.measured.subject.colorId);
      const color = isBw ? '#0f172a' : pal.hex;
      const cx = card.x + card.measured.width / 2;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, railY);
      ctx.lineTo(cx, card.y);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, card.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Central Hub
  const totalMain = doc.subjects.reduce((s, sub) => s + sub.items.length, 0);
  const doneMain = doc.subjects.reduce(
    (s, sub) => s + sub.items.filter((i) => i.completed).length,
    0
  );
  const totalSub = doc.subjects.reduce(
    (s, sub) =>
      s + sub.items.reduce((acc, it) => acc + (it.subItems?.length || 0), 0),
    0
  );

  ctx.save();
  const hubRadius =
    doc.shape === 'radial_orbit'
      ? Math.min(hubBox.w, hubBox.h) / 2
      : doc.shape === 'organic_clouds'
      ? 36
      : 22;
  drawRoundedRect(ctx, hubBox.x, hubBox.y, hubBox.w, hubBox.h, hubRadius);
  ctx.fillStyle = isBw ? '#ffffff' : '#0f172a';
  ctx.fill();
  ctx.lineWidth = isBw ? 3 : 3;
  ctx.strokeStyle = isBw
    ? '#0f172a'
    : doc.shape === 'sketchbook'
    ? '#f59e0b'
    : '#10b981';
  if (doc.shape === 'sketchbook') ctx.setLineDash([8, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hCenterX = hubBox.x + hubBox.w / 2;
  const hCenterY = hubBox.y + hubBox.h / 2;

  ctx.font = `800 12px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#334155' : '#34d399';
  ctx.fillText(SCOPE_LABELS[doc.scope], hCenterX, hCenterY - 30);

  ctx.font = `900 22px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#0f172a' : '#ffffff';
  const titleLines = wrapTextLines(
    ctx,
    doc.title,
    hubBox.w - 34,
    `900 22px ${fontFamily}`
  );
  if (titleLines.length === 1) {
    ctx.fillText(titleLines[0], hCenterX, hCenterY);
  } else {
    ctx.fillText(titleLines[0], hCenterX, hCenterY - 8);
    ctx.fillText(titleLines.slice(1).join(' '), hCenterX, hCenterY + 18, hubBox.w - 30);
  }

  ctx.font = `700 12px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#475569' : '#cbd5e1';
  const statsStr = `${doc.subjects.length} مواد · ${doneMain}/${totalMain} فرع رئيسي${
    totalSub > 0 ? ` · ${totalSub} فرعي` : ''
  }`;
  ctx.fillText(statsStr, hCenterX, hCenterY + (titleLines.length > 1 ? 42 : 34));
  ctx.restore();

  // 5. Cornell Summary Sidebar (if cornell_grid)
  if (isCornell) {
    const cornellW = 340;
    const cornellX = PADDING_X;
    const cornellY = hubBox.y + hubBox.h + 28;
    const cornellH = Math.max(240, bodyBottomY - cornellY - 16);

    drawRoundedRect(ctx, cornellX, cornellY, cornellW, cornellH, 16);
    ctx.fillStyle = isBw ? '#ffffff' : '#fefce8';
    ctx.fill();
    ctx.strokeStyle = isBw ? '#0f172a' : '#d97706';
    ctx.lineWidth = isBw ? 2 : 1.5;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.textAlign = 'right';
    ctx.font = `900 17px ${fontFamily}`;
    ctx.fillStyle = isBw ? '#0f172a' : '#92400e';
    ctx.fillText('📌 ملخص وخلاصة كورنيل', cornellX + cornellW - 18, cornellY + 30);

    ctx.font = `700 14px ${fontFamily}`;
    ctx.fillStyle = isBw ? '#1e293b' : '#78350f';
    const mottoLines = wrapTextLines(
      ctx,
      doc.motto || 'لخّص أهم الأفكار هنا للمراجعة السريعة',
      cornellW - 36,
      `700 14px ${fontFamily}`
    );
    let cy = cornellY + 66;
    for (const ml of mottoLines) {
      ctx.fillText(ml, cornellX + cornellW - 18, cy);
      cy += 24;
    }

    ctx.font = `600 13px ${fontFamily}`;
    ctx.fillStyle = isBw ? '#334155' : '#b45309';
    ctx.fillText(
      `إجمالي الإنجاز: ${doneMain} من ${totalMain} بند`,
      cornellX + cornellW - 18,
      cy + 24
    );
  }

  // 6. Draw Subject Cards
  for (const card of placedCards) {
    drawSubjectCard(
      ctx,
      card.measured,
      card.x,
      card.y,
      doc,
      fontFamily,
      card.idx,
      isBw
    );
  }

  // 7. Bottom Motto & Platform Signature
  const footerLineY = LOGICAL_HEIGHT - FOOTER_H + 14;
  ctx.strokeStyle = isBw ? '#0f172a' : '#cbd5e1';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(PADDING_X, footerLineY);
  ctx.lineTo(LOGICAL_WIDTH - PADDING_X, footerLineY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'right';
  ctx.font = `800 15px ${fontFamily}`;
  ctx.fillStyle = '#0f172a';
  ctx.fillText(`✒️  ${doc.motto}`, LOGICAL_WIDTH - PADDING_X, footerLineY + 30);

  ctx.textAlign = 'left';
  ctx.font = `700 12px ${fontFamily}`;
  ctx.fillStyle = isBw ? '#334155' : '#64748b';
  ctx.fillText(
    `Easy English مع مستر محمد رضوان  ·  تصميم: ${doc.studentName}`,
    PADDING_X,
    footerLineY + 30
  );

  // Trigger Download
  const safeName =
    doc.title
      .trim()
      .replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_')
      .slice(0, 48) || 'mindmap';
  const suffix = isBw ? '_BW' : '_Color';

  return new Promise<boolean>((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}${suffix}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        resolve(true);
      },
      'image/png',
      1.0
    );
  });
}
