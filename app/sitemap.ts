import type { MetadataRoute } from 'next';
import { GUIDES } from '@/content/guides';
import { localeUrl } from '@/lib/site';

// Written once at build time: the app is a static export (next.config.mjs).
export const dynamic = 'force-static';

// Date of the last change to the app page's own content (its text and checks).
const HOME_UPDATED = '2027-01-01';

export default function sitemap(): MetadataRoute.Sitemap {
  const latestGuide = GUIDES.map((g) => g.updated).sort().at(-1) ?? HOME_UPDATED;
  const pages: { path: string; updated?: string; priority: number }[] = [
    { path: '/', updated: HOME_UPDATED, priority: 1 },
    { path: '/guide', updated: latestGuide, priority: 0.8 },
    ...GUIDES.map((g) => ({ path: `/guide/${g.slug}`, updated: g.updated, priority: 0.7 })),
    { path: '/licenses', priority: 0.1 },
  ];
  // every page once per language, each entry naming both versions
  return pages.flatMap(({ path, updated, priority }) =>
    (['en', 'ja'] as const).map((locale) => ({
      url: localeUrl(locale, path),
      ...(updated ? { lastModified: updated } : {}),
      priority,
      alternates: {
        languages: { en: localeUrl('en', path), ja: localeUrl('ja', path), 'x-default': localeUrl('en', path) },
      },
    })));
}
