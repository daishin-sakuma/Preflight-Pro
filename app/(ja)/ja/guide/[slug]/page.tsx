import type { Metadata } from 'next';
import GuideArticle from '@/components/GuideArticle';
import { GUIDES, guideBySlug } from '@/content/guides';
import { SITE_NAME, pageMetadata } from '@/lib/site';

// the export contains exactly these articles
export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const guide = guideBySlug((await params).slug);
  return pageMetadata({
    locale: 'ja',
    path: `/guide/${guide.slug}`,
    title: `${guide.ja.metaTitle} | ${SITE_NAME}`,
    description: guide.ja.description,
    type: 'article',
    published: guide.published,
    modified: guide.updated,
  });
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  return <GuideArticle guide={guideBySlug((await params).slug)} locale="ja" />;
}
