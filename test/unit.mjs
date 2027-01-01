// Node-level unit test for the preflight brain (no browser needed).
// Exercises rawScan + contentInterp + imageAnalyzer + checks on the fixtures.
// Uses Node's native TypeScript type-stripping (Node >= 22.6 / 24).
// Run: node test/unit.mjs   (fixtures must exist: node test/gen-fixtures.mjs)
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fx = (n) => new Uint8Array(readFileSync(join(root, 'test/fixtures', n)));

const { rawScanPdf } = await import('../lib/pdf/rawScan.ts');
const { interpretContent, interpretScan } = await import('../lib/pdf/contentInterp.ts');
const { displayMapper } = await import('../lib/pdf/geometry.ts');
const { estimateTac } = await import('../lib/tac.ts');
const { deflateSync } = await import('node:zlib');
const { analyzePng, analyzeJpeg, sniffImage } = await import('../lib/imageAnalyzer.ts');
const { runChecks } = await import('../lib/checks.ts');
const { DEFAULT_SETTINGS, MM_PER_PT, sanitizeSettings, formatPages, isLowRes, realDpi } = await import('../lib/types.ts');
const { setLocale, tx, lt, L, errorText, LocalizedError } = await import('../lib/i18n.ts');

let failed = false;
const ok = (m) => console.log('✓ ' + m);
const fail = (m) => { console.error('✗ ' + m); failed = true; };
const expect = (cond, label) => (cond ? ok(label) : fail(label));

// The same result checked in both languages must give the same findings (ids,
// severities, order); only the wording differs, and the Japanese wording must
// really be Japanese (no English sentence left untranslated).
const JA = /[\u3040-\u30ff\u4e00-\u9fff]/;
let localeCases = 0;
function bothLocales(res, settings) {
  const n = ++localeCases;
  const en = runChecks(res, settings);
  setLocale('ja');
  let ja;
  try { ja = runChecks(res, settings); } finally { setLocale('en'); }
  const shape = (xs) => JSON.stringify(xs.map((x) => [x.id, x.category, x.severity, x.count ?? null, x.pages ?? null]));
  const untranslated = ja.filter((x) => !JA.test(x.detail) || !(JA.test(x.title) || /^[\x20-\x7e]+$/.test(x.title) && x.title.length < 40 && !/ [a-z]{4,} [a-z]{4,}/.test(x.title)));
  // (spot-colour and font names are quoted from the file, whatever their script)
  const leaked = en.filter((x) => x.id !== 'spot' && x.id !== 'fonts' && (JA.test(x.title) || JA.test(x.detail)));
  expect(shape(en) === shape(ja) && untranslated.length === 0 && leaked.length === 0,
    `i18n #${n}: 日英で同じ判定 (${en.length}件)、日本語の文言に未訳なし` +
    (untranslated.length ? ` — 未訳: ${untranslated.map((x) => `${x.id}「${x.title}」`).join(', ')}` : '') +
    (leaked.length ? ` — 英語側に日本語: ${leaked.map((x) => x.id).join(', ')}` : ''));
}

// Build an AnalysisResult-shaped object for runChecks without browser parts.
function makeResult(kind, raw, content, pagesGeom, extra = {}) {
  return {
    kind, fileName: 'x', fileSize: 0,
    pageCount: pagesGeom.length, pages: pagesGeom,
    scan: raw?.scan, content,
    images: [], tac: [], previews: [], renderScale: 1,
    findings: [], notes: [],
    markers: content?.markers ?? [],
    ...extra,
  };
}

function geomFromBoxes(raw, wPt, hPt) {
  const media = raw.boxes.media[0] ?? [0, 0, wPt, hPt];
  return [{
    page: 1,
    mediaBoxPt: media,
    trimBoxPt: raw.boxes.trim[0],
    bleedBoxPt: raw.boxes.bleed[0],
    widthPt: media[2] - media[0],
    heightPt: media[3] - media[1],
  }];
}

// ---------------- bad.pdf ----------------
{
  const bytes = fx('bad.pdf');
  const raw = rawScanPdf(bytes);
  const content = interpretContent(raw.contentStreams, raw.scan.overprintTrue, raw.csNames, raw.fontNames, raw.gsNames);

  // ExtGState resolution + overprint markers
  expect(raw.gsNames['GS0']?.overprint === true,
    `bad.pdf: /GS0 → OP true 解決 (got ${JSON.stringify(raw.gsNames['GS0'])})`);
  const opM = content.markers.filter((m) => m.kind === 'overprint');
  expect(opM.length >= 1 &&
    Math.abs(opM[0].rectPt.x - 350) < 1 && Math.abs(opM[0].rectPt.y - 450) < 1,
    `bad.pdf: ノセマーカー位置=(350,450) (got ${JSON.stringify(opM[0]?.rectPt)})`);

  // font resolution + text location
  expect(raw.fontNames['F1']?.embedded === false && raw.fontNames['F1']?.baseFont === 'Helvetica',
    `bad.pdf: /F1 → Helvetica 未埋め込み解決 (got ${JSON.stringify(raw.fontNames['F1'])})`);
  expect(raw.scan.fontsNotEmbedded.includes('Helvetica'), 'bad.pdf: 未埋め込みリストにHelvetica');
  const fontM = content.markers.filter((m) => m.kind === 'font');
  expect(fontM.length >= 1 &&
    Math.abs(fontM[0].rectPt.x - 100) < 2 && Math.abs(fontM[0].rectPt.y - 700) < 2,
    `bad.pdf: フォントマーカー位置=(100,700) (got ${JSON.stringify(fontM[0]?.rectPt)})`);
  expect(fontM[0]?.label === 'Helvetica', `bad.pdf: フォントマーカーlabel=Helvetica (got ${fontM[0]?.label})`);

  expect(raw.contentStreams.length >= 1, 'bad.pdf: コンテンツストリーム抽出');
  expect(raw.scan.overprintTrue, 'bad.pdf: オーバープリント(/OP true)検出');
  expect(content.rgbOps > 0, 'bad.pdf: RGBオペレータ(rg)検出');
  expect(content.cmykFills.some((c) => c.tac >= 399), 'bad.pdf: 400%ベタのCMYK値検出');
  expect(content.cmykFills.some((c) => [c.c, c.m, c.y].filter((v) => v >= 0.9).length >= 3 && c.k === 0),
    'bad.pdf: 3色高濃度検出');
  expect(content.hairlineCount > 0, 'bad.pdf: ヘアライン(0.1pt)検出');
  expect(content.whiteFillWithGs > 0, 'bad.pdf: 白塗り+gs(白ノセ疑い)検出');

  // ---- location markers (該当箇所) ----
  const rgbM = content.markers.filter((m) => m.kind === 'rgb');
  expect(rgbM.length >= 1 &&
    Math.abs(rgbM[0].rectPt.x - 50) < 1 && Math.abs(rgbM[0].rectPt.y - 600) < 1 &&
    Math.abs(rgbM[0].rectPt.w - 200) < 1 && Math.abs(rgbM[0].rectPt.h - 100) < 1,
    `bad.pdf: RGBマーカー位置=(50,600,200,100) (got ${JSON.stringify(rgbM[0]?.rectPt)})`);
  const woM = content.markers.filter((m) => m.kind === 'white-op');
  expect(woM.length >= 1 && Math.abs(woM[0].rectPt.x - 300) < 1 && Math.abs(woM[0].rectPt.y - 600) < 1,
    `bad.pdf: 白ノセマーカー位置=(300,600) (got ${JSON.stringify(woM[0]?.rectPt)})`);
  expect(content.markers.some((m) => m.kind === 'hairline'), 'bad.pdf: 細線マーカーあり');
  const tac400 = content.cmykFills.find((c) => c.tac >= 399);
  expect(!!tac400?.rectPt && Math.abs(tac400.rectPt.x - 50) < 1 && Math.abs(tac400.rectPt.y - 450) < 1,
    `bad.pdf: 400%ベタの位置記録=(50,450) (got ${JSON.stringify(tac400?.rectPt)})`);

  const res = makeResult('pdf', raw, content, geomFromBoxes(raw, 595.28, 841.89));
  const findings = runChecks(res, DEFAULT_SETTINGS);
  bothLocales(res, DEFAULT_SETTINGS);
  const ids = Object.fromEntries(findings.map((x) => [x.id, x.severity]));
  expect(ids['rgb'] === 'error', 'checks: RGB=エラー');
  expect(ids['4c-black'] === 'error', 'checks: 4色ベタ=エラー');
  expect(ids['tac-vector'] === 'error', 'checks: TAC超過=エラー');
  expect(ids['3c-heavy'] === 'warning', 'checks: 3色ベタ=注意');
  expect(ids['white-op'] === 'error', 'checks: 白ノセ疑い=エラー');
  expect(ids['hairline'] === 'warning', 'checks: ヘアライン=注意');
  expect(ids['trim-missing'] === 'error', 'checks: 塗り足しなし(原寸ジャスト)=エラー');
  const byId = Object.fromEntries(findings.map((x) => [x.id, x]));
  expect(byId['rgb'].markerKind === 'rgb', 'checks: RGB→マーカー紐付け');
  expect(byId['white-op'].markerKind === 'white-op', 'checks: 白ノセ→マーカー紐付け');
  expect(byId['hairline'].markerKind === 'hairline', 'checks: 細線→マーカー紐付け');
  expect(byId['fonts']?.severity === 'error' && byId['fonts']?.markerKind === 'font',
    `checks: フォント未埋め込み=エラー+マーカー紐付け (got ${byId['fonts']?.severity}/${byId['fonts']?.markerKind})`);
  expect(byId['overprint']?.severity === 'warning' && byId['overprint']?.markerKind === 'overprint',
    `checks: ノセ警告+マーカー紐付け (got ${byId['overprint']?.severity}/${byId['overprint']?.markerKind})`);
}

