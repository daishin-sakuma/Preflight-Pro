import type { Guide } from './types';

export const cropMarks: Guide = {
  slug: 'crop-marks',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['bleed', 'rich-black', 'pdf-x'],

  en: {
    title: 'Crop marks and PDF page boxes: TrimBox, BleedBox, MediaBox',
    metaTitle: 'Crop Marks and PDF Page Boxes (TrimBox, BleedBox) Explained',
    description:
      'What crop marks and registration marks are for, whether your file needs them, and how the TrimBox, BleedBox and MediaBox of a PDF tell the printer where to cut.',
    lead:
      'Crop marks are the short lines at the corners of a sheet that show where to cut. In a PDF the same information is also stored as numbers, in the **page boxes**: the TrimBox is the finished size and the BleedBox is the finished size plus bleed. Modern prepress reads the boxes, so a PDF with correct boxes often needs no marks at all.',
    sections: [
      {
        id: 'marks',
        heading: 'Printer\'s marks',
        body: `
- **Crop marks (trim marks)** — lines at each corner, outside the page, that mark the trim line. Japanese-style marks are double: the inner pair marks the trim and the outer pair the edge of the bleed.
- **Center marks** — a cross at the middle of each side, used to line up the front and back and the fold.
- **Registration marks** — a target printed on every plate, used to check that the plates are aligned.
- **Color bars** — patches of each ink that the press operator measures.

All of them sit outside the finished page and are cut off. They are drawn in the registration color so that they appear on every plate — the one place where that color is correct. See [rich black and registration](/guide/rich-black).
`,
      },
      {
        id: 'boxes',
        heading: 'The PDF page boxes',
        body: `
| Box | What it describes |
|---|---|
| MediaBox | The whole page, including any marks and the space around them |
| CropBox | The part a viewer shows; usually the same as the MediaBox |
| BleedBox | The finished size plus the bleed |
| TrimBox | The finished size — where the sheet is cut |
| ArtBox | The extent of the artwork; rarely used in print |

A PDF exported with marks has a MediaBox larger than its BleedBox: the marks live in the band between the two. A PDF exported without marks but with bleed has a MediaBox equal to its BleedBox. Either way, the gap between the TrimBox and the BleedBox is the [bleed](/guide/bleed).
`,
      },
      {
        id: 'need',
        heading: 'Does your file need crop marks?',
        body: `
It depends on the shop, and shops differ:

- Many online printers want **a PDF with bleed and no marks**. Their software places the page by its boxes, and marks only get in the way.
- Others ask for marks, especially for native Illustrator files, where the marks are the only record of the trim size.
- A few ask for a page at exactly the finished size plus bleed, with nothing else.

Follow the shop's artwork guide. Whatever it asks for, never draw marks by hand inside the bleed, and keep them a little away from the trim line (the export dialog's "offset") so that they cannot appear on the finished piece.
`,
      },
      {
        id: 'make',
        heading: 'How to add marks and set the boxes',
        body: `
- **InDesign / Illustrator PDF export** — in "Marks and Bleeds", tick the marks you need and "Use Document Bleed Settings". The export writes the TrimBox and BleedBox for you.
- **Illustrator artwork** — Object > Create Trim Marks draws marks around the selected rectangle. Preferences > General > "Use Japanese Crop Marks" switches to the double, Japanese style.
- **Acrobat Pro** — Print Production > Set Page Boxes edits the boxes of an existing PDF, and Add Printer Marks adds marks.
`,
      },
      {
        id: 'check',
        heading: 'How to check',
        body: `
Drop the file on the [preflight tool](/). Preflight Pro reads the boxes of every page, compares the TrimBox with the finished size you chose, and measures the bleed. On the proof it draws the trim line and the bleed over the page, so you can see that the boxes sit where the marks say they should.

When a page has a marks area, the crop marks, registration marks and color bars in it are not treated as artwork: the registration color and the thin lines they use do not raise ink or hairline warnings. This needs a BleedBox in the file; without one, the whole page is judged.
`,
      },
    ],
    faq: [
      {
        q: 'Are crop marks and bleed the same thing?',
        a: 'No. Crop marks show where to cut. Bleed is artwork that extends past that line. You need bleed whenever artwork touches the edge; whether you need marks depends on the shop.',
      },
      {
        q: 'My PDF has marks but the shop says there is no bleed. Why?',
        a: 'Marks do not create bleed. If the artwork stops at the trim line, the band between the trim line and the marks is empty. Extend the artwork, then export again.',
      },
      {
        q: 'What is the difference between TrimBox and CropBox?',
        a: 'The TrimBox is the finished size of the printed piece. The CropBox only controls what a PDF viewer displays. Despite the name, it has nothing to do with crop marks.',
      },
    ],
  },

  ja: {
    title: 'トンボ（トリムマーク）と PDF のページボックス',
    metaTitle: 'トンボとは？PDF の TrimBox・BleedBox との関係と入稿時の扱い',
    description:
      'トンボ（トリムマーク）の種類と役割、入稿データにトンボが必要かどうか、PDF の TrimBox・BleedBox・MediaBox が断裁位置をどう伝えるかを解説します。',
    lead:
      'トンボ（トリムマーク）は、紙面の四隅などに付ける、断裁位置を示す目印です。PDF では、同じ情報が**ページボックス**として数値でも保存されています。TrimBox が仕上がりサイズ、BleedBox が塗り足しを含めたサイズです。現在の印刷工程ではこのボックスを読み取って面付けするため、ボックスが正しい PDF なら、トンボがなくても入稿できることが多くなっています。',
    sections: [
      {
        id: 'marks',
        heading: 'トンボの種類',
        body: `
- **コーナートンボ（角トンボ）** — 四隅に付ける、仕上がり位置を示す線です。日本式のトンボは二重になっていて、内側の線（内トンボ）が仕上がり位置、外側の線（外トンボ）が塗り足しの端を表します。
- **センタートンボ** — 各辺の中央に付ける十字の印です。表裏の位置合わせや、折りの基準に使います。
- **レジストレーションマーク** — すべての版に刷られる印で、版どうしの位置が合っているか（見当）を確認するために使います。
- **カラーバー** — 各インキのパッチです。印刷機のオペレーターが濃度を測ります。

これらはすべて仕上がりサイズの外側にあり、断裁で切り落とされます。すべての版に出るように、レジストレーションカラーで描かれます。レジストレーションカラーを使ってよいのは、この用途だけです。詳しくは[リッチブラックとレジストレーションカラー](/guide/rich-black)をご覧ください。
`,
      },
      {
        id: 'boxes',
        heading: 'PDF のページボックス',
        body: `
| ボックス | 表しているもの |
|---|---|
| MediaBox（メディアサイズ） | ページ全体。トンボとその余白も含みます |
| CropBox（トリミングサイズ） | 表示ソフトで見える範囲。通常は MediaBox と同じです |
| BleedBox（裁ち落としサイズ） | 仕上がりサイズに塗り足しを加えた範囲 |
| TrimBox（仕上がりサイズ） | 断裁後の大きさ |
| ArtBox（アートサイズ） | 絵柄の範囲。印刷ではほとんど使われません |

トンボ付きで書き出した PDF では、MediaBox が BleedBox より大きく、そのあいだの帯にトンボが入ります。トンボなし・塗り足しありで書き出した PDF では、MediaBox と BleedBox が同じ大きさになります。どちらの場合も、TrimBox と BleedBox の差が[塗り足し](/guide/bleed)です。
`,
      },
      {
        id: 'need',
        heading: '入稿データにトンボは必要か',
        body: `
印刷所によって指定が異なります。

- ネット印刷の多くは、**塗り足し付き・トンボなしの PDF** を推奨しています。面付けソフトがページボックスで位置を決めるため、トンボは必要ありません。
- Illustrator のネイティブデータ（.ai）での入稿では、トンボが仕上がりサイズを伝える唯一の手がかりになるため、トンボを求められるのが一般的です。
- 仕上がりサイズに塗り足しを加えた大きさのデータだけを求める印刷所もあります。

入稿先のデータ作成ガイドに従ってください。どの場合でも、塗り足しの内側に手描きでトンボを入れないこと、トンボを仕上がり線から少し離すこと（書き出し設定の「オフセット」）が大切です。トンボが仕上がりに残るのを防げます。
`,
      },
      {
        id: 'make',
        heading: 'トンボの付け方とボックスの設定',
        body: `
- **Illustrator / InDesign の PDF 書き出し** — 「トンボと裁ち落とし」で必要なトンボにチェックを入れ、「ドキュメントの裁ち落とし設定を使用」をオンにします。TrimBox と BleedBox は自動的に書き込まれます。
- **Illustrator のアートワーク上に作る** — 仕上がりサイズの長方形（塗りも線もなし）を選び、「オブジェクト」→「トリムマークを作成」を実行します。
- **Acrobat Pro** — 「印刷工程」→「ページボックスを設定」で既存の PDF のボックスを編集でき、「トンボを追加」でトンボを付けられます。
`,
      },
      {
        id: 'check',
        heading: '確認方法',
        body: `
[入稿データチェック](/)にファイルをドロップします。Preflight Pro は全ページのボックスを読み取り、TrimBox を指定した仕上がりサイズと照合して、塗り足しの幅を測ります。校正画面では仕上がり線と塗り足しがページに重ねて表示されるので、ボックスの位置がトンボの示す位置と合っているかを目で確かめられます。

トンボ付きのデータでは、トンボ、レジストレーションマーク、カラーバーを絵柄として扱いません。そこで使われているレジストレーションカラーや細い線は、インキ量や極細線の指摘の対象になりません。この判定には BleedBox が必要で、BleedBox のないデータではページ全体を絵柄として判定します。
`,
      },
    ],
    faq: [
      {
        q: 'トンボと塗り足しは同じものですか？',
        a: 'いいえ。トンボは断裁する位置を示す目印で、塗り足しはその線の外側まで伸ばした絵柄です。紙の端まで絵柄があるなら塗り足しは必ず必要で、トンボが必要かどうかは印刷所によります。',
      },
      {
        q: 'トンボを付けたのに「塗り足しがない」と言われました。',
        a: 'トンボを付けても、塗り足しは作られません。絵柄が仕上がり線で止まっていれば、仕上がり線とトンボのあいだは空白のままです。絵柄を外側まで伸ばしてから、書き出し直してください。',
      },
      {
        q: 'TrimBox と CropBox はどう違いますか？',
        a: 'TrimBox は印刷物の仕上がりサイズです。CropBox は PDF の表示ソフトで見える範囲を決めるだけで、名前に反して、トンボ（crop marks）とは関係がありません。',
      },
    ],
  },
};
