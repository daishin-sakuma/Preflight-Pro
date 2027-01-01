import type { Metadata } from 'next';
import LicensesView from '@/components/LicensesView';
import { pageMetadata } from '@/lib/site';

export const metadata: Metadata = pageMetadata({
  locale: 'ja',
  path: '/licenses',
  title: 'ライセンス | Preflight Pro',
  description: 'Preflight Pro で利用しているフォント、アイコン、コンポーネント、ライブラリと、それぞれのライセンスの一覧です。',
});

export default function LicensesPage() {
  return <LicensesView locale="ja" />;
}
