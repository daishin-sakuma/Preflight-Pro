import type { Guide } from './types';

export const bleed: Guide = {
  slug: 'bleed',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['crop-marks', 'image-resolution', 'print-ready-checklist'],

  en: {
    title: 'Bleed and trim: how much you need and how to check it',
    metaTitle: 'Print Bleed Explained: Size, Setup and How to Check a PDF',
    description:
      'What bleed is, why printers ask for 3 mm (1/8 in), how to add it in InDesign, Illustrator, Photoshop and Canva, and how to check whether a PDF really has it.',
    lead:
      'Bleed is artwork that continues past the edge of the finished page, so that a cut that lands slightly off still goes through ink and not through bare paper. Most shops ask for **3 mm on every side** (1/8 inch in the US). A file without it is the most common reason print data gets sent back.',
    sections: [
      {
        id: 'what',
        heading: 'What bleed is',
        body: `
Printed sheets are cut to size in stacks, and the blade never lands in exactly the same place on every sheet. A shift of a millimeter is normal. If a background stopped exactly at the edge of the page, that shift would leave a thin white strip along one side.

So the artwork is made larger than the finished piece. Three lines matter:

![figure:bleed]

- **Trim line** — where the sheet is cut. Its size is the finished (trim) size, for example A4, 210 × 297 mm.
- **Bleed** — the extra band outside the trim line. It is cut off and thrown away; its only job is to be there if the cut drifts.
- **Safe area** — a margin inside the trim line. Text and logos that sit closer to the edge than this can be clipped, or simply look cramped once the sheet is cut.
`,
      },
      {
        id: 'size',
        heading: 'How much bleed you need',
        body: `
| Job | Bleed per side | Safe margin inside the trim |
|---|---|---|
| Flyers, cards, brochures (metric) | 3 mm | 3 mm or more |
| The same in the US | 0.125 in (1/8 in) | 0.125 in or more |
| Books and perfect-bound booklets | 3–5 mm | 5–10 mm, more at the spine |
| Large format, banners, signage | 10 mm or more | as the shop specifies |

Bleed is added on **every side**, so the page grows by twice the bleed in each direction. An A4 page with 3 mm of bleed is 216 × 303 mm. A US Letter page with 1/8 in is 8.75 × 11.25 in.

> These are the usual figures, not a standard. The shop's own specification always wins — look for "bleed" in its artwork guide.
`,
      },
      {
        id: 'add',
        heading: 'How to add bleed',
        body: `
Set the bleed in the document, then make sure the export includes it. Forgetting the second step is as common as forgetting the first.

- **InDesign** — File > Document Setup > Bleed and Slug. When exporting a PDF, tick "Use Document Bleed Settings" under Marks and Bleeds.
- **Illustrator** — File > Document Setup > Bleed. When saving as PDF, tick "Use Document Bleed Settings" under Marks and Bleeds.
- **Photoshop** — there is no bleed setting. Make the canvas larger by twice the bleed (A4 at 3 mm: 216 × 303 mm) and keep important content away from the outer band.
- **Affinity Designer / Publisher** — File > Document Setup > Bleed, then tick "Include bleed" on export.
- **Canva** — File > Settings > Show print bleed, stretch backgrounds to the outer line, and download as "PDF Print" with "Crop marks and bleed".

Then extend the artwork. Every background, photo or color block that touches the edge of the page has to continue to the outer edge of the bleed. Scaling a finished design up by a few percent to "create" bleed moves everything, including the text near the edges — extend the backgrounds instead.
`,
      },
      {
        id: 'pdf',
        heading: 'How a PDF records bleed',
        body: `
A PDF page carries several rectangles, called page boxes. Two of them describe the cut:

- **TrimBox** — the finished size.
- **BleedBox** — the trim size plus the bleed.

The **MediaBox** is the whole page, which also holds crop marks and color bars when the file was exported with printer's marks. Prepress software reads these boxes to place your page on the sheet, which is why a PDF can look fine on screen and still be rejected: the picture is there, but the boxes say the page has no bleed.
`,
      },
      {
        id: 'check',
        heading: 'How to check a file for bleed',
        body: `
- **In Preflight Pro** — drop the file on the [preflight tool](/). It reads the page boxes of every page, reports the bleed it finds against the amount you require, and names the pages that fall short. The 2D proof draws the trim line, the bleed band and the safe area on top of your page, so you can see whether the artwork actually fills the bleed and whether any text sits too close to the cut.
- **In Acrobat** — Preferences > Page Display > "Show art, trim, & bleed boxes" draws the boxes on the page. Acrobat Pro can also edit them under Print Production > Set Page Boxes.
- **For a JPEG or PNG** — there are no boxes. The image itself has to be the finished size plus bleed at the resolution the shop requires; Preflight Pro checks that against the size you enter.
`,
      },
      {
        id: 'mistakes',
        heading: 'Common mistakes',
        body: `
- The background stops exactly at the trim line.
- Bleed is set in the document, but the PDF was exported without it.
- A thin border runs around the page. Even a small shift of the cut makes it visibly uneven — make borders thick, or leave them out.
- Text, page numbers or a logo sit within 3 mm of the trim line.
- A photo was cropped to the finished size, so there is nothing left to extend into the bleed.
`,
      },
    ],
    faq: [
      {
        q: 'Do I need bleed if my design has a white background?',
        a: 'If nothing printed touches the edge of the page, a missing bleed will not show. Many shops still want the file at the size with bleed so that every job is handled the same way, so check their specification.',
      },
      {
        q: 'What happens if I send a file without bleed?',
        a: 'Most shops put the job on hold and ask for a new file. Some will enlarge the artwork slightly or print it with a white margin instead, and either one changes your design.',
      },
      {
        q: 'Is 3 mm the same as 1/8 inch?',
        a: 'Nearly: 1/8 inch is 3.175 mm. Use the unit your print shop uses, and treat both as "about 3 mm".',
      },
      {
        q: 'Are crop marks the same thing as bleed?',
        a: 'No. Crop marks show where to cut; bleed is the artwork beyond that line. A file can have either one without the other. See [crop marks and page boxes](/guide/crop-marks).',
      },
    ],
  },

  ja: {
    title: '塗り足しとは：必要な幅、作り方、確認方法',
    metaTitle: '塗り足しとは？必要な幅（3mm）・作り方・PDFでの確認方法',
    description:
      '塗り足し（ドブ）の意味、3mm が必要な理由、Illustrator・InDesign・Photoshop・Canva での作り方、PDF に塗り足しが付いているかを確認する方法をまとめました。',
    lead:
      '塗り足し（ドブ）とは、仕上がりサイズの外側まで絵柄を伸ばしておく部分のことです。断裁の位置が少しずれても紙の白地が出ないように、**各辺 3mm** を付けるのが一般的です。塗り足しの不足は、入稿データが差し戻される理由としてもっとも多いもののひとつです。',
    sections: [
      {
        id: 'what',
        heading: '塗り足しとは',
        body: `
印刷物は、刷った紙を何枚も重ねてから仕上がりサイズに断裁します。このとき刃の位置は 1 枚ごとにわずかにずれ、1mm ほどの誤差は普通に生じます。背景が仕上がりサイズぴったりで終わっていると、このずれによって端に細い白フチが出てしまいます。

そこで、絵柄を仕上がりサイズよりひとまわり大きく作っておきます。押さえておく線は 3 つです。

![figure:bleed]

- **仕上がり線** — 断裁する位置です。この線で囲まれた大きさが仕上がりサイズ（A4 なら 210×297mm）です。
- **塗り足し** — 仕上がり線の外側に伸ばす部分です。断裁で切り落とされるので、完成品には残りません。
- **文字安全域** — 仕上がり線の内側に取る余白です。ここより外側に置いた文字やロゴは、断裁で切れたり、端に寄りすぎて見えたりします。
`,
      },
      {
        id: 'size',
        heading: '塗り足しは何mm必要か',
        body: `
| 印刷物 | 塗り足し（各辺） | 文字安全域（仕上がり線の内側） |
|---|---|---|
| チラシ・名刺・はがき・パンフレット | 3mm | 3mm 以上 |
| 冊子（無線綴じなど） | 3mm | 5〜10mm（ノド側は広めに） |
| 大判ポスター・のぼり・看板 | 10mm 以上のことが多い | 印刷所の指定に従う |

塗り足しは**上下左右のすべての辺**に付けるので、データのサイズは縦横それぞれ 6mm 大きくなります。A4（210×297mm）なら 216×303mm、名刺（91×55mm）なら 97×61mm です。

> ここに挙げたのは一般的な数値です。実際の基準は印刷所ごとに決められているので、入稿先のデータ作成ガイドを必ず確認してください。
`,
      },
      {
        id: 'add',
        heading: '塗り足しの作り方',
        body: `
ドキュメントに塗り足しを設定し、書き出すときにそれを含めます。設定はしたのに、書き出しで含め忘れるケースがよくあります。

- **Illustrator** — 「ファイル」→「ドキュメント設定」の「裁ち落とし」を 3mm にします。PDF で保存するときは、「トンボと裁ち落とし」で「ドキュメントの裁ち落とし設定を使用」にチェックを入れます。トンボ（トリムマーク）を自分で作成する方法でもかまいません。
- **InDesign** — 「ファイル」→「ドキュメント設定」の「裁ち落とし」を 3mm にします。PDF 書き出しの「トンボと裁ち落とし」で「ドキュメントの裁ち落とし設定を使用」にチェックを入れます。
- **Photoshop** — 塗り足しの設定はありません。カンバスを上下左右 3mm ずつ大きく作り（A4 なら 216×303mm）、大事な要素は外周に置かないようにします。
- **Canva** — 「ファイル」→「設定」→「塗り足し領域を表示する」をオンにして背景を外側の線まで伸ばし、「PDF（印刷）」を選んで「トリムマークと塗り足し」付きでダウンロードします。

設定ができたら、絵柄を伸ばします。紙の端まで届く背景、写真、色ベタは、すべて塗り足しの外端まで伸ばしてください。完成したデザイン全体を数％拡大して塗り足しの代わりにすると、端に近い文字まで一緒に動いてしまいます。伸ばすのは背景だけにします。
`,
      },
      {
        id: 'pdf',
        heading: 'PDF の中の塗り足し',
        body: `
PDF のページには、ページボックスと呼ばれる矩形の情報がいくつか入っています。断裁に関係するのは次の 2 つです。

- **TrimBox（仕上がりサイズ）** — 断裁後の大きさです。
- **BleedBox（裁ち落としサイズ）** — 仕上がりサイズに塗り足しを加えた大きさです。

**MediaBox** はページ全体を表し、トンボ付きで書き出した PDF では、トンボやカラーバーもこの中に入ります。印刷所の面付けソフトはこれらのボックスを読んで用紙に配置します。画面では問題なく見えるのに差し戻されることがあるのは、絵柄はあってもボックス上は塗り足しがないことになっているためです。
`,
      },
      {
        id: 'check',
        heading: '塗り足しの確認方法',
        body: `
- **Preflight Pro で確認する** — [入稿データチェック](/)にファイルをドロップします。全ページのページボックスを読み取り、必要な幅に対して塗り足しがどれだけあるかを判定し、足りないページの番号を表示します。2D校正では、仕上がり線、塗り足し、文字安全域がページに重ねて表示されるので、絵柄が実際に塗り足しまで届いているか、文字が断裁位置に近すぎないかを目で確かめられます。
- **Acrobat で確認する** — 「環境設定」→「ページ表示」の「アートサイズ、仕上がりサイズ、裁ち落としサイズを表示」をオンにすると、ボックスがページ上に表示されます。Acrobat Pro では「印刷工程」→「ページボックスを設定」で編集もできます。
- **JPEG・PNG の場合** — ページボックスはありません。画像そのものが「仕上がりサイズ＋塗り足し」の大きさで、必要な解像度を満たしている必要があります。Preflight Pro では、指定したサイズに対して足りているかを判定します。
`,
      },
      {
        id: 'mistakes',
        heading: 'よくある失敗',
        body: `
- 背景が仕上がり線ぴったりで止まっている。
- ドキュメントには塗り足しを設定したのに、PDF の書き出しで含めていない。
- 紙面を細い枠線で囲んでいる。断裁がわずかにずれるだけで、枠の太さが不ぞろいに見えます。枠は太くするか、使わないのが安全です。
- 文字、ページ番号、ロゴが仕上がり線から 3mm 以内にある。
- 写真を仕上がりサイズで切り抜いてしまい、塗り足しに伸ばす部分が残っていない。
`,
      },
    ],
    faq: [
      {
        q: '背景が白いデザインでも塗り足しは必要ですか？',
        a: '紙の端まで届く絵柄がなければ、塗り足しがなくても仕上がりには影響しません。ただし、作業をそろえるために塗り足し込みのサイズでの入稿を求める印刷所も多いので、入稿先の指定を確認してください。',
      },
      {
        q: '塗り足しがないまま入稿するとどうなりますか？',
        a: '多くの印刷所では、データ不備として再入稿を求められます。印刷所側で絵柄を少し拡大したり、白フチを付けて印刷したりする場合もありますが、どちらもデザインが変わってしまいます。',
      },
      {
        q: '「ドブ」や「裁ち落とし」は塗り足しと同じ意味ですか？',
        a: 'はい、同じものを指します。Adobe のアプリでは「裁ち落とし」、印刷の現場では「ドブ」と呼ばれることがあります。英語では bleed です。',
      },
      {
        q: 'トンボがあれば塗り足しは不要ですか？',
        a: 'いいえ。トンボは断裁する位置を示す目印で、塗り足しはその外側まで伸ばした絵柄です。トンボを付けても、絵柄が伸びていなければ白フチが出ます。詳しくは[トンボとページボックス](/guide/crop-marks)をご覧ください。',
      },
    ],
  },
};
