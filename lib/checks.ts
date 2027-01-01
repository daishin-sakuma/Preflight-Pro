// Rule engine: converts raw analysis into user-facing findings,
// evaluated against the selected print settings.

import type { AnalysisResult, Finding, PageGeom, Settings, Severity } from './types.ts';
import { MM_PER_PT, designScale, formatPages, isLowRes, realDpi as realDpiOf } from './types.ts';
import { paperSizeMm } from './presets.ts';
import { L, tx } from './i18n.ts';

const f = (
  id: string, category: Finding['category'], severity: Severity,
  title: string, detail: string, extra?: Partial<Finding>,
): Finding => ({ id, category, severity, title, detail, ...extra });

const fmt = (n: number, d = 1) => Number(n.toFixed(d)).toLocaleString('en-US');

const SEV_RANK: Record<Severity, number> = { ok: 0, info: 1, warning: 2, error: 3 };

// Fold per-page findings into one finding per id: the worst severity wins and
// the finding names the pages it applies to. A document is only as good as its
// worst page — judging page 1 alone let a back side without bleed pass.
function mergePageFindings(perPage: Finding[][]): Finding[] {
  const total = perPage.length;
  const byId = new Map<string, { f: Finding; page: number }[]>();
  perPage.forEach((list, i) => {
    for (const x of list) {
      const g = byId.get(x.id) ?? [];
      g.push({ f: x, page: i + 1 });
      byId.set(x.id, g);
    }
  });
  const out: Finding[] = [];
  for (const group of byId.values()) {
    const worst = group.reduce((w, x) => (SEV_RANK[x.f.severity] > SEV_RANK[w] ? x.f.severity : w), 'ok' as Severity);
    const hits = group.filter((x) => x.f.severity === worst);
    const rep = hits[0];
    if (total <= 1) { out.push(rep.f); continue; }
    if (hits.length === total) {
      out.push({ ...rep.f, detail: L(
        `${rep.f.detail} (All ${total} pages; values shown are for page ${rep.page}.)`,
        `${rep.f.detail} (全 ${total} ページが該当。数値は ${rep.page} ページ目のものです。)`) });
    } else {
      out.push({ ...rep.f, detail: L(`Page ${rep.page}: ${rep.f.detail}`, `${rep.page} ページ目: ${rep.f.detail}`), pages: hits.map((x) => x.page) });
    }
  }
  return out;
}

