'use client';

// Body of the licenses page (/licenses, /ja/licenses). The language comes
// from the URL; the page file passes it in.

import Link from 'next/link';
import groups from '@/lib/licenses.json';
import LangToggle from '@/components/LangToggle';
import { L, setLocale, type Locale } from '@/lib/i18n';
import { localePath, REPO_URL } from '@/lib/site';

// both languages come from lib/licenses.json (scripts/gen-licenses.mjs)
type Item = { name: string; use: string; useJa: string; license: string; url: string; version?: string };

const MIT_URL = `${REPO_URL}/blob/main/LICENSE`;
const TRADEMARKS_URL = `${REPO_URL}/blob/main/TRADEMARKS.md`;

export default function LicensesView({ locale }: { locale: Locale }) {
  setLocale(locale); // before any L() below
  const home = localePath(locale, '/');

  return (
    <>
      <header className="header">
        <Link className="logo" href={home} title={L('Back to Preflight Pro', 'Preflight Pro に戻る')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logoImg" src="/logo.png" alt={L('Preflight Pro logo', 'Preflight Pro のロゴ')} width={20} height={20} />
          <span className="mark">Preflight Pro</span>
        </Link>
        <div className="headerActions">
          <LangToggle locale={locale} path="/licenses" />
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
          <p className="landingLinks"><Link href={home}>{L('Back to Preflight Pro', 'Preflight Pro に戻る')}</Link></p>
        </section>
      </main>
    </>
  );
}
