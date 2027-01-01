// The <html> document shared by the root layouts of both languages
// (app/(en)/layout.tsx, app/(ja)/layout.tsx).

import type { ReactNode } from 'react';
import { figtree } from '@/lib/font';
import type { Locale } from '@/lib/i18n';
import '@/app/globals.css';

// The English home page only. It is the default entry to the site
// (hreflang x-default), so a visitor whose language is Japanese — their own
// choice if they made one (the language switch stores it), otherwise the
// browser language: the same rule as detectLocale in lib/i18n.ts — is sent to
// /ja before anything is painted. Every other page stays at the address that
// was asked for and offers the other language as a link. Crawlers have no
// stored choice and do not ask for Japanese, so they read each version at its
// own URL. The page is hidden meanwhile so the English text never flashes; the
// timeout shows it anyway should the navigation not happen.
const TO_JAPANESE =
  "try{var p=location.pathname;if(p==='/'||p==='/index.html'){var l=localStorage.getItem('preflight-pro:locale');if(l!=='ja'&&l!=='en'){l=((navigator.languages&&navigator.languages[0])||navigator.language||'').toLowerCase().indexOf('ja')===0?'ja':'en'}if(l==='ja'){var d=document.documentElement;d.classList.add('i18n-pending');setTimeout(function(){d.classList.remove('i18n-pending')},3000);location.replace('/ja'+location.search+location.hash)}}}catch(e){}";

// apply the stored theme before first paint (no flash of the wrong theme)
const THEME =
  "try{if(localStorage.getItem('preflight-pro:theme')==='light')document.documentElement.dataset.theme='light';}catch(e){}";

export default function RootDocument({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    // suppressHydrationWarning: the inline scripts change class / data-theme on
    // <html> before React hydrates
    <html lang={locale} className={figtree.variable} suppressHydrationWarning>
      <head>
        {locale === 'en' && <script dangerouslySetInnerHTML={{ __html: TO_JAPANESE }} />}
      </head>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
        {children}
      </body>
    </html>
  );
}
