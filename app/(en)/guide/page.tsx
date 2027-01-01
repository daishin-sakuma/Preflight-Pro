import type { Metadata } from 'next';
import GuideIndex, { GUIDE_INDEX_META } from '@/components/GuideIndex';
import { pageMetadata } from '@/lib/site';

export const metadata: Metadata = pageMetadata({
  locale: 'en',
  path: '/guide',
  title: GUIDE_INDEX_META.en.title,
  description: GUIDE_INDEX_META.en.description,
});

export default function GuideIndexPage() {
  return <GuideIndex locale="en" />;
}