// ---------------- good.pdf ----------------
{
  const bytes = fx('good.pdf');
  const raw = rawScanPdf(bytes);
  const content = interpretContent(raw.contentStreams, raw.scan.overprintTrue);

  expect(raw.boxes.trim.length === 1, 'good.pdf: TrimBox抽出 (Flateストリーム展開込み)');
  expect(content.rgbOps === 0, 'good.pdf: RGBなし');
  expect(content.cmykFills.length >= 2 && content.cmykFills.every((c) => c.tac <= 300),
    'good.pdf: CMYK値すべて300%以内');

  const res = makeResult('pdf', raw, content, geomFromBoxes(raw, 612.29, 858.9));
  const findings = runChecks(res, DEFAULT_SETTINGS);
  bothLocales(res, DEFAULT_SETTINGS);
  const errs = findings.filter((x) => x.severity === 'error');
  expect(errs.length === 0, `good.pdf: エラー0件 ${errs.length ? '(' + errs.map((e) => e.id).join(',') + ')' : ''}`);
  const ids = Object.fromEntries(findings.map((x) => [x.id, x.severity]));
  expect(ids['bleed'] === 'ok', 'checks: 塗り足しOK');
  expect(ids['trim-size'] === 'ok', 'checks: 仕上がりサイズ一致');
  expect(ids['rgb'] === 'ok', 'checks: CMYK判定OK');
}

// ---------------- ai-style.pdf (ICCBased CMYK / gradient) ----------------
{
  const bytes = fx('ai-style.pdf');
  const raw = rawScanPdf(bytes);
  expect(raw.csNames['CS0']?.kind === 'cmyk', 'ai-style: /CS0 → ICCBased CMYK解決');
  expect(raw.scan.iccCmykLikely === true, 'ai-style: iccCmykLikely');
  expect(raw.scan.overprintTrue === false, 'ai-style: /OPMのみ→オーバープリント誤検知なし');
  expect(raw.gradientCmyk.length >= 2, `ai-style: グラデーション色抽出 (got ${raw.gradientCmyk.length})`);
  expect(raw.gradientCmyk.every((g) => g.c + g.m + g.y + g.k < 3.9),
    `ai-style: 特色の色変換関数 (/All → 400%) をグラデーションの色として拾わない (got ${JSON.stringify(raw.gradientCmyk)})`);

  const content = interpretContent(raw.contentStreams, false, raw.csNames);
  expect(content.cmykFills.some((c) => Math.abs(c.c - 0.9) < 0.01 && Math.abs(c.m - 0.1) < 0.01),
    'ai-style: scn経由のCMYK値 (0.9,0.1,0,0) 記録');
  expect(content.rgbOps === 0, 'ai-style: RGB誤検知なし');

  for (const g of raw.gradientCmyk) {
    content.cmykFills.push({ c: g.c, m: g.m, y: g.y, k: g.k, tac: (g.c + g.m + g.y + g.k) * 100, inText: false, page: 0, isFill: true });
  }
  const res = makeResult('pdf', raw, content, geomFromBoxes(raw, 612.28, 858.89));
  const findings = runChecks(res, DEFAULT_SETTINGS);
  bothLocales(res, DEFAULT_SETTINGS);
  const ids = Object.fromEntries(findings.map((x) => [x.id, x.severity]));
  expect(ids['rgb'] === 'ok', 'ai-style: checks CMYK判定=OK');
  expect(findings.filter((x) => x.severity === 'error').length === 0,
    'ai-style: エラー0件');
}

// ---------------- multi.pdf (per-page resources, page tree, forms) ----------
{
  const raw = rawScanPdf(fx('multi.pdf'));
  const near = (a, b, tol = 1) => Math.abs(a - b) < tol;
  expect(raw.pages?.length === 3, `multi: ページツリーから3ページ (got ${raw.pages?.length})`);
  const [p1, p2, p3] = raw.pages ?? [];
  // document order, not file order (the file stores page 3 first)
  expect(!!p1?.boxes.trim && near(p1.boxes.media[2], 612.29), 'multi: 1ページ目=TrimBoxあり (文書順)');
  expect(!p2?.boxes.trim && near(p2?.boxes.media?.[2] ?? 0, 595.28),
    `multi: 2ページ目=TrimBoxなし・MediaBox継承 (got ${JSON.stringify(p2?.boxes)})`);
  expect(p3?.rotate === 90 && near(p3?.boxes.media?.[3] ?? 0, 841.89), `multi: 3ページ目 /Rotate 90 + MediaBox継承 (got ${p3?.rotate})`);
  // the same resource name means something else on each page
  expect(p1?.res.fonts.F1?.embedded === true && p2?.res.fonts.F1?.embedded === false,
    'multi: /F1 はページごとに解決 (p1=埋め込み, p2=未埋め込み)');
  expect(p1?.res.gs.GS0?.overprint === false && p2?.res.gs.GS0?.overprint === true,
    'multi: /GS0 はページごとに解決 (p1=OPなし, p2=OP)');
  expect(p1?.res.cs.CS0?.kind === 'cmyk' && p2?.res.cs.CS0?.kind === 'sep',
    'multi: /CS0 はページごとに解決 (p1=ICC CMYK, p2=特色)');
  expect(raw.scan.separationNames.includes('特色'),
    `multi: Shift_JISの特色名をデコード (got ${JSON.stringify(raw.scan.separationNames)})`);
  expect(raw.scan.fontsNotEmbedded.length === 1 && raw.scan.fontsNotEmbedded[0] === 'Helvetica',
    `multi: 未埋め込みはHelveticaのみ (got ${JSON.stringify(raw.scan.fontsNotEmbedded)})`);

  const c = interpretScan(raw);
  const on = (kind, page) => c.markers.filter((m) => m.kind === kind && m.page === page);
  // (the text drawn right after it is still white + overprint, so it is flagged too)
  expect(on('white-op', 2).filter((m) => !m.point).length === 1 && on('white-op', 1).length === 0 &&
    on('white-op', 3).length === 0 && near(on('white-op', 2)[0].rectPt.x, 300),
    `multi: 白ノセは2ページ目のみ (got ${JSON.stringify(c.markers.filter((m) => m.kind === 'white-op'))})`);
  expect(on('overprint', 1).length === 0, 'multi: 1ページ目にノセ誤検知なし (GS0=OP false)');
  expect(on('font', 2).length === 1 && on('font', 1).length === 0, 'multi: 未埋め込みフォントは2ページ目のみ');
  expect(on('spot', 2).length >= 1 && on('spot', 1).length === 0, 'multi: 特色マーカーは2ページ目のみ');
  expect(c.cmykFills.some((f) => near(f.c, 0.5, 0.01) && f.k === 0 && f.page === 1),
    'multi: 1ページ目の /CS0 scn はCMYKとして記録');
  // fill colour set with k, stroke colour with RG afterwards: the fill stays CMYK
  expect(!on('rgb', 2).some((m) => near(m.rectPt.x, 100) && near(m.rectPt.y, 100)),
    'multi: 塗りと線の色を別々に追跡 (RG後のfをRGBと誤認しない)');
  // form XObject entered through Do, placed by its /Matrix
  const rich = c.cmykFills.find((f) => f.tac >= 399);
  expect(!!rich?.rectPt && rich.page === 2 && near(rich.rectPt.x, 200) && near(rich.rectPt.y, 300),
    `multi: フォームXObject内の4色ベタを2ページ目(200,300)に配置 (got ${JSON.stringify(rich)})`);
  // image XObject and inline image in RGB
  expect(c.rgbImages === 1 && on('rgb', 2).some((m) => near(m.rectPt.x, 400) && near(m.rectPt.w, 100) && near(m.rectPt.h, 80)),
    `multi: RGB画像XObjectを配置位置で検出 (got rgbImages=${c.rgbImages})`);
  expect(on('rgb', 3).some((m) => near(m.rectPt.x, 100) && near(m.rectPt.y, 200) && near(m.rectPt.w, 50)),
    `multi: RGBインライン画像を3ページ目で検出 (got ${JSON.stringify(on('rgb', 3))})`);
  const k100 = c.cmykFills.find((f) => f.k === 1 && f.c === 0 && !f.inText);
  expect(k100?.page === 2 && k100.more?.some((s) => s.page === 3 && near(s.rectPt.x, 10)),
    `multi: インライン画像の後も解釈を継続し、同じ色をページごとに記録 (got ${JSON.stringify(k100)})`);

  // every page is judged for size / bleed, not just the first
  const geoms = raw.pages.map((pg, i) => {
    const view = pg.boxes.crop ?? pg.boxes.media;
    const map = displayMapper(pg.rotate, view);
    return {
      page: i + 1, rotate: pg.rotate, viewBoxPt: map.viewBox,
      mediaBoxPt: map.box(pg.boxes.media),
      trimBoxPt: pg.boxes.trim ? map.box(pg.boxes.trim) : undefined,
      bleedBoxPt: pg.boxes.bleed ? map.box(pg.boxes.bleed) : undefined,
      widthPt: map.viewBox[2] - map.viewBox[0], heightPt: map.viewBox[3] - map.viewBox[1],
    };
  });
  expect(near(geoms[2].widthPt, 841.89) && near(geoms[2].heightPt, 595.28), 'multi: 回転ページは表示向きの寸法 (横長)');
  const findings = runChecks(makeResult('pdf', raw, c, geoms), DEFAULT_SETTINGS);
  bothLocales(makeResult('pdf', raw, c, geoms), DEFAULT_SETTINGS);
  const noBleed = findings.find((x) => x.id === 'trim-missing');
  expect(noBleed?.severity === 'error' && noBleed.pages?.includes(2),
    `multi: 2ページ目の塗り足しなしを検出 (1ページ目がOKでも) (got ${JSON.stringify(findings.filter((x) => x.category === 'size').map((x) => [x.id, x.severity, x.pages]))})`);
  expect(findings.find((x) => x.id === 'white-op')?.pages?.join() === '2', 'multi: 白ノセの該当ページ=2');
}

