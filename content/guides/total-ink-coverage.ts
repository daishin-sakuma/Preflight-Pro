import type { Guide } from './types';

export const totalInkCoverage: Guide = {
  slug: 'total-ink-coverage',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['rich-black', 'rgb-vs-cmyk', 'print-ready-checklist'],

  en: {
    title: 'Total ink coverage (TAC): limits and how to check a file',
    metaTitle: 'Total Ink Coverage (TAC): Check a PDF Online and the Limits',
    description:
      'What total ink coverage is, the limits print shops set for coated and uncoated paper, what happens above them, and how to find and fix heavy areas in a PDF or image.',
    lead:
      'Total ink coverage — also called total area coverage (TAC) or the ink limit — is the sum of the cyan, magenta, yellow and black percentages at one spot on the page. It can reach 400%, but paper cannot take that much ink. Most shops set a limit of **about 300%** for coated paper and less for uncoated.',
    sections: [
      {
        id: 'what',
        heading: 'What total ink coverage is',
        body: `
Every color in a print file is four numbers. A deep navy of C100 M80 Y20 K40 has a total of 100 + 80 + 20 + 40 = **240%**. A black made of C100 M100 Y100 K100 has 400%: every plate lays down a solid layer on the same spot.

The limit is about the wettest point on the page, not the average. One small logo at 380% is a problem even if the rest of the page is nearly empty.
`,
      },
      {
        id: 'limits',
        heading: 'Typical limits',
        body: `
| Paper and process | Typical limit |
|---|---|
| Coated paper, sheet-fed offset | 300–350% |
| Uncoated paper | 250–300% |
| Newsprint | 220–240% |

The figure belongs to the printing condition, so it comes from the shop, or from the color profile the shop names: Japan Color 2001 Coated is built for 350%, ISO Coated v2 (FOGRA39) for 330%, U.S. Web Coated (SWOP) v2 for 300%. Many online printers ask for 300% or less whatever the profile.
`,
      },
      {
        id: 'problems',
        heading: 'What happens above the limit',
        body: `
- **The ink does not dry in time.** Sheets are stacked straight off the press, and wet ink transfers to the back of the sheet above (set-off).
- **Sheets stick together** (blocking), and the surface tears when they are separated.
- **Detail fills in.** Shadows turn into a flat, muddy dark.
- **Cutting and folding are delayed or leave marks.**

A shop may reject the file, reduce the ink itself, or print it as it is and leave the risk with you.
`,
      },
      {
        id: 'sources',
        heading: 'Where too much ink comes from',
        body: `
- **Four-color black** — C100 M100 Y100 K100 used as "the blackest black", or the registration swatch used as a color. See [rich black and 4-color black](/guide/rich-black).
- **RGB black converted automatically**, which becomes a heavy four-ink mix. See [RGB vs CMYK](/guide/rgb-vs-cmyk).
- **Dark photos** converted with a profile that allows more ink than the paper you are printing on.
- **Stacked dark colors** with Multiply or overprint, where the inks of both objects add up.
`,
      },
      {
        id: 'check',
        heading: 'How to check total ink coverage',
        body: `
- **Preflight Pro** — drop the file on the [preflight tool](/) and choose the ink limit (250–350%). Fills, strokes and text are judged exactly from the CMYK values in the file, and every color over the limit is listed and marked on the proof. For photos and other images it shows an estimate as a heat map over the page, so you can see where the dark areas are. That estimate comes from a standard coated-paper separation of the rendered page, not from the ink values stored in a CMYK image, so confirm the darkest areas in the source file.
- **Acrobat Pro** — Print Production > Output Preview > tick "Total Area Coverage" and enter the limit. Areas above it are highlighted.
- **Photoshop** — open the Info panel, set one readout to "Total Ink", and move the pointer over the darkest areas.
- **InDesign** — Window > Output > Separations Preview, set View to "Ink Limit".
`,
      },
      {
        id: 'fix',
        heading: 'How to reduce it',
        body: `
- **Flat colors** — change the numbers. Replace 400% black with K100 for text and thin lines, or with a rich black such as C40 M40 Y40 K100 (220%) for large areas.
- **Photos** — in Photoshop, use Edit > Convert to Profile with the profile for your paper. The profile limits the ink while keeping the image looking the same. An image that is already CMYK can be converted the same way, from the profile it was made with to the one for your paper.
- **Overlapping objects** — check the blend modes and overprint settings of dark objects that sit on top of each other.
`,
      },
    ],
    faq: [
      {
        q: 'Is 300% total ink coverage always safe?',
        a: 'It is the most common limit for coated paper, and a file that stays under it is accepted almost everywhere. Uncoated paper and newsprint need less. The shop\'s own figure is the one that counts.',
      },
      {
        q: 'What is the difference between TAC, TIC and ink limit?',
        a: 'Nothing. Total area coverage (TAC), total ink coverage (TIC), total ink limit and "ink density" in some shops\' guides all mean the sum of the four ink percentages.',
      },
      {
        q: 'Does a high TAC matter for digital printing?',
        a: 'Less, because toner and inkjet inks are fixed differently, but many digital presses still set a limit. Ask the shop.',
      },
      {
        q: 'Can I check ink coverage without Acrobat Pro or Photoshop?',
        a: 'Yes. Preflight Pro checks it in the browser: exactly for vector colors, and as an estimate with a heat map for images.',
      },
    ],
  },

  ja: {
    title: '総インキ量（TAC）とは：上限の目安と確認方法',
    metaTitle: '総インキ量（TAC値）を無料で確認する方法｜上限の目安と下げ方',
    description:
      '総インキ量（インキ総量・TAC）の意味、コート紙や上質紙での上限の目安、超えたときに起きるトラブル、PDF や画像でインキ量の多い箇所を確認して直す方法を解説します。',
    lead:
      '総インキ量（インキ総量、TAC）とは、紙面のある 1 点に重なる C・M・Y・K の網点％の合計です。最大で 400% になりますが、紙はそれだけのインキを受け止められません。多くの印刷所では、コート紙で **300% 前後**、上質紙などではそれより低い値を上限としています。',
    sections: [
      {
        id: 'what',
        heading: '総インキ量とは',
        body: `
印刷データの色は、どれも 4 つの数値でできています。たとえば濃い紺の C100 M80 Y20 K40 は、100 + 80 + 20 + 40 = **240%** です。C100 M100 Y100 K100 の黒は 400% で、4 つの版すべてが同じ場所にベタを刷ることになります。

上限が問題にするのは、紙面全体の平均ではなく、いちばんインキが多い 1 点です。紙面のほとんどが白でも、380% の小さなロゴが 1 つあれば指摘の対象になります。
`,
      },
      {
        id: 'limits',
        heading: '上限の目安',
        body: `
| 用紙・印刷方式 | 上限の目安 |
|---|---|
| コート紙・マットコート紙（枚葉オフセット） | 300〜350% |
| 上質紙などの非塗工紙 | 250〜300% |
| 新聞用紙 | 220〜240% |

上限は印刷の条件によって決まるので、印刷所の指定か、指定されたカラープロファイルに従います。Japan Color 2001 Coated は 350% を前提に作られていますが、ネット印刷では「300% 以下」や「350% 以下」のように、印刷所ごとに基準が決められています。
`,
      },
      {
        id: 'problems',
        heading: '上限を超えると起きること',
        body: `
- **インキが乾かない。** 刷った紙はすぐに積み重ねられるため、乾いていないインキが上の紙の裏に付きます（裏移り）。
- **紙どうしが貼り付く**（ブロッキング）。はがすときに印刷面が傷みます。
- **暗部がつぶれる。** シャドウの階調がなくなり、濁った暗い面になります。
- **断裁や折りなどの後加工が遅れる、または跡が付く。**

印刷所の対応はさまざまです。データ不備として差し戻されることもあれば、印刷所側でインキ量を調整することも、そのまま印刷されてトラブルは自己責任になることもあります。
`,
      },
      {
        id: 'sources',
        heading: 'インキ量が多くなる原因',
        body: `
- **4色ベタ** — 「いちばん濃い黒」のつもりで C100 M100 Y100 K100 を使っている、またはレジストレーションカラーを色として使っている。詳しくは[リッチブラックと4色ベタ](/guide/rich-black)をご覧ください。
- **RGB の黒が自動で変換された** — 4 色を多く含む黒になります。詳しくは[RGB と CMYK](/guide/rgb-vs-cmyk)をご覧ください。
- **暗い写真** — 実際に刷る紙より多くのインキを許すプロファイルで変換されている。
- **濃い色の重なり** — 乗算やオーバープリントで重ねると、両方のインキが足し合わされます。
`,
      },
      {
        id: 'check',
        heading: '総インキ量の確認方法',
        body: `
- **Preflight Pro** — [入稿データチェック](/)にファイルをドロップし、インキ上限（250〜350%）を選びます。塗り、線、文字は、データに書かれている CMYK の値から正確に判定し、上限を超える色を一覧と校正画面に表示します。写真などの画像は、暗い部分がどこにあるかを推定してヒートマップで示します。この推定は、描画したページを標準的なコート紙向けの設定で分版したもので、CMYK 画像に保存されている値そのものではありません。いちばん暗い部分は元のデータでも確かめてください。
- **Acrobat Pro** — 「印刷工程」→「出力プレビュー」で「領域全体をカバー」にチェックを入れ、上限の値を入力します。超えている部分がハイライト表示されます。
- **Photoshop** — 情報パネルの表示のひとつを「インキの総使用量」にして、暗い部分にポインターを合わせます。
- **InDesign** — 「ウィンドウ」→「出力」→「分版」で、表示を「インキ限定」にします。
`,
      },
      {
        id: 'fix',
        heading: 'インキ量を減らす方法',
        body: `
- **ベタ塗りの色** — 数値を変更します。400% の黒は、文字や細い線なら K100 に、広い面なら C40 M40 Y40 K100（220%）のようなリッチブラックに置き換えます。
- **写真** — Photoshop の「編集」→「プロファイル変換」で、用紙に合ったプロファイルに変換します。プロファイルが見た目を保ったままインキ量を制限します。すでに CMYK の画像も、作成時のプロファイルから用紙に合ったプロファイルへ変換すれば抑えられます。
- **重なったオブジェクト** — 濃い色どうしが重なっている部分の描画モードとオーバープリントの設定を確認します。
`,
      },
    ],
    faq: [
      {
        q: '総インキ量は 300% 以下なら安心ですか？',
        a: 'コート紙ではもっとも一般的な上限で、300% 以下ならほとんどの印刷所で受け付けられます。上質紙や新聞用紙では、さらに低い値が必要です。最終的には入稿先の基準に従ってください。',
      },
      {
        q: '「インキ総量」「TAC」「濃度」は同じ意味ですか？',
        a: 'はい。総インキ量、インキ総量、TAC（Total Area Coverage）、印刷所のガイドにある「インクの濃度」「色の掛け合わせ」の上限は、どれも 4 色の％の合計を指しています。',
      },
      {
        q: 'オンデマンド印刷でも総インキ量は関係ありますか？',
        a: 'トナーやインクジェットはインキの定着のしかたが違うため影響は小さくなりますが、上限を設けている印刷所はあります。入稿先に確認してください。',
      },
      {
        q: 'Acrobat Pro や Photoshop がなくても確認できますか？',
        a: 'はい。Preflight Pro ならブラウザだけで確認できます。ベクターの色は正確に判定し、画像は推定値をヒートマップで表示します。',
      },
    ],
  },
};
