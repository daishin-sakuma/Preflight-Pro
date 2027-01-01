// Site-wide facts and the URL scheme of the two languages.
//
// Every page exists once per language, at its own URL:
//   English   /            /guide/bleed        /licenses
//   Japanese  /ja          /ja/guide/bleed     /ja/licenses
// so each version can be crawled, indexed and linked on its own. `path` below
// is always the English (unprefixed) path of a page.

import type { Metadata } from 'next';
import type { Locale } from './i18n';

export const SITE_URL = 'https://preflight-pro.vercel.app';
export const SITE_NAME = 'Preflight Pro';
export const AUTHOR = { name: 'Daishin Sakuma', url: 'https://fxx.huruike.com' };
export const REPO_URL = 'https://github.com/daishin-sakuma/Preflight-Pro';

/** The URL path of a page in one language. */
export function localePath(locale: Locale, path: string): string {
  const p = path === '/' ? '' : path;
  return locale === 'ja' ? `/ja${p}` : p || '/';
}

/** Absolute URL of a page in one language. */
export function localeUrl(locale: Locale, path: string): string {
  const p = localePath(locale, path);
  return p === '/' ? SITE_URL : SITE_URL + p;
}

/** The language-independent path of a location (`/ja/guide/bleed` → `/guide/bleed`). */
export function basePath(pathname: string): string {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p === '/ja') return '/';
  return p.startsWith('/ja/') ? p.slice(3) : p;
}

/** Defaults every page inherits from its root layout. */
// The web app manifest of each language (lib/manifest.ts).
export const manifestPath = (locale: Locale): string =>
  locale === 'ja' ? '/ja/manifest.webmanifest' : '/manifest.webmanifest';

export function rootMetadata(locale: Locale): Metadata {
  return {
    metadataBase: new URL(SITE_URL),
    manifest: manifestPath(locale),
    title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
    applicationName: SITE_NAME,
    authors: [{ name: AUTHOR.name, url: AUTHOR.url }],
    creator: AUTHOR.name,
    publisher: SITE_NAME,
    category: locale === 'ja' ? 'デザインツール' : 'Design tools',
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
        'max-video-preview': -1,
      },
    },
    verification: {
      google: 'pVRFM7bCfKvQV0zh60Ucitax5O17wD_4SALwzEsgjv4',
    },
    icons: {
      icon: [
        { url: '/favicon.ico', sizes: 'any' },
        { url: '/favicon.svg', type: 'image/svg+xml' },
        { url: '/favicon-96x96.png', type: 'image/png', sizes: '96x96' },
      ],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
    },
    appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: 'default' },
  };
}

export const OG_LOCALE: Record<Locale, string> = { en: 'en_US', ja: 'ja_JP' };

// Share image (Open Graph / X card), one per language. Source: brand/og.html.
export const OG_IMAGE: Record<Locale, { url: string; width: number; height: number; alt: string }> = {
  en: { url: '/og-en.png', width: 2400, height: 1260, alt: 'Preflight Pro — free print data check and proofing in your browser' },
  ja: { url: '/og-ja.png', width: 2400, height: 1260, alt: 'Preflight Pro — ブラウザで使える無料の入稿データチェック' },
};

interface PageMeta {
  locale: Locale;
  path: string;
  /** Used as it is: include the site name where it should appear. */
  title: string;
  description: string;
  type?: 'website' | 'article';
  /** ISO dates, for articles. */
  published?: string;
  modified?: string;
}

/** Title, description, canonical URL, language alternates and share cards of one page. */
export function pageMetadata({ locale, path, title, description, type = 'website', published, modified }: PageMeta): Metadata {
  const other: Locale = locale === 'ja' ? 'en' : 'ja';
  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical: localePath(locale, path),
      languages: {
        en: localePath('en', path),
        ja: localePath('ja', path),
        'x-default': localePath('en', path),
      },
    },
    openGraph: {
      title,
      description,
      url: localePath(locale, path),
      siteName: SITE_NAME,
      locale: OG_LOCALE[locale],
      alternateLocale: [OG_LOCALE[other]],
      images: [OG_IMAGE[locale]],
      ...(type === 'article'
        ? { type: 'article' as const, publishedTime: published, modifiedTime: modified ?? published, authors: [AUTHOR.name] }
        : { type: 'website' as const }),
    },
    twitter: { card: 'summary_large_image', title, description, images: [OG_IMAGE[locale]] },
  };
}

// Title and description of the app's own page, per language. (The tab title
// follows an in-place language switch, so the client needs them too.)
export const HOME_META: Record<Locale, { title: string; description: string }> = {
  en: {
    title: 'Free Online PDF Preflight Checker, No Upload | Preflight Pro',
    description:
      'Check a print PDF, Illustrator file, JPEG or PNG before it goes to the printer: bleed, CMYK, total ink coverage, overprint, fonts, resolution and hairlines. Free, no sign-up, and files never leave your browser.',
  },
  ja: {
    title: '入稿データチェック・PDFプリフライト（無料・アップロード不要）| Preflight Pro',
    description:
      '入稿前の PDF・Illustrator (.ai)・JPEG・PNG を無料でセルフチェック。塗り足し、RGB/CMYK、総インキ量、オーバープリント、フォント、解像度、極細線をブラウザ内で判定します。登録不要で、ファイルはアップロードされません。',
  },
};