// ---------------- objstm.pdf (object streams + xref stream) ----------------
{
  const raw = rawScanPdf(fx('objstm.pdf'));
  expect(raw.pages?.length === 1, `objstm: オブジェクトストリーム内のページツリーを解決 (got ${raw.pages?.length})`);
  expect(!!raw.pages?.[0]?.boxes.trim, 'objstm: ObjStm内のTrimBoxを取得');
  expect(raw.scan.overprintTrue, 'objstm: ObjStm内のExtGState /OP true を検出');
  expect(raw.scan.fontsNotEmbedded.includes('Helvetica'), 'objstm: ObjStm内の未埋め込みフォントを検出');
  const c = interpretScan(raw);
  const wo = c.markers.filter((m) => m.kind === 'white-op');
  expect(c.whiteFillWithGs > 0 && wo.filter((m) => !m.point).length === 1 && Math.abs(wo[0].rectPt.x - 100) < 1,
    `objstm: 白ノセを検出・位置特定 (got ${JSON.stringify(wo)})`);
  expect(c.markers.some((m) => m.kind === 'font'), 'objstm: 未埋め込みフォントの位置マーカー');
  const { precheckFile } = await import('../lib/estimateSize.ts');
  const pre = precheckFile(fx('objstm.pdf'), 3);
  expect(pre?.pageCount === 1 && pre.hasTrimBox === true && Math.abs((pre.bleedMm ?? 0) - 3) < 0.2,
    `objstm: プリチェックでページ数・TrimBox・塗り足し (got ${JSON.stringify({ n: pre?.pageCount, t: pre?.hasTrimBox, b: pre?.bleedMm })})`);
}

// ---------------- fonts: Type 3 with a descriptor (Chrome / Skia output) -----
{
  const pdf = [
    '%PDF-1.4',
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << /Font << /F1 4 0 R /F2 6 0 R >> >> >>\nendobj',
    '4 0 obj\n<< /Type /Font /Subtype /Type3 /FontDescriptor 5 0 R /FontBBox [0 0 1 1] /FontMatrix [1 0 0 1 0 0] /CharProcs << >> >>\nendobj',
    '5 0 obj\n<< /Type /FontDescriptor /FontName /BAAAAA+Figtree-Bold /Flags 4 >>\nendobj',
    '6 0 obj\n<< /Type /Font /Subtype /Type0 /BaseFont /AAAAAA+Zen /DescendantFonts [7 0 R] >>\nendobj',
    '7 0 obj\n<< /Type /Font /Subtype /CIDFontType2 /BaseFont /AAAAAA+Zen /FontDescriptor 8 0 R >>\nendobj',
    '8 0 obj\n<< /Type /FontDescriptor /FontName /AAAAAA+Zen /FontFile2 9 0 R >>\nendobj',
    'trailer\n<< /Root 1 0 R >>\n%%EOF\n',
  ].join('\n');
  const raw = rawScanPdf(new Uint8Array(Buffer.from(pdf, 'latin1')));
  expect(raw.scan.fontsNotEmbedded.length === 0 && raw.scan.fontsTotal === 2,
    `fonts: Type3(記述子つき)とType0→CIDFontの埋め込みを正しく判定 (got ${JSON.stringify(raw.scan.fontsNotEmbedded)} / ${raw.scan.fontsTotal})`);
  expect(raw.pages?.[0]?.res.fonts.F1?.embedded === true && raw.pages?.[0]?.res.fonts.F2?.embedded === true,
    'fonts: ページリソース経由でも埋め込み判定が一致');
}

// ---------------- content tokenizer / graphics state ----------------
{
  const one = (src, gs = {}) => interpretContent([src], false, {}, {}, gs);
  // `.5.5.5` is three numbers (a number has one decimal point)
  let c = one('.5.5.5 rg 10 10 20 20 re f');
  expect(c.markers.some((m) => m.kind === 'rgb'), 'tokenizer: ".5.5.5 rg" を3つの数値として解釈');
  // inline image whose sample data contains " EI " by chance
  const tricky = 'BI /W 4 /H 1 /CS /G /BPC 8 ID \x01 EI \x02\x03 \nEI\n1 0 0 rg 5 5 10 10 re f';
  c = one(tricky);
  expect(c.rgbOps === 1 && c.markers.filter((m) => m.kind === 'rgb').length === 1,
    `tokenizer: インライン画像データ中の偽EIで同期を失わない (got rgbOps=${c.rgbOps})`);
  // stroke colour via CS/SCN is tracked separately from the fill colour
  c = interpretContent(['/CS0 CS 0.2 0.3 0.4 0.5 SCN 0 0 0 0 k 0 0 10 10 re B'], false, { CS0: { kind: 'cmyk' } });
  expect(c.cmykFills.some((f) => Math.abs(f.c - 0.2) < 0.01 && f.isFill === false),
    'interp: SC/SCN で線色(CMYK)を記録');
  // /OP (stroke) and /op (fill) are separate switches
  const gs = { S: { overprint: true, fill: false, stroke: true }, F: { overprint: true, fill: true, stroke: false } };
  c = one('/S gs 0 0 0 0 k 0 0 10 10 re f', gs);
  expect(c.whiteFillWithGs === 0, 'interp: 線のみのオーバープリントは白塗りを白ノセと判定しない');
  c = one('/S gs 0 0 0 0 K 0 0 m 10 10 l S', gs);
  expect(c.whiteFillWithGs === 1, 'interp: 白い線 + 線オーバープリント = 白ノセ');
  c = one('/F gs 0 0 0 0 k 0 0 10 10 re f', gs);
  expect(c.whiteFillWithGs === 1, 'interp: 白い塗り + 塗りオーバープリント = 白ノセ');
  // q/Q restore both colours and the overprint state
  c = one('q /F gs Q 0 0 0 0 k 0 0 10 10 re f', gs);
  expect(c.whiteFillWithGs === 0, 'interp: Q でオーバープリント状態を復元');
}

// ---------------- decompression bomb ----------------
{
  const bomb = deflateSync(Buffer.alloc(80 * 1024 * 1024));   // ~80KB that inflates to 80MB
  const head = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode /Length ' + bomb.length + ' >>\nstream\n', 'latin1');
  const tail = Buffer.from('\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1');
  const t0 = Date.now();
  const raw = rawScanPdf(new Uint8Array(Buffer.concat([head, bomb, tail])));
  expect(raw.notes.some((n) => /analysis budget/.test(n.en) && /上限/.test(n.ja)),
    `bomb: 展開上限で打ち切り、注記を出す (${Date.now() - t0}ms, notes=${raw.notes.length})`);
}

