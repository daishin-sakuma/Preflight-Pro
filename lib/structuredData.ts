// schema.org structured data (JSON-LD) for each kind of page. Everything in
// here repeats what the page shows; nothing is stated for search engines only.

import type { Locale } from './i18n';
import { plain } from './md';
import { AUTHOR, HOME_META, OG_IMAGE, REPO_URL, SITE_NAME, SITE_URL, localeUrl } from './site';
import type { Guide } from '@/content/guides/types';
import type { QA } from '@/content/home';

const LANG: Record<Locale, string> = { en: 'en', ja: 'ja' };

const person = { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url };
const publisher = {
  '@type': 'Organization',
  name: SITE_NAME,
  url: SITE_URL,
  logo: { '@type': 'ImageObject', url: `${SITE_URL}/web-app-manifest-512x512.png`, width: 512, height: 512 },
  sameAs: [REPO_URL],
};


const faqPage = (id: string, locale: Locale, faq: QA[]) => ({
  '@type': 'FAQPage',
  '@id': `${id}#faq`,
  inLanguage: LANG[locale],
  mainEntity: faq.map(({ q, a }) => ({
    '@type': 'Question',
    name: plain(q),
    acceptedAnswer: { '@type': 'Answer', text: plain(a) },
  })),
});

const breadcrumbs = (items: { name: string; url: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url })),
});

const FEATURES: Record<Locale, string[]> = {
  en: [
    'RGB vs CMYK color check',
    'Total ink coverage (TAC) against an ink limit',
    'Bleed and trim size check',
    'Overprint and white overprint detection',
    'Rich black, 4-color black and registration color detection',
    'Font embedding check',
    'Effective image resolution (DPI) check',
    'Hairline detection',
    '3D paper preview and 2D proof with guides',
    'PDF report',
    'Runs in the browser: files are never uploaded',
  ],
  ja: [
    'RGB / CMYK のカラーモード確認',
    '総インキ量 (TAC) の上限チェック',
    '塗り足しと仕上がりサイズの確認',
    'オーバープリント・白ノセの検出',
    'リッチブラック・4色ベタ・レジストレーションカラーの検出',
    'フォントの埋め込み確認',
    '画像の実効解像度 (dpi) の確認',
    '極細線 (ヘアライン) の検出',
    '3Dプレビューとガイド付きの2D校正',
    'PDFレポートの出力',
    'ブラウザ内で動作し、ファイルをアップロードしない',
  ],
};

export function homeJsonLd(locale: Locale, faq: QA[]) {
  const url = localeUrl(locale, '/');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: SITE_URL,
        name: SITE_NAME,
        inLanguage: ['en', 'ja'],
        publisher,
      },
      {
        '@type': 'WebApplication',
        '@id': `${url}#app`,
        name: SITE_NAME,
        url,
        description: HOME_META[locale].description,
        inLanguage: LANG[locale],
        applicationCategory: 'DesignApplication',
        operatingSystem: 'Any',
        browserRequirements: locale === 'ja'
          ? 'JavaScript が有効な最新のブラウザ'
          : 'A current browser with JavaScript enabled',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: locale === 'ja' ? 'JPY' : 'USD' },
        featureList: FEATURES[locale],
        image: SITE_URL + OG_IMAGE[locale].url,
        author: person,
        license: `${REPO_URL}/blob/main/LICENSE`,
        isPartOf: { '@id': `${SITE_URL}/#website` },
      },
      faqPage(url, locale, faq),
    ],
  };
}

export function guideJsonLd(guide: Guide, locale: Locale) {
  const doc = guide[locale];
  const url = localeUrl(locale, `/guide/${guide.slug}`);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${url}#article`,
        headline: doc.title,
        description: doc.description,
        inLanguage: LANG[locale],
        datePublished: guide.published,
        dateModified: guide.updated,
        author: person,
        publisher,
        mainEntityOfPage: url,
        image: SITE_URL + OG_IMAGE[locale].url,
        isPartOf: { '@id': `${SITE_URL}/#website` },
      },
      breadcrumbs([
        { name: SITE_NAME, url: localeUrl(locale, '/') },
        { name: locale === 'ja' ? 'ガイド' : 'Guides', url: localeUrl(locale, '/guide') },
        { name: doc.title, url },
      ]),
      ...(doc.faq.length ? [faqPage(url, locale, doc.faq)] : []),
    ],
  };
}

export function guideIndexJsonLd(guides: Guide[], locale: Locale, title: string, description: string) {
  const url = localeUrl(locale, '/guide');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${url}#page`,
        url,
        name: title,
        description,
        inLanguage: LANG[locale],
        isPartOf: { '@id': `${SITE_URL}/#website` },
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: guides.map((g, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: g[locale].title,
            url: localeUrl(locale, `/guide/${g.slug}`),
          })),
        },
      },
      breadcrumbs([
        { name: SITE_NAME, url: localeUrl(locale, '/') },
        { name: locale === 'ja' ? 'ガイド' : 'Guides', url },
      ]),
    ],
  };
}
