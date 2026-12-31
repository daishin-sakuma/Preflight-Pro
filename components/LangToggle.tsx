'use client';

// Header button that switches the UI language. It shows the name of the OTHER
// language, written in that language — the one label a visitor who cannot
// read the current language can still find.

import { L, type Locale } from '@/lib/i18n';

interface Props {
  locale: Locale;
  onSwitch: (next: Locale) => void;
}

export default function LangToggle({ locale, onSwitch }: Props) {
  const next: Locale = locale === 'ja' ? 'en' : 'ja';
  // phrased in the target language as well (L() returns the active one)
  const hint = L('日本語に切り替える', 'Switch to English');
  return (
    <button className="langToggle" lang={next} title={hint} aria-label={hint} onClick={() => onSwitch(next)}>
      <span lang={next}>{next === 'ja' ? '日本語' : 'English'}</span>
    </button>
  );
}
