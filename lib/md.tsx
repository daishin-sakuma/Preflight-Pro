// A small Markdown subset for the guide articles (content/guides). Rendered at
// build time; no dependency and no raw HTML.
//
//   blank line            separates blocks
//   ### Heading           sub-heading (h3; section headings are data)
//   - item                bulleted list          1. item   numbered list
//   | a | b |             table, first row is the header ("|---|" rows are skipped)
//   > text                note
//   ![figure:name]        a diagram from components/GuideFigures.tsx
//   **bold**  `code`  [text](/guide/bleed)  [text](https://…)
//
// Site links are written as language-independent paths and resolved to the
// language of the article.

import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Locale } from './i18n';
import { localePath } from './site';

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

export function inline(text: string, locale: Locale): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const [, label, href] = link;
      if (href.startsWith('/')) {
        const [path, hash = ''] = href.split('#');
        return <Link key={i} href={localePath(locale, path) + (hash ? `#${hash}` : '')}>{label}</Link>;
      }
      if (href.startsWith('#')) return <a key={i} href={href}>{label}</a>;
      return <a key={i} href={href} target="_blank" rel="noopener noreferrer">{label}</a>;
    }
    return part;
  });
}

// plain text of an inline string (for structured data and descriptions)
export function plain(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1');
}

const cells = (row: string): string[] =>
  row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

export function Markdown({ source, locale, figure }: {
  source: string;
  locale: Locale;
  figure?: (name: string) => ReactNode;
}) {
  const blocks = source.trim().split(/\n\s*\n/);
  return (
    <>
      {blocks.map((block, i) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const first = lines[0] ?? '';
        const fig = /^!\[figure:([\w-]+)\]$/.exec(first);
        if (fig) return <div key={i}>{figure?.(fig[1])}</div>;
        if (first.startsWith('### ')) return <h3 key={i}>{inline(first.slice(4), locale)}</h3>;
        if (lines.every((l) => l.startsWith('- '))) {
          return <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2), locale)}</li>)}</ul>;
        }
        if (lines.every((l) => /^\d+\.\s/.test(l))) {
          return <ol key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\.\s/, ''), locale)}</li>)}</ol>;
        }
        if (lines.every((l) => l.startsWith('|'))) {
          const rows = lines.filter((l) => !/^\|[\s:|-]+\|?$/.test(l)).map(cells);
          const [head, ...body] = rows;
          return (
            <div className="tableWrap" key={i}>
              <table>
                <thead><tr>{head.map((c, j) => <th key={j} scope="col">{inline(c, locale)}</th>)}</tr></thead>
                <tbody>
                  {body.map((r, j) => (
                    <tr key={j}>{r.map((c, k) => (k === 0
                      ? <th key={k} scope="row">{inline(c, locale)}</th>
                      : <td key={k}>{inline(c, locale)}</td>))}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (lines.every((l) => l.startsWith('> '))) {
          return <p className="note" key={i}>{inline(lines.map((l) => l.slice(2)).join(' '), locale)}</p>;
        }
        // Japanese is written without spaces: joining wrapped source lines with
        // one would leave a gap in the sentence
        return <p key={i}>{inline(lines.join(locale === 'ja' ? '' : ' '), locale)}</p>;
      })}
    </>
  );
}
