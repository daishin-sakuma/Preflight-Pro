// Static checks of the exported site (out/): what a crawler reads without
// running any script. Run after `npm run build`.
//
//   node test/seo.mjs
//
// For every page: one <h1>, a title and a description of sensible length, a
// canonical that is the page's own address, the manifest of its language, hreflang that names both language
// versions and x-default and is returned by the other version, <html lang>
// that matches the language of the text, share-image tags, and structured data
// that parses. Across pages: the sitemap lists exactly the pages that exist,
// and every internal link leads to a page that exists.

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(fileURLToPath(new URL('..', import.meta.url)), 'out');
const ORIGIN = 'https://preflight-pro.vercel.app';

let failed = 0;
const fail = (m) => { failed++; console.log(`  FAIL  ${m}`); };
const ok = (m) => console.log(`  ok    ${m}`);

if (!existsSync(OUT)) { console.error('out/ not found — run `npm run build` first'); process.exit(1); }

// ---- collect the pages ----------------------------------------------------
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== '_next') walk(p); }
    else if (name.endsWith('.html')) files.push(p);
  }
})(OUT);

// out/ja/guide/bleed.html -> /ja/guide/bleed ; out/index.html -> /
const urlPath = (file) => {
  const rel = '/' + relative(OUT, file).replace(/\\/g, '/').replace(/\.html$/, '');
  return rel === '/index' ? '/' : rel.replace(/\/index$/, '');
};

const attr = (tag, name) => (new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag) || [])[1];
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const tags = (html, name) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) || [];
const visibleText = (html) => html
  .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ');
const japaneseShare = (text) => {
  const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, '');
  const ja = (letters.match(/[\u3040-\u30ff\u4e00-\u9fff]/g) || []).length;
  return letters.length ? ja / letters.length : 0;
};

const pages = new Map();
for (const file of files) {
  const html = readFileSync(file, 'utf8');
  const path = urlPath(file);
  const metas = tags(html, 'meta');
  const links = tags(html, 'link');
  const meta = (key, by = 'name') => {
    const t = metas.find((m) => attr(m, by) === key);
    return t ? decode(attr(t, 'content') ?? '') : undefined;
  };
  pages.set(path, {
    path, html,
    lang: attr(tags(html, 'html')[0] ?? '', 'lang'),
    title: decode((/<title>([^<]*)<\/title>/i.exec(html) || [])[1] ?? ''),
    description: meta('description'),
    robots: meta('robots'),
    canonical: attr(links.find((l) => attr(l, 'rel') === 'canonical') ?? '', 'href'),
    alternates: Object.fromEntries(links.filter((l) => attr(l, 'rel') === 'alternate' && attr(l, 'hrefLang') !== undefined)
      .map((l) => [attr(l, 'hrefLang'), attr(l, 'href')])),
    manifest: attr(links.find((l) => attr(l, 'rel') === 'manifest') ?? '', 'href'),
    ogImage: meta('og:image', 'property'),
    ogUrl: meta('og:url', 'property'),
    ogLocale: meta('og:locale', 'property'),
    twitterCard: meta('twitter:card'),
    h1: (html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi) || []).map((h) => decode(h.replace(/<[^>]+>/g, '')).trim()),
    jsonLd: (html.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/gi) || [])
      .map((b) => b.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '')),
    hrefs: tags(html, 'a').map((a) => attr(a, 'href')).filter(Boolean).map(decode),
  });
}

const indexable = [...pages.values()].filter((p) => !/noindex/.test(p.robots ?? ''));
console.log(`\n${pages.size} pages in out/, ${indexable.length} indexable\n`);

