// Per-page measurement of a PDF, kept apart from the screen that shows it.
//
// Rendering a page establishes two things: the preview bitmap, and what can
// only be measured from the rendered page — the placed images with their
// effective resolution, and the estimated ink of the raster areas. They have
// different lifetimes:
//
//  - the MEASUREMENT of a page is small and is kept for as long as the file is
//    open. It is what the verdict is built from, so every page has a state
//    (not measured yet / measured / failed) and a page never counts twice.
//  - the PREVIEW is large (a 2200px A4 page is ~14 MiB, its ink map as much
//    again) and is only a cache: the least recently shown ones are dropped
//    once a pixel budget is exceeded, and rendered again when needed.
//
// A page is committed in one step — preview, scale and measurement together —
// and every change is announced to the subscribers, whichever page happens to
// be on screen. Nothing here touches the DOM, so the ordering of asynchronous
// completions can be tested directly (see test/unit.mjs).

import type { MeasureCoverage, PlacedImage, TacResult } from '../types.ts';

// what one rendering of a page yields
export interface RenderedPage<C> {
  canvas: C;
  scale: number;             // px per pt of `canvas`
  pixels: number;            // canvas area, for the cache budget
  images: PlacedImage[];
  imagesKnown: boolean;      // false: the page's image list could not be read
  unresolved: number;        // images whose pixel size could not be read
  tac: TacResult | null;     // null when the image list is unknown
}

type PageState =
  | { status: 'pending' }
  | { status: 'failed'; error: string }
  | { status: 'done'; images: PlacedImage[]; imagesKnown: boolean; unresolved: number; tac: TacResult | null };

export interface MeasureSnapshot {
  images: PlacedImage[];     // every measured page, in page order
  tac: TacResult[];
  coverage: MeasureCoverage;
}

export interface PageStoreOptions<C> {
  pageCount: number;
  render: (page: number) => Promise<RenderedPage<C>>;   // 1-based page number
  release?: (canvas: C) => void;                         // free a dropped preview
  pixelBudget: number;                                   // cached preview pixels
  pause?: () => Promise<void>;                           // between pages of measureAll
}

export interface PageStore<C> {
  // preview cache, index = page - 1 (an entry is undefined while not cached).
  // The arrays are shared with the result object and updated in place.
  previews: C[];
  scales: number[];
  // make the page's preview available (rendering — and measuring — it when
  // needed). false: it could not be rendered. A page whose last attempt
  // failed is not tried again unless `retry` is set.
  ensure: (pageIdx: number, opts?: { retry?: boolean }) => Promise<boolean>;
  // measure every page that has no measurement yet, failed ones included
  measureAll: () => Promise<void>;
  // pages on screen: their previews are never dropped from the cache
  pin: (pageIdxs: number[]) => void;
  snapshot: () => MeasureSnapshot;
  subscribe: (fn: () => void) => () => void;
  dispose: () => void;
}

