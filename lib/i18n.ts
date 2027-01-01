// Two-language text (English / Japanese).
//
// Strings are written where they are used, both languages side by side:
//   L('No bleed', '塗り足しなし')          → the string for the active language
//   lt('No bleed', '塗り足しなし')         → both, for text that is produced in
//                                            one place and shown in another
//                                            (worker → page, analysis → report)
//   tx(text)                               → resolve an LText when it is shown
// There are no message keys and no dictionary files: a sentence and its
// translation cannot drift apart or go missing, and interpolation is plain
// template strings.
//
// The active language is module state. The page sets it (setLocale) before it
// renders and re-derives the findings after a switch; the analysis worker
// never needs it, because everything it produces is an LText.

export type Locale = 'en' | 'ja';
export const LOCALES: Locale[] = ['en', 'ja'];

export interface LText { en: string; ja: string }

let current: Locale = 'en';

export function getLocale(): Locale { return current; }
export function setLocale(l: Locale): void { current = l === 'ja' ? 'ja' : 'en'; }

export function L(en: string, ja: string): string { return current === 'ja' ? ja : en; }

export function lt(en: string, ja: string): LText { return { en, ja }; }

export function isLText(v: unknown): v is LText {
  return !!v && typeof v === 'object'
    && typeof (v as LText).en === 'string' && typeof (v as LText).ja === 'string';
}

export function tx(t: LText | string | null | undefined): string {
  if (t == null) return '';
  return typeof t === 'string' ? t : (current === 'ja' ? t.ja : t.en);
}

// ---- which language to start in ----

export const LOCALE_KEY = 'preflight-pro:locale';

// The visitor's own choice if they made one, otherwise the browser language.
export function detectLocale(): Locale {
  try {
    const stored = localStorage.getItem(LOCALE_KEY);
    if (stored === 'ja' || stored === 'en') return stored;
  } catch { /* storage unavailable */ }
  const langs = typeof navigator !== 'undefined'
    ? (navigator.languages?.length ? navigator.languages : [navigator.language])
    : [];
  return (langs[0] ?? '').toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

export function storeLocale(l: Locale): void {
  try { localStorage.setItem(LOCALE_KEY, l); } catch { /* quota / private mode */ }
}

// ---- errors that carry their message in both languages ----

export class LocalizedError extends Error {
  text: LText;
  constructor(text: LText) {
    super(text.en);
    this.name = 'LocalizedError';
    this.text = text;
  }
}

// Any thrown value → text for the error screen. Unknown errors (a browser or
// library message) exist in one language only and are shown as they are.
export function errorText(e: unknown): LText {
  if (e instanceof LocalizedError) return e.text;
  const anyE = e as { text?: unknown; message?: unknown } | null;
  if (anyE && isLText(anyE.text)) return anyE.text;
  const msg = typeof anyE?.message === 'string' ? anyE.message : String(e);
  return { en: msg, ja: msg };
}

// thousands separators etc. for the active language
export function fmtNum(n: number): string {
  return n.toLocaleString(current === 'ja' ? 'ja-JP' : 'en-US');
}
