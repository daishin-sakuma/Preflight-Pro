import type { Guide } from './types';

export const richBlack: Guide = {
  slug: 'rich-black',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['total-ink-coverage', 'overprint', 'rgb-vs-cmyk'],

  en: {
    title: 'Rich black, 4-color black and registration: which black to use',
    metaTitle: 'Rich Black vs 100K vs Registration Black in Print',
    description:
      'The four kinds of black in a print file — 100K, rich black, 4-color black and registration — what each is for, the values to use, and how to find the wrong one in a PDF.',
    lead:
      'A print file can contain four different blacks that look identical on screen. **K 100%** is for text and thin lines. **Rich black** is K 100% with some cyan, magenta and yellow added, for large solid areas. **Four-color black** (all inks at 100%) and the **registration** swatch put 400% ink on the paper and should never be used for artwork.',
    sections: [
      {
        id: 'kinds',
        heading: 'The four blacks',
        body: `
| Black | Values | Total ink | Use it for |
|---|---|---|---|
| Plain black | K100 | 100% | Text, thin lines, barcodes, small shapes |
| Rich black | e.g. C40 M40 Y40 K100 | 220% | Large solid areas, big headline type |
| Four-color black | C100 M100 Y100 K100 | 400% | Nothing |
| Registration | every plate at 100% | 400% or more | Crop and registration marks only |
`,
      },
      {
        id: 'k100',
        heading: 'Why text should be K 100% only',
        body: `
Each ink is printed from its own plate, and the plates never line up perfectly. With one ink there is nothing to misalign, so K-only text stays sharp. Text built from four inks shows thin colored edges as soon as one plate is a fraction of a millimeter off, and small or light type becomes hard to read.

The same goes for thin lines, QR codes and barcodes.
`,
      },
      {
        id: 'rich',
        heading: 'When to use rich black',
        body: `
Black ink alone is not fully opaque. A large K100 area looks dark gray next to a photograph, and anything underneath can show through it. Adding other inks makes it deeper and more even.

- A common recipe is **C40 M40 Y40 K100**. Shops publish their own, so use theirs if they have one.
- More cyan gives a cooler black, more magenta and yellow a warmer one.
- Keep the total inside the shop's [ink limit](/guide/total-ink-coverage).
- Do not use it for small text or thin lines.
`,
      },
      {
        id: 'never',
        heading: 'Four-color black and registration',
        body: `
C100 M100 Y100 K100 does not print blacker than a good rich black. It only puts so much ink on the sheet that it cannot dry: the ink sets off onto the next sheet and the sheets stick together.

The **registration** swatch ("[Registration]" in Illustrator and InDesign) exists so that crop marks and registration marks appear on every plate. It looks like ordinary black in the swatches panel, which is how it ends up on text and shapes by accident. On a job with spot colors it prints on those plates too.

A third source is **RGB black**. Converted automatically, RGB 0/0/0 becomes a heavy mix of all four inks. See [RGB vs CMYK](/guide/rgb-vs-cmyk).
`,
      },
      {
        id: 'check',
        heading: 'How to check the blacks in a file',
        body: `
- **Preflight Pro** — drop the file on the [preflight tool](/). It reports four-color black and registration color used in the artwork as an error, warns about heavy three-color solids and about rich black used on text, and points to each one on the proof. Registration color in crop marks outside the bleed is correct and is not reported.
- **Acrobat Pro** — Print Production > Output Preview. Switch off the Black plate: anything that is still visible where black text should be is not K-only.
- **Illustrator / InDesign** — open Separations Preview (Window > Separations Preview, or Window > Output > Separations Preview) and turn the black plate off in the same way.
`,
      },
    ],
    faq: [
      {
        q: 'What are the best values for rich black?',
        a: 'C40 M40 Y40 K100 is a safe general-purpose rich black at 220% total ink. Some shops recommend C60 M40 Y40 K100 for a cooler, deeper black. If your shop publishes values, use those.',
      },
      {
        q: 'Why does my black look gray in print?',
        a: 'A large area printed with black ink only looks flat and slightly gray, especially next to rich photographs. Use a rich black for large areas — but keep text at K100.',
      },
      {
        q: 'Is registration black the same as 100% black?',
        a: 'No. Registration prints on every plate, so it is 400% ink in a four-color job. It is meant for printer\'s marks only.',
      },
      {
        q: 'Can I use rich black for text?',
        a: 'Only for very large type, such as a poster headline. For body text and anything small, the slightest misregistration will show as colored fringes, so use K100.',
      },
    ],
  },

  ja: {
    title: 'リッチブラック・4色ベタ・レジストレーションカラーの違いと使い分け',
    metaTitle: 'リッチブラックとは？4色ベタ・K100 との違いと使い分け',
    description:
      '印刷データの 4 種類の黒（K100、リッチブラック、4色ベタ、レジストレーションカラー）の違い、使い分け、推奨される数値、PDF の中から誤った黒を見つける方法を解説します。',
    lead:
      '印刷データの黒には、画面では同じに見える 4 種類があります。**K100%**（スミベタ）は文字と細い線に使います。**リッチブラック**は K100% に C・M・Y を加えた黒で、広いベタ面に使います。**4色ベタ**（4 色すべて 100%）と**レジストレーションカラー**は 400% のインキが乗るため、絵柄に使ってはいけません。',
    sections: [
      {
        id: 'kinds',
        heading: '4 種類の黒',
        body: `
| 黒の種類 | 数値 | 総インキ量 | 使いどころ |
|---|---|---|---|
| スミベタ | K100 | 100% | 文字、細い線、バーコード、小さな図形 |
| リッチブラック | C40 M40 Y40 K100 など | 220% | 広いベタ面、大きな見出し文字 |
| 4色ベタ | C100 M100 Y100 K100 | 400% | 使わない |
| レジストレーションカラー | すべての版が 100% | 400% 以上 | トンボだけ |
`,
      },
      {
        id: 'k100',
        heading: '文字を K100% だけにする理由',
        body: `
インキは 1 色ごとに別の版で刷り、版どうしの位置は完全には合いません（見当ずれ）。1 色だけならずれるものがないので、K だけの文字はくっきり仕上がります。4 色で作った文字は、版がわずかにずれただけで縁に色がはみ出し、小さな文字や細い書体は読みにくくなります。

細い線、QR コード、バーコードも同じ理由で K100% にします。
`,
      },
      {
        id: 'rich',
        heading: 'リッチブラックを使う場面',
        body: `
ブラックのインキは、1 色だけでは完全に不透明にはなりません。広い面を K100 だけで刷ると、写真の横では濃いグレーのように見え、下にある絵柄が透けることもあります。ほかのインキを加えると、深みのあるむらの少ない黒になります。

- よく使われる数値は **C40 M40 Y40 K100** です。印刷所が推奨値を公開している場合は、それに合わせます。
- C を多くすると冷たい黒に、M と Y を多くすると暖かい黒になります。
- 合計は入稿先の[総インキ量の上限](/guide/total-ink-coverage)に収めます。
- 小さな文字や細い線には使いません。
`,
      },
      {
        id: 'never',
        heading: '4色ベタとレジストレーションカラー',
        body: `
C100 M100 Y100 K100 にしても、適切なリッチブラックより黒くなるわけではありません。乾かないほどのインキが紙に乗るだけで、裏移りやブロッキングの原因になります。

**レジストレーションカラー**（Illustrator や InDesign のスウォッチにある「レジストレーション」）は、トンボをすべての版に出すための特殊な色です。スウォッチパネルではふつうの黒に見えるため、気づかないうちに文字や図形に使ってしまうことがあります。特色を使うデータでは、特色の版にも出力されます。

もうひとつの原因は **RGB の黒**です。RGB 0/0/0 を自動で変換すると、4 色を多く含む黒になります。詳しくは[RGB と CMYK](/guide/rgb-vs-cmyk)をご覧ください。
`,
      },
      {
        id: 'check',
        heading: 'データの中の黒を確認する方法',
        body: `
- **Preflight Pro** — [入稿データチェック](/)にファイルをドロップします。絵柄に使われている 4色ベタとレジストレーションカラーをエラーとして、3 色の濃いベタと文字へのリッチブラックを注意として報告し、校正画面でその場所を示します。塗り足しの外側にあるトンボのレジストレーションカラーは正しい使い方なので、指摘しません。
- **Acrobat Pro** — 「印刷工程」→「出力プレビュー」でブラックの版をオフにします。黒い文字のあるはずの場所に何か残っていれば、それは K だけの黒ではありません。
- **Illustrator / InDesign** — 分版プレビュー（「ウィンドウ」→「分版プレビュー」、InDesign は「ウィンドウ」→「出力」→「分版」）で、同じようにブラックの版をオフにして確認します。
`,
      },
    ],
    faq: [
      {
        q: 'リッチブラックのおすすめの数値は？',
        a: 'C40 M40 Y40 K100（総インキ量 220%）が、広く使える安全な値です。より深く冷たい黒として C60 M40 Y40 K100 を推奨する印刷所もあります。入稿先が数値を公開している場合は、それに合わせてください。',
      },
      {
        q: '黒がグレーっぽく刷り上がったのはなぜですか？',
        a: '広い面を K100 だけで刷ると、平坦でややグレーがかった黒に見えます。写真の横ではとくに目立ちます。広い面にはリッチブラックを使い、文字は K100 のままにします。',
      },
      {
        q: 'レジストレーションカラーは K100 と同じですか？',
        a: 'いいえ。レジストレーションカラーはすべての版に出力されるので、4 色印刷では 400% のインキになります。トンボ専用の色です。',
      },
      {
        q: '文字にリッチブラックを使ってもよいですか？',
        a: 'ポスターの見出しのような、ごく大きな文字だけにします。本文などの小さな文字は、わずかな見当ずれでも縁に色が出るため、K100 にしてください。',
      },
    ],
  },
};