export function createPageStore<C>(o: PageStoreOptions<C>): PageStore<C> {
  const n = o.pageCount;
  const previews: C[] = [];
  const scales: number[] = [];
  const states: PageState[] = Array.from({ length: n }, () => ({ status: 'pending' }));
  const pixels: number[] = [];
  const jobs = new Map<number, Promise<boolean>>();
  const listeners = new Set<() => void>();
  let lru: number[] = [];          // cached pages, least recently used first
  let pinned = new Set<number>();
  let disposed = false;
  let sweeping: Promise<void> | null = null;

  const notify = () => { for (const fn of [...listeners]) fn(); };

  // `hot`: the page was asked for (shown); otherwise it was only measured in
  // the background and is the first to go when the budget is tight
  const touch = (i: number, hot: boolean) => {
    const at = lru.indexOf(i);
    if (hot) {
      if (at !== -1) lru.splice(at, 1);
      lru.push(i);
    } else if (at === -1) {
      lru.unshift(i);
    }
  };

  const evict = () => {
    let total = lru.reduce((sum, i) => sum + (pixels[i] ?? 0), 0);
    for (let k = 0; k < lru.length && total > o.pixelBudget;) {
      const i = lru[k];
      if (pinned.has(i)) { k++; continue; }
      lru.splice(k, 1);
      total -= pixels[i] ?? 0;
      const c = previews[i];
      delete previews[i];
      // the ink map is as large as the preview; the figures stay
      const st = states[i];
      if (st.status === 'done' && st.tac?.heat) st.tac = { ...st.tac, heat: undefined };
      if (c !== undefined) o.release?.(c);
    }
  };

  const run = (i: number): Promise<boolean> => {
    let job = jobs.get(i);
    if (job) return job;
    job = o.render(i + 1).then(
      (r) => {
        if (disposed) { o.release?.(r.canvas); return false; }
        // one commit: the page's earlier result (if any) is replaced, never added to
        const old = previews[i];
        previews[i] = r.canvas;
        scales[i] = r.scale;
        pixels[i] = r.pixels;
        states[i] = { status: 'done', images: r.images, imagesKnown: r.imagesKnown, unresolved: r.unresolved, tac: r.tac };
        if (old !== undefined && old !== r.canvas) o.release?.(old);
        return true;
      },
      (e: unknown) => {
        if (disposed) return false;
        // a page measured earlier keeps its measurement: only its preview is
        // missing. (A page that failed before stays as it is, so a repeated
        // failure is not a change.)
        if (states[i].status === 'pending') {
          states[i] = { status: 'failed', error: String((e as { message?: unknown })?.message ?? e).slice(0, 120) };
        }
        return false;
      },
    ).finally(() => { jobs.delete(i); });
    jobs.set(i, job);
    return job;
  };

  const settle = async (i: number, hot: boolean): Promise<boolean> => {
    const before = states[i];
    const ok = await run(i);
    if (disposed) return false;
    if (ok) { touch(i, hot); evict(); }
    // (a repeated failure changes nothing and is not announced: a listener
    // that asks again on every change would otherwise never stop)
    if (ok || states[i] !== before) notify();
    return ok;
  };

  const ensure: PageStore<C>['ensure'] = (pageIdx, opts) => {
    if (disposed || !Number.isInteger(pageIdx) || pageIdx < 0 || pageIdx >= n) return Promise.resolve(false);
    if (previews[pageIdx] !== undefined) { touch(pageIdx, true); return Promise.resolve(true); }
    if (states[pageIdx].status === 'failed' && !opts?.retry && !jobs.has(pageIdx)) return Promise.resolve(false);
    return settle(pageIdx, true);
  };

  const measureAll = (): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (sweeping) return sweeping;
    const sweep = (async () => {
      notify();                                       // "measuring" is now on
      for (let i = 0; i < n && !disposed; i++) {
        if (states[i].status === 'done') continue;
        await settle(i, false);
        if (o.pause) await o.pause();
      }
    })().finally(() => {
      if (sweeping === sweep) sweeping = null;
      if (!disposed) notify();
    });
    sweeping = sweep;
    return sweep;
  };

  const snapshot = (): MeasureSnapshot => {
    const images: PlacedImage[] = [];
    const tac: TacResult[] = [];
    const failed: number[] = [], imagesUnknown: number[] = [], unresolvedPages: number[] = [];
    let measured = 0, pending = 0, unresolved = 0;
    states.forEach((st, i) => {
      if (st.status === 'pending') { pending++; return; }
      if (st.status === 'failed') { failed.push(i + 1); return; }
      measured++;
      images.push(...st.images);
      if (st.tac) tac.push(st.tac);
      if (!st.imagesKnown) imagesUnknown.push(i + 1);
      if (st.unresolved > 0) { unresolved += st.unresolved; unresolvedPages.push(i + 1); }
    });
    return {
      images, tac,
      coverage: { total: n, measured, pending, failed, imagesUnknown, unresolved, unresolvedPages, measuring: !!sweeping },
    };
  };

  return {
    previews, scales, ensure, measureAll, snapshot,
    pin: (idxs) => { pinned = new Set(idxs); },
    subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    dispose: () => {
      // results of this file that arrive later are dropped; the canvases are
      // left to the garbage collector (the screen may still be showing them)
      disposed = true;
      listeners.clear();
      lru = [];
    },
  };
}
