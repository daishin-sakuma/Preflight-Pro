// Builds the third-party notices from what actually ships to the browser:
//   lib/licenses.json                (rendered by /licenses)
//   public/THIRD-PARTY-LICENSES.txt  (full license texts)
// Versions, license ids and texts are read from node_modules, so re-running
// this after an upgrade keeps the notices correct (runs as `prebuild`).
// `licenses/` holds the texts that the npm packages themselves don't include.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n').trim();

const FONTS = [
  { name: 'Figtree', use: 'App interface, PDF report and the letter in the app icon', license: 'OFL-1.1', url: 'https://github.com/erikdkennedy/figtree', file: 'public/fonts/OFL-Figtree.txt' },
  { name: 'Zen Kaku Gothic New', use: 'Japanese text in the PDF report', license: 'OFL-1.1', url: 'https://github.com/googlefonts/zen-kakugothic', file: 'public/fonts/OFL.txt' },
];

const ICONS = [
  { name: 'Lucide', use: 'Interface icons (some modified), including icons derived from Feather', license: 'ISC AND MIT', url: 'https://lucide.dev', file: 'licenses/lucide.txt' },
];

// [package, what it does here, license file when the package has none]
const PACKAGES = [
  ['next', 'App framework'],
  ['react', 'User interface'],
  ['react-dom', 'User interface'],
  ['scheduler', 'Part of React'],
  ['three', '3D preview'],
  ['@react-three/fiber', '3D preview', 'licenses/react-three-fiber.txt'],
  ['@react-three/drei', '3D preview controls'],
  ['three-stdlib', '3D preview controls'],
  ['pdfjs-dist', 'PDF parsing and rendering'],
  ['pako', 'PDF decompression and compression'],
  ['zustand', 'Used by React Three Fiber'],
  ['suspend-react', 'Used by React Three Fiber'],
  ['its-fine', 'Used by React Three Fiber'],
  ['react-use-measure', 'Used by React Three Fiber'],
  ['use-sync-external-store', 'Used by React Three Fiber'],
  ['buffer', 'Browser polyfill'],
  ['base64-js', 'Used by buffer'],
  ['ieee754', 'Used by buffer'],
  ['@babel/runtime', 'Compiler helpers'],
  ['@swc/helpers', 'Compiler helpers'],
];

const PDFJS = 'node_modules/pdfjs-dist';

// Code that ships inside the packages above under its own license
const EMBEDDED = [
  // React Three Fiber 9 ships its own build of the reconciler instead of
  // depending on the npm package; it is React code under React's license.
  { name: 'react-reconciler', use: 'Part of React, bundled in React Three Fiber', license: 'MIT', url: 'https://www.npmjs.com/package/react-reconciler', file: 'node_modules/react/LICENSE' },
  // served from public/pdfjs/ (scripts/copy-worker.mjs); `file` may list several texts
  { name: 'OpenJPEG', use: 'JPEG 2000 decoding, part of PDF.js', license: 'BSD-2-Clause', url: 'https://github.com/uclouvain/openjpeg', file: [`${PDFJS}/wasm/LICENSE_OPENJPEG`, `${PDFJS}/wasm/LICENSE_PDFJS_OPENJPEG`] },
  { name: 'PDFium JBIG2 decoder', use: 'JBIG2 decoding, part of PDF.js', license: 'BSD-3-Clause AND Apache-2.0', url: 'https://pdfium.googlesource.com/pdfium/', file: [`${PDFJS}/wasm/LICENSE_JBIG2`, `${PDFJS}/wasm/LICENSE_PDFJS_JBIG2`] },
  { name: 'qcms', use: 'ICC colour conversion, part of PDF.js', license: 'MIT', url: 'https://github.com/mozilla/pdf.js.qcms', file: [`${PDFJS}/wasm/LICENSE_QCMS`, `${PDFJS}/wasm/LICENSE_PDFJS_QCMS`] },
  { name: 'Adobe CMap resources', use: 'Character maps for CJK fonts, part of PDF.js', license: 'BSD-3-Clause', url: 'https://github.com/adobe-type-tools/cmap-resources', file: `${PDFJS}/cmaps/LICENSE` },
  { name: 'CGATS001Compat-v2-micro', use: 'CMYK colour profile for the on-screen preview, part of PDF.js', license: 'CC0-1.0', url: 'https://github.com/saucecontrol/Compact-ICC-Profiles', file: `${PDFJS}/iccs/LICENSE` },
  { name: 'web-vitals', use: 'Part of Next.js', license: 'Apache-2.0', url: 'https://github.com/GoogleChrome/web-vitals', file: 'node_modules/next/dist/compiled/web-vitals/LICENSE' },
  { name: 'process', use: 'Browser polyfill, part of Next.js', license: 'MIT', url: 'https://github.com/defunctzombie/node-process', file: 'node_modules/next/dist/compiled/process/LICENSE' },
  { name: 'core-js', use: 'Polyfills for older browsers, part of Next.js', license: 'MIT', url: 'https://github.com/zloirock/core-js', file: 'licenses/core-js.txt' },
];

