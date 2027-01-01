// Smoke test: builds fixtures, boots the app, and drives it headlessly.
//  bad.pdf    -> expects RGB / 4色ベタ / 塗り足しなし / 白ノセ疑い / ヘアライン errors
//  good.pdf   -> expects pass banner (no errors)
//  multi.pdf  -> expects problems on page 2 to be reported although page 1 is clean
//  objstm.pdf -> expects findings from objects stored in a compressed object stream
//  small.png  -> expects RGB + サイズ(解像度)不足 errors
//  marks.pdf / marks-bad.pdf -> printer's marks outside the bleed box are not judged; problems inside the artwork still are
//  nine-pages.pdf / long.pdf -> no verdict while pages are unmeasured; a problem on a late page is found
//                   whichever page is on screen
//  user-unit.pdf -> sizes, placed size, resolution and line widths follow /UserUnit
//  trns-*.png -> transparency that is not an alpha channel, judged from the decoded pixels
//  ja-JP browser -> sent from / to /ja, Japanese UI / findings / report, language switch in place
//                   (address and title follow), stored choice, guide and licence pages per language
// Run with: npm run test:e2e            (against `next dev`)
//           npm run test:e2e:export     (builds, then tests the static export in
//                                        out/ served with the vercel.json headers —
//                                        this is the run that exercises the CSP)
import { spawn, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 3777;

execSync('node test/gen-fixtures.mjs', { cwd: root, stdio: 'inherit' });

const EXPORT = process.argv.includes('--export');
const server = EXPORT
  ? spawn('node', ['scripts/serve-out.mjs'], { cwd: root, stdio: 'pipe', env: { ...process.env, PORT: String(PORT) } })
  : spawn('npx', ['next', 'dev', '-p', String(PORT)], { cwd: root, stdio: 'pipe', env: { ...process.env } });
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;
const ok = (m) => console.log('✓ ' + m);
const fail = (m) => { console.error('✗ ' + m); failed = true; };

try {
  // wait for dev server
  let up = false;
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    if (/Ready in|started server|Local:|Serving out\//i.test(serverLog)) { up = true; break; }
  }
  if (!up) throw new Error('server did not start:\n' + serverLog.slice(-800));
  ok(EXPORT ? 'static export server up (with vercel.json headers)' : 'dev server up');

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  // anything the Content-Security-Policy blocks (export run only: the dev
  // server sends no CSP)
  const csp = [];
  page.on('console', (m) => { if (/Content Security Policy|Content-Security-Policy/i.test(m.text())) csp.push(m.text().slice(0, 300)); });
  // nothing may be requested from another origin — "files never leave the browser"
  const external = [];
  // … and what is requested from this origin is static files only: nothing
  // is sent (no request body, no query string), and no address carries
  // anything of the file being checked. (The dev server has its own
  // development requests, so this is judged on the export run.)
  const uploads = [];
  page.on('request', (r) => {
    const u = r.url();
    if (/^(data|blob):/.test(u)) return;
    if (!u.startsWith(`http://localhost:${PORT}/`)) { external.push(u.slice(0, 200)); return; }
    if (!EXPORT) return;
    const { search, pathname } = new URL(u);
    if (r.method() !== 'GET' || r.postData() || search || /\.(pdf|ai|png|jpe?g)$/i.test(pathname) && !/^\/(logo|og-|favicon|apple-touch|web-app)/.test(pathname)) {
      uploads.push(`${r.method()} ${u.slice(0, 160)}`);
    }
  });

  // Record every Worker the page starts, so a worker that silently fails to
  // load (the app then falls back to the main thread and still "works") is
  // caught here.
  await page.addInitScript(() => {
    const Native = window.Worker;
    window.__workers = [];
    window.Worker = class extends Native {
      constructor(url, opts) {
        super(url, opts);
        const rec = { url: String(url), messages: 0, errors: 0, posts: [] };
        window.__workers.push(rec);
        this.__rec = rec;
        this.addEventListener('message', () => { rec.messages++; });
        this.addEventListener('error', () => { rec.errors++; });
      }
      postMessage(msg, ...rest) {
        // what the page asked this worker to do (the analysis worker's requests carry a `type`)
        if (msg && typeof msg.type === 'string') this.__rec.posts.push(msg.type);
        return super.postMessage(msg, ...rest);
      }
    };
  });

  const upload = async (fixture) => {
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' }); // hydrated before the input is driven
    await page.waitForSelector('input[type=file]', { state: 'attached', timeout: 60000 });
    await page.setInputFiles('input[type=file]', join(root, 'test/fixtures', fixture));
    // confirm step: settings review, then explicit start
    await page.waitForSelector('.confirmCheck', { timeout: 30000 });
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await page.waitForSelector('.summaryBanner', { timeout: 90000 });
  };

  const bodyHas = async (text) => (await page.locator('body').innerText()).includes(text);
  const expect = async (label, text) =>
    (await bodyHas(text)) ? ok(`${label}: found “${text}”`) : fail(`${label}: “${text}” not found`);

  // ---- bad.pdf ----
  await upload('bad.pdf');
  await expect('bad.pdf', 'RGB color present');
  await expect('bad.pdf', '4-color solid');
  await expect('bad.pdf', 'No bleed');
  await expect('bad.pdf', 'white overprint');
  await expect('bad.pdf', 'Hairline');
  await expect('bad.pdf', 'Total ink');

  // The page must end where its content ends, also when the results panel
  // scrolls on its own (short window): nothing inside the panel may stretch
  // the page.
  {
    await page.setViewportSize({ width: 1440, height: 620 });
    await sleep(600);
    const m = await page.evaluate(() => {
      const panel = document.querySelector('.resultsScroll');
      return {
        panelScrolls: panel.scrollHeight > panel.clientHeight + 1,
        page: document.documentElement.scrollHeight,
        // bottom edge of the result view, including its own bottom margin
        content: Math.max(innerHeight, (() => {
          const wrap = document.querySelector('.resultWrap');
          return Math.ceil(wrap.getBoundingClientRect().bottom + scrollY + parseFloat(getComputedStyle(wrap).marginBottom));
        })()),
      };
    });
    m.panelScrolls ? ok('results panel scrolls on its own in a short window') : fail('results panel does not scroll (check is not exercised)');
    m.page <= m.content + 2
      ? ok(`page ends with its content (${m.page}px)`)
      : fail(`page scrolls ${m.page - m.content}px past its content`);
    await page.setViewportSize({ width: 1440, height: 950 });
    await sleep(400);
  }
  (await page.locator('.summaryBanner.fail').count()) > 0
    ? ok('bad.pdf: error banner shown') : fail('bad.pdf: no fail banner');
  {
    const workers = await page.evaluate(() => window.__workers);
    const own = workers.filter((w) => !/pdf\.worker/.test(w.url));
    own.length > 0 && own.every((w) => w.errors === 0) && own.some((w) => w.messages > 0)
      ? ok('bad.pdf: the structure scan ran in the analysis worker (no main-thread fallback)')
      : fail('analysis worker did not answer: ' + JSON.stringify(workers).slice(0, 600));
    const pdfjsWorkers = workers.filter((w) => /pdf\.worker/.test(w.url));
    pdfjsWorkers.length > 0 && pdfjsWorkers.every((w) => w.errors === 0 && w.messages > 0)
      ? ok('bad.pdf: pdf.js rendered in its worker')
      : fail('pdf.js worker did not answer: ' + JSON.stringify(workers).slice(0, 600));
    // the pre-check's scan is reused by the full check: the file is scanned once
    const posts = own.flatMap((w) => w.posts);
    posts.includes('precheck') && posts.includes('cached') && !posts.includes('scan')
      ? ok('bad.pdf: the full check reused the pre-check scan (file scanned once)')
      : fail('scan was not reused: ' + JSON.stringify(posts));

    // re-check of the same PDF with the same ink limit: findings are re-derived
    // on the spot — no new parse, no new render
    const before = JSON.stringify(workers.map((w) => [w.url, w.posts.length]));
    await page.getByRole('button', { name: 'Change settings' }).click();
    await page.waitForSelector('.confirmCheck', { timeout: 30000 });
    await page.getByRole('button', { name: 'Check', exact: true }).click();
    await page.waitForSelector('.summaryBanner', { timeout: 30000 });
    const after = JSON.stringify((await page.evaluate(() => window.__workers)).map((w) => [w.url, w.posts.length]));
    before === after && (await bodyHas('RGB color present'))
      ? ok('bad.pdf: re-check with unchanged ink limit re-used the analysis')
      : fail(`re-check ran a new analysis: ${before} -> ${after}`);
  }
  // 3D canvas visible
  await sleep(1500);
  (await page.locator('.previewStage canvas').count()) > 0
    ? ok('bad.pdf: 3D preview canvas present') : fail('bad.pdf: no 3D canvas');
  await page.screenshot({ path: 'test/out-bad-3d.png' });
  // 2D tab with guides
  await page.getByRole('tab', { name: '2D proof' }).click();
  await sleep(800);
  await page.screenshot({ path: 'test/out-bad-2d.png' });
  // locate a finding's spots on the preview
  const locate = page.locator('.locateBtn').first();
  (await locate.count()) > 0 ? ok('locate button present') : fail('locateBtn not found');
  if ((await locate.count()) > 0) {
    await locate.click();
    await sleep(600);
    (await page.locator('.markerClear').count()) > 0
      ? ok('marker-active badge present') : fail('markerClear not found');
    await page.screenshot({ path: 'test/out-bad-locate.png' });
  }

  // ---- good.pdf ----
  await upload('good.pdf');
  (await page.locator('.summaryBanner.fail').count()) === 0
    ? ok('good.pdf: no errors') : fail('good.pdf: errors present\n' + (await page.locator('body').innerText()).slice(0, 1200));
  await expect('good.pdf', 'Bleed present');
  await expect('good.pdf', 'Built in CMYK');
  await page.screenshot({ path: 'test/out-good.png' });

  // ---- multi.pdf: page 1 is clean, the problems are on pages 2 and 3 ----
  await upload('multi.pdf');
  (await page.locator('.summaryBanner.fail').count()) > 0
    ? ok('multi.pdf: error banner shown (problems beyond page 1)') : fail('multi.pdf: no fail banner');
  await expect('multi.pdf', 'No bleed');
  await expect('multi.pdf', 'white overprint');
  await expect('multi.pdf', 'Pages: 2');
  await expect('multi.pdf', 'Page 1 / 3');
  // page 3 carries /Rotate 90: its preview must be landscape
  await page.getByRole('tab', { name: '2D proof' }).click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await sleep(1200);
  const dims = await page.locator('.zoomLayer canvas').first().evaluate((c) => [c.width, c.height]);
  dims[0] > dims[1] ? ok(`multi.pdf: rotated page shown landscape (${dims.join('×')})`) : fail(`multi.pdf: rotated page not landscape (${dims.join('×')})`);
  await page.screenshot({ path: 'test/out-multi-p3.png' });

  // ---- objstm.pdf: catalog / page / ExtGState / font inside an object stream ----
  await upload('objstm.pdf');
  await expect('objstm.pdf', 'white overprint');
  await expect('objstm.pdf', 'Bleed present');
  await expect('objstm.pdf', 'Helvetica');

  // ---- marks.pdf: clean artwork exported with crop marks and colour bars ----
  await upload('marks.pdf');
  (await page.locator('.summaryBanner.fail').count()) === 0
    ? ok('marks.pdf: crop marks and colour bars cause no errors') : fail('marks.pdf: errors reported for printer\'s marks');
  await expect('marks.pdf', 'Printer\'s marks not judged');
  await expect('marks.pdf', 'About 3mm of bleed is present');
  (await bodyHas('4-color solid')) || (await bodyHas('Spot colors used')) || (await bodyHas('Hairlines'))
    ? fail('marks.pdf: marks were judged as artwork') : ok('marks.pdf: no 4-color / spot / hairline finding from the marks');
  await page.getByRole('tab', { name: '2D proof' }).click();
  await sleep(800);
  await page.screenshot({ path: 'test/out-marks-2d.png' });

  // ---- marks-bad.pdf: the same page with registration colour inside the artwork ----
  await upload('marks-bad.pdf');
  await expect('marks-bad.pdf', '4-color solid');
  await expect('marks-bad.pdf', 'registration color');

  // ---- nine-pages.pdf: the only problem is on page 9, beyond the pages measured up front ----
  await upload('nine-pages.pdf');
  {
    // whatever is shown first, it is never a pass: page 9 is either still
    // unmeasured (no verdict) or already measured (the error)
    const first = await page.locator('.summaryBanner').getAttribute('class');
    /\b(incomplete|fail)\b/.test(first)
      ? ok(`nine-pages.pdf: no pass before every page is measured (${first.replace('summaryBanner ', '')})`)
      : fail(`nine-pages.pdf: first verdict was “${first}”`);
    // the remaining page is measured without being opened
    await page.waitForSelector('.summaryBanner.fail', { timeout: 30000 }).catch(() => {});
    await expect('nine-pages.pdf', '1 low-resolution placed image(s)');
    await expect('nine-pages.pdf', 'Pages: 9');
    await expect('nine-pages.pdf', 'Page 1 / 9');
    (await bodyHas('not measured yet')) ? fail('nine-pages.pdf: still reports unmeasured pages') : ok('nine-pages.pdf: all pages measured, nothing left pending');
  }

  // ---- long.pdf: 104 pages, too long to measure unasked ----
  await upload('long.pdf');
  {
    (await page.locator('.summaryBanner.incomplete').count()) > 0
      ? ok('long.pdf: no verdict while pages are unmeasured') : fail('long.pdf: a verdict was given with 96 pages unmeasured');
    await expect('long.pdf', '96 of 104 pages not measured yet');
    await expect('long.pdf', 'No placed images found on the pages measured');
    (await bodyHas('All checks passed')) || (await bodyHas('Ready to submit')) || (await bodyHas('vector only'))
      ? fail('long.pdf: claims a result for the whole file') : ok('long.pdf: nothing is stated about the unmeasured pages');
    // the report can be made at any time, and says the same
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 60000 }),
      page.getByRole('button', { name: 'PDF report' }).click(),
    ]);
    (await dl.failure()) === null ? ok('long.pdf: report downloads while pages are unmeasured') : fail('long.pdf: report download failed');

    // open the last page and leave it again at once: its measurement must
    // reach the verdict although page 1 is the one on screen when it completes
    await page.getByRole('tab', { name: '2D proof' }).click();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('.summaryBanner.fail', { timeout: 30000 }).catch(() => {});
    await expect('long.pdf', 'Page 1 / 104');
    await expect('long.pdf', 'Pages: 104');
    {
      // (page 104 and, as the other side of its sheet, page 103 were rendered)
      const note = await page.locator('.sbNote').innerText().catch(() => '');
      /^9[45] of 104 pages not measured yet/.test(note)
        ? ok(`long.pdf: the error is shown together with what is still unmeasured (“${note}”)`)
        : fail(`long.pdf: banner note is “${note}”`);
    }

    await page.getByRole('button', { name: 'Measure all pages' }).click();
    await page.waitForFunction(() => !document.querySelector('.sbNote') && !document.querySelector('.sbBusy'), null, { timeout: 120000 }).catch(() => {});
    (await page.locator('.summaryBanner.fail').count()) > 0 && !(await bodyHas('not measured yet')) && (await bodyHas('1 low-resolution placed image(s)'))
      ? ok('long.pdf: “Measure all pages” completes the verdict (1 low-resolution image, nothing counted twice)')
      : fail('long.pdf: verdict not complete after measuring all pages');
    // previews are a cache: a page dropped from it is drawn again when opened
    const cached = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null);
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.body.innerText.includes('Page 2 / 104') && !!document.querySelector('.zoomLayer canvas')?.width, null, { timeout: 30000 }).catch(() => {});
    const dims = await page.locator('.zoomLayer canvas').first().evaluate((c) => [c.width, c.height]);
    dims[0] > 100 && dims[1] > dims[0]
      ? ok(`long.pdf: a page is shown after the whole document was measured (${dims.join('×')}${cached ? `, JS heap ${cached}MB` : ''})`)
      : fail(`long.pdf: page 2 not drawn (${dims.join('×')})`);
  }

  // ---- user-unit.pdf: one user-space unit is 2pt on page 1 ----
  await upload('user-unit.pdf');
  await expect('user-unit.pdf', '239.9×239.9mm');               // TrimBox 340 units × 2pt
  await expect('user-unit.pdf', 'lowest 36dpi, placed at 51×51mm');
  await expect('user-unit.pdf', 'Detected 2 rule(s) thinner than 0.25pt');
  await expect('user-unit.pdf', 'Mixed page sizes');
  {
    // the preview is rendered at the same scale the geometry is in: the page
    // fills the canvas (a unit applied twice or not at all would not)
    await page.getByRole('tab', { name: '2D proof' }).click();
    await sleep(800);
    const dims = await page.locator('.zoomLayer canvas').first().evaluate((c) => [c.width, c.height]);
    Math.abs(dims[0] - 2200) <= 2 && Math.abs(dims[1] - 2200) <= 2
      ? ok(`user-unit.pdf: page rendered once at the physical size (${dims.join('×')})`)
      : fail(`user-unit.pdf: preview is ${dims.join('×')}, expected 2200×2200`);
    await page.screenshot({ path: 'test/out-user-unit.png' });
  }

  // ---- PNG transparency without an alpha channel ----
  await upload('trns-palette.png');
  await expect('trns-palette.png', 'Transparency (alpha) present');
  await expect('trns-palette.png', 'transparent palette entry');
  await upload('trns-unused.png');
  await expect('trns-unused.png', 'no transparent pixels');
  await upload('trns-opaque.png');
  (await bodyHas('ransparen')) ? fail('trns-opaque.png: transparency reported for an opaque tRNS') : ok('trns-opaque.png: an all-opaque tRNS is not reported');

  // ---- small.png ----
  await upload('small.png');
  await expect('small.png', 'Size (resolution) too low');
  await expect('small.png', 'RGB');
  await page.screenshot({ path: 'test/out-png.png' });

  // ---- same file twice in a row still triggers the picker's change event ----
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' }); // hydrated before the input is driven
  await page.waitForSelector('input[type=file]', { state: 'attached', timeout: 60000 });
  await page.setInputFiles('input[type=file]', join(root, 'test/fixtures', 'good.pdf'));
  await page.waitForSelector('.confirmCheck', { timeout: 30000 });
  (await page.locator('input[type=file]').first().evaluate((el) => el.value)) === ''
    ? ok('file input is cleared after a selection (re-selecting the same file works)')
    : fail('file input keeps its value after a selection');

  // ---- Japanese: a browser set to Japanese gets the Japanese UI ----
  {
    const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1440, height: 950 }, acceptDownloads: true });
    const jp = await ctx.newPage();
    const jpErrs = [];
    jp.on('pageerror', (e) => jpErrs.push(e.message));
    // a hydration mismatch is reported on the console, not thrown
    jp.on('console', (m) => {
      if (m.type() === 'error' && /hydrat|did not match|Content Security Policy/i.test(m.text())) jpErrs.push(m.text().slice(0, 300));
    });
    jp.on('request', (r) => {
      const u = r.url();
      if (!u.startsWith(`http://localhost:${PORT}/`) && !/^(data|blob):/.test(u)) external.push(u.slice(0, 200));
    });
    const fontRequests = [];
    jp.on('response', (r) => { if (/\/fonts\/ZenKaku/.test(r.url())) fontRequests.push(r.status()); });
    await jp.addInitScript(() => {
      const Native = window.Worker;
      window.__posts = 0;
      window.Worker = class extends Native {
        postMessage(msg, ...rest) { window.__posts++; return super.postMessage(msg, ...rest); }
      };
    });
    const text = async () => jp.locator('body').innerText();
    const state = () => jp.evaluate(() => ({
      lang: document.documentElement.lang,
      pending: document.documentElement.classList.contains('i18n-pending'),
      stored: localStorage.getItem('preflight-pro:locale'),
    }));

    const path = () => new URL(jp.url()).pathname;
    const toEnglish = jp.locator('header').getByRole('link', { name: 'Switch to English', exact: true });
    const toJapanese = jp.locator('header').getByRole('link', { name: '日本語に切り替える', exact: true });

    // the home page sends a Japanese browser to the Japanese version
    await jp.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
    await jp.waitForURL(`http://localhost:${PORT}/ja`, { timeout: 30000 });
    await jp.waitForLoadState('networkidle');
    const st0 = await state();
    st0.lang === 'ja' && !st0.pending && (await toEnglish.innerText()) === 'English'
      && (await toEnglish.getAttribute('href')) === '/' && /塗り足し/.test(await text())
      && /入稿データチェック/.test(await jp.title())
      ? ok('ja: Japanese browser is sent from / to /ja, which is in Japanese')
      : fail('ja: landing page is not in Japanese ' + JSON.stringify({ ...st0, path: path() }));
    await jp.screenshot({ path: 'test/out-ja-landing.png' });

    // unmeasured pages are reported in Japanese too
    await jp.setInputFiles('input[type=file]', join(root, 'test/fixtures', 'long.pdf'));
    await jp.waitForSelector('.confirmCheck', { timeout: 30000 });
    await jp.getByRole('button', { name: 'チェック', exact: true }).click();
    await jp.waitForSelector('.summaryBanner', { timeout: 90000 });
    {
      const body = await text();
      (await jp.locator('.summaryBanner.incomplete').count()) > 0 && body.includes('104 ページ中 96 ページが未測定です')
        && body.includes('まだ合否を判定できません') && body.includes('すべてのページを測定') && !/not measured|Measure all/.test(body)
        ? ok('ja long.pdf: unmeasured pages are counted at the top, no verdict')
        : fail('ja long.pdf: banner is “' + (await jp.locator('.summaryBanner').innerText()).replace(/\n/g, ' / ') + '”');
    }
    await jp.locator('header').getByRole('button', { name: 'トップに戻る' }).click();

    await jp.setInputFiles('input[type=file]', join(root, 'test/fixtures', 'bad.pdf'));
    await jp.waitForSelector('.confirmCheck', { timeout: 30000 });
    await jp.getByRole('button', { name: 'チェック', exact: true }).click();
    await jp.waitForSelector('.summaryBanner', { timeout: 90000 });
    let body = await text();
    for (const t of ['RGB カラーあり', '塗り足しなし', '4色ベタ', '白ノセの疑い', '極細線', '塗り足しと仕上がりサイズ']) {
      body.includes(t) ? ok(`ja bad.pdf: found “${t}”`) : fail(`ja bad.pdf: “${t}” not found`);
    }
    /RGB color present|No bleed|Change settings/.test(body)
      ? fail('ja bad.pdf: English text is still shown') : ok('ja bad.pdf: no English findings or buttons left');
    await jp.screenshot({ path: 'test/out-ja-result.png' });

    // the report is typeset in Japanese with the bundled Japanese font
    const [dl] = await Promise.all([
      jp.waitForEvent('download', { timeout: 60000 }),
      jp.getByRole('button', { name: 'PDFレポート' }).click(),
    ]);
    const reportPath = join(root, 'test/out-ja-report.pdf');
    await dl.saveAs(reportPath);
    const pdf = readFileSync(reportPath);
    pdf.subarray(0, 5).toString('latin1') === '%PDF-' && pdf.length > 20000 && fontRequests.length > 0 && fontRequests.every((c) => c === 200)
      ? ok(`ja: PDF report written with the Japanese font (${Math.round(pdf.length / 1024)}KB)`)
      : fail(`ja: report problem (bytes=${pdf.length}, font responses=${JSON.stringify(fontRequests)})`);

    // switching language re-words the findings without analysing again
    const posts = await jp.evaluate(() => window.__posts);
    await toEnglish.click();
    await jp.waitForFunction(() => document.body.innerText.includes('RGB color present'), null, { timeout: 15000 });
    body = await text();
    const st = await state();
    st.lang === 'en' && st.stored === 'en' && !/塗り足しなし|設定を変更/.test(body)
      && (await jp.evaluate(() => window.__posts)) === posts
      && (await toJapanese.innerText()) === '日本語'
      ? ok('ja → en: findings re-worded in place, no re-analysis, choice stored')
      : fail('ja → en switch: ' + JSON.stringify(st));
    path() === '/' && /PDF Preflight/.test(await jp.title())
      ? ok('ja → en: the address and the tab title follow to the English version')
      : fail(`ja → en: address ${path()}, title ${await jp.title()}`);

    // the stored choice wins over the browser language, with nothing hidden
    await jp.reload({ waitUntil: 'networkidle' });
    const st2 = await state();
    st2.lang === 'en' && !st2.pending && path() === '/' && /Drop|Check/.test(await text())
      ? ok('reload: the stored choice (English) wins over the browser language')
      : fail('reload: ' + JSON.stringify({ ...st2, path: path() }));

    // the language link in the footer switches the app in place as well
    await jp.evaluate(() => { window.__sameDocument = true; });
    await jp.locator('footer').getByRole('link', { name: '日本語', exact: true }).click();
    await jp.waitForFunction(() => document.documentElement.lang === 'ja', null, { timeout: 15000 });
    path() === '/ja' && (await jp.evaluate(() => window.__sameDocument === true)) && (await state()).stored === 'ja'
      ? ok('footer language link: switched in place, address is /ja')
      : fail(`footer language link: address ${path()}`);

    // every other page is the version that was asked for: a Japanese browser
    // with Japanese stored still reads the English guide at its own address
    await jp.goto(`http://localhost:${PORT}/guide/bleed`, { waitUntil: 'networkidle' });
    let h1 = await jp.locator('h1').innerText();
    path() === '/guide/bleed' && (await state()).lang === 'en' && /bleed/i.test(h1)
      ? ok('guide: the English article stays at its address for a Japanese visitor')
      : fail(`guide: ${path()} “${h1}”`);
    // … and offers the Japanese one as a link
    await toJapanese.click();
    await jp.waitForURL(`http://localhost:${PORT}/ja/guide/bleed`, { timeout: 30000 });
    h1 = await jp.locator('h1').innerText();
    (await state()).lang === 'ja' && /塗り足し/.test(h1) && (await jp.locator('.article svg').count()) > 0
      && (await jp.locator('.article a[href="/ja"]').count()) > 0
      ? ok('guide: language link leads to the Japanese article, with its figure and a link to the tool')
      : fail(`guide ja: “${h1}”`);
    await jp.goto(`http://localhost:${PORT}/ja/guide`, { waitUntil: 'networkidle' });
    (await jp.locator('main a[href^="/ja/guide/"]').count()) >= 11
      ? ok('guide index: lists the articles') : fail('guide index: articles missing');

    // licences: one page per language
    await jp.goto(`http://localhost:${PORT}/ja/licenses`, { waitUntil: 'networkidle' });
    (await state()).lang === 'ja' && /ライセンス/.test(await text()) && /PDF の解析とレンダリング/.test(await text())
      ? ok('ja: /ja/licenses is in Japanese') : fail('ja: /ja/licenses is not in Japanese');
    await jp.goto(`http://localhost:${PORT}/licenses`, { waitUntil: 'networkidle' });
    path() === '/licenses' && (await state()).lang === 'en' && /PDF parsing and rendering|Licenses/.test(await text())
      ? ok('en: /licenses stays in English') : fail(`en: /licenses → ${path()}`);

    jpErrs.length === 0 ? ok('ja: no page errors or hydration mismatches') : fail('ja page errors: ' + jpErrs.join(' | '));
    await ctx.close();
  }

  errs.length === 0 ? ok('no page errors') : fail('page errors: ' + errs.join(' | '));
  external.length === 0 ? ok('no requests to other origins') : fail('external requests: ' + [...new Set(external)].join(' | '));
  if (EXPORT) {
    uploads.length === 0
      ? ok('requests to this origin are plain GETs of static files (no body, no query, no file data)')
      : fail('unexpected same-origin requests: ' + [...new Set(uploads)].slice(0, 6).join(' | '));
  }
  if (EXPORT) {
    const header = (await page.request.get(`http://localhost:${PORT}/`)).headers()['content-security-policy'];
    header ? ok('Content-Security-Policy header is served') : fail('no Content-Security-Policy header');
    // every header vercel.json sets is on the pages, the scripts and the pdf.js worker alike
    const want = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).headers.flatMap((h) => h.headers);
    const missing = [];
    for (const path of ['/', '/ja', '/guide/bleed', '/pdfjs/pdf.worker.min.mjs', '/sitemap.xml']) {
      const got = (await page.request.get(`http://localhost:${PORT}${path}`)).headers();
      for (const h of want) if (got[h.key.toLowerCase()] !== h.value) missing.push(`${path}: ${h.key}`);
    }
    missing.length === 0 ? ok(`all ${want.length} security headers are served on pages and assets`) : fail('headers not served: ' + missing.join(' | '));
    csp.length === 0 ? ok('no Content-Security-Policy violations') : fail('CSP violations: ' + [...new Set(csp)].join(' | '));
  }
  await browser.close();
} catch (e) {
  fail('exception: ' + (e.stack || e));
} finally {
  server.kill('SIGTERM');
}

console.log(failed ? '\nSMOKE TEST FAILED' : '\nSMOKE TEST PASSED');
process.exit(failed ? 1 : 0);
