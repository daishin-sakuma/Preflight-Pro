// Copies what pdf.js loads at run time into public/pdfjs/ so it is served
// from this origin (the Content-Security-Policy allows nothing else):
//   pdf.worker.min.mjs  the parser worker
//   wasm/               JPEG 2000 and JBIG2 image decoders, ICC colour engine
//   iccs/               the CMYK profile used to show DeviceCMYK on screen
//   cmaps/              Adobe character maps (needed for many Japanese fonts)
// The "legacy" build is used on purpose: the default build needs very recent
// browsers (Map.prototype.getOrInsertComputed, Math.sumPrecise …).
// Runs on postinstall (locally and on Vercel). The folder is not committed.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = join(root, 'node_modules/pdfjs-dist');
const dst = join(root, 'public/pdfjs');

if (!existsSync(join(pkg, 'legacy/build/pdf.worker.min.mjs'))) {
  console.warn('pdfjs-dist not found (install not finished?)');
} else {
  rmSync(dst, { recursive: true, force: true });
  mkdirSync(dst, { recursive: true });
  cpSync(join(pkg, 'legacy/build/pdf.worker.min.mjs'), join(dst, 'pdf.worker.min.mjs'));
  // The script sandbox (QuickJS) is for PDF form scripts, which this app never
  // runs — it is left out.
  const pick = (dir, keep) => {
    mkdirSync(join(dst, dir), { recursive: true });
    for (const f of readdirSync(join(pkg, dir))) {
      if (keep(f)) cpSync(join(pkg, dir, f), join(dst, dir, f));
    }
  };
  pick('wasm', (f) => /^(openjpeg|jbig2|qcms)/.test(f));
  pick('iccs', (f) => f.endsWith('.icc'));
  pick('cmaps', (f) => f.endsWith('.bcmap'));
  // the copy from before the files moved into public/pdfjs/
  rmSync(join(root, 'public/pdf.worker.min.mjs'), { force: true });
  console.log('copied pdf.js worker, decoders, ICC profile and CMaps -> public/pdfjs/');
}