// ---------------- rotation mapping ----------------
{
  const eq = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
  const view = [0, 0, 200, 300];
  expect(eq(displayMapper(0, view).box([10, 20, 30, 40]), [10, 20, 30, 40]), 'rotate: 0° はそのまま');
  // 90° clockwise: the unrotated bottom-left corner ends up top-left
  const m90 = displayMapper(90, view);
  expect(eq(m90.viewBox, [0, 0, 300, 200]) && eq(m90.box([0, 0, 10, 20]), [0, 190, 20, 200]),
    `rotate: 90° (got ${JSON.stringify(m90.box([0, 0, 10, 20]))})`);
  expect(eq(displayMapper(180, view).box([0, 0, 10, 20]), [190, 280, 200, 300]), 'rotate: 180°');
  expect(eq(displayMapper(270, view).box([0, 0, 10, 20]), [280, 0, 300, 10]), 'rotate: 270°');
  const r = m90.rect({ x: 0, y: 0, w: 10, h: 20 });
  expect(eq([r.x, r.y, r.w, r.h], [0, 190, 20, 10]), 'rotate: 矩形の幅と高さが入れ替わる');
}

// ---------------- ink estimate / settings / helpers ----------------
{
  expect(estimateTac(255, 255, 255) === 0, 'tac: 白=0%');
  const k = estimateTac(0, 0, 0);
  expect(k > 345 && k <= 350.5, `tac: 黒は約350% (Japan Color 2001 Coated相当) (got ${k.toFixed(1)})`);
  expect(estimateTac(30, 30, 30) > 300, `tac: 濃いグレーは300%を超えうる (got ${estimateTac(30, 30, 30).toFixed(1)})`);
  const mid = estimateTac(128, 128, 128);
  expect(mid > 120 && mid < 190, `tac: 中間グレーは150%前後 (got ${mid.toFixed(1)})`);
  expect(Math.abs(estimateTac(255, 0, 0) - 200) < 1, 'tac: 純色の赤=M100+Y100');

  const bad = sanitizeSettings({ scale: 0, bleedMm: -5, tacLimit: 'x', minDpi: Infinity, customWmm: 1e12, paperId: 42, landscape: 'yes', extra: 1 });
  expect(bad.scale === 0.01 && bad.bleedMm === 0 && bad.tacLimit === DEFAULT_SETTINGS.tacLimit &&
    bad.minDpi === DEFAULT_SETTINGS.minDpi && bad.customWmm === 100000 &&
    bad.paperId === DEFAULT_SETTINGS.paperId && bad.landscape === DEFAULT_SETTINGS.landscape && !('extra' in bad),
    `settings: 不正な保存値を補正 (got ${JSON.stringify(bad)})`);
  expect(JSON.stringify(sanitizeSettings(null)) === JSON.stringify(DEFAULT_SETTINGS), 'settings: null → 既定値');
  expect(JSON.stringify(sanitizeSettings(DEFAULT_SETTINGS)) === JSON.stringify(DEFAULT_SETTINGS), 'settings: 既定値は変化しない');

  expect(formatPages([3, 1, 2, 7, 9, 10]) === '1–3, 7, 9, 10', `pages: 連続ページを範囲表記 (got ${formatPages([3, 1, 2, 7, 9, 10])})`);

  // one low-resolution rule for findings, markers and the overlay
  const im = { page: 1, pxWidth: 600, pxHeight: 600, printWidthMm: 50, printHeightMm: 50, effectiveDpi: 349.6 };
  expect(realDpi(im, { scale: 1 }) === 350 && !isLowRes(im, { scale: 1, minDpi: 350 }),
    'dpi: 349.6dpi は 350dpi として合格 (丸めを統一)');
  expect(realDpi(im, { scale: 10 }) === 35 && isLowRes(im, { scale: 10, minDpi: 350 }), 'dpi: 縮尺1:10では実寸35dpi');
}

// ---------------- small.png ----------------
{
  const bytes = fx('small.png');
  expect(sniffImage(bytes) === 'png', 'small.png: フォーマット判定');
  const info = analyzePng(bytes);
  expect(info.width === 120 && info.height === 120, 'small.png: サイズ 120×120');
  expect(info.colorSpace === 'rgb', 'small.png: RGB判定');
  expect(info.embeddedDpi === 72, `small.png: 72dpi判定 (got ${info.embeddedDpi})`);

  const wPt = (210 + 6) / MM_PER_PT, hPt = (297 + 6) / MM_PER_PT;
  const res = makeResult('image', null, null, [{
    page: 1, mediaBoxPt: [0, 0, wPt, hPt], widthPt: wPt, heightPt: hPt,
  }], { imageInfo: info });
  const findings = runChecks(res, DEFAULT_SETTINGS);
  bothLocales(res, DEFAULT_SETTINGS);
  const ids = Object.fromEntries(findings.map((x) => [x.id, x.severity]));
  expect(ids['img-bleed'] === 'error', 'checks: 解像度不足=エラー');
  // RGB is an error under the default "CMYK required" policy, a warning when RGB is allowed
  expect(ids['img-rgb'] === 'error', `checks: RGB画像=エラー (既定: CMYK必須) (got ${ids['img-rgb']})`);
  const lenient = Object.fromEntries(
    runChecks(res, { ...DEFAULT_SETTINGS, requireCmyk: false }).map((x) => [x.id, x.severity]));
  expect(lenient['img-rgb'] === 'warning', `checks: RGB画像=注意 (RGB許容時) (got ${lenient['img-rgb']})`);
}

// ---------------- pre-check (size + quick facts) ----------------
{
  const { estimateSizeFromBytes, precheckFile } = await import('../lib/estimateSize.ts');

  const pGood = precheckFile(fx('good.pdf'), 3);
  expect(pGood?.kind === 'pdf' && pGood.hasTrimBox === true, 'precheck: good.pdf TrimBoxあり');
  expect(pGood !== null && Math.abs((pGood.bleedMm ?? 0) - 3) < 0.2,
    `precheck: good.pdf 塗り足し実測≈3mm (got ${pGood?.bleedMm})`);
  expect(pGood?.pageCount === 1, `precheck: good.pdf 1ページ (got ${pGood?.pageCount})`);
  expect(pGood?.colorHint === 'cmyk', `precheck: good.pdf カラー=CMYK (got ${pGood?.colorHint})`);
  expect(pGood?.encrypted === false && pGood?.fontsNotEmbedded === 0, 'precheck: good.pdf 暗号化/フォント問題なし');

  const pBad = precheckFile(fx('bad.pdf'), 3);
  expect(pBad?.hasTrimBox === false, 'precheck: bad.pdf TrimBoxなし');
  expect(pBad?.colorHint === 'rgb-mixed', `precheck: bad.pdf カラー=RGB混在 (got ${pBad?.colorHint})`);

  const pPng = precheckFile(fx('small.png'), 3);
  expect(pPng?.kind === 'image' && pPng.image?.dpi === 72 && pPng.image?.format === 'png',
    `precheck: small.png 画像情報 (got ${JSON.stringify(pPng?.image)})`);
  expect(pPng?.colorHint === 'rgb-mixed', 'precheck: small.png カラー=RGB');

  const eGood = estimateSizeFromBytes(fx('good.pdf'), 3);
  expect(eGood?.presetId === 'a4' && !eGood.landscape,
    `estimate: good.pdf → A4縦 (TrimBoxから) (got ${JSON.stringify(eGood)})`);
  expect(!!eGood?.sourceLabel.en.includes('TrimBox'), 'estimate: good.pdf 由来=TrimBox');

  const eBad = estimateSizeFromBytes(fx('bad.pdf'), 3);
  expect(eBad?.presetId === 'a4',
    `estimate: bad.pdf → A4 (原寸ページから) (got ${JSON.stringify(eBad)})`);
  expect(!!eBad?.sourceLabel.en.includes('bleed may be missing'), 'estimate: bad.pdf no-bleed note');

  const eAi = estimateSizeFromBytes(fx('ai-style.pdf'), 3);
  expect(eAi?.presetId === 'a4', `estimate: ai-style.pdf → A4 (got ${JSON.stringify(eAi)})`);

  const ePng = estimateSizeFromBytes(fx('small.png'), 3);
  expect(ePng !== null && ePng.presetId === null &&
    Math.abs(ePng.wMm - 42.3) < 0.2 && Math.abs(ePng.hMm - 42.3) < 0.2,
    `estimate: small.png → 42.3mm カスタム (72dpiから) (got ${JSON.stringify(ePng)})`);
}

