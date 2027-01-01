'use client';

// Footer shared by every page: the links that tie the app, the guides and the
// two language versions together.

import Link from 'next/link';
import { storeLocale, type Locale } from '@/lib/i18n';
import { AUTHOR, REPO_URL, localePath, localeUrl } from '@/lib/site';

interface Props {
  locale: Locale;
  /** Language-independent path of the current page. */
  path: string;
  /** The app page switches language without reloading (see LangToggle). */
  onSwitch?: (next: Locale) => void;
}

export default function SiteFooter({ locale, path, onSwitch }: Props) {
  const ja = locale === 'ja';
  const other: Locale = ja ? 'en' : 'ja';
  const url = encodeURIComponent(localeUrl(locale, path));
  const text = encodeURIComponent(ja
    ? 'Preflight Pro — 入稿データをブラウザで無料チェック'
    : 'Preflight Pro — check your print data in the browser');
  return (
    <footer className="siteFooter">
      <nav aria-label={ja ? 'サイト内のページ' : 'Site'}>
        <Link href={localePath(locale, '/')}>{ja ? '入稿データチェック' : 'Preflight tool'}</Link>
        <Link href={localePath(locale, '/guide')}>{ja ? '入稿データのガイド' : 'Print data guides'}</Link>
        <Link href={localePath(locale, '/licenses')}>{ja ? 'ライセンス' : 'Licenses'}</Link>
        <a href={REPO_URL} target="_blank" rel="noopener noreferrer">GitHub</a>
        <a
          href={localePath(other, path)}
          hrefLang={other}
          lang={other}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            if (onSwitch) { e.preventDefault(); onSwitch(other); return; }
            storeLocale(other);
          }}
        >
          {ja ? 'English' : '日本語'}
        </a>
      </nav>
      <p>
        <span>
          {ja ? '制作: ' : 'Created by '}
          <a href={AUTHOR.url} target="_blank" rel="noopener noreferrer">{AUTHOR.name}</a>
        </span>
        <span aria-hidden="true">·</span>
        <span>{ja ? '共有:' : 'Share:'}</span>
        <a href={`https://twitter.com/intent/tweet?url=${url}&text=${text}`} target="_blank" rel="noopener noreferrer">X</a>
        <a href={`https://www.facebook.com/sharer/sharer.php?u=${url}`} target="_blank" rel="noopener noreferrer">Facebook</a>
        <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${url}`} target="_blank" rel="noopener noreferrer">LinkedIn</a>
      </p>
    </footer>
  );
}
