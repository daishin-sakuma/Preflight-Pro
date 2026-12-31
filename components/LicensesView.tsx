'use client';

// Body of /licenses. A client component because the language is only known in
// the browser (stored choice / browser language); app/licenses/page.tsx stays
// a server component so it can export the page metadata.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import groups from '@/lib/licenses.json';
import LangToggle from '@/components/LangToggle';
import { L, detectLocale, getLocale, setLocale, storeLocale, type Locale } from '@/lib/i18n';

// both languages come from lib/licenses.json (scripts/gen-licenses.mjs)
type Item = { name: string; use: string; useJa: string; license: string; url: string; version?: string };

const MIT_URL = 'https://github.com/daishin-sakuma/Preflight-Pro/blob/main/LICENSE';
const TRADEMARKS_URL = 'https://github.com/daishin-sakuma/Preflight-Pro/blob/main/TRADEMARKS.md';

export default function LicensesView() {
  // Same flow as the main page (app/page.tsx): the first render after a page
  // load is English so it matches the exported HTML, and the visitor's
  // language is applied right after mount. getLocale() is 'en' until then; on
  // a client-side navigation it is already the language in use.
  const [locale, setLocaleState] = useState<Locale>(getLocale);
  setLocale(locale);
  useEffect(() => {
    const l = detectLocale();
    if (l !== locale) setLocaleState(l);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    // the inline script in app/layout.tsx hid the page for a Japanese visitor:
    // show it once it is in the language it was hidden for
    if (locale === detectLocale()) root.classList.remove('i18n-pending');
  }, [locale]);
  const switchLocale = useCallback((next: Locale) => {
    setLocale(next);
    storeLocale(next);
    setLocaleState(next);
  }, []);

  return (
    <>
      <header className="header">
        <Link className="logo" href="/" title={L('Back to Preflight Pro', 'Preflight Pro に戻る')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logoImg" src="/logo.png" alt={L('Preflight Pro logo', 'Preflight Pro のロゴ')} width={20} height={20} />
          <span className="mark">Preflight Pro</span>
        </Link>
        <div className="headerActions">
          <LangToggle locale={locale} onSwitch={switchLocale} />
        </div>
      </header>
      <main className="uploadWrap single">
        <section className="landing">
          <h1>{L('Licenses', 'ライセンス')}</h1>
          {locale === 'ja' ? (
            <>
              <p>
                Preflight Pro は{' '}
                <a href={MIT_URL} target="_blank" rel="noopener noreferrer">MIT License</a>
                {/* one line: a line break inside JSX text would become a space */}
                {' '}で公開しているオープンソースソフトウェアです。以下のオープンソースのフォント、アイコン、ソフトウェアを利用しており、それぞれに固有のライセンスが適用されます。著作権表示は<a href="/THIRD-PARTY-LICENSES.txt">ライセンス全文</a>に記載しています。
              </p>
              <p>
                Preflight Pro の名称、ロゴ、アイコンは MIT License の対象外です。
                <a href={TRADEMARKS_URL} target="_blank" rel="noopener noreferrer">名称とロゴに関するポリシー</a>をご覧ください。
              </p>
            </>
          ) : (
            <>
              <p>
                Preflight Pro is open source under the{' '}
                <a href={MIT_URL} target="_blank" rel="noopener noreferrer">MIT License</a>.
                It is built with the open-source fonts, icons and software below. Each one remains
                under its own license. The <a href="/THIRD-PARTY-LICENSES.txt">full license texts</a> include
                the copyright notices.
              </p>
              <p>
                The Preflight Pro name, logo and icon are not covered by the MIT License. See the{' '}
                <a href={TRADEMARKS_URL} target="_blank" rel="noopener noreferrer">name and logo policy</a>.
              </p>
            </>
          )}
          {groups.map((g) => (
            <div key={g.id}>
              <h2 id={g.id}>{L(g.title, g.titleJa)}</h2>
              <ul className="licenseList">
                {(g.items as Item[]).map((i) => (
                  <li key={i.name}>
                    <span className="licenseName">
                      <a href={i.url} target="_blank" rel="noopener noreferrer">{i.name}</a>
                      {i.version && <span className="licenseVersion">{i.version}</span>}
                    </span>
                    <span>{L(i.use, i.useJa)}</span>
                    <span className="licenseId">{i.license}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="landingLinks"><Link href="/">{L('Back to Preflight Pro', 'Preflight Pro に戻る')}</Link></p>
        </section>
      </main>
    </>
  );
}
