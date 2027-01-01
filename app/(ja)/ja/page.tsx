import type { Metadata } from 'next';
import HomeApp, { type GuideLink } from '@/components/HomeApp';
import JsonLd from '@/components/JsonLd';
import { GUIDES } from '@/content/guides';
import { HOME_FAQ } from '@/content/home';
import type { Locale } from '@/lib/i18n';
import { HOME_META, pageMetadata } from '@/lib/site';
import { homeJsonLd } from '@/lib/structuredData';

export const metadata: Metadata = pageMetadata({ locale: 'ja', path: '/', ...HOME_META.ja });

const links = (locale: Locale): GuideLink[] => GUIDES.map((g) => ({ slug: g.slug, title: g[locale].title }));

export default function HomePage() {
  return (
    <>
      <JsonLd data={homeJsonLd('ja', HOME_FAQ.ja)} />
      <HomeApp initialLocale="ja" guides={{ en: links('en'), ja: links('ja') }} />
    </>
  );
}
