// Web Worker entry: byte-level PDF scanning + content-stream interpretation +
// the upload pre-check. These are regex/string-heavy passes that can take
// seconds on large files, so they run off the main thread to keep the UI
// responsive (see lib/analysisWorker.ts for the calling wrapper).

import { scanBundle, type ScanBundle } from './scanBundle.ts';
import { precheckFile } from '../estimateSize.ts';
import { errorText } from '../i18n.ts';

// The scan of the most recent file, kept under the key the page gave that
// file. The pre-check and the full check need the same scan; with this the
// file is scanned (and its bytes copied to this worker) only once. It is held
// for as long as that file is open and dropped when the page says the file was
// closed ('forget') — nothing of a file stays behind once the user left it.
let last: { key: number; bundle: ScanBundle } | null = null;

self.addEventListener('message', (e: MessageEvent) => {
  const { id, type, buf, bleedMm, key } = (e.data ?? {}) as {
    id: number; type: 'scan' | 'precheck' | 'cached' | 'forget'; buf?: ArrayBuffer; bleedMm?: number; key?: number;
  };
  const reply = (msg: unknown) => (self as unknown as { postMessage(m: unknown): void }).postMessage(msg);
  const keep = (bundle: ScanBundle) => { last = key === undefined ? null : { key, bundle }; };
  try {
    if (type === 'forget') {
      last = null;
      reply({ id, ok: true, result: null });
      return;
    }
    if (type === 'cached') {
      reply({ id, ok: true, result: last && last.key === key ? last.bundle : null });
      return;
    }
    const bytes = new Uint8Array(buf!);
    last = null;                       // a new file: the previous scan is stale
    let result: unknown;
    if (type === 'precheck') {
      result = precheckFile(bytes, bleedMm, keep);
    } else {
      const bundle = scanBundle(bytes);
      keep(bundle);
      result = bundle;
    }
    reply({ id, ok: true, result });
  } catch (err) {
    // an error raised by the file itself (too large, unreadable): reported
    // back as data — the worker stays healthy for the next file
    // (both languages: the page, not this worker, knows which one is shown)
    reply({ id, ok: false, error: errorText(err) });
  }
});
