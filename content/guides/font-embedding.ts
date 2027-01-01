import type { Guide } from './types';

export const fontEmbedding: Guide = {
  slug: 'font-embedding',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['pdf-x', 'hairlines', 'print-ready-checklist'],

  en: {
    title: 'Font embedding and outlining: how to check the fonts in a PDF',
    metaTitle: 'Check If Fonts Are Embedded in a PDF (and When to Outline)',
    description:
      'Why a print PDF must have its fonts embedded or converted to outlines, what happens when one is missing, and how to check and fix the fonts in a file.',
    lead:
      'A PDF only looks the same everywhere if the fonts it uses travel with it. A font that is **not embedded** is replaced by whatever the print shop\'s system has, and the text reflows, changes shape or turns into the wrong characters. Every font in a print file must be either embedded or converted to outlines.',
    sections: [
      {
        id: 'embedded',
        heading: 'Embedded, subset, outlined',
        body: `
- **Embedded** — the font's glyph shapes are stored inside the PDF. Text stays text: it can be searched and selected, and it prints exactly as designed.
- **Embedded subset** — only the characters actually used are stored. This is the normal result of exporting from a layout program and is fine for print.
- **Outlined** — the text has been converted to vector shapes. There is no font left to go missing, but the text can no longer be edited.
- **Not embedded** — the PDF only names the font. Whoever opens it needs the same font installed.
`,
      },
      {
        id: 'which',
        heading: 'Embed or outline?',
        body: `
For a PDF, embedding is the better default. The file stays smaller, text remains sharp at small sizes, and last-minute corrections are still possible. PDF/X standards require every font to be embedded, so exporting with a [PDF/X preset](/guide/pdf-x) takes care of it.

Outline when the shop asks for it, when you send native Illustrator files, or when a font's license does not allow embedding — some fonts are flagged so that export programs refuse to embed them. Keep an editable copy of the file before outlining.
`,
      },
      {
        id: 'check',
        heading: 'How to check the fonts',
        body: `
- **Preflight Pro** — drop the file on the [preflight tool](/). It goes through every font the PDF refers to and names the ones that are not embedded.
- **Acrobat and Acrobat Reader** — File > Properties > Fonts. Each font should say "Embedded" or "Embedded Subset". A font listed without either is not in the file.
- **Illustrator** — Type > Find/Replace Font lists the fonts still live in the document. After outlining, the list should be empty.
- **InDesign** — Type > Find/Replace Font, or the Preflight panel, which reports missing fonts.
`,
      },
      {
        id: 'fix',
        heading: 'How to fix it',
        body: `
- **Export again with embedding on.** Use a PDF/X preset, or the "Press Quality" preset. Avoid "Smallest File Size".
- **Outline the text.** In Illustrator, select all and choose Type > Create Outlines. Locked and hidden objects are skipped, so unlock everything first.
- **PDFs from office software** — use the application's own "Save as PDF" or "Export" with the option for embedding fonts, not a print-to-PDF driver with default settings.
`,
      },
    ],
    faq: [
      {
        q: 'What happens if a font is not embedded?',
        a: 'The shop\'s system substitutes another font. Line breaks move, spacing changes, and characters that the substitute lacks can turn into boxes or the wrong glyphs.',
      },
      {
        q: 'Is "Embedded Subset" good enough for printing?',
        a: 'Yes. A subset contains every character the document uses, which is all the press needs.',
      },
      {
        q: 'Does outlining text make it print worse?',
        a: 'At normal sizes there is no visible difference. Very small text can look slightly heavier when outlined, which is one reason to prefer embedding in a PDF.',
      },
      {
        q: 'Can I check fonts without Acrobat?',
        a: 'Yes. Preflight Pro reads the fonts of a PDF in the browser and names the ones that are not embedded.',
      },
    ],
  },

  ja: {
    title: 'フォントの埋め込みとアウトライン化：PDF のフォントを確認する方法',
    metaTitle: 'PDF のフォント埋め込みを確認する方法｜アウトライン化との違い',
    description:
      '入稿用 PDF でフォントの埋め込みやアウトライン化が必要な理由、埋め込まれていないと起きるトラブル、PDF・Illustrator でフォントを確認して直す方法を解説します。',
    lead:
      'PDF がどの環境でも同じに見えるのは、使っているフォントがファイルに入っている場合だけです。**埋め込まれていない**フォントは、印刷所の環境にある別のフォントに置き換えられ、文字組みが崩れたり、字形が変わったり、文字化けしたりします。入稿データのフォントは、すべて埋め込むか、アウトライン化しておく必要があります。',
    sections: [
      {
        id: 'embedded',
        heading: '埋め込み・サブセット・アウトライン',
        body: `
- **埋め込み** — フォントの字形データが PDF の中に保存されています。文字は文字のままなので、検索や選択ができ、デザインどおりに印刷されます。
- **埋め込みサブセット** — 実際に使っている文字の分だけが保存されています。レイアウトソフトから書き出すとふつうはこの状態になり、印刷にはこれで十分です。
- **アウトライン化** — 文字を図形（パス）に変換した状態です。フォントそのものがなくなるので置き換わる心配はありませんが、文字の修正はできなくなります。
- **埋め込みなし** — PDF にはフォントの名前しか入っていません。開く側に同じフォントがなければ、別のフォントで表示されます。
`,
      },
      {
        id: 'which',
        heading: '埋め込みとアウトライン化のどちらにするか',
        body: `
PDF で入稿する場合は、埋め込みが基本です。ファイルが軽く、小さな文字もきれいに出力され、直前の修正にも対応できます。PDF/X の規格ではすべてのフォントの埋め込みが必須なので、[PDF/X のプリセット](/guide/pdf-x)で書き出せば自動的に満たされます。

アウトライン化するのは、印刷所から指定された場合、Illustrator のネイティブデータ（.ai）で入稿する場合、フォントのライセンスで埋め込みが許可されていない場合です。埋め込みを禁止する設定のあるフォントは、書き出しのときに埋め込まれません。アウトライン化の前に、編集できる状態のファイルを別名で残しておきます。
`,
      },
      {
        id: 'check',
        heading: 'フォントの確認方法',
        body: `
- **Preflight Pro** — [入稿データチェック](/)にファイルをドロップします。PDF が参照しているフォントをすべて調べ、埋め込まれていないものを名前を挙げて指摘します。
- **Acrobat / Acrobat Reader** — 「ファイル」→「プロパティ」→「フォント」タブを開きます。フォント名の横に「埋め込み」または「埋め込みサブセット」と表示されていれば問題ありません。どちらの表示もないフォントは、ファイルに入っていません。
- **Illustrator** — 「書式」→「フォントの検索と置換」に、ドキュメントに残っているフォントが表示されます。アウトライン化が済んでいれば、一覧は空になります。
- **InDesign** — 「書式」→「フォントの検索と置換」か、プリフライトパネルで確認します。
`,
      },
      {
        id: 'fix',
        heading: '直し方',
        body: `
- **埋め込みを有効にして書き出し直す。** PDF/X のプリセットか「プレス品質」を使います。「最小ファイルサイズ」は避けます。
- **アウトライン化する。** Illustrator で「すべてを選択」してから、「書式」→「アウトラインを作成」を実行します。ロックされたオブジェクトや非表示のオブジェクトは対象にならないので、先にすべてのロックを解除します。
- **Word や PowerPoint から作る PDF** — 印刷用のプリンタードライバーではなく、アプリの「PDF として保存」や「エクスポート」を使い、フォントを埋め込むオプションを選びます。
`,
      },
    ],
    faq: [
      {
        q: 'フォントが埋め込まれていないと、どうなりますか？',
        a: '印刷所の環境で別のフォントに置き換えられます。改行の位置や字間が変わり、置き換え先のフォントにない文字は、四角や別の文字になることがあります。',
      },
      {
        q: '「埋め込みサブセット」でも印刷に問題はありませんか？',
        a: 'はい、問題ありません。サブセットには、その文書で使っている文字がすべて含まれています。',
      },
      {
        q: 'アウトライン化すると、文字が太く見えると聞きました。',
        a: '通常のサイズでは、見た目の違いはほとんどありません。ごく小さな文字は、アウトライン化するとわずかに太く見えることがあります。PDF 入稿で埋め込みが基本とされる理由のひとつです。',
      },
      {
        q: 'Acrobat がなくてもフォントを確認できますか？',
        a: 'はい。Preflight Pro は、ブラウザの中で PDF のフォントを読み取り、埋め込まれていないフォントの名前を表示します。',
      },
    ],
  },
};
