'use client';

// Header link that switches the language. It shows the name of the OTHER
// language, written in that language — the one label a visitor who cannot
// read the current language can still find.
//
// It is a real link to the same page in the other language, so the two
// versions reference each other for crawlers and it works without scripts.
// A page that can switch without reloading (the app itself, which would lose
// the loaded file) passes onSwitch and handles the click there.

import { storeLocale, type Locale } from '@/lib/i18n';
import { localePath } from '@/lib/site';

interface Props {
  locale: Locale;
  /** Language-independent path of the current page, e.g. "/" or "/licenses". */
  path: string;
  onSwitch?: (next: Locale) => void;
}

export default function LangToggle({ locale, path, onSwitch }: Props) {
  const next: Locale = locale === 'ja' ? 'en' : 'ja';
  // phrased in the target language
  const hint = next === 'ja' ? '日本語に切り替える' : 'Switch to English';
  return (
    <a
      className="langToggle"
      href={localePath(next, path)}
      hrefLang={next}
      lang={next}
      title={hint}
      aria-label={hint}
      onClick={(e) => {
        // let the browser handle new-tab / new-window clicks
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        if (onSwitch) { e.preventDefault(); onSwitch(next); return; }
        // remembered, so the English home page does not send this visitor back
        storeLocale(next);
      }}
    >
      {next === 'ja' ? '日本語' : 'English'}
    </a>
  );
}
