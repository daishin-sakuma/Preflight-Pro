import type { Metadata } from 'next';
import GuideIndex, { GUIDE_INDEX_META } from '@/components/GuideIndex';
import { pageMetadata } from '@/lib/site';

export const metadata: Metadata = pageMetadata({
  locale: 'ja',
  path: '/guide',
  title: GUIDE_INDEX_META.ja.title,
  description: GUIDE_INDEX_META.ja.description,
});

export default function GuideIndexPage() {
  return <GuideIndex locale="ja" />;
}