// ---- per page --------------------------------------------------------------
const titles = new Map();
const descriptions = new Map();
for (const p of indexable) {
  const problems = [];
  const self = ORIGIN + (p.path === '/' ? '' : p.path);
  const ja = p.path === '/ja' || p.path.startsWith('/ja/');

  if (p.lang !== (ja ? 'ja' : 'en')) problems.push(`<html lang="${p.lang}">`);
  if (p.h1.length !== 1) problems.push(`${p.h1.length} <h1> elements`);
  if (!p.title) problems.push('no title');
  // Japanese characters are about twice as wide as Latin ones in a result line
  const width = (s) => [...s].reduce((n, c) => n + (/[\u3000-\u9fff\uff00-\uffef]/.test(c) ? 2 : 1), 0);
  if (width(p.title) > 80) problems.push(`title too long (${width(p.title)}): ${p.title}`);
  if (!p.description) problems.push('no description');
  else if (width(p.description) < 70 || width(p.description) > 260) problems.push(`description length ${width(p.description)}`);
  if (p.canonical !== self) problems.push(`canonical ${p.canonical} ≠ ${self}`);
  if (p.ogUrl !== self) problems.push(`og:url ${p.ogUrl}`);
  if (p.ogLocale !== (ja ? 'ja_JP' : 'en_US')) problems.push(`og:locale ${p.ogLocale}`);
  if (!p.ogImage || !p.ogImage.endsWith(ja ? '/og-ja.png' : '/og-en.png')) problems.push(`og:image ${p.ogImage}`);
  if (p.twitterCard !== 'summary_large_image') problems.push(`twitter:card ${p.twitterCard}`);
  if (p.manifest !== (ja ? '/ja/manifest.webmanifest' : '/manifest.webmanifest')) problems.push(`manifest ${p.manifest}`);

  // hreflang: en, ja and x-default; this page is one of them; the other version says the same
  const alt = p.alternates;
  for (const k of ['en', 'ja', 'x-default']) if (!alt[k]) problems.push(`hreflang ${k} missing`);
  if (alt[ja ? 'ja' : 'en'] !== self) problems.push(`hreflang ${ja ? 'ja' : 'en'} is not this page`);
  if (alt['x-default'] !== alt.en) problems.push('x-default is not the English version');
  const otherUrl = alt[ja ? 'en' : 'ja'];
  const other = otherUrl && pages.get(otherUrl.slice(ORIGIN.length) || '/');
  if (!other) problems.push(`other language version ${otherUrl} does not exist`);
  else if (JSON.stringify(other.alternates) !== JSON.stringify(alt)) problems.push('hreflang is not returned by the other version');

  // the text is in the language the page says it is (licence texts are English in both)
  if (!p.path.endsWith('/licenses')) {
    const share = japaneseShare(visibleText(p.html));
    if (ja && share < 0.45) problems.push(`Japanese page with ${(share * 100).toFixed(0)}% Japanese text`);
    if (!ja && share > 0.02) problems.push(`English page with ${(share * 100).toFixed(0)}% Japanese text`);
  }

  // structured data parses and names this page
  const graph = [];
  for (const block of p.jsonLd) {
    try { graph.push(...(JSON.parse(block)['@graph'] ?? [])); } catch { problems.push('JSON-LD does not parse'); }
  }
  const types = graph.map((n) => n['@type']);
  const isGuide = /\/guide\/[^/]+$/.test(p.path);
  const isHome = p.path === '/' || p.path === '/ja';
  if (isHome && !['WebSite', 'WebApplication', 'FAQPage'].every((t) => types.includes(t))) problems.push(`home JSON-LD: ${types}`);
  if (isGuide && !['Article', 'BreadcrumbList'].every((t) => types.includes(t))) problems.push(`guide JSON-LD: ${types}`);
  for (const n of graph) {
    if (n['@type'] === 'FAQPage') {
      // every marked-up question is on the page
      const text = decode(visibleText(p.html)).replace(/\s+/g, ' ');
      for (const q of n.mainEntity) if (!text.includes(q.name)) problems.push(`FAQ question not on the page: ${q.name}`);
    }
    if (n['@type'] === 'Article' && (n.mainEntityOfPage !== self || n.headline !== p.h1[0])) problems.push('Article does not match the page');
    if (n['@type'] === 'WebApplication' && (n.url !== self || n.offers?.price !== '0')) problems.push('WebApplication does not match the page');
    if ('aggregateRating' in n || 'review' in n) problems.push('structured data carries a rating');
  }

  titles.set(p.title, [...(titles.get(p.title) ?? []), p.path]);
  descriptions.set(p.description, [...(descriptions.get(p.description) ?? []), p.path]);
  problems.length ? fail(`${p.path}: ${problems.join('; ')}`) : ok(p.path);
}

for (const [t, where] of titles) if (where.length > 1) fail(`same title on ${where.join(', ')}: ${t}`);
for (const [d, where] of descriptions) if (where.length > 1) fail(`same description on ${where.join(', ')}`);