// ---------------- jpeg marker parser (tiny inline CMYK-less jpeg) ----------
{
  // minimal JFIF header JPEG (SOI, APP0 JFIF 300dpi, SOF0 3comp 10x10, EOI)
  const b = [];
  const push16 = (v) => { b.push((v >> 8) & 0xff, v & 0xff); };
  b.push(0xff, 0xd8);                       // SOI
  b.push(0xff, 0xe0); push16(16);           // APP0 len16
  b.push(...[..."JFIF\0"].map((c) => c.charCodeAt(0)), 1, 1, 1);
  push16(300); push16(300); b.push(0, 0);
  b.push(0xff, 0xc0); push16(17);           // SOF0
  b.push(8); push16(10); push16(10); b.push(3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1);
  b.push(0xff, 0xd9);                       // EOI
  const info = analyzeJpeg(new Uint8Array(b));
  expect(info.width === 10 && info.height === 10, 'jpeg: SOF0サイズ解析');
  expect(info.colorSpace === 'rgb', 'jpeg: 3成分=RGB判定');
  expect(info.embeddedDpi === 300, `jpeg: JFIF 300dpi判定 (got ${info.embeddedDpi})`);
}

// ---------------- hostile / unusual image files ----------------
{
  const push16 = (b, v) => { b.push((v >> 8) & 0xff, v & 0xff); };
  const sof = (b) => { b.push(0xc0); push16(b, 17); b.push(8); push16(b, 10); push16(b, 20); b.push(3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1); };

  // 0xFF fill bytes before markers (allowed by the JPEG spec)
  let b = [0xff, 0xd8, 0xff, 0xff, 0xff, 0xe0]; push16(b, 16);
  b.push(...[...'JFIF\0'].map((ch) => ch.charCodeAt(0)), 1, 1, 1); push16(b, 350); push16(b, 350); b.push(0, 0);
  b.push(0xff, 0xff, 0xff); sof(b); b.push(0xff, 0xd9);
  let info = analyzeJpeg(new Uint8Array(b));
  expect(info.width === 20 && info.height === 10 && info.embeddedDpi === 350,
    `jpeg: マーカー前の0xFFパディングを読み飛ばす (got ${info.width}x${info.height} ${info.embeddedDpi}dpi)`);

  // truncated in the middle of a segment: no exception, dimensions unknown
  let threw = false;
  try { info = analyzeJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00])); } catch { threw = true; }
  expect(!threw && info.width === 0, 'jpeg: 途中で切れたファイルで例外を出さない');
  try { info = analyzeJpeg(new Uint8Array([0xff, 0xd8, 0xff])); } catch { threw = true; }
  expect(!threw, 'jpeg: マーカー途中で終わるファイルで例外を出さない');
  // a segment length below 2 must not loop forever
  const t0 = Date.now();
  try { analyzeJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x00, 0xff, 0xd9])); } catch { threw = true; }
  expect(!threw && Date.now() - t0 < 500, 'jpeg: 不正なセグメント長で停止する');

  // resolution from Exif (no JFIF density): XResolution 300/1, unit = inch
  b = [0xff, 0xd8, 0xff, 0xe1];
  const tiff = [
    0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0,          // little-endian TIFF, IFD0 at 8
    2, 0,                                        // 2 entries
    0x1a, 0x01, 5, 0, 1, 0, 0, 0, 38, 0, 0, 0,   // XResolution RATIONAL @38
    0x28, 0x01, 3, 0, 1, 0, 0, 0, 2, 0, 0, 0,    // ResolutionUnit = 2 (inch)
    0, 0, 0, 0,                                  // next IFD
    0x2c, 0x01, 0, 0, 1, 0, 0, 0,                // 300 / 1
  ];
  push16(b, 2 + 6 + tiff.length);
  b.push(...[...'Exif\0\0'].map((ch) => ch.charCodeAt(0)), ...tiff);
  b.push(0xff); sof(b); b.push(0xff, 0xd9);
  info = analyzeJpeg(new Uint8Array(b));
  expect(info.embeddedDpi === 300 && info.width === 20, `jpeg: Exifの解像度を読む (got ${info.embeddedDpi})`);

  // PNG cut off inside IHDR
  threw = false;
  let png;
  try { png = analyzePng(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0])); } catch { threw = true; }
  expect(!threw && png?.width === 0, 'png: 途中で切れたファイルで例外を出さない');
}

// ---------------- printer's marks (crop marks, colour bars) ----------------
{
  const judge = (name) => {
    const raw = rawScanPdf(fx(name));
    const content = interpretScan(raw);
    const b = raw.pages[0].boxes;
    const geoms = [{
      page: 1, mediaBoxPt: b.media, trimBoxPt: b.trim, bleedBoxPt: b.bleed,
      widthPt: b.media[2] - b.media[0], heightPt: b.media[3] - b.media[1],
    }];
    const res = makeResult('pdf', raw, content, geoms);
    return { raw, content, res, findings: runChecks(res, DEFAULT_SETTINGS) };
  };
  const sev = (fs, id) => fs.find((x) => x.id === id)?.severity ?? null;

  const clean = judge('marks.pdf');
  expect(clean.raw.scan.usesRegistrationAll && clean.raw.scan.separationNames.length === 0,
    `marks.pdf: /Separation /Black は特色に数えない (got ${JSON.stringify(clean.raw.scan.separationNames)})`);
  expect(clean.content.registrationUses === 0 && clean.content.hairlineCount === 0,
    `marks.pdf: トンボのレジストレーションカラーと細線は絵柄として数えない (reg=${clean.content.registrationUses}, hair=${clean.content.hairlineCount})`);
  const barColours = clean.content.cmykFills.filter((c) => c.tac >= 300);
  expect(barColours.length === 2 && barColours.every((c) => c.marksOnly === true)
    && clean.content.cmykFills.filter((c) => c.tac < 300).every((c) => c.marksOnly !== true),
    `marks.pdf: カラーバーの色だけが「マークのみ」になる (${JSON.stringify(clean.content.cmykFills.map((c) => [c.tac, c.marksOnly]))})`);
  expect(clean.findings.every((x) => x.severity !== 'error' && x.severity !== 'warning'),
    `marks.pdf: トンボ・カラーバー付きの正常なデータにエラーも注意も出ない (got ${JSON.stringify(clean.findings.filter((x) => x.severity === 'error' || x.severity === 'warning').map((x) => x.id))})`);
  expect(sev(clean.findings, 'marks') === 'info' && sev(clean.findings, 'tac-vector') === 'ok' && sev(clean.findings, 'bleed') === 'ok',
    `marks.pdf: 除外したことを注記し、塗り足しは BleedBox で判定 (${JSON.stringify(clean.findings.map((x) => [x.id, x.severity]))})`);
  expect(clean.raw.gradientCmyk.length === 0,
    `marks.pdf: /All と /Black の色変換関数をグラデーションの色として拾わない (got ${JSON.stringify(clean.raw.gradientCmyk)})`);
  expect(clean.content.markers.every((m) => m.kind !== 'four-color' && m.kind !== 'hairline'),
    'marks.pdf: マーク領域には問題箇所のマーカーを置かない');
  bothLocales(clean.res, DEFAULT_SETTINGS);

  const bad = judge('marks-bad.pdf');
  const reg = bad.content.markers.filter((m) => m.kind === 'four-color');
  expect(bad.content.registrationUses === 1 && reg.length === 1 && Math.abs(reg[0].rectPt.x - 200) < 1 && Math.abs(reg[0].rectPt.y - 600) < 1,
    `marks-bad.pdf: 絵柄の中のレジストレーションカラーは位置つきで検出 (reg=${bad.content.registrationUses}, ${JSON.stringify(reg.map((m) => m.rectPt))})`);
  expect(sev(bad.findings, '4c-black') === 'error' && sev(bad.findings, 'hairline') === 'warning' && bad.content.hairlineCount === 1,
    `marks-bad.pdf: 絵柄の中の4色ベタと細線は従来どおり指摘 (hair=${bad.content.hairlineCount})`);
  expect(sev(bad.findings, '3c-heavy') === null && sev(bad.findings, 'spot') === null,
    'marks-bad.pdf: カラーバーの3色ベタと /Black は指摘しない');
  bothLocales(bad.res, DEFAULT_SETTINGS);

  // without a BleedBox the whole page is artwork (PDF default): nothing is excluded
  const raw = rawScanPdf(fx('marks.pdf'));
  for (const pg of raw.pages) delete pg.boxes.bleed;
  const whole = interpretScan(raw);
  expect(whole.registrationUses === 2 && whole.hairlineCount === 1 && whole.cmykFills.every((c) => c.marksOnly !== true),
    `BleedBox がなければページ全体を判定する (reg=${whole.registrationUses}, hair=${whole.hairlineCount})`);
}

