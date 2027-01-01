// The page for an address that matches nothing. It is one file for the whole
// site (there are two root layouts, one per language), so it carries both
// languages and its own document.

import type { Metadata } from 'next';
import { figtree } from '@/lib/font';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: `Page not found | ${SITE_NAME}`,
  robots: { index: false, follow: true },
};

const THEME =
  "try{if(localStorage.getItem('preflight-pro:theme')==='light')document.documentElement.dataset.theme='light';}catch(e){}";

export default function GlobalNotFound() {
  return (
    <html lang="en" className={figtree.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
        <header className="header">
          <a className="logo" href="/">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="logoImg" src="/logo.png" alt="" width={20} height={20} />
            <span className="mark">Preflight Pro</span>
          </a>
        </header>
        <main className="article">
          <h1>Page not found</h1>
          <p>This address does not lead anywhere. The page may have moved.</p>
          <ul className="guideList">
            <li><a href="/">Check a print file</a><span>The preflight tool: PDF, Illustrator (.ai), JPEG and PNG, checked in your browser.</span></li>
            <li><a href="/guide">Print data guides</a><span>Bleed, CMYK, ink coverage, resolution and more.</span></li>
          </ul>
          <div lang="ja">
            <h2>ページが見つかりません</h2>
            <p>このアドレスのページはありません。移動した可能性があります。</p>
            <ul className="guideList">
              <li><a href="/ja">入稿データをチェックする</a><span>PDF・Illustrator (.ai)・JPEG・PNG をブラウザの中でチェックします。</span></li>
              <li><a href="/ja/guide">入稿データのガイド</a><span>塗り足し、CMYK、総インキ量、解像度など。</span></li>
            </ul>
          </div>
        </main>
      </body>
    </html>
  );
}
