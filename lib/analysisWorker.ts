// Off-main-thread PDF analysis. The byte-level scan decodes every stream and
// pattern-scans the whole file — seconds of blocking work on large files — so
// it runs in a dedicated Worker and the UI (progress display, scrolling) stays
// responsive.
//
// Two kinds of failure are kept apart:
//  - the FILE is the problem (too large, unreadable): the worker answers with
//    an error and stays usable. That error goes straight to the user; it is
//    never retried on the main thread, where the same work would freeze or
//    crash the tab.
//  - the WORKER is the problem (could not start, or died): it is torn down and
//    recreated for the next request. Only then, and only for files small
//    enough to be safe, does the work fall back to the main thread.

import type { PrecheckInfo } from './estimateSize.ts';
import type { ScanBundle } from './pdf/scanBundle.ts';
import { LocalizedError, isLText, lt } from './i18n.ts';

export type { ScanBundle };

// an error raised by the file's own contents (not by the worker machinery);
// the worker sends its message in both languages
export class AnalysisDataError extends LocalizedError {}

// largest file the main thread may scan synchronously when no worker is usable
const MAIN_THREAD_MAX_BYTES = 48 * 1024 * 1024;

let worker: Worker | null = null;
let workerUnavailable = false;      // this environment cannot run the worker
let crashes = 0;
let reqId = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function dropWorker() {
  worker?.terminate();
  worker = null;
  for (const p of pending.values()) p.reject(new Error('analysis worker stopped'));
  pending.clear();
}

function getWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (!worker) {
    try {
      const w = new Worker(new URL('./pdf/analysis.worker.ts', import.meta.url));
      w.addEventListener('message', (e: MessageEvent) => {
        const { id, ok, result, error } = e.data ?? {};
        const p = pending.get(id);
        if (!p) return;
        pending.delete(id);
        crashes = 0;                                   // it answered: healthy
        if (ok) p.resolve(result);
        else p.reject(new AnalysisDataError(isLText(error) ? error : { en: String(error), ja: String(error) }));
      });
      w.addEventListener('error', () => {
        // crashed (out of memory, script failed to load …): recreate next time,
        // unless it keeps failing without ever answering
        if (++crashes >= 2) workerUnavailable = true;
        dropWorker();
      });
      worker = w;
    } catch {
      workerUnavailable = true;
      worker = null;
    }
  }
  return worker;
}

// A number that stands for one File object. The worker keeps the scan of the
// last file under this key, so the full check can pick up the scan the
// pre-check already made (see lib/pdf/analysis.worker.ts).
const fileKeys = new WeakMap<File, number>();
let nextFileKey = 0;
export function fileKey(file: File): number {
  let k = fileKeys.get(file);
  if (k === undefined) { k = ++nextFileKey; fileKeys.set(file, k); }
  return k;
}

// `own`: the caller no longer needs `bytes`, so its buffer is handed to the
// worker as-is instead of being copied first.
function call<T>(type: 'scan' | 'precheck', bytes: Uint8Array, own: boolean, bleedMm?: number, key?: number): Promise<T> | null {
  const w = getWorker();
  if (!w) return null;
  const id = ++reqId;
  const whole = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
  const buf = (own && whole ? bytes.buffer : bytes.slice().buffer) as ArrayBuffer;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    w.postMessage({ id, type, buf, bleedMm, key }, [buf]);
  });
}

// The scan the worker still holds for this file, if any. Asking costs one
// small message — far less than copying the file over and scanning it again.
async function cachedScan(key: number): Promise<ScanBundle | null> {
  const w = getWorker();
  if (!w) return null;
  const id = ++reqId;
  try {
    return await new Promise<ScanBundle | null>((resolve, reject) => {
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      w.postMessage({ id, type: 'cached', key });
    });
  } catch {
    return null;
  }
}

// The file was closed: drop the scan the worker keeps of it. (No worker, no
// cache — nothing to do; a worker that has died took its cache with it.)
export function forgetScan(): void {
  if (!worker) return;
  const id = ++reqId;
  pending.set(id, { resolve: () => {}, reject: () => {} });
  try { worker.postMessage({ id, type: 'forget' }); } catch { pending.delete(id); }
}

async function offThread<T>(
  type: 'scan' | 'precheck', bytes: Uint8Array, own: boolean, bleedMm: number | undefined, key: number | undefined,
  onMainThread: (b: Uint8Array) => Promise<T>,
): Promise<T> {
  const size = bytes.byteLength;
  // keep a copy only when a main-thread retry is still possible afterwards
  const keep = own && size <= MAIN_THREAD_MAX_BYTES ? bytes.slice() : bytes;
  const viaWorker = call<T>(type, bytes, own, bleedMm, key);
  if (viaWorker) {
    try {
      return await viaWorker;
    } catch (e) {
      if (e instanceof AnalysisDataError) throw e;   // the file's fault — do not retry
    }
    if (size > MAIN_THREAD_MAX_BYTES) {
      throw new LocalizedError(lt(
        'The browser ran out of memory while analyzing this file. Close other tabs and try again, or reduce the file size (e.g. export with image compression).',
        'このファイルの解析中にブラウザのメモリが不足しました。ほかのタブを閉じて再度お試しいただくか、ファイルサイズを小さくしてください (画像を圧縮して書き出すなど)。',
      ));
    }
    return onMainThread(keep);
  }
  return onMainThread(bytes);
}

// `key` (see fileKey): reuse the scan the worker already made of this file.
export async function scanPdfOffThread(bytes: Uint8Array, key?: number): Promise<ScanBundle> {
  if (key !== undefined) {
    const hit = await cachedScan(key);
    if (hit) return hit;
  }
  return offThread('scan', bytes, false, undefined, key, async (b) => {
    const { scanBundle } = await import('./pdf/scanBundle.ts');
    return scanBundle(b);
  });
}

// Pre-check of a just-selected file. Takes ownership of `bytes`.
export function precheckOffThread(bytes: Uint8Array, bleedMm: number, key?: number): Promise<PrecheckInfo | null> {
  return offThread('precheck', bytes, true, bleedMm, key, async (b) => {
    const { precheckFile } = await import('./estimateSize.ts');
    return precheckFile(b, bleedMm);
  });
}
