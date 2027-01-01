// One guide article (/guide/<slug>, /ja/guide/<slug>).

import Link from 'next/link';
import JsonLd from '@/components/JsonLd';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import { IconChevronDown } from '@/components/Icons';
import { guideFigure } from '@/components/GuideFigures';
import { guideBySlug } from '@/content/guides';
import type { Guide } from '@/content/guides/types';
import type { Locale } from '@/lib/i18n';
import { Markdown, inline } from '@/lib/md';
import { localePath } from '@/lib/site';
import { guideJsonLd } from '@/lib/structuredData';

export const formatDate = (iso: string, locale: Locale): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale === 'ja' ? 'ja-JP' : 'en-US', {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });

// Invitation to run the check the article is about.
export function CheckCta({ locale }: { locale: Locale }) {
  const ja = locale === 'ja';
  return (
    <aside className="cta">
      <div>
        <p className="ctaTitle">{ja ? '自分のデータで確かめる' : 'Check it in your own file'}</p>
        <p>{ja
          ? 'Preflight Pro は、PDF・Illustrator (.ai)・JPEG・PNG をブラウザの中で解析する無料ツールです。ファイルはアップロードされず、登録も不要です。'
          : 'Preflight Pro analyses PDF, Illustrator (.ai), JPEG and PNG files inside your browser. It is free, nothing is uploaded and there is no sign-up.'}</p>
      </div>
      <Link className="btn" href={localePath(locale, '/')}>{ja ? '入稿データをチェックする' : 'Check a print file'}</Link>
    </aside>
  );
}

export default function GuideArticle({ guide, locale }: { guide: Guide; locale: Locale }) {
  const ja = locale === 'ja';
  const doc = guide[locale];
  const path = `/guide/${guide.slug}`;
  const related = guide.related.map(guideBySlug);
  return (
    <>
      <JsonLd data={guideJsonLd(guide, locale)} />
      <SiteHeader locale={locale} path={path} />
      <main className="article">
        <nav className="breadcrumb" aria-label={ja ? 'パンくずリスト' : 'Breadcrumb'}>
          <Link href={localePath(locale, '/')}>Preflight Pro</Link>
          <IconChevronDown className="crumbSep" />
          <Link href={localePath(locale, '/guide')}>{ja ? 'ガイド' : 'Guides'}</Link>
        </nav>
        <article>
          <h1>{doc.title}</h1>
          <p className="articleMeta">
            {ja ? '最終更新: ' : 'Last updated '}
            <time dateTime={guide.updated}>{formatDate(guide.updated, locale)}</time>
          </p>
          <p className="lead">{inline(doc.lead, locale)}</p>

          <nav className="toc" aria-label={ja ? 'このページの内容' : 'On this page'}>
            <p className="tocTitle">{ja ? 'このページの内容' : 'On this page'}</p>
            <ol>
              {doc.sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.heading}</a></li>)}
              {doc.faq.length > 0 && <li><a href="#faq">{ja ? 'よくある質問' : 'Frequently asked questions'}</a></li>}
            </ol>
          </nav>

          {doc.sections.map((s) => (
            <section key={s.id}>
              <h2 id={s.id}>{s.heading}</h2>
              <Markdown source={s.body} locale={locale} figure={(name) => guideFigure(name, locale)} />
            </section>
          ))}

          {doc.faq.length > 0 && (
            <section>
              <h2 id="faq">{ja ? 'よくある質問' : 'Frequently asked questions'}</h2>
              {doc.faq.map(({ q, a }) => (
                <div key={q}>
                  <h3>{q}</h3>
                  <p>{inline(a, locale)}</p>
                </div>
              ))}
            </section>
          )}

          <CheckCta locale={locale} />

          {related.length > 0 && (
            <section>
              <h2 id="related">{ja ? '関連するガイド' : 'Related guides'}</h2>
              <ul className="guideList">
                {related.map((g) => (
                  <li key={g.slug}>
                    <Link href={localePath(locale, `/guide/${g.slug}`)}>{g[locale].title}</Link>
                    <span>{g[locale].description}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>
      </main>
      <SiteFooter locale={locale} path={path} />
    </>
  );
}