export function runChecks(a: AnalysisResult, s: Settings): Finding[] {
  const out: Finding[] = [];
  const paper = paperSizeMm(s.paperId, s.customWmm, s.customHmm, s.landscape);
  // design scale: file lengths ×scale = real size; effective dpi ÷scale = real dpi
  const scale = designScale(s);
  const scaleNote = scale !== 1
    ? L(` (file measured at 1:${fmt(scale)}, converted to real size)`, ` (縮尺 1:${fmt(scale)} のデータを実寸に換算)`)
    : '';

  // Aspect-ratio comparison (orientation-independent: compares long:short ratios).
  // Returns the two ratios when they differ beyond ~1%, else null.
  const orderR = Math.max(paper.wMm, paper.hMm) / Math.min(paper.wMm, paper.hMm);
  const aspectMismatch = (fw: number, fh: number): { fileR: number; orderR: number } | null => {
    if (!(fw > 0 && fh > 0)) return null;
    const fileR = Math.max(fw, fh) / Math.min(fw, fh);
    return Math.abs(fileR - orderR) / orderR > 0.01 ? { fileR, orderR } : null;
  };

  // marker helpers: link findings to locatable spots on the 2D preview
  const mk = (kind: NonNullable<Finding['markerKind']>) =>
    a.markers?.some((m) => m.kind === kind) ? kind : undefined;
  const mkPages = (kind: string) =>
    [...new Set((a.markers ?? []).filter((m) => m.kind === kind).map((m) => m.page))].sort((x, y) => x - y);

  // =====================================================================
  // 1. Bleed & trim size
  // =====================================================================
  if (a.kind === 'pdf') {
    // size / bleed of ONE page (every page is judged, then merged below)
    const pageFindings = (pg: PageGeom): Finding[] => {
      const out: Finding[] = [];
      const media = pg.mediaBoxPt;
      const mediaW = (media[2] - media[0]) * MM_PER_PT * scale;
      const mediaH = (media[3] - media[1]) * MM_PER_PT * scale;

      if (pg.trimBoxPt) {
        const t = pg.trimBoxPt;
        let trimW = (t[2] - t[0]) * MM_PER_PT;
        let trimH = (t[3] - t[1]) * MM_PER_PT;

        // Large-format recovery: a PDF page cannot exceed 14400pt (5080mm), so
        // Illustrator clamps the page boxes and records the true artboard size
        // in XMP. When a box hits that ceiling and the artboard is larger, the
        // clamped TrimBox is not the real finished size — use the artboard.
        // (the ceiling is 14400 user-space units; the boxes here are in points)
        const PDF_MAX_PT = 14400 * (pg.userUnit ?? 1);
        const clamped = ([pg.mediaBoxPt, t, pg.bleedBoxPt, pg.cropBoxPt, pg.artBoxPt] as (number[] | undefined)[])
          .some((b) => !!b && (b[2] >= PDF_MAX_PT - 1 || b[3] >= PDF_MAX_PT - 1));
        let recovered = false;
        if (clamped && a.aiArtboardMm &&
            (a.aiArtboardMm.wMm > trimW + 1 || a.aiArtboardMm.hMm > trimH + 1)) {
          trimW = a.aiArtboardMm.wMm;
          trimH = a.aiArtboardMm.hMm;
          recovered = true;
        }
        // apply design scale to get the real-world finished size
        trimW *= scale; trimH *= scale;
        const srcLabel = recovered ? L('Illustrator artboard', 'Illustrator のアートボード') : 'TrimBox';

        // trim vs ordered size
        const okSize =
          (Math.abs(trimW - paper.wMm) < 1 && Math.abs(trimH - paper.hMm) < 1) ||
          (Math.abs(trimW - paper.hMm) < 1 && Math.abs(trimH - paper.wMm) < 1);
        out.push(okSize
          ? f('trim-size', 'bleed', 'ok', L('Finished size matches', '仕上がりサイズが一致'),
            L(`${srcLabel} ${fmt(trimW)}×${fmt(trimH)}mm matches the specified size (${paper.wMm}×${paper.hMm}mm)${scaleNote}.`,
              `${srcLabel} ${fmt(trimW)}×${fmt(trimH)}mm は、指定サイズ (${paper.wMm}×${paper.hMm}mm) と一致しています${scaleNote}。`))
          : f('trim-size', 'bleed', 'error', L('Finished size mismatch', '仕上がりサイズが不一致'),
            L(`${srcLabel} is ${fmt(trimW)}×${fmt(trimH)}mm, but the specified size is ${paper.wMm}×${paper.hMm}mm${scaleNote}. Rebuild at the correct size, or verify the ordered size.`,
              `${srcLabel} は ${fmt(trimW)}×${fmt(trimH)}mm ですが、指定サイズは ${paper.wMm}×${paper.hMm}mm です${scaleNote}。正しいサイズで作り直すか、注文サイズを確認してください。`)));

        const am = aspectMismatch(trimW, trimH);
        if (am) {
          out.push(f('aspect', 'bleed', 'error', L('Aspect ratio mismatch', '縦横比が不一致'),
            L(`The file's proportions (${fmt(trimW)}×${fmt(trimH)}mm, ${fmt(am.fileR)}:1) don't match the specified size (${paper.wMm}×${paper.hMm}mm, ${fmt(am.orderR)}:1). The artwork can't fill the finished size without distortion (stretching or cropping). Rebuild at the correct proportions.`,
              `データの縦横比 (${fmt(trimW)}×${fmt(trimH)}mm、${fmt(am.fileR)}:1) が指定サイズ (${paper.wMm}×${paper.hMm}mm、${fmt(am.orderR)}:1) と合っていません。このままでは、引き伸ばしや切り落としなしに仕上がりサイズへ収められません。正しい縦横比で作り直してください。`)));
        }

        // Large-format caveat: content beyond 5080mm isn't in the PDF page, so
        // bleed/resolution/preview can't fully reflect the artwork.
        if (recovered) {
          const capW = fmt((t[2] - t[0]) * MM_PER_PT), capH = fmt((t[3] - t[1]) * MM_PER_PT);
          out.push(f('oversize-pdf', 'bleed', 'warning', L('Exceeds PDF max page size (5,080mm)', 'PDF の最大ページサイズ (5,080mm) を超過'),
            L(`The finished size (${fmt(trimW)}×${fmt(trimH)}mm) is larger than the PDF maximum page size of 5,080mm (14,400pt), so the embedded PDF page is capped at ${capW}×${capH}mm. The true size was read from the Illustrator artboard, but bleed, effective resolution, and the preview may not reflect the full artwork. For accurate large-format preflight, submit at a reduced scale (e.g. 1:2 or 1:10) or as tiles.`,
              `仕上がりサイズ (${fmt(trimW)}×${fmt(trimH)}mm) が PDF の最大ページサイズ 5,080mm (14,400pt) を超えているため、PDF 内のページは ${capW}×${capH}mm に切り詰められています。実際のサイズは Illustrator のアートボードから読み取りましたが、塗り足し・実効解像度・プレビューはデータ全体を反映していない可能性があります。大判データを正確にチェックするには、縮尺 (1:2 や 1:10 など) で作成するか、分割して入稿してください。`)));
        }

        // bleed = media (or bleedbox) beyond trim, measured per edge.
        const outer = pg.bleedBoxPt ?? media;
        const edgeBl: Record<'left' | 'right' | 'bottom' | 'top', number> = {
          left: t[0] - outer[0], right: outer[2] - t[2],
          bottom: t[1] - outer[1], top: outer[3] - t[3],
        };
        // An edge pinned at the PDF ceiling can't carry bleed in the PDF (its
        // artwork lives beyond 14400pt), so exclude it — otherwise its false 0
        // would drag the 4-side minimum down to "No bleed".
        const ceilEdges: ('right' | 'top')[] = [];
        if (clamped) {
          if (outer[2] >= PDF_MAX_PT - 1) ceilEdges.push('right');
          if (outer[3] >= PDF_MAX_PT - 1) ceilEdges.push('top');
        }
        const measurable = (['left', 'right', 'bottom', 'top'] as const)
          .filter((e) => !(ceilEdges as string[]).includes(e))
          .map((e) => edgeBl[e]);
        const bl = (measurable.length ? Math.min(...measurable) : 0) * MM_PER_PT * scale;
        const edgeJa = { right: '右', top: '上' } as const;
        const caveat = ceilEdges.length
          ? L(` The ${ceilEdges.join(' and ')} edge${ceilEdges.length > 1 ? 's' : ''} sit at the PDF size limit, so bleed there can't be verified from the PDF.`,
            ` ${ceilEdges.map((e) => edgeJa[e]).join('・')}の辺は PDF のサイズ上限に達しているため、その辺の塗り足しは PDF からは確認できません。`)
          : '';
        if (bl >= s.bleedMm - 0.3) {
          out.push(f('bleed', 'bleed', ceilEdges.length ? 'warning' : 'ok',
            ceilEdges.length ? L('Bleed present (partly unverifiable)', '塗り足しあり (一部は確認不可)') : L('Bleed present', '塗り足しあり'),
            L(`About ${fmt(bl)}mm of bleed is present (required: ${s.bleedMm}mm).${caveat}`,
              `約 ${fmt(bl)}mm の塗り足しがあります (必要: ${s.bleedMm}mm)。${caveat}`)));
        } else if (bl > 0.3) {
          out.push(f('bleed', 'bleed', 'warning', L('Insufficient bleed', '塗り足し不足'),
            L(`Only about ${fmt(bl)}mm of bleed (required: ${s.bleedMm}mm). Paper-white edges may appear when trimmed.${caveat}`,
              `塗り足しが約 ${fmt(bl)}mm しかありません (必要: ${s.bleedMm}mm)。断裁時に紙の白が出るおそれがあります。${caveat}`)));
        } else {
          out.push(f('bleed', 'bleed', 'error', L('No bleed', '塗り足しなし'),
            L(`There is no bleed outside the trim line. Trimming drift will expose paper white. Extend the artwork ${s.bleedMm}mm beyond the trim on all sides.${caveat}`,
              `仕上がり線の外側に塗り足しがありません。断裁のずれで紙の白が出ます。絵柄を仕上がり線から四辺とも ${s.bleedMm}mm 外側まで伸ばしてください。${caveat}`)));
        }
      } else {
        // No TrimBox: compare media to ordered size
        const plain =
          (Math.abs(mediaW - paper.wMm) < 1 && Math.abs(mediaH - paper.hMm) < 1) ||
          (Math.abs(mediaW - paper.hMm) < 1 && Math.abs(mediaH - paper.wMm) < 1);
        const withBleed =
          (Math.abs(mediaW - (paper.wMm + s.bleedMm * 2)) < 1 && Math.abs(mediaH - (paper.hMm + s.bleedMm * 2)) < 1) ||
          (Math.abs(mediaW - (paper.hMm + s.bleedMm * 2)) < 1 && Math.abs(mediaH - (paper.wMm + s.bleedMm * 2)) < 1);
        if (withBleed) {
          out.push(f('trim-missing', 'bleed', 'info', L('No TrimBox (size includes bleed)', 'TrimBox なし (塗り足し込みのサイズ)'),
            L(`Page size ${fmt(mediaW)}×${fmt(mediaH)}mm matches finished + ${s.bleedMm}mm bleed. No TrimBox (trim line) is set, so the print shop will treat it as center trimming.`,
              `ページサイズ ${fmt(mediaW)}×${fmt(mediaH)}mm は、仕上がりサイズ + 塗り足し ${s.bleedMm}mm と一致しています。TrimBox (仕上がり線) が設定されていないため、印刷所ではセンター合わせで断裁されます。`)));
        } else if (plain) {
          out.push(f('trim-missing', 'bleed', 'error', L('No bleed (exact finished size)', '塗り足しなし (仕上がりサイズちょうど)'),
            L(`Page size is exactly the finished size (${fmt(mediaW)}×${fmt(mediaH)}mm) with no bleed. Add ${s.bleedMm}mm of bleed on all sides.`,
              `ページサイズが仕上がりサイズちょうど (${fmt(mediaW)}×${fmt(mediaH)}mm) で、塗り足しがありません。四辺に ${s.bleedMm}mm の塗り足しを追加してください。`)));
        } else {
          out.push(f('trim-missing', 'bleed', 'warning', L('Size needs review', 'サイズの確認が必要'),
            L(`Page size ${fmt(mediaW)}×${fmt(mediaH)}mm doesn't match the specified size (${paper.wMm}×${paper.hMm}mm / with bleed ${paper.wMm + s.bleedMm * 2}×${paper.hMm + s.bleedMm * 2}mm). If using crop marks, setting a TrimBox is recommended.`,
              `ページサイズ ${fmt(mediaW)}×${fmt(mediaH)}mm が指定サイズ (${paper.wMm}×${paper.hMm}mm / 塗り足し込み ${paper.wMm + s.bleedMm * 2}×${paper.hMm + s.bleedMm * 2}mm) と一致しません。トンボ付きで作成している場合は、TrimBox の設定をおすすめします。`)));
        }
      }
      return out;
    };
    out.push(...mergePageFindings(a.pages.map(pageFindings)));

    // page size consistency
    if (a.pages.length > 1) {
      const w0 = a.pages[0].widthPt, h0 = a.pages[0].heightPt;
      const mixed = a.pages.some((p) => Math.abs(p.widthPt - w0) > 1 || Math.abs(p.heightPt - h0) > 1);
      if (mixed) {
        out.push(f('page-size-mixed', 'bleed', 'warning', L('Mixed page sizes', 'ページサイズが混在'),
          L('Page sizes vary within the document. All pages should be the same size for submission.',
            'ドキュメント内でページサイズが異なっています。入稿データは全ページを同じサイズにそろえてください。')));
      }
    }
  } else if (a.imageInfo) {
    const info = a.imageInfo;

    // aspect-ratio check (the image will be stretched/cropped to the ordered size)
    const am = aspectMismatch(info.width, info.height);
    if (am) {
      out.push(f('aspect', 'bleed', 'error', L('Aspect ratio mismatch', '縦横比が不一致'),
        L(`The image proportions (${info.width}×${info.height}px, ${fmt(am.fileR)}:1) don't match the specified size (${paper.wMm}×${paper.hMm}mm, ${fmt(am.orderR)}:1). Placing it at the finished size would stretch or crop it. Re-export at the correct proportions (${fmt(orderR)}:1).`,
          `画像の縦横比 (${info.width}×${info.height}px、${fmt(am.fileR)}:1) が指定サイズ (${paper.wMm}×${paper.hMm}mm、${fmt(am.orderR)}:1) と合っていません。仕上がりサイズに配置すると、引き伸ばしか切り落としが必要になります。正しい縦横比 (${fmt(orderR)}:1) で書き出し直してください。`)));
    }

    // raster submission: does pixel size cover trim + bleed at min dpi?
    // Judged in both orientations (like the PDF trim check): a landscape image
    // for a portrait order (or vice versa) is placed rotated 90°, so use
    // whichever orientation yields the better effective resolution.
    const needW = paper.wMm + s.bleedMm * 2;
    const needH = paper.hMm + s.bleedMm * 2;
    const effFor = (iw: number, ih: number, wMm: number, hMm: number) =>
      Math.min(iw / (wMm / 25.4), ih / (hMm / 25.4));
    const rotated =
      effFor(info.height, info.width, needW, needH) > effFor(info.width, info.height, needW, needH);
    const [iw, ih] = rotated ? [info.height, info.width] : [info.width, info.height];
    const effDpi = effFor(iw, ih, needW, needH);
    const dpiTrim = effFor(iw, ih, paper.wMm, paper.hMm);
    const rotNote = rotated ? L(' (judged rotated 90° to match the ordered orientation)', ' (注文の向きに合わせ、90° 回転した状態で判定)') : '';
    if (effDpi >= s.minDpi) {
      out.push(f('img-bleed', 'bleed', 'ok', L('Size (with bleed) OK', 'サイズ (塗り足し込み) OK'),
        L(`At ${fmt(needW)}×${fmt(needH)}mm including ${s.bleedMm}mm bleed, the effective resolution is ${Math.round(effDpi)}dpi${rotNote}. Lay out with the outer ${s.bleedMm}mm expected to be trimmed off.`,
          `塗り足し ${s.bleedMm}mm を含む ${fmt(needW)}×${fmt(needH)}mm で、実効解像度は ${Math.round(effDpi)}dpi です${rotNote}。外周 ${s.bleedMm}mm は断裁で切り落とされる前提でレイアウトしてください。`)));
    } else if (dpiTrim >= s.minDpi) {
      out.push(f('img-bleed', 'bleed', 'warning', L('No room for bleed', '塗り足しの余裕なし'),
        L(`At the exact finished size the image is ${Math.round(dpiTrim)}dpi, but including ${s.bleedMm}mm bleed it drops to ${Math.round(effDpi)}dpi${rotNote}. Build with bleed included.`,
          `仕上がりサイズちょうどなら ${Math.round(dpiTrim)}dpi ですが、塗り足し ${s.bleedMm}mm を含めると ${Math.round(effDpi)}dpi に下がります${rotNote}。塗り足しを含めたサイズで作成してください。`)));
    } else {
      const pxW = Math.ceil((needW / 25.4) * s.minDpi), pxH = Math.ceil((needH / 25.4) * s.minDpi);
      out.push(f('img-bleed', 'bleed', 'error', L('Size (resolution) too low', 'サイズ (解像度) 不足'),
        L(`${paper.wMm}×${paper.hMm}mm + bleed needs ${pxW}×${pxH}px, but this image is only ${info.width}×${info.height}px (effective ${Math.round(effDpi)}dpi${rotNote}).`,
          `${paper.wMm}×${paper.hMm}mm + 塗り足しには ${pxW}×${pxH}px が必要ですが、この画像は ${info.width}×${info.height}px しかありません (実効 ${Math.round(effDpi)}dpi${rotNote})。`)));
    }
  }

  // =====================================================================
  // 2. Color mode
  // =====================================================================
  if (a.kind === 'pdf' && a.scan && a.content) {
    const rgbImages = a.content.rgbImages ?? 0;
    const rgbHit = a.scan.hasDeviceRGB || a.scan.hasCalRGB || a.content.rgbOps > 0 || rgbImages > 0;
    if (rgbHit) {
      const sev: Severity = s.requireCmyk ? 'error' : 'warning';
      const srcs: string[] = [];
      if (a.content.rgbOps > 0) srcs.push(L(`${a.content.rgbOps} RGB draw op(s)`, `RGB の描画命令 ${a.content.rgbOps} 件`));
      if (rgbImages > 0) srcs.push(L(`${rgbImages} placed RGB image(s)`, `RGB の配置画像 ${rgbImages} 点`));
      if (a.scan.hasDeviceRGB) srcs.push(L('DeviceRGB color space', 'DeviceRGB 色空間'));
      if (a.scan.hasCalRGB) srcs.push(L('CalRGB color space', 'CalRGB 色空間'));
      out.push(f('rgb', 'color', sev, L('RGB color present', 'RGB カラーあり'),
        L(`Detected ${srcs.join(', ')}. Printing is done in CMYK, so leaving RGB risks large color shifts from the shop's automatic conversion. Convert to CMYK and resubmit.`,
          `${srcs.join('、')}を検出しました。印刷は CMYK で行われるため、RGB のままでは印刷所の自動変換で色味が大きく変わるおそれがあります。CMYK に変換して入稿し直してください。`),
        { markerKind: mk('rgb'), pages: mkPages('rgb').length ? mkPages('rgb') : undefined }));
    } else if (a.scan.hasDeviceCMYK || a.scan.iccCmykLikely || a.content.cmykFills.length > 0) {
      const icc = a.scan.iccCmykLikely ? L(' (ICC-based CMYK color space)', ' (ICC ベースの CMYK 色空間)') : '';
      out.push(f('rgb', 'color', 'ok', L('Built in CMYK', 'CMYK で作成'),
        L(`No RGB objects were detected${icc}.`, `RGB のオブジェクトは検出されませんでした${icc}。`)));
    } else {
      out.push(f('rgb', 'color', 'info', L('No color / undetermined', 'カラーなし / 判定不能'),
        L('No color-bearing objects were detected (may be grayscale only, or composed solely of special color spaces / gradients).',
          '色を持つオブジェクトを検出できませんでした (グレースケールのみ、または特殊な色空間やグラデーションだけで構成されている可能性があります)。')));
    }

    if (a.scan.hasICCBased && a.scan.iccRgbLikely && s.requireCmyk) {
      out.push(f('icc-rgb', 'color', 'warning', L('Possible ICC-based RGB color space', 'ICC ベースの RGB 色空間の疑い'),
        L('An ICC-profile (RGB-type) color space may be present. Check that embedded images are not still RGB.',
          'ICC プロファイル (RGB 系) の色空間が含まれている可能性があります。配置画像が RGB のままになっていないか確認してください。')));
    }

    if (a.scan.separationNames.length > 0) {
      out.push(f('spot', 'color', 'warning', L('Spot colors used', '特色を使用'),
        L(`Spot colors “${a.scan.separationNames.slice(0, 6).join('”, “')}” are defined. Standard 4-color (CMYK) printing can't use spot colors — convert them to process colors (fine if you ordered spot-color printing).`,
          `特色「${a.scan.separationNames.slice(0, 6).join('」「')}」が定義されています。通常の 4 色 (CMYK) 印刷では特色を使えないため、プロセスカラーに変換してください (特色印刷を注文している場合は問題ありません)。`),
        { count: a.scan.separationNames.length, markerKind: mk('spot'), pages: mkPages('spot').length ? mkPages('spot') : undefined }));
    }

    if (a.scan.pdfxVersion) {
      out.push(f('pdfx', 'color', 'ok', L(`PDF/X compliant (${a.scan.pdfxVersion})`, `PDF/X 準拠 (${a.scan.pdfxVersion})`),
        L(`Output intent: ${a.scan.outputIntent ?? 'not stated'}. Saved in a standard suited to print production.`,
          `出力インテント: ${a.scan.outputIntent ?? '記載なし'}。印刷用途に適した規格で保存されています。`)));
    }
  } else if (a.imageInfo) {
    const info = a.imageInfo;
    if (info.colorSpace === 'rgb' || info.colorSpace === 'palette') {
      // honour the RGB-handling setting for raster files too — the severity
      // must match the setting's label ("Treat as error" / "Warn only")
      const base = L(`This image is RGB${info.colorSpace === 'palette' ? ' (indexed color)' : ''}.`,
        `この画像は RGB${info.colorSpace === 'palette' ? ' (インデックスカラー)' : ''} です。`);
      const rgbTitle = info.format === 'png' ? L('PNG is RGB', 'PNG は RGB') : L('RGB image', 'RGB 画像');
      out.push(s.requireCmyk
        ? f('img-rgb', 'color', 'error', rgbTitle,
          L(`${base} The check settings require CMYK submission data. The shop's automatic conversion can shift colors noticeably (especially vivid/fluorescent tones) — convert to CMYK (e.g. a CMYK PDF or TIFF) and resubmit, or switch RGB handling to “Warn only” if your shop accepts RGB.`,
            `${base}チェック設定では CMYK での入稿が必須になっています。印刷所の自動変換では色味が大きく変わることがあります (特に鮮やかな色や蛍光色)。CMYK に変換して (CMYK の PDF や TIFF など) 入稿し直すか、印刷所が RGB 入稿を受け付けている場合は、RGB の扱いを「注意のみ」に切り替えてください。`))
        : f('img-rgb', 'color', 'warning', rgbTitle,
          L(`${base} It will be CMYK-converted at the shop, so vivid RGB colors (especially fluorescents) will print duller. For strict color control, submit CMYK PDF/TIFF.`,
            `${base}印刷所で CMYK に変換されるため、鮮やかな RGB の色 (特に蛍光色) はくすんで印刷されます。色を厳密に管理したい場合は、CMYK の PDF / TIFF で入稿してください。`)));
    } else if (info.colorSpace === 'cmyk') {
      out.push(f('img-rgb', 'color', 'ok', L('CMYK image', 'CMYK 画像'),
        L('Detected a CMYK JPEG. The browser preview is an approximation.', 'CMYK の JPEG です。ブラウザ上のプレビューは近似表示です。')));
    } else if (info.colorSpace === 'gray') {
      out.push(f('img-rgb', 'color', 'info', L('Grayscale image', 'グレースケール画像'),
        L('Fine if intended for monochrome printing.', 'モノクロ印刷用であれば問題ありません。')));
    }
    if (info.hasIccProfile) {
      out.push(f('img-icc', 'color', 'info', L('ICC profile embedded', 'ICC プロファイル埋め込みあり'),
        L(`${info.iccName ? `Profile: ${info.iccName}. ` : ''}It may be discarded depending on the shop's workflow. Building to Japan Color 2001 Coated (or equivalent) is common.`,
          `${info.iccName ? `プロファイル: ${info.iccName}。` : ''}印刷所のワークフローによっては破棄されることがあります。Japan Color 2001 Coated (または同等のもの) を基準に作成するのが一般的です。`)));
    }
    if (info.hasAlpha) {
      // worded to match what was actually established: transparent pixels
      // seen / none in the decoded image / only the file's declaration known
      const how = info.alphaSource === 'palette'
        ? L('a transparent palette entry (tRNS)', '透明なパレット色 (tRNS)')
        : info.alphaSource === 'color-key'
          ? L('a transparent color key (tRNS)', '透明色の指定 (tRNS)')
          : L('an alpha channel', 'アルファチャンネル');
      if (info.alphaUsed === false) {
        out.push(f('img-alpha', 'color', 'info', L('Transparency data present, no transparent pixels', '透明情報はあるが、透明な画素なし'),
          L(`The file carries ${how}, but no transparent pixels were found in the decoded image (checked at preview resolution). Exporting without transparency avoids surprises at the shop.`,
            `ファイルには${how}がありますが、デコードした画像に透明な画素は見つかりませんでした (プレビュー解像度で確認)。透明なしで書き出しておくと、印刷所での思わぬ変化を避けられます。`)));
      } else if (info.alphaUsed) {
        out.push(f('img-alpha', 'color', 'warning', L('Transparency (alpha) present', '透明 (アルファ) あり'),
          L(`The image has transparent pixels (${how}). Transparent areas print as white or an undefined color. Add a background and flatten.`,
            `透明な画素があります (${how})。透明部分は白、または意図しない色で印刷されます。背景を敷いて統合してください。`)));
      } else {
        out.push(f('img-alpha', 'color', 'warning', L('Transparency data present', '透明情報あり'),
          L(`The file carries ${how}. The pixels could not be decoded here, so whether any of them is actually transparent is unconfirmed. Transparent areas print as white or an undefined color — add a background and flatten.`,
            `ファイルに${how}があります。ここでは画素をデコードできなかったため、実際に透明な画素があるかは未確認です。透明部分は白、または意図しない色で印刷されるため、背景を敷いて統合してください。`)));
      }
    }
  }

  // =====================================================================
  // 3. Ink (TAC / solids / overprint)
  // =====================================================================
  if (a.kind === 'pdf' && a.content && a.scan) {
    // Colours painted only by printer's marks — crop and registration marks,
    // colour bars, all outside the bleed box — are not artwork: registration
    // colour and solid patches are exactly what those marks are made of.
    const fills = a.content.cmykFills.filter((c) => !c.marksOnly);
    const marksSkipped = a.content.cmykFills.length - fills.length;
    const regInArtwork = (a.content.registrationUses ?? 0) > 0;
    const over = fills.filter((c) => c.tac > s.tacLimit);
    const reg4 = fills.filter((c) => c.c >= 0.99 && c.m >= 0.99 && c.y >= 0.99 && c.k >= 0.99);
    const heavy3 = fills.filter(
      (c) => c.tac <= s.tacLimit && [c.c, c.m, c.y].filter((v) => v >= 0.9).length >= 3,
    );
    const richText = a.content.richBlackText.filter((c) => !c.marksOnly);

    if (reg4.length > 0 || regInArtwork) {
      out.push(f('4c-black', 'ink', 'error', L('4-color solid (C100 M100 Y100 K100)', '4色ベタ (C100 M100 Y100 K100)'),
        L(`A 4-color solid${regInArtwork ? ' / registration color (a special color for crop marks)' : ''} is used. The ink won't dry, causing set-off and blocking. Change black to K100% or a proper rich black (e.g. C40 M30 Y30 K100).`,
          `4色ベタ${regInArtwork ? ' / レジストレーションカラー (トンボ用の特殊な色) ' : ''}が使われています。インキが乾かず、裏移りやブロッキングの原因になります。黒は K100%、または適切なリッチブラック (例: C40 M30 Y30 K100) に変更してください。`),
        { markerKind: mk('four-color'), pages: mkPages('four-color').length ? mkPages('four-color') : undefined }));
    }
    if (over.length > 0) {
      const worst = over.reduce((x, y) => (x.tac > y.tac ? x : y));
      const worstCmyk = `C${Math.round(worst.c * 100)} M${Math.round(worst.m * 100)} Y${Math.round(worst.y * 100)} K${Math.round(worst.k * 100)}`;
      out.push(f('tac-vector', 'ink', 'error', L(`Total ink over ${s.tacLimit}%`, `総インキ量が ${s.tacLimit}% を超過`),
        L(`${over.length} color(s) exceed the ${s.tacLimit}% limit (max ${Math.round(worst.tac)}%: ${worstCmyk}). This causes poor drying and set-off — keep the total at or below ${s.tacLimit}%.`,
          `${over.length} 色が上限 ${s.tacLimit}% を超えています (最大 ${Math.round(worst.tac)}%: ${worstCmyk})。乾燥不良や裏移りの原因になるため、合計を ${s.tacLimit}% 以下に抑えてください。`),
        { count: over.length, markerKind: mk('tac'), pages: mkPages('tac').length ? mkPages('tac') : undefined }));
    } else if (fills.length > 0 && reg4.length === 0 && !regInArtwork) {
      out.push(f('tac-vector', 'ink', 'ok', L(`Total ink (vector) within ${s.tacLimit}%`, `総インキ量 (ベクター) は ${s.tacLimit}% 以内`),
        L(`All ${fills.length} detected CMYK color(s) are within the limit.`,
          `検出した CMYK の色 ${fills.length} 色は、すべて上限以内です。`)));
    }
    if (marksSkipped > 0 || (a.scan.usesRegistrationAll && !regInArtwork)) {
      out.push(f('marks', 'ink', 'info', L('Printer\'s marks not judged', '印刷用マークは判定の対象外'),
        L('Crop marks, registration marks and color bars outside the bleed box are not part of the artwork, so the registration color, solid patches and fine lines they use are left out of the ink and line-width checks.',
          '塗り足しの外側にあるトンボ、レジストレーションマーク、カラーバーは絵柄ではないため、そこで使われているレジストレーションカラー、ベタのパッチ、細い線は、インキ量と線幅のチェックから除外しています。')));
    }
    if (heavy3.length > 0) {
      out.push(f('3c-heavy', 'ink', 'warning', L('Dense 3-color solid', '3色高濃度ベタ'),
        L(`${heavy3.length} color(s) use 90%+ in all of C, M and Y. This risks misregistration and poor drying — design using the K plate instead.`,
          `C・M・Y のすべてが 90% 以上の色が ${heavy3.length} 色あります。見当ずれや乾燥不良のおそれがあるため、K 版を使った設計に変更してください。`),
        { count: heavy3.length, markerKind: mk('three-color'), pages: mkPages('three-color').length ? mkPages('three-color') : undefined }));
    }
    if (richText.length > 0) {
      out.push(f('rich-black-text', 'ink', 'warning', L('Rich black used on text', '文字にリッチブラックを使用'),
        L(`Text uses black built from 3+ overlapping inks (rich black). Small text will fringe from misregistration. Use K100% only for body text.`,
          `文字に、3 色以上を掛け合わせた黒 (リッチブラック) が使われています。小さな文字は見当ずれでにじんで見えます。本文の文字は K100% のみにしてください。`),
        { count: richText.length, markerKind: mk('rich-black'), pages: mkPages('rich-black').length ? mkPages('rich-black') : undefined }));
    }

    // Estimated TAC of placed images (photos etc.) — vector colours were
    // judged exactly above. Judged in two tiers so the verdict can never
    // contradict the reported maximum: a meaningful area over the limit warns
    // loudly; isolated over-limit pixels still warn, with the tiny affected
    // area called out.
    const worstTac = a.tac.reduce((mx, t) => Math.max(mx, t.maxTac), 0);
    const overPages = a.tac.filter((t) => t.overLimitRatio > 0.0005).map((t) => t.page).sort((x, y) => x - y);
    const estNote = L(
      'This is an estimate: the page is rendered to RGB and separated with a standard coated-offset model (Japan Color 2001 Coated–like, 350% maximum), so it shows what a typical conversion yields, not the exact inks in a CMYK image. Verify the darkest areas in the source file.',
      'これは推定値です。ページを RGB に描画し、標準的なコート紙オフセット向けの分版モデル (Japan Color 2001 Coated 相当、最大 350%) で分版しています。一般的な変換をした場合の値であり、CMYK 画像に実際に含まれるインキ量そのものではありません。最も暗い部分は元データで確認してください。');
    if (overPages.length > 0) {
      out.push(f('tac-raster', 'ink', 'warning', L('High-ink areas in images (est.)', '画像にインキ量の多い部分あり (推定)'),
        L(`Placed images contain areas estimated above ${s.tacLimit}% total ink (est. max ~${worstTac}%). Use the “Ink” overlay in the preview to see where. ${estNote}`,
          `配置画像に、総インキ量が ${s.tacLimit}% を超えると推定される部分があります (推定最大 約 ${worstTac}%)。プレビューの「インキ量」表示で位置を確認できます。${estNote}`),
        { pages: overPages }));
    } else if (worstTac > s.tacLimit) {
      out.push(f('tac-raster', 'ink', 'warning', L(`Total ink in images may exceed ${s.tacLimit}% (est.)`, `画像の総インキ量が ${s.tacLimit}% を超える可能性 (推定)`),
        L(`The estimated maximum total ink in placed images is ~${worstTac}%, above the ${s.tacLimit}% limit, though only in a very small area (under 0.05% of the inked pixels). ${estNote}`,
          `配置画像の総インキ量は推定で最大 約 ${worstTac}% となり、上限 ${s.tacLimit}% を超えています。ただし該当するのはごく小さな範囲 (インキのある画素の 0.05% 未満) です。${estNote}`)));
    }

    // overprint
    if (a.content.whiteFillWithGs > 0) {
      out.push(f('white-op', 'ink', 'error', L('Suspected white overprint', '白ノセの疑い'),
        L(`In a document with overprint enabled, ${a.content.whiteFillWithGs} white fill object(s) were detected. When white is set to overprint, those areas vanish in print (they still show on screen, which causes frequent accidents). Turn overprint off.`,
          `オーバープリントが有効なドキュメントで、白のオブジェクトを ${a.content.whiteFillWithGs} 個検出しました。白にオーバープリントが設定されていると、その部分は印刷で消えてしまいます (画面上では見えるため、事故が起きやすい箇所です)。オーバープリントを解除してください。`),
        { markerKind: mk('white-op'), pages: mkPages('white-op').length ? mkPages('white-op') : undefined }));
    }
    if (a.scan.overprintTrue) {
      const opCount = (a.markers ?? []).filter((m) => m.kind === 'overprint').length;
      out.push(f('overprint', 'ink', 'warning', L('Overprint set', 'オーバープリント設定あり'),
        L('Overprint settings are present. Fine if intentional (e.g. K100 text overprint), but if not, verify with an overprint preview. Some shops auto-overprint K100 only.',
          'オーバープリントが設定されています。意図したもの (K100 の文字のノセなど) であれば問題ありませんが、そうでない場合はオーバープリントプレビューで確認してください。印刷所によっては、K100 のみ自動でオーバープリントになります。'),
        {
          count: opCount || undefined,
          markerKind: mk('overprint'),
          pages: mkPages('overprint').length ? mkPages('overprint') : undefined,
        }));
    } else if (a.content.whiteFillWithGs === 0) {
      out.push(f('overprint', 'ink', 'ok', L('No overprint', 'オーバープリントなし'),
        L('No dangerous overprint settings were detected (K100 text is commonly auto-overprinted by the shop).',
          '危険なオーバープリント設定は検出されませんでした (K100 の文字は、印刷所側で自動的にオーバープリントになるのが一般的です)。')));
    }
  } else if (a.imageInfo && a.tac.length > 0) {
    // two-tier judgment (see the PDF branch above): the verdict must never
    // say "within the limit" while reporting an estimated max above it
    const worstTac = a.tac.reduce((mx, t) => Math.max(mx, t.maxTac), 0);
    const anyOver = a.tac.some((t) => t.overLimitRatio > 0.0005);
    // an RGB image is converted at the shop; a CMYK image already has its
    // inks, which the RGB preview can only approximate
    const basis = a.imageInfo.colorSpace === 'cmyk'
      ? L('Estimated from an RGB rendering of this CMYK image with a standard coated-offset separation model, so the image\'s real ink values may differ — check them in the source file.',
        'この CMYK 画像を RGB に描画したうえで、標準的なコート紙オフセット向けの分版モデルで推定しています。画像が実際に持つインキ量とは異なる可能性があるため、元データで確認してください。')
      : L('Estimated with a standard coated-offset separation model (Japan Color 2001 Coated–like, 350% maximum); the result depends on the profile your shop converts with.',
        '標準的なコート紙オフセット向けの分版モデル (Japan Color 2001 Coated 相当、最大 350%) による推定です。実際の値は、印刷所が変換に使うプロファイルによって変わります。');
    out.push(anyOver
      ? f('tac-raster', 'ink', 'warning', L('High-ink areas present (est.)', 'インキ量の多い部分あり (推定)'),
        L(`Dark areas estimated above ${s.tacLimit}% total ink were detected (est. max ~${worstTac}%). Check with the “Ink” overlay in the preview. ${basis}`,
          `総インキ量が ${s.tacLimit}% を超えると推定される暗い部分を検出しました (推定最大 約 ${worstTac}%)。プレビューの「インキ量」表示で確認してください。${basis}`))
      : worstTac > s.tacLimit
        ? f('tac-raster', 'ink', 'warning', L(`Total ink may exceed ${s.tacLimit}% (est.)`, `総インキ量が ${s.tacLimit}% を超える可能性 (推定)`),
          L(`The estimated maximum total ink is ~${worstTac}%, above the ${s.tacLimit}% limit, though only in a very small area (under 0.05% of the inked pixels). ${basis}`,
            `総インキ量は推定で最大 約 ${worstTac}% となり、上限 ${s.tacLimit}% を超えています。ただし該当するのはごく小さな範囲 (インキのある画素の 0.05% 未満) です。${basis}`))
        : f('tac-raster', 'ink', 'ok', L(`Total ink within ${s.tacLimit}% (est.)`, `総インキ量は ${s.tacLimit}% 以内 (推定)`),
          L(`Total ink is expected to stay within the limit (est. max ~${worstTac}%). ${basis}`,
            `総インキ量は上限以内に収まる見込みです (推定最大 約 ${worstTac}%)。${basis}`)));
  } else if (a.imageInfo && a.previewUnavailable) {
    out.push(f('tac-raster', 'ink', 'info', L('Ink coverage not evaluated', 'インキ量は未評価'),
      L('The pixel-based total-ink (TAC) estimate needs a decoded preview, which was unavailable for this image (see “Other”).',
        '画素ベースの総インキ量 (TAC) の推定にはデコード済みのプレビューが必要ですが、この画像では生成できませんでした (「その他」を参照)。')));
  }

  // =====================================================================
  // 4. Resolution
  // =====================================================================
  if (a.kind === 'pdf') {
    // Images are measured when a page is rendered — the first pages up front,
    // the rest afterwards. A clean result is therefore stated only for the
    // pages it covers, and only once every page was measured does it become a
    // statement about the whole file. Pages that could not be measured, and
    // images whose size could not be read, are findings of their own: they are
    // not the same as "no images".
    const cov = a.coverage;
    const pendingN = cov?.pending ?? 0;
    const blind = cov ? [...new Set([...cov.failed, ...cov.imagesUnknown])].sort((x, y) => x - y) : [];
    const unresolved = cov?.unresolved ?? 0;
    const partial = pendingN > 0 || blind.length > 0 || unresolved > 0;
    const coverage = cov && pendingN > 0
      ? L(` Measured on ${cov.measured} of ${cov.total} pages so far.`,
        `現時点で測定済みなのは ${cov.total} ページ中 ${cov.measured} ページです。`)
      : '';
    if (a.images.length > 0) {
      // real effective dpi drops by the scale factor when the file is enlarged
      const realDpi = (im: typeof a.images[number]) => realDpiOf(im, s);
      const low = a.images.filter((im) => isLowRes(im, s));
      const veryLow = low.filter((im) => realDpi(im) < Math.min(200, s.minDpi));
      if (low.length === 0) {
        out.push(partial
          ? f('dpi', 'resolution', 'info', L(`Placed images ≥ ${s.minDpi}dpi on the pages measured`, `測定済みのページでは配置画像は ${s.minDpi}dpi 以上`),
            L(`Verified the effective resolution of ${a.images.length} placed image(s)${scaleNote}.${coverage}`,
              `配置画像 ${a.images.length} 点の実効解像度を確認しました${scaleNote}。${coverage}`))
          : f('dpi', 'resolution', 'ok', L(`All placed images ≥ ${s.minDpi}dpi`, `配置画像はすべて ${s.minDpi}dpi 以上`),
            L(`Verified the effective resolution of ${a.images.length} placed image(s)${scaleNote}.`,
              `配置画像 ${a.images.length} 点の実効解像度を確認しました${scaleNote}。`)));
      } else {
        const worst = low.reduce((x, y) => (realDpi(x) < realDpi(y) ? x : y));
        out.push(f('dpi', 'resolution', veryLow.length > 0 ? 'error' : 'warning',
          L(`${low.length} low-resolution placed image(s)`, `低解像度の配置画像 ${low.length} 点`),
          L(`Some images are below ${s.minDpi}dpi effective (lowest ${realDpi(worst)}dpi, placed at ${fmt(worst.printWidthMm * scale, 0)}×${fmt(worst.printHeightMm * scale, 0)}mm)${scaleNote}. They will print coarse. Replace with images ≥ ${s.minDpi}dpi at size, or shrink the placement.${coverage}`,
            `実効解像度が ${s.minDpi}dpi 未満の画像があります (最低 ${realDpi(worst)}dpi、配置サイズ ${fmt(worst.printWidthMm * scale, 0)}×${fmt(worst.printHeightMm * scale, 0)}mm)${scaleNote}。粗く印刷されるため、配置サイズで ${s.minDpi}dpi 以上になる画像に差し替えるか、配置サイズを小さくしてください。${coverage}`),
          { count: low.length, markerKind: mk('lowres'), pages: mkPages('lowres').length ? mkPages('lowres') : [...new Set(low.map((i) => i.page))] }));
      }
    } else {
      out.push(f('dpi', 'resolution', 'info',
        partial ? L('No placed images found on the pages measured', '測定済みのページでは配置画像が見つかっていません') : L('No placed images', '配置画像なし'),
        partial
          ? L(`No raster images were found on the pages measured so far.${coverage}`, `これまでに測定したページでは、ラスター画像は見つかっていません。${coverage}`)
          : L('No raster images were detected (vector only).', 'ラスター画像は検出されませんでした (ベクターのみ)。')));
    }
    if (cov && pendingN > 0) {
      out.push(f('measure-pending', 'resolution', 'info',
        L(`${pendingN} page(s) not measured yet`, `未測定のページ ${pendingN} ページ`),
        L(`Image resolution and the ink estimate of placed images are measured by rendering each page; ${cov.measured} of ${cov.total} pages are done. Until the rest are measured this file has no overall verdict. Color mode, overprint, fonts, bleed and line widths already cover every page.`,
          `画像解像度と配置画像のインキ量の推定は、ページを 1 枚ずつ描画して測定します。${cov.total} ページ中 ${cov.measured} ページが測定済みです。残りを測定するまで、このファイル全体の合否は確定しません。カラーモード・オーバープリント・フォント・塗り足し・線幅は、すでに全ページが対象です。`)));
    }
    if (blind.length > 0) {
      out.push(f('measure-failed', 'resolution', 'warning',
        L(`${blind.length} page(s) could not be measured`, `測定できなかったページ ${blind.length} ページ`),
        L(`Page(s) ${formatPages(blind)} could not be rendered, or the list of placed images there could not be read, so image resolution and the ink estimate there are unverified — this is not the same as “no images”. Try measuring again; if it keeps failing, check those pages in the source application.`,
          `${formatPages(blind)} ページは、描画できなかったか、配置画像の一覧を読み取れなかったため、画像解像度とインキ量の推定を確認できていません (「画像なし」という意味ではありません)。もう一度測定してください。繰り返し失敗する場合は、該当ページを元のアプリケーションで確認してください。`),
        { count: blind.length, pages: blind }));
    }
    if (cov && unresolved > 0) {
      out.push(f('img-unresolved', 'resolution', 'warning',
        L(`${unresolved} placed image(s) could not be measured`, `測定できなかった配置画像 ${unresolved} 点`),
        L(`The pixel size of ${unresolved} placed image(s) on page(s) ${formatPages(cov.unresolvedPages)} could not be read, so their effective resolution is unknown and they are not included in the result above. Check those images in the source application.`,
          `${formatPages(cov.unresolvedPages)} ページにある配置画像 ${unresolved} 点のピクセル数を読み取れなかったため、実効解像度が分かりません。上の結果には含まれていません。該当する画像を元のアプリケーションで確認してください。`),
        { count: unresolved, pages: cov.unresolvedPages }));
    }
  } else if (a.imageInfo) {
    const info = a.imageInfo;
    if (info.embeddedDpi) {
      out.push(f('img-dpi-meta', 'resolution', 'info', L(`Image resolution setting: ${info.embeddedDpi}dpi`, `画像の解像度設定: ${info.embeddedDpi}dpi`),
        L(`This is the resolution in the metadata. Actual print quality depends on the effective resolution at the specified size (see the bleed check).`,
          `メタデータに記録されている解像度です。実際の印刷品質は、指定サイズでの実効解像度で決まります (塗り足しのチェックを参照)。`)));
    } else if (info.embeddedDpiXY) {
      const { x, y } = info.embeddedDpiXY;
      out.push(f('img-dpi-meta', 'resolution', 'info', L(`Image resolution setting: ${x}×${y}dpi (non-square pixels)`, `画像の解像度設定: ${x}×${y}dpi (縦横で異なる)`),
        L(`The metadata states a different resolution for each axis, so no single physical size follows from it and the size was not estimated from the metadata. Print quality is judged from the pixel dimensions at the specified size (see the bleed check). Re-export with square pixels if this is unintended.`,
          `メタデータの解像度が縦と横で異なるため、ここから 1 つの実寸は決まりません。メタデータからのサイズ推定は行っていません。印刷品質は、指定サイズに対するピクセル数で判定しています (塗り足しのチェックを参照)。意図したものでなければ、正方画素で書き出し直してください。`)));
    }
  }

  // =====================================================================
  // 5. Fonts
  // =====================================================================
  if (a.kind === 'pdf' && a.scan) {
    if (a.scan.fontsTotal === 0) {
      out.push(f('fonts', 'font', 'ok', L('No fonts used', 'フォントの使用なし'),
        L('No fonts were detected (already outlined, or rasterized).', 'フォントは検出されませんでした (アウトライン化済み、または画像化されています)。')));
    } else if (a.scan.fontsNotEmbedded.length === 0) {
      out.push(f('fonts', 'font', 'ok', L(`All fonts embedded (${a.scan.fontsTotal})`, `フォントはすべて埋め込み済み (${a.scan.fontsTotal})`),
        L('All fonts are embedded in the PDF.', 'すべてのフォントが PDF に埋め込まれています。')));
    } else {
      const missing = a.scan.fontsNotEmbedded.slice(0, 5), more = a.scan.fontsNotEmbedded.length > 5;
      out.push(f('fonts', 'font', 'error', L('Fonts not embedded', '未埋め込みのフォントあり'),
        L(`Some fonts are not embedded: ${missing.join(', ')}${more ? ', etc.' : ''}. They may be garbled or substituted at the shop. Embed the fonts or convert to outlines.`,
          `埋め込まれていないフォントがあります: ${missing.join('、')}${more ? ' ほか' : ''}。印刷所で文字化けしたり、別のフォントに置き換わったりするおそれがあります。フォントを埋め込むか、アウトライン化してください。`),
        { count: a.scan.fontsNotEmbedded.length, markerKind: mk('font'), pages: mkPages('font').length ? mkPages('font') : undefined }));
    }
  }

  // =====================================================================
  // 6. Other
  // =====================================================================
  if (a.kind === 'pdf' && a.scan && a.content) {
    if (a.scan.encrypted) {
      out.push(f('encrypted', 'other', 'error', L('Security (encryption) set', 'セキュリティ (暗号化) 設定あり'),
        L('Password- or edit-restricted PDFs cannot be processed by the shop. Export without security.',
          'パスワードや編集制限のかかった PDF は、印刷所で処理できません。セキュリティ設定なしで書き出してください。')));
    }
    if (a.scan.transparencyUsed) {
      out.push(f('transparency', 'other', 'info', L('Transparency used', '透明効果を使用'),
        L('Transparency effects (drop shadows, etc.) are used. Many shops flatten transparency under a PDF/X-1a workflow. Faint white lines (flattening seams) may occasionally show in the preview but usually don\'t print. If concerned, ask the shop whether PDF/X-4 is accepted.',
          '透明効果 (ドロップシャドウなど) が使われています。PDF/X-1a のワークフローでは、多くの印刷所が透明を分割・統合します。プレビューに薄い白い線 (分割の境目) が見えることがありますが、通常は印刷には出ません。気になる場合は、PDF/X-4 で入稿できるか印刷所に確認してください。')));
    }
    if (a.scan.hasAnnotsOrForms) {
      out.push(f('annots', 'other', 'warning', L('Annotations / form fields present', '注釈 / フォームフィールドあり'),
        L('PDF annotations and forms may not print, or may print unintentionally. Flatten or remove them.',
          'PDF の注釈やフォームは、印刷されなかったり、意図せず印刷されたりすることがあります。統合するか削除してください。')));
    }
    if (a.scan.hasLayers) {
      out.push(f('layers', 'other', 'info', L('Layers (OCG) present', 'レイヤー (OCG) あり'),
        L('If hidden layers are included, the shop\'s RIP may output them unexpectedly. Flatten layers when exporting.',
          '非表示のレイヤーが含まれていると、印刷所の RIP で意図せず出力されることがあります。書き出し時にレイヤーを統合してください。')));
    }
    if (a.content.hairlineCount > 0) {
      out.push(f('hairline', 'other', 'warning', L('Hairlines', '極細線 (ヘアライン)'),
        L(`Detected ${a.content.hairlineCount} rule(s) thinner than 0.25pt. They may disappear or print faint. Use 0.25pt (about 0.09mm) or thicker.`,
          `0.25pt 未満の線を ${a.content.hairlineCount} 本検出しました。印刷でかすれたり、消えたりするおそれがあります。0.25pt (約 0.09mm) 以上の太さにしてください。`),
        { count: a.content.hairlineCount, markerKind: mk('hairline'), pages: mkPages('hairline').length ? mkPages('hairline') : undefined }));
    }
    if (a.scan.pdfVersion) {
      const v = parseFloat(a.scan.pdfVersion);
      out.push(f('pdf-version', 'other', v >= 1.3 ? 'info' : 'warning',
        L(`PDF version: ${a.scan.pdfVersion}`, `PDF バージョン: ${a.scan.pdfVersion}`),
        v >= 1.3 ? L('A version supported by common print workflows.', '一般的な印刷ワークフローで扱えるバージョンです。')
          : L('A very old PDF version. Re-exporting is recommended.', '非常に古い PDF バージョンです。書き出し直すことをおすすめします。')));
    }
  }

  if (a.previewUnavailable) {
    out.push(f('preview-unavailable', 'other', 'warning', L('Preview unavailable', 'プレビューを表示できません'), tx(a.previewUnavailable)));
  }

  for (const n of a.notes) {
    out.push(f(`note-${out.length}`, 'other', 'info', L('Analysis note', '解析に関する注記'), tx(n)));
  }

  return out;
}
