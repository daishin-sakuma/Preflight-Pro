// Shared overlay renderer: guides (bleed / trim / safe area), dimension
// annotations, TAC heat, low-dpi image markers, and problem-spot callouts.
// Used by the 2D proof view (transparent overlay canvas) AND the 3D preview
// (composited on top of the artwork before texturing the paper mesh).

import type { AnalysisResult, MarkerKind, Settings } from './types.ts';
import { MM_PER_PT, PT_PER_MM, designScale, isLowRes, pageRenderScale, realDpi } from './types.ts';
import { paperSizeMm } from './presets.ts';
import { L, tx } from './i18n.ts';

export const MARKER_STYLE: Record<MarkerKind, { color: string; label: string; labelJa: string }> = {
  rgb: { color: '#ff9f43', label: 'RGB', labelJa: 'RGB' },
  'white-op': { color: '#ff4fd8', label: 'White overprint', labelJa: '白ノセ' },
  tac: { color: '#a78bfa', label: 'Ink over limit', labelJa: 'インキ量超過' },
  'rich-black': { color: '#facc15', label: 'Rich-black text', labelJa: 'リッチブラック文字' },
  hairline: { color: '#38bdf8', label: 'Hairline', labelJa: '極細線' },
  font: { color: '#ff6161', label: 'Unembedded font', labelJa: '未埋め込みフォント' },
  overprint: { color: '#2dd4bf', label: 'Overprint', labelJa: 'オーバープリント' },
  lowres: { color: '#dc2626', label: 'Low-resolution image', labelJa: '低解像度画像' },
  'four-color': { color: '#84cc16', label: '4-color solid', labelJa: '4色ベタ' },
  'three-color': { color: '#f59e0b', label: 'Dense 3-color', labelJa: '3色高濃度' },
  spot: { color: '#22d3ee', label: 'Spot color', labelJa: '特色' },
};

// name of a marker kind in the active language
export const markerLabel = (kind: MarkerKind): string => L(MARKER_STYLE[kind].label, MARKER_STYLE[kind].labelJa);

// Label typeface: the page's own UI font stack (named fonts first), read once.
// The bare generic `sans-serif` is whatever the browser is set to use for it —
// on some setups a serif face.
let labelFontCache: string | null = null;
function labelFont(): string {
  if (labelFontCache === null) {
    let family = '';
    try { family = getComputedStyle(document.body).fontFamily; } catch { /* no DOM */ }
    labelFontCache = family || '"Helvetica Neue", Helvetica, Arial, "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
  }
  return labelFontCache;
}

export interface OverlayArgs {
  result: AnalysisResult;
  settings: Settings;
  pageIdx: number;
  showTac: boolean;
  showGuides: boolean;
  showDims: boolean;
  showBleed: boolean;       // bleed-zone shading + bleed dimension chips
  markerKind: MarkerKind | null;
  scaleOverride?: number;   // px-per-pt of the target canvas (for hi-res re-renders)
  // Canvas pixels per on-screen pixel. Labels, chips and line widths are sized
  // in on-screen pixels × this, so they stay readable however far the canvas
  // is scaled down (or up) for display. Default: as if the long edge of the
  // canvas were shown about ANNOTATION_VIEW_PX wide.
  uiScale?: number;
}

