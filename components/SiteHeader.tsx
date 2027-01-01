// Header of the content pages (guides, licenses): logo back to the app, the
// guide index, language and theme.

import Link from 'next/link';
import LangToggle from '@/components/LangToggle';
import ThemeToggle from '@/components/ThemeToggle';
import type { Locale } from '@/lib/i18n';
import { localePath } from '@/lib/site';

export default function SiteHeader({ locale, path }: { locale: Locale; path: string }) {
  const ja = locale === 'ja';
  return (
    <header className="header">
      <Link className="logo" href={localePath(locale, '/')} title={ja ? 'Preflight Pro のトップへ' : 'Preflight Pro home'}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="logoImg" src="/logo.png" alt="" width={20} height={20} />
        <span className="mark">Preflight Pro</span>
      </Link>
      <div className="headerActions">
        <Link className="headerLink" href={localePath(locale, '/guide')} aria-current={path === '/guide' ? 'page' : undefined}>
          {ja ? 'ガイド' : 'Guides'}
        </Link>
        <LangToggle locale={locale} path={path} />
        <ThemeToggle locale={locale} />
      </div>
    </header>
  );
}
