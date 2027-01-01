import type { Guide } from './types';

export const printReadyChecklist: Guide = {
  slug: 'print-ready-checklist',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['bleed', 'rgb-vs-cmyk', 'total-ink-coverage'],

  en: {
    title: 'Print-ready checklist: what to check before you send a file',
    metaTitle: 'Print-Ready PDF Checklist: 10 Things to Check Before Printing',
    description:
      'A practical preflight checklist for print files: size and bleed, color mode, ink coverage, blacks, overprint, resolution, fonts, line weights and PDF format — with how to check each.',
    lead:
      'Most files that come back from a print shop fail on the same handful of points. This checklist goes through them in the order a prepress operator would, with the usual requirement and a link to the details. The [preflight tool](/) checks items 1 to 9 for you in one pass.',
    sections: [
      {
        id: 'list',
        heading: 'The checklist',
        body: `
| # | Check | Usual requirement |
|---|---|---|
| 1 | [Finished size](/guide/bleed) | Matches the size you ordered, on every page |
| 2 | [Bleed](/guide/bleed) | 3 mm (1/8 in) on every side, with artwork extended into it |
| 3 | Safe area | Text and logos at least 3 mm inside the trim line |
| 4 | [Color mode](/guide/rgb-vs-cmyk) | CMYK, no RGB objects, no unintended spot colors |
| 5 | [Total ink coverage](/guide/total-ink-coverage) | Within the shop's limit, commonly 300% |
| 6 | [Blacks](/guide/rich-black) | Text in K100 only; no 4-color black, no registration color |
| 7 | [Overprint](/guide/overprint) | No white objects set to overprint |
| 8 | [Image resolution](/guide/image-resolution) | About 300 ppi at the printed size |
| 9 | [Fonts](/guide/font-embedding) and [line weights](/guide/hairlines) | Fonts embedded or outlined; lines 0.25 pt or thicker |
| 10 | [File format](/guide/pdf-x) | The PDF standard the shop asks for, usually PDF/X-1a or PDF/X-4 |
`,
      },
      {
        id: 'tool',
        heading: 'What a tool can check and what it cannot',
        body: `
Drop the file on [Preflight Pro](/) and items 1 to 9 are checked in a few seconds, in your browser: page boxes and bleed on every page, RGB and spot colors, ink coverage, the kinds of black, overprint, effective image resolution, fonts and hairlines. Each finding points to the place on a proof of the page, and the result can be saved as a PDF report.

Some things no software can decide for you:

- **Spelling, prices, dates, phone numbers and QR codes.** Read the text once more, and scan every code.
- **Page order and count**, and for booklets, whether the page count works for the binding.
- **Fold and cut positions** for folded leaflets: panels that fold inward must be slightly narrower.
- **Color accuracy.** A screen is not a proof. For color-critical work, order a printed proof.
- **The shop's own rules.** Limits differ between shops and products. The shop's inspection has the final word.
`,
      },
      {
        id: 'office',
        heading: 'Files made in Canva, PowerPoint or Word',
        body: `
Files from tools that were not built for print need the same checks, and three of them fail more often than the rest:

- **Bleed.** Canva can add it (File > Settings > Show print bleed, then "PDF Print" with crop marks and bleed). PowerPoint and Word have no bleed setting: make the page larger by twice the bleed and keep content away from the outer band.
- **Color.** PowerPoint and Word work in RGB only, and so does Canva unless you choose CMYK when downloading a "PDF Print", which needs a paid plan. Ask whether the shop accepts RGB, or expect the colors to shift when it converts them.
- **Images and fonts.** Pictures pasted from the web are usually too small for print, and office applications can compress them further. Use "Save as PDF" or "Export" with the best quality and with fonts embedded.
`,
      },
      {
        id: 'before',
        heading: 'Before you upload',
        body: `
1. Export the PDF with the preset the shop names, with bleed included.
2. Run the exported file — not the working file — through the preflight check.
3. Fix errors first, then look at each warning and decide.
4. Open the PDF at 100% and read it once from start to finish.
5. Keep the working file and the fonts until the printed job is in your hands.
`,
      },
    ],
    faq: [
      {
        q: 'What does "print-ready" mean?',
        a: 'A print-ready file can go to press without changes: it is the right size with bleed, uses the right color mode, has its fonts embedded and its images at sufficient resolution, and is saved in the format the shop accepts.',
      },
      {
        q: 'What is preflight?',
        a: 'Preflight is the check of a file against those requirements before it is printed. The word comes from the checklist pilots go through before take-off.',
      },
      {
        q: 'Does a preflight check replace the print shop\'s inspection?',
        a: 'No. It catches the common problems before you send the file, which saves a round trip. The shop still checks the file against its own equipment and rules.',
      },
    ],
  },

  ja: {
    title: '入稿前チェックリスト：データを送る前に確認する 10 項目',
    metaTitle: '入稿前チェックリスト｜印刷データで確認する 10 項目と確認方法',
    description:
      '入稿データの不備で多い項目をまとめたチェックリストです。サイズと塗り足し、カラーモード、総インキ量、黒の種類、オーバープリント、解像度、フォント、線幅、PDF の形式と、それぞれの確認方法を紹介します。',
    lead:
      '印刷所から差し戻されるデータは、ほとんどが同じいくつかの項目でつまずいています。このチェックリストでは、それらを印刷所のデータチェックと同じ順番で並べ、一般的な基準と詳しい解説へのリンクを付けました。1〜9 は、[入稿データチェック](/)でまとめて確認できます。',
    sections: [
      {
        id: 'list',
        heading: 'チェックリスト',
        body: `
| # | 確認する項目 | 一般的な基準 |
|---|---|---|
| 1 | [仕上がりサイズ](/guide/bleed) | 注文したサイズと全ページで一致している |
| 2 | [塗り足し](/guide/bleed) | 各辺 3mm。絵柄が塗り足しまで伸びている |
| 3 | 文字安全域 | 文字やロゴが仕上がり線の 3mm 以上内側にある |
| 4 | [カラーモード](/guide/rgb-vs-cmyk) | CMYK。RGB のオブジェクトや意図しない特色がない |
| 5 | [総インキ量](/guide/total-ink-coverage) | 印刷所の上限以内（300% や 350% など） |
| 6 | [黒の種類](/guide/rich-black) | 文字は K100 のみ。4色ベタやレジストレーションカラーがない |
| 7 | [オーバープリント](/guide/overprint) | 白いオブジェクトにオーバープリントが設定されていない |
| 8 | [画像の解像度](/guide/image-resolution) | 印刷サイズで 350dpi 前後 |
| 9 | [フォント](/guide/font-embedding)と[線幅](/guide/hairlines) | フォントは埋め込みかアウトライン化。線は 0.25pt 以上 |
| 10 | [ファイル形式](/guide/pdf-x) | 印刷所が指定する形式（PDF/X-1a、PDF/X-4 など） |
`,
      },
      {
        id: 'tool',
        heading: 'ツールで確認できること、できないこと',
        body: `
[Preflight Pro](/) にファイルをドロップすると、1〜9 の項目をブラウザの中で数秒で確認できます。全ページのページボックスと塗り足し、RGB と特色、総インキ量、黒の種類、オーバープリント、画像の実効解像度、フォント、極細線が対象です。指摘のある場所は校正画面に表示され、結果は PDF のレポートとして保存できます。

一方で、ソフトウェアでは判断できないこともあります。

- **誤字、価格、日付、電話番号、QR コード。** 文章をもう一度読み、コードは実際に読み取って確かめます。
- **ページの順番とページ数。** 冊子では、綴じ方に合ったページ数になっているかも確認します。
- **折りと断裁の位置。** 折りパンフレットでは、内側に折り込む面を少し短くする必要があります。
- **色の正確さ。** 画面は校正刷りの代わりになりません。色が重要な印刷物では、本機校正や色校正を依頼します。
- **印刷所ごとの基準。** 基準は印刷所や商品によって異なります。最終的な判断は印刷所のデータチェックに従います。
`,
      },
      {
        id: 'office',
        heading: 'Canva・PowerPoint・Word で作ったデータ',
        body: `
印刷用ではないツールで作ったデータにも、同じ確認が必要です。とくに次の 3 つで不備が出やすくなります。

- **塗り足し。** Canva では設定できます（「ファイル」→「設定」→「塗り足し領域を表示する」をオンにし、「PDF（印刷）」で「トリムマークと塗り足し」を付けてダウンロード）。PowerPoint と Word には塗り足しの設定がないので、ページを上下左右 3mm ずつ大きく作り、外周には大事な要素を置かないようにします。
- **色。** PowerPoint と Word は RGB でしか作れません。Canva も、「PDF（印刷）」のダウンロード時に CMYK を選ばないかぎり RGB で、CMYK の選択には有料プランが必要です。RGB での入稿を受け付けているかを入稿先に確認してください。印刷所側で変換される場合は、色が変わる前提で考えます。
- **画像とフォント。** Web から貼り付けた画像は、ほとんどが印刷には小さすぎます。Office アプリが保存時にさらに圧縮することもあります。「PDF として保存」や「エクスポート」を使い、品質は最高に、フォントは埋め込む設定にします。
`,
      },
      {
        id: 'before',
        heading: '入稿の直前にすること',
        body: `
1. 印刷所が指定するプリセットで、塗り足しを含めて PDF を書き出す。
2. 作業用のファイルではなく、書き出した PDF そのものをチェックにかける。
3. まずエラーを直し、注意は 1 つずつ内容を見て判断する。
4. PDF を 100% で開き、最初から最後まで通して読む。
5. 印刷物が手元に届くまで、作業用のファイルとフォントを残しておく。
`,
      },
    ],
    faq: [
      {
        q: '「完全データ」とは何ですか？',
        a: '修正の必要がなく、そのまま印刷できる入稿データのことです。サイズと塗り足し、カラーモード、フォント、画像の解像度などが印刷所の基準を満たし、指定された形式で保存されている状態を指します。',
      },
      {
        q: 'プリフライトとは何ですか？',
        a: '印刷の前に、データがそうした基準を満たしているかを確認する作業です。飛行機のパイロットが離陸前に行う点検（preflight check）に由来します。',
      },
      {
        q: 'セルフチェックをすれば、印刷所のデータチェックは不要ですか？',
        a: 'いいえ。セルフチェックは、よくある不備を入稿の前に見つけて、やり直しの往復を減らすためのものです。印刷所は、自社の設備と基準に照らしてあらためてチェックします。',
      },
    ],
  },
};