function fromPackage([name, use, fallback]) {
  const dir = join('node_modules', name);
  const pkg = JSON.parse(read(join(dir, 'package.json')));
  const own = readdirSync(join(root, dir)).find((f) => /^licen[sc]e/i.test(f));
  const file = own ? join(dir, own) : fallback;
  if (!file || !existsSync(join(root, file))) throw new Error(`No license text for ${name}`);
  if (typeof pkg.license !== 'string') throw new Error(`No license id for ${name}`);
  return {
    name, use, version: pkg.version, file,
    license: pkg.license.replace(/^\((.*)\)$/, '$1'),
    url: `https://www.npmjs.com/package/${name}`,
  };
}

const groups = [
  { id: 'fonts', title: 'Fonts', titleJa: 'フォント', items: FONTS },
  { id: 'icons', title: 'Icons', titleJa: 'アイコン', items: ICONS },
  { id: 'software', title: 'Components and libraries', titleJa: 'コンポーネントとライブラリ', items: [...PACKAGES.map(fromPackage), ...EMBEDDED] },
];

// Japanese for every "used for" note (the /licenses page is bilingual). A note
// without a translation stops the build, so the two cannot drift apart.
const USE_JA = {
  'App interface, PDF report and the letter in the app icon': 'アプリの画面、PDFレポート、アプリアイコンの文字',
  'Japanese text in the PDF report': 'PDFレポートの日本語テキスト',
  'Interface icons (some modified), including icons derived from Feather': '画面のアイコン (一部改変)。Feather 由来のアイコンを含みます',
  'App framework': 'アプリのフレームワーク',
  'User interface': 'ユーザーインターフェース',
  'Part of React': 'React の一部',
  'Part of React, bundled in React Three Fiber': 'React の一部 (React Three Fiber に同梱)',
  'Part of Next.js': 'Next.js の一部',
  'Browser polyfill': 'ブラウザ用ポリフィル',
  'Browser polyfill, part of Next.js': 'ブラウザ用ポリフィル (Next.js の一部)',
  'Polyfills for older browsers, part of Next.js': '古いブラウザ向けのポリフィル (Next.js の一部)',
  'Compiler helpers': 'コンパイラのヘルパー',
  '3D preview': '3Dプレビュー',
  '3D preview controls': '3Dプレビューの操作',
  'Used by React Three Fiber': 'React Three Fiber が使用',
  'Used by buffer': 'buffer が使用',
  'PDF parsing and rendering': 'PDF の解析とレンダリング',
  'PDF decompression and compression': 'PDF の展開と圧縮',
  'Character maps for CJK fonts, part of PDF.js': 'CJK フォントの文字マップ (PDF.js の一部)',
  'CMYK colour profile for the on-screen preview, part of PDF.js': '画面プレビュー用の CMYK カラープロファイル (PDF.js の一部)',
  'ICC colour conversion, part of PDF.js': 'ICC カラー変換 (PDF.js の一部)',
  'JBIG2 decoding, part of PDF.js': 'JBIG2 のデコード (PDF.js の一部)',
  'JPEG 2000 decoding, part of PDF.js': 'JPEG 2000 のデコード (PDF.js の一部)',
};
const untranslated = [...new Set(groups.flatMap((g) => g.items.map((i) => i.use)))].filter((u) => !Object.hasOwn(USE_JA, u));
if (untranslated.length) throw new Error(`Add a Japanese translation to USE_JA in scripts/gen-licenses.mjs: ${untranslated.join(' | ')}`);

// Every direct dependency must be listed, so a new one can't be forgotten.
const direct = Object.keys(JSON.parse(read('package.json')).dependencies);
const missing = direct.filter((d) => !PACKAGES.some(([n]) => n === d));
if (missing.length) throw new Error(`Add to scripts/gen-licenses.mjs: ${missing.join(', ')}`);

const line = '='.repeat(78);
const text = [
  'Preflight Pro: third-party licenses',
  '',
  'Preflight Pro includes the fonts, icons and software listed below.',
  ...groups.flatMap((g) => g.items.map((i) => [
    '', line,
    `${i.name}${i.version ? ` ${i.version}` : ''} (${i.license})`,
    i.url, line, '', [i.file].flat().map(read).join('\n\n'),
  ].join('\n'))),
  '',
].join('\n');

const data = groups.map((g) => ({
  ...g,
  items: g.items.map(({ file, ...i }) => ({ ...i, useJa: USE_JA[i.use] })),
}));

writeFileSync(join(root, 'lib/licenses.json'), JSON.stringify(data, null, 2) + '\n');
writeFileSync(join(root, 'public/THIRD-PARTY-LICENSES.txt'), text);
console.log(`licenses: ${data.reduce((n, g) => n + g.items.length, 0)} entries`);
