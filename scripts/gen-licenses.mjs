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
  ['react-reconciler', 'Part of React Three Fiber'],
  ['three', '3D preview'],
  ['@react-three/fiber', '3D preview', 'licenses/react-three-fiber.txt'],
  ['@react-three/drei', '3D preview controls'],
  ['three-stdlib', '3D preview controls'],
  ['pdfjs-dist', 'PDF parsing and rendering'],
  ['pako', 'PDF decompression and compression'],
  ['zustand', 'Used by React Three Fiber'],
  ['suspend-react', 'Used by React Three Fiber'],
  ['its-fine', 'Used by React Three Fiber'],
  ['debounce', 'Used by React Three Fiber'],
  ['buffer', 'Browser polyfill'],
  ['base64-js', 'Used by buffer'],
  ['ieee754', 'Used by buffer'],
  ['@babel/runtime', 'Compiler helpers'],
  ['@swc/helpers', 'Compiler helpers'],
];

// Code that ships inside the packages above under its own license
const EMBEDDED = [
  { name: 'OpenJPEG', use: 'JPEG 2000 decoding, part of PDF.js', license: 'BSD-2-Clause', url: 'https://github.com/uclouvain/openjpeg', file: 'licenses/openjpeg.txt' },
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
  { id: 'fonts', title: 'Fonts', items: FONTS },
  { id: 'icons', title: 'Icons', items: ICONS },
  { id: 'software', title: 'Components and libraries', items: [...PACKAGES.map(fromPackage), ...EMBEDDED] },
];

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
    i.url, line, '', read(i.file),
  ].join('\n'))),
  '',
].join('\n');

const data = groups.map((g) => ({
  ...g,
  items: g.items.map(({ file, ...i }) => i),
}));

writeFileSync(join(root, 'lib/licenses.json'), JSON.stringify(data, null, 2) + '\n');
writeFileSync(join(root, 'public/THIRD-PARTY-LICENSES.txt'), text);
console.log(`licenses: ${data.reduce((n, g) => n + g.items.length, 0)} entries`);
