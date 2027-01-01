import type { Guide } from './types';

export const hairlines: Guide = {
  slug: 'hairlines',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['rich-black', 'font-embedding', 'print-ready-checklist'],

  en: {
    title: 'Hairlines: the minimum line weight for print',
    metaTitle: 'Minimum Line Weight for Print: Why Hairlines Disappear',
    description:
      'Lines thinner than about 0.25 pt can break up or vanish on press. The minimum weights to use, where hairlines come from, and how to find them in a PDF.',
    lead:
      'A line that looks fine on screen and on an office printer can all but disappear on a press. As a rule, keep every line at **0.25 pt (about 0.09 mm) or thicker**, and thicker still if the line is a tint, a color made of several inks, or white on a dark background.',
    sections: [
      {
        id: 'why',
        heading: 'Why thin lines disappear',
        body: `
A screen cannot show anything thinner than one pixel, so it draws every thin line at one pixel, and an office printer does much the same. A platesetter works at 2400 dpi or more: it reproduces a 0.1 pt line at its real width, which is thinner than the ink and paper can hold reliably. The line prints broken, faint, or not at all.

The classic hairline is a path with a stroke weight of zero, or a path that has a fill but no stroke. Both are drawn "as thin as the device can manage", which means visible on screen and almost invisible on a plate.
`,
      },
      {
        id: 'minimum',
        heading: 'Minimum weights',
        body: `
| Line | Minimum |
|---|---|
| Solid line in one ink (for example K100) | 0.25 pt (0.09 mm) |
| Line in a tint, or in a color made of several inks | 0.5 pt |
| White (reversed) line on a dark background | 0.5 pt or more |

Many Japanese print shops state 0.3 pt (0.1 mm) as their minimum. Check the shop's guide and use whichever figure is larger.

A tinted line is printed as a row of halftone dots and a multi-ink line depends on the plates lining up, so both need more width than a solid one. A reversed line is eaten into from both sides by the surrounding ink.
`,
      },
      {
        id: 'sources',
        heading: 'Where hairlines come from',
        body: `
- **Scaling.** A logo or diagram reduced to 20% has strokes one fifth as thick if "Scale Strokes & Effects" is on.
- **CAD drawings, charts and maps** exported with the thinnest pen setting.
- **Paths with a fill and no stroke**, left behind when a shape is cut or expanded.
- **Very light typefaces at small sizes**, which behave like hairlines even though they are text.
`,
      },
      {
        id: 'check',
        heading: 'How to find them',
        body: `
- **Preflight Pro** — drop the file on the [preflight tool](/). It measures every stroke at its printed width, after all scaling, counts the ones thinner than 0.25 pt and marks them on the proof. Lines in crop marks outside the bleed are left out.
- **Acrobat Pro** — Print Production > Fix Hairlines finds lines below a width you choose and can thicken them.
- **Illustrator** — select one thin line and use Select > Same > Stroke Weight, then set a new weight for all of them.
`,
      },
    ],
    faq: [
      {
        q: 'What is the thinnest line I can print?',
        a: 'For a solid line in a single ink, 0.25 pt is the usual minimum and many shops ask for 0.3 pt. Use at least 0.5 pt for tints, multi-ink colors and white lines on dark backgrounds.',
      },
      {
        q: 'Why did the line show on my proof but not in the final print?',
        a: 'Office printers and screens thicken very thin lines to one device pixel. The press reproduces the real width, which was too thin to hold ink.',
      },
      {
        q: 'Does this apply to digital printing too?',
        a: 'Yes, though the exact limit depends on the device. The same minimums are a safe guide.',
      },
    ],
  },

  ja: {
    title: '極細線（ヘアライン）：印刷で線が消える理由と最小の線幅',
    metaTitle: '印刷できる線の太さは？極細線（ヘアライン）が消える理由と確認方法',
    description:
      '0.25pt より細い線は、印刷でかすれたり消えたりします。線幅の目安、ヘアラインができる原因、PDF や Illustrator の中から細すぎる線を見つける方法を解説します。',
    lead:
      '画面や事務用プリンターでは問題なく見える線が、印刷ではほとんど消えてしまうことがあります。線幅は **0.25pt（約 0.09mm）以上**を基本とし、網点の線、掛け合わせの色の線、濃い背景の白抜きの線は、さらに太くします。',
    sections: [
      {
        id: 'why',
        heading: '細い線が消える理由',
        body: `
画面は 1 ピクセルより細いものを表示できないので、細い線はすべて 1 ピクセルで描かれます。事務用プリンターもほぼ同じです。これに対して、印刷用の版を出力する機械は 2400dpi 以上の精度があり、0.1pt の線を本当にその細さで再現します。これはインキと紙が安定して保てる太さを下回るため、線が途切れたり、かすれたり、消えたりします。

典型的なヘアラインは、線幅が 0 のパスや、「塗り」だけを設定して「線」を設定していないパスです。どちらも「出力機が描けるいちばん細い線」として処理されるため、画面では見えても、版の上ではほとんど見えなくなります。
`,
      },
      {
        id: 'minimum',
        heading: '線幅の目安',
        body: `
| 線の種類 | 最小の目安 |
|---|---|
| 1 色ベタの線（K100 など） | 0.25pt（約 0.09mm） |
| 網点の線、掛け合わせの色の線 | 0.5pt |
| 濃い背景の白抜きの線 | 0.5pt 以上 |

日本の印刷所では、0.3pt（約 0.1mm）以上を基準にしているところが多くあります。入稿先のガイドを確認し、大きいほうの値に合わせてください。

網点の線は点の並びとして刷られ、掛け合わせの線は版どうしの位置が合っていることが前提になるため、ベタの線より太さが必要です。白抜きの線は、まわりのインキに両側からつぶされます。
`,
      },
      {
        id: 'sources',
        heading: 'ヘアラインができる原因',
        body: `
- **縮小。** 「線幅と効果を拡大・縮小」がオンの状態でロゴや図版を 20% に縮小すると、線幅も 5 分の 1 になります。
- **CAD の図面、グラフ、地図。** いちばん細い線の設定のまま書き出されていることがあります。
- **「塗り」だけで「線」のないパス。** 図形を切断したり分割したりしたあとに残ります。
- **小さなサイズの細い書体。** 文字であっても、線としてはヘアラインと同じ状態になります。
`,
      },
      {
        id: 'check',
        heading: '細すぎる線を見つける方法',
        body: `
- **Preflight Pro** — [入稿データチェック](/)にファイルをドロップします。すべての線について、拡大・縮小を反映した印刷時の太さを調べ、0.25pt 未満の線の本数を数えて、校正画面にその場所を示します。塗り足しの外側にあるトンボの線は対象外です。
- **Acrobat Pro** — 「印刷工程」→「ヘアラインを修正」で、指定した太さより細い線を検出し、太くすることもできます。
- **Illustrator** — 細い線を 1 本選び、「選択」→「共通」→「線幅」で同じ太さの線をまとめて選択して、線幅を変更します。
`,
      },
    ],
    faq: [
      {
        q: '印刷できるいちばん細い線は、どのくらいですか？',
        a: '1 色ベタの線なら 0.25pt が一般的な下限で、0.3pt 以上を求める印刷所も多くあります。網点の線、掛け合わせの線、白抜きの線は 0.5pt 以上にしてください。',
      },
      {
        q: '校正刷りでは見えていた線が、本番では消えました。なぜですか？',
        a: '事務用プリンターや画面は、ごく細い線を 1 ピクセルの太さに太らせて表示します。印刷では本来の太さが再現されるため、インキが乗らなかったと考えられます。',
      },
      {
        q: 'オンデマンド印刷でも同じですか？',
        a: 'はい。具体的な限界は機械によって異なりますが、同じ目安で作っておけば安全です。',
      },
    ],
  },
};