// ---------------- i18n helpers ----------------
{
  expect(L('a', 'あ') === 'a' && tx(lt('a', 'あ')) === 'a' && tx('plain') === 'plain' && tx(null) === '',
    'i18n: 既定は英語、文字列と null もそのまま扱える');
  setLocale('ja');
  expect(L('a', 'あ') === 'あ' && tx(lt('a', 'あ')) === 'あ' && formatPages([1, 2, 5, 6, 7]) === '1、2、5–7',
    'i18n: 日本語に切り替えると L / tx / formatPages が日本語になる');
  setLocale('en');
  expect(formatPages([1, 2, 5, 6, 7]) === '1, 2, 5–7', 'i18n: 英語に戻すと元の表記に戻る');

  const le = errorText(new LocalizedError(lt('too big', '大きすぎます')));
  const plain = errorText(new Error('boom'));
  // an error that crossed the worker boundary arrives as a plain object
  const cloned = errorText({ text: { en: 'x', ja: 'エックス' } });
  expect(le.ja === '大きすぎます' && le.en === 'too big' && plain.en === 'boom' && plain.ja === 'boom' && cloned.ja === 'エックス',
    'i18n: エラーは両言語で運ばれ、未知のエラーは原文のまま');

  // the size-limit error of the scanner is bilingual
  let big;
  try { rawScanPdf({ length: 600 * 1024 * 1024 }); } catch (e) { big = errorText(e); }
  expect(!!big && /larger than the browser can analyze/.test(big.en) && /超えています/.test(big.ja),
    'i18n: サイズ上限エラーが日英両方の文面を持つ');
}

// ---------------- ink estimate: region mask at the canvas edges ----------------
{
  const { analyzeTac } = await import('../lib/tac.ts');
  globalThis.ImageData ??= class { constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(w * h * 4); } };
  // 4×2 canvas; `black` lists the pixel indexes that are black, the rest is white
  const canvas = (black) => {
    const data = new Uint8ClampedArray(4 * 2 * 4).fill(255);
    for (const i of black) { data[i * 4] = 0; data[i * 4 + 1] = 0; data[i * 4 + 2] = 0; }
    return { width: 4, height: 2, getContext: () => ({ getImageData: () => ({ data }) }) };
  };
  const all = [0, 1, 2, 3, 4, 5, 6, 7];
  const run = (black, r) => analyzeTac(canvas(black), 1, 400, [r]);
  const off = [
    ['左', { x: -3, y: 0, w: 2, h: 1 }], ['右', { x: 5, y: 0, w: 2, h: 1 }],
    ['上', { x: 0, y: -3, w: 2, h: 2 }], ['下', { x: 0, y: 3, w: 2, h: 2 }],
    ['不正な値', { x: NaN, y: 0, w: 2, h: 1 }],
  ];
  for (const [side, r] of off) {
    const t = run(all, r);
    expect(t.evaluated === false && t.maxTac === 0, `tac: ページの外 (${side}) の矩形は何も測定しない (got max=${t.maxTac}, evaluated=${t.evaluated})`);
  }
  const corner = run([0], { x: -1, y: -1, w: 2, h: 2 });          // reaches pixel (0,0) only
  expect(corner.evaluated === true && corner.maxTac > 300, `tac: 左上にはみ出す矩形は重なる部分だけを測定 (max=${corner.maxTac})`);
  const overflow = run([0, 4], { x: 1, y: 0, w: 10, h: 10 });     // columns 1–3, both rows
  expect(overflow.evaluated === true && overflow.maxTac === 0, `tac: 右下にはみ出す矩形は列 0 を含めない (max=${overflow.maxTac})`);
  const mixed = analyzeTac(canvas(all), 1, 400, [{ x: -3, y: 0, w: 2, h: 1 }, { x: 3, y: 1, w: 5, h: 5 }]);
  expect(mixed.evaluated === true && mixed.maxTac > 300, 'tac: ページ外の矩形が混ざっても、ページ内の矩形は測定する');
  expect(analyzeTac(canvas(all), 1, 400, []).evaluated === false, 'tac: 領域なしは「未評価」');
}

// ---------------- PNG: transparency without an alpha channel, per-axis resolution ----------------
{
  const pal = analyzePng(fx('trns-palette.png'));
  expect(pal.colorSpace === 'palette' && pal.hasAlpha === true && pal.alphaSource === 'palette',
    `png: パレットの tRNS を透明情報として検出 (got ${JSON.stringify([pal.hasAlpha, pal.alphaSource])})`);
  const opaque = analyzePng(fx('trns-opaque.png'));
  expect(opaque.hasAlpha === false && opaque.alphaSource === undefined, 'png: すべて 255 の tRNS は透明情報として扱わない');
  const key = analyzePng(fx('trns-key.png'));
  expect(key.colorSpace === 'rgb' && key.hasAlpha === true && key.alphaSource === 'color-key', 'png: トゥルーカラーの透明色指定 (tRNS) を検出');
  const plain = analyzePng(fx('small.png'));
  expect(plain.hasAlpha === false && plain.embeddedDpi === 72 && plain.embeddedDpiXY === undefined, 'png: 透明情報なし・縦横同じ解像度は従来どおり');
  const xy = analyzePng(fx('phys-xy.png'));
  expect(xy.embeddedDpi === null && xy.embeddedDpiXY?.x === 300 && xy.embeddedDpiXY?.y === 150,
    `png: 縦横で異なる pHYs は 1 つの dpi にまとめない (got ${JSON.stringify([xy.embeddedDpi, xy.embeddedDpiXY])})`);
  const { precheckFile } = await import('../lib/estimateSize.ts');
  const pre = precheckFile(fx('phys-xy.png'));
  expect(pre?.size === null && pre.image.dpi === null && pre.image.dpiXY?.y === 150, 'png: 縦横で異なる解像度からは実寸を推定しない');

  // the finding says what was actually established
  const geom = [{ page: 1, mediaBoxPt: [0, 0, 612, 859], trimBoxPt: [8.5, 8.5, 603.5, 850.5], widthPt: 612, heightPt: 859 }];
  const alphaFinding = (info) => {
    const res = makeResult('image', null, undefined, geom, { imageInfo: { ...pal, width: 2480, height: 3508, ...info } });
    bothLocales(res, DEFAULT_SETTINGS);
    return runChecks(res, DEFAULT_SETTINGS).find((x) => x.id === 'img-alpha');
  };
  const used = alphaFinding({ alphaUsed: true }), unused = alphaFinding({ alphaUsed: false }), unknown = alphaFinding({});
  expect(used?.severity === 'warning' && /transparent pixels/.test(used.detail), 'png: 透明な画素を確認できたときは注意');
  expect(unused?.severity === 'info' && /no transparent pixels/.test(unused.detail), 'png: 透明情報だけで透明な画素がなければ情報どまり');
  expect(unknown?.severity === 'warning' && /unconfirmed/.test(unknown.detail), 'png: デコードできなかったときは「未確認」と明記して注意');
  expect(alphaFinding({ hasAlpha: false, alphaSource: undefined }) === undefined, 'png: 透明情報がなければ指摘しない');
  const xyFinding = runChecks(makeResult('image', null, undefined, geom, { imageInfo: { ...xy, width: 2480, height: 3508 } }), DEFAULT_SETTINGS)
    .find((x) => x.id === 'img-dpi-meta');
  expect(/300×150dpi/.test(xyFinding?.title ?? ''), 'png: 縦横で異なる解像度は両方の値を表示');
  bothLocales(makeResult('image', null, undefined, geom, { imageInfo: { ...xy, width: 2480, height: 3508 } }), DEFAULT_SETTINGS);
}

