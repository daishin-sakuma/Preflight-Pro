import type { Guide } from './types';

export const pdfX: Guide = {
  slug: 'pdf-x',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['font-embedding', 'rgb-vs-cmyk', 'overprint'],

  en: {
    title: 'PDF/X-1a and PDF/X-4: which one to send to a printer',
    metaTitle: 'PDF/X-1a vs PDF/X-4: Which PDF Standard for Printing?',
    description:
      'What the PDF/X standards guarantee, how PDF/X-1a and PDF/X-4 differ in color and transparency, which one to choose, and how to tell which your file is.',
    lead:
      'PDF/X is a family of ISO standards for PDFs that are exchanged for printing. A PDF/X file promises the things a printer needs: fonts embedded, page boxes set, and the intended printing condition declared. **PDF/X-1a** is the strict, flattened, CMYK-only version. **PDF/X-4** keeps transparency and color management live. Send whichever the shop asks for; if it accepts both, PDF/X-4 usually gives the better result.',
    sections: [
      {
        id: 'compare',
        heading: 'PDF/X-1a and PDF/X-4 compared',
        body: `
| | PDF/X-1a | PDF/X-4 |
|---|---|---|
| Color | CMYK and spot colors only | CMYK and spot, plus RGB and Lab with profiles |
| Transparency | Not allowed — flattened on export | Kept live |
| Layers | Not allowed | Allowed |
| Fonts | Must be embedded | Must be embedded |
| Output intent | Required | Required |
| PDF version | 1.3 (X-1a:2001) or 1.4 (X-1a:2003) | 1.6 |

PDF/X-3 sits between the two: like X-1a it has no transparency, but it allows color-managed RGB. It is used less often today.
`,
      },
      {
        id: 'x1a',
        heading: 'PDF/X-1a: safe everywhere',
        body: `
Because everything is already CMYK and nothing is transparent, a PDF/X-1a file prints the same on any workflow, including old ones. That is why many shops still name it as their standard.

The price is flattening. Drop shadows, soft edges and anything with opacity are converted on export into a patchwork of opaque pieces. Two side effects are common:

- **Thin white lines on screen** where the pieces meet. They are usually a display artifact and do not print, but they are alarming to see.
- **Text near transparent objects** can be turned into outlines or into an image, and looks slightly heavier or softer than the rest.
`,
      },
      {
        id: 'x4',
        heading: 'PDF/X-4: transparency kept',
        body: `
PDF/X-4 leaves transparency for the shop's system to render at its full resolution, which avoids flattening artifacts. It can also carry RGB images with their profiles, so that the conversion to CMYK happens once, for the actual press.

It needs a workflow that handles live transparency correctly. Current systems do, but not every shop accepts it, so check first.
`,
      },
      {
        id: 'intent',
        heading: 'The output intent',
        body: `
Every PDF/X file names an output intent: the printing condition it was prepared for, such as "Japan Color 2001 Coated" or "FOGRA39". It tells the shop what the CMYK numbers in the file are supposed to look like. Pick the one the shop specifies when you export; an intent for a different paper is a sign that the colors and the [ink limit](/guide/total-ink-coverage) may not fit the job.
`,
      },
      {
        id: 'export',
        heading: 'How to export and how to check',
        body: `
- **InDesign / Illustrator** — choose the "[PDF/X-1a:2001]" or "[PDF/X-4:2008]" preset when exporting or saving as Adobe PDF, then set the bleed under Marks and Bleeds and the destination profile under Output.
- **Affinity** — choose "PDF/X-1a" or "PDF/X-4" in the export dialog.
- **Check a file** — drop it on the [preflight tool](/). Preflight Pro reports the PDF/X version the file declares, its output intent and its PDF version, and tells you whether transparency is used. It also checks the things the label promises, such as RGB objects and fonts that are not embedded.
- **In Acrobat** — the Standards panel appears in the navigation pane for a file that claims PDF/X conformance. Acrobat Pro's Preflight can verify the claim.
`,
      },
    ],
    faq: [
      {
        q: 'Which should I use, PDF/X-1a or PDF/X-4?',
        a: 'Use the one the print shop names. If it accepts both, choose PDF/X-4 for designs with transparency, drop shadows or gradients, and PDF/X-1a when you want the most conservative file.',
      },
      {
        q: 'What are the thin white lines in my PDF/X-1a file?',
        a: 'They are seams between the pieces created when transparency was flattened. In most cases they only show on screen, and disappear if you turn off "Smooth line art" in Acrobat\'s Page Display preferences. Ask the shop if you are unsure.',
      },
      {
        q: 'Is a PDF/X file guaranteed to print correctly?',
        a: 'No. PDF/X covers the technical exchange: fonts, color spaces, boxes. It says nothing about bleed width, image resolution, ink coverage or overprint mistakes. Those still need a preflight check.',
      },
    ],
  },

  ja: {
    title: 'PDF/X-1a と PDF/X-4 の違いと、入稿でどちらを選ぶか',
    metaTitle: 'PDF/X-1a と PDF/X-4 の違い｜入稿用 PDF はどちらで書き出す？',
    description:
      '印刷用 PDF の規格である PDF/X が保証すること、PDF/X-1a と PDF/X-4 の色と透明の扱いの違い、どちらで入稿すべきか、手元の PDF の規格を確認する方法を解説します。',
    lead:
      'PDF/X は、印刷用のデータをやり取りするための PDF の ISO 規格です。PDF/X に準拠したファイルは、フォントの埋め込み、ページボックスの設定、想定する印刷条件の記載といった、印刷に必要な条件を満たしています。**PDF/X-1a** は、透明を分割・統合し、色を CMYK と特色に限定した厳格な規格です。**PDF/X-4** は、透明とカラーマネジメントを保ったまま渡せる規格です。入稿先が指定するほうを選び、どちらも可能な場合は、PDF/X-4 のほうがきれいに仕上がることが多くなります。',
    sections: [
      {
        id: 'compare',
        heading: 'PDF/X-1a と PDF/X-4 の比較',
        body: `
| | PDF/X-1a | PDF/X-4 |
|---|---|---|
| 色 | CMYK と特色のみ | CMYK と特色に加え、プロファイル付きの RGB・Lab も可 |
| 透明 | 不可（書き出し時に分割・統合） | 保持 |
| レイヤー | 不可 | 可 |
| フォント | 埋め込み必須 | 埋め込み必須 |
| 出力インテント | 必須 | 必須 |
| PDF のバージョン | 1.3（X-1a:2001） | 1.6 |

PDF/X-3 は両者の中間にあたり、X-1a と同じく透明は使えませんが、カラーマネジメントされた RGB を含められます。現在はあまり使われていません。
`,
      },
      {
        id: 'x1a',
        heading: 'PDF/X-1a：どこでも通る',
        body: `
すべてが CMYK で、透明も含まないため、PDF/X-1a のファイルは古い環境も含め、どの工程でも同じ結果になります。今も多くの印刷所が標準の入稿形式としているのはこのためです。

その代わりに、透明の分割・統合が行われます。ドロップシャドウ、ぼかし、不透明度を設定したオブジェクトは、書き出しのときに不透明な断片の集まりに変換されます。よく見られる影響は次の 2 つです。

- **画面に細い白い線が見える。** 断片の境目に現れます。多くは表示上の現象で印刷には出ませんが、見つけると不安になります。
- **透明オブジェクトの近くの文字が変わる。** アウトライン化や画像化が行われ、ほかの文字よりわずかに太く、または甘く見えることがあります。
`,
      },
      {
        id: 'x4',
        heading: 'PDF/X-4：透明を保持する',
        body: `
PDF/X-4 では、透明の処理を印刷所の出力システムに任せます。出力機の解像度で処理されるため、分割・統合による影響を避けられます。RGB の画像をプロファイル付きのまま含めることもでき、CMYK への変換を実際の印刷条件に合わせて 1 回だけ行えます。

透明を正しく処理できる出力環境が必要です。現在のシステムは対応していますが、すべての印刷所が受け付けているわけではないので、事前に確認してください。
`,
      },
      {
        id: 'intent',
        heading: '出力インテント',
        body: `
PDF/X のファイルには、必ず出力インテントが記載されています。これは、「Japan Color 2001 Coated」のように、そのデータが想定している印刷条件を示すものです。ファイルの中の CMYK の数値がどんな色を意図しているかを、印刷所に伝えます。書き出すときは、入稿先が指定するものを選びます。用紙の違うインテントが付いている場合は、色や[総インキ量](/guide/total-ink-coverage)が印刷条件に合っていないおそれがあります。
`,
      },
      {
        id: 'export',
        heading: '書き出し方と確認方法',
        body: `
- **Illustrator / InDesign** — Adobe PDF で保存または書き出すときに、プリセットの「[PDF/X-1a:2001 (日本)]」または「[PDF/X-4:2008 (日本)]」を選びます。続けて「トンボと裁ち落とし」で塗り足しを、「出力」で出力先のプロファイルを設定します。
- **ファイルを確認する** — [入稿データチェック](/)にドロップします。Preflight Pro は、ファイルに記載されている PDF/X のバージョン、出力インテント、PDF のバージョン、透明の使用の有無を報告します。あわせて、RGB のオブジェクトや埋め込まれていないフォントなど、規格が前提とする内容も確認します。
- **Acrobat** — PDF/X に準拠しているとされるファイルを開くと、ナビゲーションパネルに「規格」パネルが表示されます。Acrobat Pro のプリフライトでは、準拠しているかを検証できます。
`,
      },
    ],
    faq: [
      {
        q: 'PDF/X-1a と PDF/X-4 のどちらで入稿すればよいですか？',
        a: '入稿先が指定しているほうを使ってください。どちらも可能な場合は、透明効果、ドロップシャドウ、グラデーションを使ったデザインなら PDF/X-4、もっとも確実な形式にしたいなら PDF/X-1a が向いています。',
      },
      {
        q: 'PDF/X-1a の PDF に細い白い線が見えます。',
        a: '透明を分割・統合したときにできた、断片の境目です。ほとんどの場合は画面表示だけの現象で、Acrobat の環境設定の「ページ表示」で「ラインアートのスムージング」をオフにすると消えます。気になる場合は印刷所に確認してください。',
      },
      {
        q: 'PDF/X で書き出せば、問題なく印刷されますか？',
        a: 'いいえ。PDF/X が保証するのは、フォント、色空間、ページボックスといった受け渡しの条件だけです。塗り足しの幅、画像の解像度、総インキ量、オーバープリントの設定ミスは対象外なので、別に確認する必要があります。',
      },
    ],
  },
};
