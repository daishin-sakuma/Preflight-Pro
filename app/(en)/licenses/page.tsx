import type { Metadata } from 'next';
import LicensesView from '@/components/LicensesView';
import { pageMetadata } from '@/lib/site';

export const metadata: Metadata = pageMetadata({
  locale: 'en',
  path: '/licenses',
  title: 'Licenses | Preflight Pro',
  description: 'Fonts, icons, components and libraries used in Preflight Pro, with their licenses.',
});

export default function LicensesPage() {
  return <LicensesView locale="en" />;
}