// ---------------- UserUnit: lengths are points on paper ----------------
{
  const { placedImages } = await import('../lib/pdf/placedImages.ts');
  const { precheckFile } = await import('../lib/estimateSize.ts');
  const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;
  const eq = (a, b) => a.length === b.length && a.every((v, i) => near(v, b[i]));
  const raw = rawScanPdf(fx('user-unit.pdf'));
  expect(raw.pages?.[0].userUnit === 2 && raw.pages?.[1].userUnit === 1,
    `userUnit: ページごとの /UserUnit を読み取る (got ${raw.pages?.map((pg) => pg.userUnit)})`);

  // page 1: 360×360 units at 2pt per unit = 720pt = 254mm
  const m1 = displayMapper(0, raw.pages[0].boxes.media, 2);
  expect(eq(m1.viewBox, [0, 0, 720, 720]) && near((m1.viewBox[2] - m1.viewBox[0]) * MM_PER_PT, 254),
    'userUnit: 360 単位 × UserUnit 2 のページ幅は 254mm');
  expect(eq(m1.box(raw.pages[0].boxes.trim), [20, 20, 700, 700]), 'userUnit: TrimBox も pt に換算');
  // page 2: no UserUnit, rotated 90°, origin at 100,100 — untouched by page 1's unit
  const m2 = displayMapper(90, raw.pages[1].boxes.media, raw.pages[1].userUnit);
  expect(eq(m2.viewBox, [0, 0, 540, 360]) && eq(m2.box([100, 100, 110, 120]), [0, 350, 20, 360]),
    'userUnit: UserUnit のないページ (90° 回転・原点が 0,0 でない) は従来どおり');
  const m2x = displayMapper(90, raw.pages[1].boxes.media, 2);
  expect(eq(m2x.viewBox, [0, 0, 1080, 720]) && eq(m2x.box([100, 100, 110, 120]), [0, 700, 40, 720]),
    'userUnit: 回転と原点の移動のあとで単位を掛ける');

  // the image drawn at 72×72 units: 144pt = 50.8mm on paper, 36dpi
  const OPS = { save: 1, restore: 2, transform: 3, paintFormXObjectBegin: 4, paintFormXObjectEnd: 5, paintImageXObject: 6, paintInlineImageXObject: 7, paintImageMaskXObject: 8 };
  const ops = (list) => ({ fnArray: list.map((x) => x[0]), argsArray: list.map((x) => x[1] ?? null) });
  const placed = ops([[1], [3, [72, 0, 0, 72, 0, 0]], [6, ['img']], [2]]);
  const at2 = placedImages(placed, OPS, () => ({ width: 72, height: 72 }), { page: 1, unit: 2, toDisplay: m1.rect });
  expect(at2.images.length === 1 && at2.images[0].effectiveDpi === 36 && near(at2.images[0].printWidthMm, 50.8)
    && eq(Object.values(at2.images[0].rectPt), [0, 0, 144, 144]),
    `userUnit: 配置画像は 50.8mm・36dpi (got ${JSON.stringify(at2.images[0])})`);
  const at1 = placedImages(placed, OPS, () => ({ width: 72, height: 72 }), { page: 1, unit: 1, toDisplay: (r) => r });
  expect(at1.images[0].effectiveDpi === 72 && near(at1.images[0].printWidthMm, 25.4), 'userUnit: UserUnit 1 なら 25.4mm・72dpi のまま');

  // line widths: 0.2 units is 0.4pt on page 1 (fine) but 0.2pt on page 2 (a hairline)
  const content = interpretScan(raw);
  const hair = content.markers.filter((m) => m.kind === 'hairline').map((m) => `${m.page}:${tx(m.label)}`);
  expect(content.hairlineCount === 2 && hair.join() === '1:0.20pt,2:0.20pt',
    `userUnit: 線幅は pt に換算して判定 (got ${content.hairlineCount} / ${hair})`);

  // pre-check size: TrimBox 340 units × 2pt = 239.9mm, bleed 10 units = 7.1mm
  const pre = precheckFile(fx('user-unit.pdf'));
  expect(near(pre?.size?.wMm, 239.9) && near(pre.size.hMm, 239.9) && near(pre.bleedMm, 7.1),
    `userUnit: 事前チェックのサイズ推定も実寸 (got ${JSON.stringify([pre?.size?.wMm, pre?.bleedMm])})`);

  // images that cannot be resolved are counted, not dropped
  const three = ops([
    [1], [3, [200, 0, 0, 200, 0, 0]], [6, ['ok']], [2],
    [1], [3, [200, 0, 0, 200, 0, 300]], [6, ['throws']], [2],
    [1], [3, [200, 0, 0, 200, 0, 600]], [6, ['missing']], [2],
    [1], [3, [0.5, 0, 0, 0.5, 0, 0]], [6, ['missing']], [2],       // under a point: not a picture
  ]);
  const found = placedImages(three, OPS, (id) => {
    if (id === 'throws') throw new Error('not resolved yet');
    return id === 'ok' ? { width: 1000, height: 1000 } : null;
  }, { page: 4, unit: 1, toDisplay: (r) => r });
  expect(found.images.length === 1 && found.unresolved === 2,
    `images: サイズを取得できない画像は「未解決」として数える (got ${found.images.length} / ${found.unresolved})`);
}

