// Web app manifest, one per language: an installed copy opens the version it
// was installed from and shows its name and description in that language.

import type { MetadataRoute } from 'next';
import type { Locale } from './i18n';
import { localePath } from './site';

export function webManifest(locale: Locale): MetadataRoute.Manifest {
  const ja = locale === 'ja';
  return {
    name: ja ? 'Preflight Pro — 入稿データチェック・校正' : 'Preflight Pro — print data check & proofing',
    short_name: 'Preflight Pro',
    description: ja
      ? '入稿データ (PDF / Illustrator / JPEG / PNG) をブラウザだけでチェックできます。'
      : 'Check print data (PDF / Illustrator / JPEG / PNG) right in your browser.',
    lang: locale,
    id: localePath(locale, '/'),
    start_url: localePath(locale, '/'),
    // both languages belong to one app: switching language stays inside it
    scope: '/',
    display: 'standalone',
    background_color: '#1e1e1f',
    theme_color: '#1e1e1f',
    icons: [
      { src: '/web-app-manifest-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/web-app-manifest-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

export const manifestResponse = (locale: Locale): Response =>
  new Response(JSON.stringify(webManifest(locale)), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8' },
  });