// ---- the language redirect is on the English home page only --------------
{
  const withRedirect = [...pages.values()].filter((p) => /location\.replace\('\/ja'/.test(p.html)).map((p) => p.path);
  const japanese = withRedirect.filter((p) => p === '/ja' || p.startsWith('/ja/'));
  japanese.length ? fail(`Japanese pages carry the language redirect: ${japanese.join(', ')}`)
    : withRedirect.includes('/') ? ok('the language redirect is on English pages only and checks for the home page')
    : fail('the English home page has no language redirect');
  /p==='\/'\|\|p==='\/index\.html'/.test(pages.get('/').html) ? ok('the redirect only acts on /') : fail('the redirect is not limited to /');
}

// ---- web app manifests ---------------------------------------------------
for (const [file, lang, start, name] of [
  ['manifest.webmanifest', 'en', '/', /print data/],
  ['ja/manifest.webmanifest', 'ja', '/ja', /入稿データ/],
]) {
  try {
    const m = JSON.parse(readFileSync(join(OUT, file), 'utf8'));
    m.lang === lang && m.start_url === start && m.scope === '/' && name.test(m.name) && m.icons?.every((i) => existsSync(join(OUT, i.src)))
      ? ok(`/${file}: ${lang}, opens ${start}`) : fail(`/${file}: ${JSON.stringify({ lang: m.lang, start: m.start_url, name: m.name })}`);
  } catch (e) { fail(`/${file}: ${e.message}`); }
}

// ---- card images ---------------------------------------------------------
// A link shared on a social network keeps the image address it was given on
// that day, and the network fetches it again whenever its own copy has
// expired. Every address a card image ever had must therefore keep answering:
// the two below were the image addresses before each language got its own.
{
  const isPng = (f) => existsSync(join(OUT, f)) && readFileSync(join(OUT, f)).subarray(1, 4).toString('latin1') === 'PNG';
  const current = ['og-en.png', 'og-ja.png'], former = ['opengraph-image.png', 'twitter-image.png'];
  const gone = [...current, ...former].filter((f) => !isPng(f));
  gone.length === 0
    ? ok(`card images are served at their current and former addresses (${current.length + former.length})`)
    : fail('card image missing: ' + gone.join(', '));
}

// ---- sitemap ---------------------------------------------------------------
{
  const xml = readFileSync(join(OUT, 'sitemap.xml'), 'utf8');
  const locs = (xml.match(/<loc>[^<]+<\/loc>/g) || []).map((l) => l.slice(5, -6));
  const expected = indexable.map((p) => ORIGIN + (p.path === '/' ? '' : p.path)).sort();
  const missing = expected.filter((u) => !locs.includes(u));
  const extra = locs.filter((u) => !expected.includes(u));
  missing.length || extra.length
    ? fail(`sitemap: missing ${JSON.stringify(missing)}, unknown ${JSON.stringify(extra)}`)
    : ok(`sitemap lists all ${locs.length} indexable pages and nothing else`);
  const alts = (xml.match(/hreflang="/g) || []).length;
  alts === locs.length * 3 ? ok('sitemap: en, ja and x-default for every page') : fail(`sitemap: ${alts} hreflang entries for ${locs.length} pages`);
  const robots = readFileSync(join(OUT, 'robots.txt'), 'utf8');
  /Sitemap: https:\/\/preflight-pro\.vercel\.app\/sitemap\.xml/.test(robots) && !/Disallow: \/\s*$/m.test(robots)
    ? ok('robots.txt allows crawling and names the sitemap') : fail('robots.txt');
}

// ---- internal links ----------------------------------------------------------
{
  const broken = [];
  const inbound = new Map([...pages.keys()].map((k) => [k, 0]));
  for (const p of pages.values()) {
    for (const href of p.hrefs) {
      if (!href.startsWith('/') || href.startsWith('//')) continue;
      const target = href.split('#')[0].split('?')[0].replace(/\/$/, '') || '/';
      if (pages.has(target)) { if (target !== p.path) inbound.set(target, inbound.get(target) + 1); continue; }
      if (!existsSync(join(OUT, target))) broken.push(`${p.path} → ${href}`);
    }
  }
  broken.length ? fail(`broken internal links: ${broken.join(', ')}`) : ok('every internal link leads to a page that exists');
  const orphans = indexable.filter((p) => p.path !== '/' && inbound.get(p.path) === 0).map((p) => p.path);
  orphans.length ? fail(`pages no other page links to: ${orphans.join(', ')}`) : ok('every page is linked from another page');
  // a guide links to the tool, and the tool to every guide of its language
  for (const home of ['/', '/ja']) {
    const prefix = home === '/' ? '/guide/' : '/ja/guide/';
    const guides = indexable.filter((p) => p.path.startsWith(prefix)).map((p) => p.path);
    const linked = new Set(pages.get(home).hrefs);
    const miss = guides.filter((gp) => !linked.has(gp));
    miss.length ? fail(`${home} does not link to ${miss.join(', ')}`) : ok(`${home} links to all ${guides.length} guides`);
  }
}

console.log(failed ? `\nSEO CHECK FAILED (${failed})` : '\nSEO CHECK PASSED');
process.exit(failed ? 1 : 0);