// White-overprint simulation: overprint-enabled white objects vanish on press
// (the background shows through instead). Approximate the printed result by
// filling each detected white-overprint spot with the colour sampled from a
// ring around it. Exact for flat backgrounds, crude over photos — the UI
// labels it as a simulation. Returns the number of spots simulated.
export function applyWhiteOverprintSim(
  canvas: HTMLCanvasElement,
  result: AnalysisResult,
  pageIdx: number,
  scale?: number,
): number {
  const geom = result.pages[pageIdx];
  if (!geom) return 0;
  const s = scale ?? pageRenderScale(result, pageIdx);
  const vb = geom.viewBoxPt ?? geom.mediaBoxPt;
  const spots = (result.markers ?? []).filter(
    (m) => m.kind === 'white-op' && m.page === pageIdx + 1,
  );
  if (!spots.length) return 0;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  let applied = 0;
  for (const m of spots) {
    const x = Math.round((m.rectPt.x - vb[0]) * s);
    const yTop = Math.round(canvas.height - (m.rectPt.y + m.rectPt.h - vb[1]) * s);
    const w = Math.max(2, Math.round(m.rectPt.w * s));
    const h = Math.max(2, Math.round(m.rectPt.h * s));
    const pad = Math.max(3, Math.round(Math.min(canvas.width, canvas.height) * 0.004));
    const ox = Math.max(0, x - pad), oy = Math.max(0, yTop - pad);
    const ow = Math.min(canvas.width - ox, w + pad * 2);
    const oh = Math.min(canvas.height - oy, h + pad * 2);
    if (ow <= 0 || oh <= 0) continue;
    let r = 0, g = 0, b = 0, n = 0;
    try {
      const img = ctx.getImageData(ox, oy, ow, oh);
      const d = img.data;
      for (let py = 0; py < oh; py += 2) {
        for (let px = 0; px < ow; px += 2) {
          // ring only: skip pixels inside the spot itself
          if (px >= x - ox && px < x - ox + w && py >= yTop - oy && py < yTop - oy + h) continue;
          const i = (py * ow + px) * 4;
          r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
        }
      }
    } catch { continue; }
    if (!n) continue;
    ctx.fillStyle = `rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`;
    ctx.fillRect(Math.max(0, x), Math.max(0, yTop), w, h);
    applied++;
  }
  return applied;
}

// A page is typically shown about this many CSS px along its long edge (3D
// sheet at the default framing, report figure). Annotation sizes for canvases
// without a known on-screen scale are derived from it.
const ANNOTATION_VIEW_PX = 640;

