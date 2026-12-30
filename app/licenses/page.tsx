// Third-party notices. The data comes from scripts/gen-licenses.mjs.
import type { Metadata } from 'next';
import Link from 'next/link';
import groups from '@/lib/licenses.json';

export const metadata: Metadata = {
  title: 'Licenses',
  description: 'Fonts, icons, components and libraries used in Preflight Pro, with their licenses.',
  alternates: { canonical: '/licenses' },
};

type Item = { name: string; use: string; license: string; url: string; version?: string };

export default function LicensesPage() {
  return (
    <>
      <header className="header">
        <Link className="logo" href="/" title="Back to Preflight Pro">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="logoImg" src="/logo.png" alt="Preflight Pro logo" width={20} height={20} />
          <span className="mark">Preflight Pro</span>
        </Link>
      </header>
      <main className="uploadWrap single">
        <section className="landing">
          <h1>Licenses</h1>
          <p>
            Preflight Pro is open source under the{' '}
            <a href="https://github.com/daishin-sakuma/Preflight-Pro/blob/main/LICENSE" target="_blank" rel="noopener noreferrer">MIT License</a>.
            It is built with the open-source fonts, icons and software below. Each one remains
            under its own license. The <a href="/THIRD-PARTY-LICENSES.txt">full license texts</a> include
            the copyright notices.
          </p>
          <p>
            The Preflight Pro name, logo and icon are not covered by the MIT License. See the{' '}
            <a href="https://github.com/daishin-sakuma/Preflight-Pro/blob/main/TRADEMARKS.md" target="_blank" rel="noopener noreferrer">name and logo policy</a>.
          </p>
          {groups.map((g) => (
            <div key={g.id}>
              <h2 id={g.id}>{g.title}</h2>
              <ul className="licenseList">
                {(g.items as Item[]).map((i) => (
                  <li key={i.name}>
                    <span className="licenseName">
                      <a href={i.url} target="_blank" rel="noopener noreferrer">{i.name}</a>
                      {i.version && <span className="licenseVersion">{i.version}</span>}
                    </span>
                    <span>{i.use}</span>
                    <span className="licenseId">{i.license}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="landingLinks"><Link href="/">Back to Preflight Pro</Link></p>
        </section>
      </main>
    </>
  );
}
