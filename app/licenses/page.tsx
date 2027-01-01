// Third-party notices. The data comes from scripts/gen-licenses.mjs.
// The page body is a client component (it follows the visitor's language);
// this server file only carries the metadata, which stays in English.
import type { Metadata } from 'next';
import LicensesView from '@/components/LicensesView';

export const metadata: Metadata = {
  title: 'Licenses',
  description: 'Fonts, icons, components and libraries used in Preflight Pro, with their licenses.',
  alternates: { canonical: '/licenses' },
};

export default function LicensesPage() {
  return <LicensesView />;
}
