// The guide index (/guide, /ja/guide).

import Link from 'next/link';
import JsonLd from '@/components/JsonLd';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { CheckCta } from '@/components/GuideArticle';
import { GUIDES } from '@/content/guides';
import type { Locale } from '@/lib/i18n';
import { localePath } from '@/lib/site';
import { guideIndexJsonLd } from '@/lib/structuredData';

export const GUIDE_INDEX_META: Record<Locale, { title: string; h1: string; description: string; intro: string }> = {
  en: {
    title: 'Print Data Guides: Bleed, CMYK, Ink Coverage, Resolution | Preflight Pro',
    h1: 'Print data guides',
    description:
      'Plain-language guides to getting a file ready for print: bleed and trim, RGB vs CMYK, total ink coverage, rich black, overprint, image resolution, fonts and PDF/X.',
    intro:
      'Short, practical explanations of the things a print shop checks in your file — what each one means, what goes wrong on press, the numbers shops usually ask for, and how to check and fix it.',
  },
  ja: {
    title: '入稿データのガイド：塗り足し・CMYK・総インキ量・解像度 | Preflight Pro',
    h1: '入稿データのガイド',
    description:
      '入稿データの作り方と確認方法を、項目ごとにやさしく解説します。塗り足しと仕上がりサイズ、RGB と CMYK、総インキ量、リッチブラック、オーバープリント、解像度、フォント、PDF/X など。',
    intro:
      '印刷所のデータチェックで見られる項目を、ひとつずつ短くまとめました。それぞれの意味、印刷で起きるトラブル、一般的な基準の数値、確認と修正の方法を説明します。',
  },
};

export default function GuideIndex({ locale }: { locale: Locale }) {
  const ja = locale === 'ja';
  const meta = GUIDE_INDEX_META[locale];
  return (
    <>
      <JsonLd data={guideIndexJsonLd(GUIDES, locale, meta.h1, meta.description)} />
      <SiteHeader locale={locale} path="/guide" />
      <main className="article">
        <nav className="breadcrumb" aria-label={ja ? 'パンくずリスト' : 'Breadcrumb'}>
          <Link href={localePath(locale, '/')}>Preflight Pro</Link>
        </nav>
        <h1>{meta.h1}</h1>
        <p className="lead">{meta.intro}</p>
        <ul className="guideList">
          {GUIDES.map((g) => (
            <li key={g.slug}>
              <Link href={localePath(locale, `/guide/${g.slug}`)}>{g[locale].title}</Link>
              <span>{g[locale].description}</span>
            </li>
          ))}
        </ul>
        <CheckCta locale={locale} />
      </main>
      <SiteFooter locale={locale} path="/guide" />
    </>
  );
}
