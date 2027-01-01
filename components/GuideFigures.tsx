// Diagrams for the guide articles, drawn as inline SVG so they follow the
// theme and stay sharp. Colours of the guides match the app's 2D proof.

import type { ReactNode } from 'react';
import type { Locale } from '@/lib/i18n';

function Figure({ caption, children, label, height = 360 }: {
  caption: string; label: string; children: ReactNode;
  /** Height of the drawing in its own units (the width is always 640). */
  height?: number;
}) {
  return (
    <figure className="figure">
      <svg viewBox={`0 0 640 ${height}`} role="img" aria-label={label}>{children}</svg>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

// a label with a leader line to the thing it names
function Callout({ x, y, tx, ty, text, anchor = 'start' }: {
  x: number; y: number; tx: number; ty: number; text: string; anchor?: 'start' | 'end';
}) {
  return (
    <g>
      <path className="figLeader" d={`M${x} ${y}L${tx} ${ty}`} />
      <circle className="figDot" cx={x} cy={y} r="2.5" />
      <text className="figText" x={tx + (anchor === 'start' ? 8 : -8)} y={ty + 4} textAnchor={anchor}>{text}</text>
    </g>
  );
}

function BleedFigure({ ja }: { ja: boolean }) {
  // page 210×297 scaled ×0.9 → 189×267; bleed 3mm → 2.7 (drawn ×4 wider so it reads)
  const b = 11;                       // bleed width as drawn
  const x = 170, y = 46, w = 189, h = 267;   // left of centre: the labels on the right are longer
  return (
    <Figure
      label={ja ? '塗り足し、仕上がり線、文字安全域の位置関係' : 'Bleed, trim line and safe area on a page'}
      caption={ja
        ? '絵柄は仕上がり線の外側 3mm まで伸ばし、文字は内側 3mm より中に収めます (幅は見やすいよう誇張しています)。'
        : 'Artwork runs 3 mm (1/8 in) past the trim line; text stays at least 3 mm inside it. Widths are exaggerated for clarity.'}
    >
      <rect className="figBleed" x={x - b} y={y - b} width={w + 2 * b} height={h + 2 * b} />
      <rect className="figPaper" x={x} y={y} width={w} height={h} />
      <rect className="figArt" x={x} y={y} width={w} height={86} />
      <rect className="figArtBleed" x={x - b} y={y - b} width={w + 2 * b} height={b} />
      <rect className="figArtBleed" x={x - b} y={y} width={b} height={86} />
      <rect className="figArtBleed" x={x + w} y={y} width={b} height={86} />
      <path className="figLine" d={`M${x + 24} ${y + 130}h120M${x + 24} ${y + 150}h141M${x + 24} ${y + 170}h96M${x + 24} ${y + 206}h141M${x + 24} ${y + 226}h110`} />
      <rect className="figSafe" x={x + b} y={y + b} width={w - 2 * b} height={h - 2 * b} />
      <rect className="figTrim" x={x} y={y} width={w} height={h} />
      <Callout x={x - b / 2} y={y + 150} tx={120} ty={150} anchor="end" text={ja ? '塗り足し (3mm)' : 'Bleed (3 mm)'} />
      <Callout x={x + w + b / 2} y={y + 40} tx={420} ty={70} text={ja ? '絵柄は塗り足しまで伸ばす' : 'Artwork fills the bleed'} />
      <Callout x={x + w} y={y + 150} tx={420} ty={150} text={ja ? '仕上がり線 (断裁位置)' : 'Trim line (cut)'} />
      <Callout x={x + w - b} y={y + 230} tx={420} ty={230} text={ja ? '文字安全域' : 'Safe area'} />
    </Figure>
  );
}

function OverprintFigure({ ja }: { ja: boolean }) {
  const panel = (ox: number, title: string, children: ReactNode) => (
    <g transform={`translate(${ox} 0)`}>
      <text className="figTitle" x="140" y="44" textAnchor="middle">{title}</text>
      <rect className="figPaper" x="30" y="64" width="220" height="220" />
      {children}
    </g>
  );
  return (
    <Figure
      height={308}
      label={ja ? 'ノックアウトとオーバープリントの違い' : 'Knockout compared with overprint'}
      caption={ja
        ? 'ノックアウト (左) は下の色を抜いて刷り、オーバープリント (右) は重ねて刷ります。白は「インキなし」なので、重ねると消えます。'
        : 'Knockout (left) removes the ink underneath; overprint (right) prints on top of it. White is “no ink”, so an overprinting white object disappears.'}
    >
      {panel(20, ja ? 'ノックアウト (抜き)' : 'Knockout', (
        <>
          <rect className="figCyan" x="30" y="64" width="220" height="220" />
          <circle className="figYellow" cx="105" cy="174" r="46" />
          <text className="figWhiteText" x="185" y="186" textAnchor="middle">{ja ? '白' : 'Aa'}</text>
        </>
      ))}
      {panel(340, ja ? 'オーバープリント (ノセ)' : 'Overprint', (
        <>
          <rect className="figCyan" x="30" y="64" width="220" height="220" />
          <circle className="figGreen" cx="105" cy="174" r="46" />
          <text className="figGhostText" x="185" y="186" textAnchor="middle">{ja ? '白' : 'Aa'}</text>
        </>
      ))}
    </Figure>
  );
}

function ResolutionFigure({ ja }: { ja: boolean }) {
  const grid = (ox: number, n: number, size: number) => {
    const cell = size / n;
    const out: ReactNode[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      out.push(<rect key={`${i}-${j}`} className={(i + j) % 2 ? 'figPxA' : 'figPxB'} x={ox + i * cell} y={190 - size / 2 + j * cell} width={cell} height={cell} />);
    }
    return out;
  };
  return (
    <Figure
      label={ja ? '同じ画像を大きく配置すると実効解像度が下がる' : 'The same image placed larger has a lower effective resolution'}
      caption={ja
        ? '画素数は同じでも、2倍の大きさで配置すると実効解像度は半分になります (350ppi → 175ppi)。'
        : 'The pixel count does not change, so placing an image at twice the size halves its effective resolution (300 ppi → 150 ppi).'}
    >
      <text className="figTitle" x="150" y="44" textAnchor="middle">{ja ? '100% で配置 — 350ppi' : 'Placed at 100% — 300 ppi'}</text>
      {grid(90, 8, 120)}
      <rect className="figFrame" x="90" y="130" width="120" height="120" />
      <text className="figTitle" x="450" y="44" textAnchor="middle">{ja ? '200% で配置 — 175ppi' : 'Placed at 200% — 150 ppi'}</text>
      {grid(330, 8, 240)}
      <rect className="figFrame" x="330" y="70" width="240" height="240" />
    </Figure>
  );
}

const FIGURES: Record<string, (p: { ja: boolean }) => ReactNode> = {
  bleed: BleedFigure,
  overprint: OverprintFigure,
  resolution: ResolutionFigure,
};

export function guideFigure(name: string, locale: Locale): ReactNode {
  const F = FIGURES[name];
  if (!F) throw new Error(`Unknown guide figure: ${name}`);
  return <F ja={locale === 'ja'} />;
}
