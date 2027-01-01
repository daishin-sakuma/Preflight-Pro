import type { Metadata, Viewport } from 'next';
import RootDocument from '@/components/RootDocument';
import { rootMetadata } from '@/lib/site';

export const metadata: Metadata = rootMetadata('ja');
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <RootDocument locale="ja">{children}</RootDocument>;
}
