'use client';

// Body of the licenses page (/licenses, /ja/licenses). The language comes
// from the URL; the page file passes it in.

import groups from '@/lib/licenses.json';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import { L, setLocale, type Locale } from '@/lib/i18n';
import { REPO_URL } from '@/lib/site';

// both languages come from lib/licenses.json (scripts/gen-licenses.mjs)
type Item = { name: string; use: string; useJa: string; license: string; url: string; version?: string };

const MIT_URL = `${REPO_URL}/blob/main/LICENSE`;
const TRADEMARKS_URL = `${REPO_URL}/blob/main/TRADEMARKS.md`;

export default function LicensesView({ locale }: { locale: Locale }) {
  setLocale(locale); // before any L() below

  return (
    <>
      <SiteHeader locale={locale} path="/licenses" />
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
        </section>
        <SiteFooter locale={locale} path="/licenses" />
      </main>
    </>
  );
}