// Draws overlays onto `over` (does NOT clear it — the 2D view clears its
// transparent overlay first; the 3D compositor draws on top of the artwork).
export function renderOverlays(over: HTMLCanvasElement, args: OverlayArgs): void {
  const { result, settings, pageIdx, showTac, showGuides, showDims, showBleed, markerKind } = args;
  const ctx = over.getContext('2d')!;
    const geom = result.pages[pageIdx];
    if (!geom) return;
    const s = args.scaleOverride ?? pageRenderScale(result, pageIdx);
    const vb = geom.viewBoxPt ?? geom.mediaBoxPt;
    // Design scale: the file is drawn at 1/k of the real size, so a real-world
    // length (ordered size, safe margin, bleed) is 1/k as long in the file, and
    // every length read off the file is shown ×k — the same convention the
    // findings use (lib/checks.ts).
    const k = designScale(settings);
    const realMmToPt = (mm: number) => (mm / k) * PT_PER_MM;

    // UI scale for overlay text/lines (see OverlayArgs.uiScale)
    const ui = args.uiScale ?? Math.max(1, Math.max(over.width, over.height) / ANNOTATION_VIEW_PX);

    const toPx = (xPt: number, yPt: number): [number, number] => [
      (xPt - vb[0]) * s,
      over.height - (yPt - vb[1]) * s,
    ];
    const rectPx = (b: [number, number, number, number]) => {
      const [x0, y1] = toPx(b[0], b[1]);
      const [x1, y0] = toPx(b[2], b[3]);
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    };

    // ---- TAC heat ----
    if (showTac) {
      // look up by page number — on-demand analyzed pages append out of order
      const heat = result.tac.find((t) => t.page === pageIdx + 1)?.heat;
      if (heat) {
        const tmp = document.createElement('canvas');
        tmp.width = heat.width; tmp.height = heat.height;
        tmp.getContext('2d')!.putImageData(heat, 0, 0);
        ctx.drawImage(tmp, 0, 0, over.width, over.height);
      }
    }

    // trim box: explicit, or assumed centered ordered-size (shared by guides & dims)
    let trim = geom.trimBoxPt as [number, number, number, number] | undefined;
    if (!trim) {
      const paper = paperSizeMm(settings.paperId, settings.customWmm, settings.customHmm, settings.landscape);
      const wPt = realMmToPt(paper.wMm), hPt = realMmToPt(paper.hMm);
      const pw = vb[2] - vb[0], ph = vb[3] - vb[1];
      const fits = (pw - wPt) >= -1 && (ph - hPt) >= -1 && (pw - wPt) < realMmToPt(30);
      if (fits) {
        const mx = (pw - wPt) / 2, my = (ph - hPt) / 2;
        trim = [vb[0] + mx, vb[1] + my, vb[2] - mx, vb[3] - my];
      }
    }

    // Outer edge of the bleed: the BleedBox when the file sets one between the
    // trim and the page edge — what lies beyond it is the marks area (crop
    // marks, colour bars), not bleed. Otherwise the bleed runs to the page edge.
    let bleedOuter: [number, number, number, number] = [vb[0], vb[1], vb[2], vb[3]];
    let hasMarksArea = false;
    const bb = geom.bleedBoxPt;
    if (trim && bb && bb.length === 4) {
      const e = 0.5;
      const holdsTrim = bb[0] <= trim[0] + e && bb[1] <= trim[1] + e && bb[2] >= trim[2] - e && bb[3] >= trim[3] - e;
      const insidePage = bb[0] >= vb[0] - e && bb[1] >= vb[1] - e && bb[2] <= vb[2] + e && bb[3] <= vb[3] + e;
      const smaller = bb[0] - vb[0] > 1 || bb[1] - vb[1] > 1 || vb[2] - bb[2] > 1 || vb[3] - bb[3] > 1;
      if (holdsTrim && insidePage && smaller) {
        bleedOuter = [bb[0], bb[1], bb[2], bb[3]];
        hasMarksArea = true;
      }
    }

    // bleed zone shading (trim → outer edge of the bleed) — its own toggle
    if (showBleed && trim) {
      const t = rectPx(trim);
      const b = rectPx(bleedOuter);
      ctx.save();
      ctx.fillStyle = 'rgba(40, 110, 240, 0.18)';
      ctx.beginPath();
      ctx.rect(b.x, b.y, b.w, b.h);
      ctx.rect(t.x, t.y, t.w, t.h);
      ctx.fill('evenodd');
      ctx.restore();
    }

    if (showGuides) {
      if (trim) {
        const t = rectPx(trim);
        // trim line (finished cut)
        ctx.strokeStyle = '#e11d48';
        ctx.setLineDash([8 * ui, 5 * ui]);
        ctx.lineWidth = 2 * ui;
        ctx.strokeRect(t.x, t.y, t.w, t.h);

        // text-safe area
        const inset = realMmToPt(settings.safeMarginMm) * s;
        ctx.strokeStyle = '#0d9488';
        ctx.setLineDash([3 * ui, 5 * ui]);
        ctx.lineWidth = 1.5 * ui;
        ctx.strokeRect(t.x + inset, t.y + inset, t.w - inset * 2, t.h - inset * 2);
        ctx.setLineDash([]);
      }

      // low-dpi image markers
      for (const im of result.images) {
        if (im.page !== pageIdx + 1 || !im.rectPt) continue;
        if (!isLowRes(im, settings)) continue;   // same rule as the finding
        const [x, yBottom] = toPx(im.rectPt.x, im.rectPt.y);
        const wpx = im.rectPt.w * s, hpx = im.rectPt.h * s;
        const y = yBottom - hpx;
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.5 * ui;
        ctx.strokeRect(x, y, wpx, hpx);
        const label = `${realDpi(im, settings)}dpi`;
        ctx.font = `bold ${13 * ui}px ${labelFont()}`;
        const tw = ctx.measureText(label).width + 10 * ui;
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(x, Math.max(0, y - 19 * ui), tw, 19 * ui);
        ctx.fillStyle = '#fff';
        ctx.fillText(label, x + 5 * ui, Math.max(13 * ui, y - 5 * ui));
      }
    }

    // ---- dimension annotations (寸法表示) ----
    if (showDims || showBleed) {
      // real-world millimetres for a length measured in the file
      const mm = (pt: number) => {
        const v = pt * MM_PER_PT * k;
        return (Math.round(v * 10) / 10).toLocaleString('en-US');
      };
      // Chips keep their on-screen size, so on a small page they can land on
      // top of each other. A chip that would cover an earlier one is moved
      // along `dir` (1 = down, -1 = up) until it is clear.
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const chip = (x: number, y: number, text: string, color: string, dir: 1 | -1 = 1) => {
        ctx.font = `bold ${14 * ui}px ${labelFont()}`;
        const w = ctx.measureText(text).width + 12 * ui, h = 21 * ui;
        const bx = Math.max(2, Math.min(x - w / 2, over.width - w - 2));
        let by = Math.max(2, Math.min(y - h / 2, over.height - h - 2));
        const hits = (yy: number) => placed.some((p) =>
          bx < p.x + p.w && bx + w > p.x && yy < p.y + p.h && yy + h > p.y);
        for (let i = 0; i < 8 && hits(by); i++) {
          const next = by + dir * (h + 3 * ui);
          if (next < 2 || next > over.height - h - 2) break;
          by = next;
        }
        placed.push({ x: bx, y: by, w, h });
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(bx, by, w, h, 4 * ui);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx + 6 * ui, by + h / 2 + 0.5);
        ctx.textBaseline = 'alphabetic';
      };
      const dimLine = (x1: number, y1: number, x2: number, y2: number, color: string) => {
        ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.5 * ui;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        const head = (x: number, y: number, dx: number, dy: number) => {
          const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + dx * 9 * ui - dy * 3.5 * ui, y + dy * 9 * ui + dx * 3.5 * ui);
          ctx.lineTo(x + dx * 9 * ui + dy * 3.5 * ui, y + dy * 9 * ui - dx * 3.5 * ui);
          ctx.closePath(); ctx.fill();
        };
        head(x1, y1, x2 - x1, y2 - y1);
        head(x2, y2, x1 - x2, y1 - y2);
      };

      const TRIM_C = '#e11d48', BLEED_C = '#2f6fd6', SAFE_C = '#0d9488', DATA_C = '#3f434d';

      if (trim) {
        const t = rectPx(trim);
        if (showDims) {
          const trimWpt = trim[2] - trim[0];
          const trimHpt = trim[3] - trim[1];
          // trim width (top, inside the trim)
          const wy = t.y + 26 * ui;
          dimLine(t.x, wy, t.x + t.w, wy, TRIM_C);
          chip(t.x + t.w / 2, wy, L(`Trim ${mm(trimWpt)}mm`, `仕上がり ${mm(trimWpt)}mm`), TRIM_C);
          // trim height (left, inside the trim)
          const hx = t.x + 26 * ui;
          dimLine(hx, t.y, hx, t.y + t.h, TRIM_C);
          chip(hx + 6 * ui, t.y + t.h / 2, `${mm(trimHpt)}mm`, TRIM_C);

          // safe-area label (on the safe-area line)
          const inset = realMmToPt(settings.safeMarginMm) * s;
          chip(t.x + t.w / 2, t.y + inset + 14 * ui, L(`Safe area (${settings.safeMarginMm}mm inside trim)`, `文字安全域 (仕上がり線の内側 ${settings.safeMarginMm}mm)`), SAFE_C);
        }

        // bleed widths (measured: trim -> outer edge of the bleed) — own toggle
        if (showBleed) {
          const b = rectPx(bleedOuter);
          const bTopPt = bleedOuter[3] - trim[3];
          const bLeftPt = trim[0] - bleedOuter[0];
          if (bTopPt * MM_PER_PT * k > 0.3) {
            const bx = t.x + t.w - 60 * ui;
            dimLine(bx, b.y, bx, t.y, BLEED_C);
            chip(bx, t.y + 16 * ui, L(`Bleed ${mm(bTopPt)}mm`, `塗り足し ${mm(bTopPt)}mm`), BLEED_C);
          }
          if (bLeftPt * MM_PER_PT * k > 0.3) {
            const by = t.y + t.h - 60 * ui;
            dimLine(b.x, by, t.x, by, BLEED_C);
            chip(t.x + 40 * ui, by, `${mm(bLeftPt)}mm`, BLEED_C);
          }
        }
      }

      // full data size (bottom left — the page badge of multi-page files sits
      // over the bottom centre of the preview)
      if (showDims) {
        // "(incl. bleed)" only when the data really extends past the trim
        const hasBleed = !!trim && Math.max(
          trim[0] - vb[0], trim[1] - vb[1], vb[2] - trim[2], vb[3] - trim[3],
        ) * MM_PER_PT * k > 0.3;
        const incl = !hasBleed ? L('', '')
          : hasMarksArea ? L(' (incl. bleed and marks)', ' (塗り足し・トンボ込み)')
            : L(' (incl. bleed)', ' (塗り足し込み)');
        chip(0, over.height - 16 * ui,
          L(`Data size ${mm(vb[2] - vb[0])}×${mm(vb[3] - vb[1])}mm${incl}`,
            `データサイズ ${mm(vb[2] - vb[0])}×${mm(vb[3] - vb[1])}mm${incl}`), DATA_C, -1);
      }
    }

    // ---- problem-spot markers: callout chips with leader arrows (該当箇所) ----
    if (markerKind) {
      const style = MARKER_STYLE[markerKind];
      const spots = (result.markers ?? []).filter(
        (m) => m.kind === markerKind && m.page === pageIdx + 1,
      );
      const drawArrow = (fx: number, fy: number, txx: number, tyy: number) => {
        const dx = txx - fx, dy = tyy - fy;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        // shorten so the head tip lands exactly on the target
        const ex = txx - ux * 4 * ui, ey = tyy - uy * 4 * ui;
        ctx.strokeStyle = style.color;
        ctx.lineWidth = 2.5 * ui;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.fillStyle = style.color;
        ctx.beginPath();
        ctx.moveTo(txx, tyy);
        ctx.lineTo(txx - ux * 13 * ui - uy * 5.5 * ui, tyy - uy * 13 * ui + ux * 5.5 * ui);
        ctx.lineTo(txx - ux * 13 * ui + uy * 5.5 * ui, tyy - uy * 13 * ui - ux * 5.5 * ui);
        ctx.closePath(); ctx.fill();
      };

      for (const m of spots) {
        const [x, yBottom] = toPx(m.rectPt.x, m.rectPt.y);
        const wpx = Math.max(m.rectPt.w * s, 6 * ui);
        const hpx = Math.max(m.rectPt.h * s, 6 * ui);
        const y = yBottom - hpx;
        ctx.save();

        // outline the spot (dashed = approximate text position)
        ctx.strokeStyle = style.color;
        ctx.lineWidth = 3 * ui;
        ctx.setLineDash(m.point ? [5 * ui, 4 * ui] : []);
        ctx.strokeRect(x, y, wpx, hpx);
        ctx.setLineDash([]);

        // label chip placed away from the spot, with an arrow pointing at it
        const label = m.label != null ? tx(m.label) : markerLabel(markerKind);
        ctx.font = `bold ${13 * ui}px ${labelFont()}`;
        const tw = ctx.measureText(label).width + 12 * ui, th = 20 * ui;
        let cxp = x - tw - 26 * ui;                       // prefer upper-left
        let cyp = y - th - 20 * ui;
        if (cxp < 4) cxp = Math.min(x + wpx + 26 * ui, over.width - tw - 4); // flip right
        if (cyp < 4) cyp = Math.min(y + hpx + 20 * ui, over.height - th - 4); // flip below
        // leader: from the chip edge to the nearest point on the spot rect
        const chipCx = cxp + tw / 2, chipCy = cyp + th / 2;
        const ax = Math.max(x, Math.min(chipCx, x + wpx));
        const ay = Math.max(y, Math.min(chipCy, y + hpx));
        const sx = Math.max(cxp, Math.min(ax, cxp + tw));
        const sy = chipCy < ay ? cyp + th : cyp;
        drawArrow(sx, sy, ax, ay);

        ctx.fillStyle = style.color;
        ctx.beginPath();
        ctx.roundRect(cxp, cyp, tw, th, 4 * ui);
        ctx.fill();
        ctx.fillStyle = '#141414';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cxp + 6 * ui, cyp + th / 2 + 0.5);
        ctx.textBaseline = 'alphabetic';
        ctx.restore();
      }
    }
}