// ---------------- per-page measurement: state, ordering, cache ----------------
{
  const { createPageStore } = await import('../lib/pdf/pageStore.ts');
  const { verdictOf } = await import('../lib/verdict.ts');
  const tick = () => new Promise((r) => setTimeout(r, 0));

  // a clean one-page file to hang the measurement on
  const raw = rawScanPdf(fx('good.pdf'));
  const content = interpretScan(raw);
  const geomOf = (i) => {
    const pg = raw.pages[0];
    const map = displayMapper(0, pg.boxes.media);
    return {
      page: i + 1, mediaBoxPt: map.box(pg.boxes.media), trimBoxPt: map.box(pg.boxes.trim),
      bleedBoxPt: pg.boxes.bleed ? map.box(pg.boxes.bleed) : undefined,
      widthPt: map.viewBox[2] - map.viewBox[0], heightPt: map.viewBox[3] - map.viewBox[1],
    };
  };
  const resultOf = (store, n) => makeResult('pdf', raw, content, Array.from({ length: n }, (_, i) => geomOf(i)), store.snapshot());
  const judged = (store, n, locale = 'en') => {
    setLocale(locale);
    try {
      const res = resultOf(store, n);
      res.findings = runChecks(res, DEFAULT_SETTINGS);
      return { res, verdict: verdictOf(res) };
    } finally { setLocale('en'); }
  };
  const lowRes = (page) => ({ page, pxWidth: 72, pxHeight: 72, printWidthMm: 25.4, printHeightMm: 25.4, effectiveDpi: 72, rectPt: { x: 100, y: 100, w: 72, h: 72 } });
  // a renderer whose pages can be held back and released by the test
  const harness = (n, { budget = 1e9, images = {}, fail = new Set(), hold = new Set() } = {}) => {
    const calls = [], released = [], gates = new Map();
    const store = createPageStore({
      pageCount: n,
      pixelBudget: budget,
      release: (c) => released.push(c.page),
      render: async (p) => {
        calls.push(p);
        if (hold.has(p)) await new Promise((open) => gates.set(p, open));
        if (fail.has(p)) throw new Error(`page ${p} broke`);
        const im = images[p] ?? [];
        return {
          canvas: { page: p, n: calls.length }, scale: 2, pixels: 100,
          images: im, imagesKnown: true, unresolved: 0,
          tac: { page: p, maxTac: 0, overLimitRatio: 0, evaluated: im.length > 0, heat: { page: p } },
        };
      },
    });
    return { store, calls, released, open: (p) => gates.get(p)?.(), fail, hold };
  };

  // 8 pages: everything measured up front → a verdict
  {
    const h = harness(8);
    for (let i = 0; i < 8; i++) await h.store.ensure(i);
    const { res, verdict } = judged(h.store, 8);
    expect(res.coverage.pending === 0 && res.coverage.measured === 8 && verdict.level !== 'incomplete' && verdict.note === null,
      `measure: 8 ページすべて測定済みなら通常の判定 (got ${verdict.level})`);
    bothLocales(res, DEFAULT_SETTINGS);
  }

  // 9 pages, the ninth not measured: no pass, in either language, and the
  // problem on page 9 changes the verdict the moment it is measured —
  // although page 1 is the one being looked at by then
  {
    const h = harness(9, { images: { 9: [lowRes(9)] }, hold: new Set([9]) });
    for (let i = 0; i < 8; i++) await h.store.ensure(i);
    const before = judged(h.store, 9), beforeJa = judged(h.store, 9, 'ja');
    expect(before.verdict.level === 'incomplete' && before.verdict.pending === 1 && /1 of 9 pages not measured/.test(before.verdict.note),
      `measure: 9 ページ目が未測定の間は合格にしない (got ${before.verdict.level} / ${before.verdict.note})`);
    expect(beforeJa.verdict.level === 'incomplete' && /9 ページ中 1 ページが未測定/.test(beforeJa.verdict.note) && JA.test(beforeJa.verdict.text),
      `measure: 日本語でも未測定の件数を表示 (got ${beforeJa.verdict.note})`);
    const dpi = before.res.findings.find((x) => x.id === 'dpi');
    expect(dpi?.severity === 'info' && !/vector only/.test(dpi.detail) && !before.res.findings.some((x) => x.category === 'resolution' && x.severity === 'ok')
      && before.res.findings.some((x) => x.id === 'measure-pending'),
      'measure: 未測定ページがある間は解像度を OK・「ベクターのみ」と言い切らない');
    bothLocales(before.res, DEFAULT_SETTINGS);

    let notified = 0;
    h.store.subscribe(() => { notified++; });
    const page9 = h.store.ensure(8);                 // open page 9: rendering is held
    await tick();
    expect(await h.store.ensure(0) === true && notified === 0, 'measure: 描画中に 1 ページ目へ戻れる (キャッシュ済み、変化なし)');
    h.open(9);                                       // page 9 completes with nobody waiting on it
    await page9;
    const after = judged(h.store, 9);
    expect(notified === 1 && after.res.coverage.pending === 0 && after.res.images.length === 1 && after.verdict.level === 'fail'
      && after.res.findings.find((x) => x.id === 'dpi')?.severity === 'error',
      `measure: 表示ページに関係なく、測定完了が判定に反映される (got notified=${notified}, ${after.verdict.level})`);
    bothLocales(after.res, DEFAULT_SETTINGS);
  }

  // several pages unmeasured; one fails, is reported, and can be retried
  {
    const h = harness(12, { fail: new Set([11]) });
    for (let i = 0; i < 8; i++) await h.store.ensure(i);
    const some = judged(h.store, 12);
    expect(some.verdict.level === 'incomplete' && some.verdict.pending === 4 && /4 of 12 pages/.test(some.verdict.note),
      `measure: 複数ページが未測定 (got ${some.verdict.note})`);
    let notified = 0;
    h.store.subscribe(() => { notified++; });
    const sweep = h.store.measureAll();
    expect(h.store.snapshot().coverage.measuring === true && h.store.measureAll() === sweep, 'measure: 全ページ測定は多重に走らない');
    await sweep;
    const failed = judged(h.store, 12), failedJa = judged(h.store, 12, 'ja');
    expect(failed.res.coverage.pending === 0 && failed.res.coverage.failed.join() === '11' && failed.res.coverage.measuring === false
      && failed.verdict.level === 'incomplete' && failed.verdict.unverified === 1 && /Page\(s\) 11 could not be measured/.test(failed.verdict.note),
      `measure: 測定に失敗したページは件数とページ番号を示し、合格にしない (got ${failed.verdict.level} / ${failed.verdict.note})`);
    expect(/11 ページは測定できませんでした/.test(failedJa.verdict.note), 'measure: 日本語でも失敗ページを表示');
    const mf = failed.res.findings.find((x) => x.id === 'measure-failed');
    expect(mf?.severity === 'warning' && mf.pages.join() === '11' && !/vector only/.test(failed.res.findings.find((x) => x.id === 'dpi').detail),
      'measure: 失敗ページは「画像なし」と区別して指摘する');
    bothLocales(failed.res, DEFAULT_SETTINGS);
    expect(notified >= 5, `measure: ページごとに変化を通知 (got ${notified})`);

    const callsBefore = h.calls.length;
    expect(await h.store.ensure(10) === false && h.calls.length === callsBefore, 'measure: 失敗したページは勝手に再試行しない');
    h.fail.delete(11);
    await h.store.measureAll();
    const retried = judged(h.store, 12);
    expect(retried.res.coverage.failed.length === 0 && retried.res.coverage.measured === 12 && retried.verdict.level !== 'incomplete',
      `measure: 再試行で成功すれば判定が確定する (got ${retried.verdict.level})`);
  }

  // problems already found are reported together with what is still missing
  {
    const h = harness(12, { images: { 2: [lowRes(2)] } });
    for (let i = 0; i < 8; i++) await h.store.ensure(i);
    const { verdict } = judged(h.store, 12);
    expect(verdict.level === 'fail' && verdict.errs > 0 && /4 of 12 pages not measured/.test(verdict.note),
      'measure: 既に見つかったエラーと未測定の件数を併せて示す');
  }

  // the image list of a page could not be read / an image could not be sized
  {
    const store = createPageStore({
      pageCount: 2, pixelBudget: 1e9,
      render: async (p) => ({
        canvas: { page: p }, scale: 1, pixels: 1, images: [],
        imagesKnown: p !== 2, unresolved: p === 1 ? 3 : 0, tac: p === 2 ? null : { page: p, maxTac: 0, overLimitRatio: 0, evaluated: false },
      }),
    });
    await store.ensure(0); await store.ensure(1);
    const { res, verdict } = judged(store, 2);
    expect(res.coverage.imagesUnknown.join() === '2' && res.coverage.unresolved === 3 && res.tac.length === 1
      && verdict.level === 'incomplete' && verdict.unverified === 1 && /3 placed image\(s\) could not be measured/.test(verdict.note),
      `measure: 画像抽出の失敗と未解決の画像は「画像なし」にせず、判定を保留する (got ${verdict.level} / ${verdict.note})`);
    expect(res.findings.find((x) => x.id === 'img-unresolved')?.count === 3 && res.findings.find((x) => x.id === 'measure-failed')?.pages.join() === '2'
      && !res.findings.some((x) => /vector only/.test(x.detail)),
      'measure: 未解決の画像と画像抽出に失敗したページを個別に指摘する');
    bothLocales(res, DEFAULT_SETTINGS);
  }

  // the preview cache is bounded; measurements are not, and never double
  {
    const h = harness(6, { budget: 300, images: { 1: [lowRes(1)], 5: [lowRes(5)] } });
    h.store.pin([0]);
    for (let i = 0; i < 5; i++) await h.store.ensure(i);
    const cached = () => [0, 1, 2, 3, 4, 5].filter((i) => h.store.previews[i] !== undefined).map((i) => i + 1);
    expect(cached().join() === '1,4,5' && h.released.join() === '2,3',
      `cache: 画素数の上限を超えたら、表示中でない古いプレビューから解放する (got ${cached()} / released ${h.released})`);
    const snap = h.store.snapshot();
    expect(snap.coverage.measured === 5 && snap.images.length === 2 && snap.tac.find((t) => t.page === 2).heat === undefined && snap.tac.find((t) => t.page === 5).heat !== undefined,
      'cache: 解放しても測定結果は残り、インキ量マップだけを手放す');
    const callsBefore = h.calls.length;
    expect(await h.store.ensure(1) === true && h.calls.length === callsBefore + 1 && h.store.previews[1].page === 2,
      'cache: 解放したプレビューは必要になれば描画し直せる');
    expect(h.store.snapshot().images.length === 2 && h.store.snapshot().coverage.measured === 5, 'cache: 再描画してもページの結果は置き換えで、二重に数えない');
    // pages measured in the background do not push out what is on screen
    h.store.pin([1]);
    await h.store.measureAll();
    expect(h.store.previews[1] !== undefined && h.store.snapshot().coverage.measured === 6 && cached().length <= 3,
      `cache: 背景で測定したページが表示中のページを追い出さない (got ${cached()})`);
  }

  // a result of a file that was closed in the meantime is dropped
  {
    const h = harness(2, { hold: new Set([2]) });
    await h.store.ensure(0);
    let notified = 0;
    h.store.subscribe(() => { notified++; });
    const late = h.store.ensure(1);
    await tick();
    h.store.dispose();
    h.open(2);
    expect(await late === false && notified === 0 && h.released.join() === '2' && h.store.previews[1] === undefined,
      'measure: 閉じたファイルの遅れて届いた結果は反映しない');
  }
}

// ---------------- the worker's scan cache is dropped when the file is closed ----------------
{
  const replies = [];
  let handler = null;
  const prevSelf = globalThis.self;
  globalThis.self = { addEventListener: (_type, fn) => { handler = fn; }, postMessage: (m) => replies.push(m) };
  try {
    await import('../lib/pdf/analysis.worker.ts');
    const bytes = fx('good.pdf');
    const send = (data) => { handler({ data }); return replies.at(-1); };
    send({ id: 1, type: 'scan', buf: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), key: 7 });
    const hit = send({ id: 2, type: 'cached', key: 7 });
    send({ id: 3, type: 'forget' });
    const gone = send({ id: 4, type: 'cached', key: 7 });
    expect(hit.ok && !!hit.result?.scan && gone.ok && gone.result === null, 'worker: ファイルを閉じると、保持していたスキャン結果を破棄する');
  } finally {
    globalThis.self = prevSelf;
  }
}

// ---------------- the served pdf.js worker is the installed one ----------------
{
  const { existsSync } = await import('node:fs');
  const served = join(root, 'public/pdfjs/pdf.worker.min.mjs');
  const installed = join(root, 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs');
  expect(existsSync(served) && Buffer.compare(readFileSync(served), readFileSync(installed)) === 0,
    'pdf.js: 配信するワーカーがインストール済みの pdfjs-dist と同一');
}

console.log(failed ? '\nUNIT TEST FAILED' : '\nUNIT TEST PASSED');
process.exit(failed ? 1 : 0);
