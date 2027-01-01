'use client';

// Light / dark switch for the content pages. (The app page keeps its own,
// because its 3D preview needs to know the theme.)

import { useEffect, useState } from 'react';
import type { Locale } from '@/lib/i18n';

const THEME_KEY = 'preflight-pro:theme';

export default function ThemeToggle({ locale }: { locale: Locale }) {
  const [theme, setTheme] = useState<'dark' | 'light' | null>(null); // null until read from the page
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  }, []);
  const toggle = () => {
    const next = (theme ?? 'dark') === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (next === 'light') document.documentElement.dataset.theme = 'light';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(THEME_KEY, next); } catch { /* quota / private mode */ }
  };
  const label = locale === 'ja' ? 'ライト / ダークモードを切り替える' : 'Toggle light / dark mode';
  return (
    <button className="themeToggle" onClick={toggle} title={label} aria-label={label}>
      <span className="themeIcon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
          strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      </span>
    </button>
  );
}
