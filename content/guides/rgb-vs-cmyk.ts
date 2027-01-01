import type { Guide } from './types';

export const rgbVsCmyk: Guide = {
  slug: 'rgb-vs-cmyk',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['rich-black', 'total-ink-coverage', 'pdf-x'],

  en: {
    title: 'RGB vs CMYK: how to check the color mode of a print file',
    metaTitle: 'How to Check If a PDF Is CMYK or RGB (Free, Online)',
    description:
      'Why presses need CMYK, what happens to RGB artwork when it is converted, and how to find out whether a PDF, Illustrator file or image is RGB or CMYK.',
    lead:
      'Screens make color from red, green and blue light (RGB). Presses make it from cyan, magenta, yellow and black ink (CMYK), which cannot reproduce the brightest screen colors. If a file contains RGB, someone has to convert it — and if that someone is the print shop\'s software, you do not get to see the result before it is printed.',
    sections: [
      {
        id: 'difference',
        heading: 'Why the two are different',
        body: `
RGB is additive: the more light, the brighter, and all three at full strength give white. CMYK is subtractive: ink absorbs light reflected from the paper, and the more ink, the darker.

The range of colors each can produce — its gamut — is not the same. Saturated greens, bright oranges, vivid blues and anything that seems to glow on screen lie outside what four inks on paper can do. Converted to CMYK, they become the nearest printable color, which is flatter and darker.
`,
      },
      {
        id: 'problems',
        heading: 'What goes wrong with RGB in a print file',
        body: `
- **Colors shift.** The conversion happens in the shop's workflow with its settings, not yours, and the printed piece is the first time you see it.
- **Black text turns into four inks.** RGB black (0, 0, 0) converts to a mix of all four inks instead of black alone. Small type printed from four plates shows colored fringes as soon as the plates are slightly out of register. See [rich black and 4-color black](/guide/rich-black).
- **Ink coverage goes up.** Dark RGB areas can convert to more ink than the paper can take. See [total ink coverage](/guide/total-ink-coverage).
- **The job is put on hold.** Many shops treat RGB as an error and ask for a new file.

Some shops do accept RGB, and a few digital and large-format printers prefer it because their devices have a wider gamut than an offset press. Follow the shop's specification — the point is to know which one your file is.
`,
      },
      {
        id: 'check',
        heading: 'How to check whether a file is RGB or CMYK',
        body: `
A PDF has no single color mode: every object in it has its own. A CMYK layout can contain one RGB photo, and that is the usual way RGB slips through.

- **Preflight Pro** — drop the file on the [preflight tool](/). It goes through every object on every page and reports RGB fills, strokes, text and images, including images inside nested artwork, and marks where they are on the proof. It also lists spot colors and tells you whether the file declares a PDF/X output intent.
- **Acrobat Pro** — Print Production > Output Preview. Set "Show" to RGB to see only the RGB objects, or use the Object Inspector and click an object.
- **Illustrator** — File > Document Color Mode shows the mode of the document. Linked and embedded images keep their own mode; check them in the Links panel or in Document Info.
- **InDesign** — there is no document mode. Use the Preflight panel with a profile that flags RGB, or check each image in the Links panel.
- **Photoshop** — Image > Mode.
`,
      },
      {
        id: 'convert',
        heading: 'How to convert to CMYK',
        body: `
Convert images yourself, so that you see the result, and use the profile the shop names.

| Region / process | Typical profile |
|---|---|
| Japan, sheet-fed offset on coated paper | Japan Color 2001 Coated |
| Europe, offset on coated paper | ISO Coated v2 (FOGRA39) or PSO Coated v3 (FOGRA51) |
| North America | GRACoL 2006 Coated or U.S. Web Coated (SWOP) v2 |

- In Photoshop, use Edit > Convert to Profile rather than Image > Mode > CMYK, so you can pick the profile.
- Set black text and thin black lines to K 100% only, after conversion.
- Expect the vivid colors to change, and adjust them in CMYK instead of hoping they will survive.
- Exporting as PDF/X-1a converts everything to CMYK in one step and guarantees that no RGB is left. See [PDF/X-1a and PDF/X-4](/guide/pdf-x).
`,
      },
      {
        id: 'spot',
        heading: 'Spot colors',
        body: `
A spot color (for example a Pantone or DIC ink) is printed with its own ink on its own plate. In a four-color job, a spot color left in the file either adds a fifth plate you did not order or is converted to CMYK by the shop. Unless you ordered a spot ink, convert spot swatches to process color before exporting. Preflight Pro lists every spot color it finds by name.
`,
      },
    ],
    faq: [
      {
        q: 'How can I tell if a PDF is CMYK without Acrobat Pro?',
        a: 'Drop it on Preflight Pro. It reads the color of every object in your browser and lists anything that is RGB, page by page. The free Acrobat Reader cannot show this.',
      },
      {
        q: 'Will my colors look the same after converting to CMYK?',
        a: 'Most will be close. Very saturated colors — bright greens, oranges, blues and purples — will look duller, because ink on paper cannot match them. Converting yourself lets you see and correct that before printing.',
      },
      {
        q: 'Is a JPEG or PNG RGB or CMYK?',
        a: 'PNG is always RGB (or grayscale). JPEG can be either; photos from cameras and phones are RGB. Preflight Pro reports the color mode of an image file.',
      },
      {
        q: 'My print shop accepts RGB. Should I still convert?',
        a: 'If the shop asks for RGB, send RGB: their conversion is tuned to their press. Converting yourself is the safer choice only when the shop expects CMYK.',
      },
    ],
  },

  ja: {
    title: 'RGB と CMYK の違いと、入稿データのカラーモードの確認方法',
    metaTitle: 'PDF が CMYK か確認する方法（Acrobat Pro 不要）｜RGB との違い',
    description:
      '印刷に CMYK が必要な理由、RGB のまま入稿すると起きること、PDF・Illustrator・画像が RGB か CMYK かを確認する方法と、変換のしかたを解説します。',
    lead:
      '画面は赤・緑・青の光（RGB）で色を作り、印刷はシアン・マゼンタ・イエロー・ブラックのインキ（CMYK）で色を作ります。インキでは、画面のいちばん鮮やかな色は再現できません。データに RGB が残っていると、どこかで CMYK に変換されます。それが印刷所の工程の中だと、仕上がりを事前に見ることができません。',
    sections: [
      {
        id: 'difference',
        heading: 'RGB と CMYK の違い',
        body: `
RGB は光を足して色を作る方式（加法混色）で、3 色をすべて最大にすると白になります。CMYK はインキが紙の反射光を吸収することで色を作る方式（減法混色）で、インキを重ねるほど暗くなります。

再現できる色の範囲（色域）も異なります。鮮やかな緑、明るいオレンジ、濃い青や紫、画面で光って見えるような色は、4 色のインキでは再現できません。CMYK に変換すると、印刷できる範囲でいちばん近い色に置き換えられ、くすんで沈んだ色になります。
`,
      },
      {
        id: 'problems',
        heading: 'RGB のまま入稿すると起きること',
        body: `
- **色が変わる。** 変換は印刷所の工程で、印刷所の設定によって行われます。結果を初めて見るのは、刷り上がった印刷物です。
- **黒い文字が 4 色になる。** RGB の黒（0, 0, 0）は、ブラック 1 色ではなく 4 色を掛け合わせた黒に変換されます。小さな文字を 4 版で刷ると、版がわずかにずれただけで色がにじんで見えます。詳しくは[リッチブラックと4色ベタ](/guide/rich-black)をご覧ください。
- **インキ量が増える。** 暗い RGB の部分は、紙が受け止められる量を超えるインキに変換されることがあります。詳しくは[総インキ量](/guide/total-ink-coverage)をご覧ください。
- **データ不備になる。** RGB をエラーとして扱い、再入稿を求める印刷所は少なくありません。

RGB での入稿を受け付ける印刷所もあります。色域の広いインクジェット機を使うサービスでは、RGB のほうが推奨されることもあります。大事なのは入稿先の指定に合わせることと、自分のデータがどちらなのかを把握しておくことです。
`,
      },
      {
        id: 'check',
        heading: 'RGB か CMYK かを確認する方法',
        body: `
PDF には、ファイル全体のカラーモードというものがありません。色の情報はオブジェクトごとに持っています。CMYK で作ったレイアウトに RGB の写真が 1 枚だけ混ざっている、というのがいちばんよくある見落としです。

- **Preflight Pro** — [入稿データチェック](/)にファイルをドロップします。全ページのすべてのオブジェクトを調べ、RGB の塗り、線、文字、画像を報告します。入れ子になったアートワークの中の画像も対象で、場所は校正画面に表示されます。特色の一覧と、PDF/X の出力インテントの有無もあわせて確認できます。
- **Acrobat Pro** — 「印刷工程」→「出力プレビュー」を開きます。「表示」を「RGB」にすると RGB のオブジェクトだけが表示されます。「オブジェクトインスペクター」でオブジェクトをクリックして調べることもできます。
- **Illustrator** — 「ファイル」→「ドキュメントのカラーモード」でドキュメントのモードを確認できます。配置した画像はそれぞれ独自のモードを持つので、リンクパネルかドキュメント情報で確認します。
- **InDesign** — ドキュメントのカラーモードはありません。プリフライトパネルで RGB を検出するプロファイルを使うか、リンクパネルで画像を 1 点ずつ確認します。
- **Photoshop** — 「イメージ」→「モード」で確認します。
`,
      },
      {
        id: 'convert',
        heading: 'CMYK に変換する方法',
        body: `
画像は自分で変換して、結果を自分の目で確かめます。プロファイルは入稿先が指定するものを使います。

| 印刷の条件 | よく使われるプロファイル |
|---|---|
| 日本のオフセット印刷（コート紙） | Japan Color 2001 Coated |
| 日本のオフセット印刷（上質紙） | Japan Color 2001 Uncoated |
| 欧州のオフセット印刷（コート紙） | ISO Coated v2 (FOGRA39)、PSO Coated v3 (FOGRA51) |

- Photoshop では、「イメージ」→「モード」→「CMYK カラー」ではなく、「編集」→「プロファイル変換」を使うと、プロファイルを選んで変換できます。
- 変換のあとで、黒い文字と細い黒の線は K100% だけにします。
- 鮮やかな色は変わるものと考え、CMYK の状態で調整します。
- PDF/X-1a で書き出すと、すべてが CMYK に変換され、RGB が残らないことが保証されます。詳しくは[PDF/X-1a と PDF/X-4](/guide/pdf-x)をご覧ください。
`,
      },
      {
        id: 'spot',
        heading: '特色（スポットカラー）',
        body: `
特色（DIC や PANTONE などのインキ）は、専用のインキを専用の版で刷る色です。4 色印刷のデータに特色が残っていると、注文していない 5 版目になるか、印刷所で CMYK に変換されます。特色印刷を注文していないかぎり、書き出す前に特色スウォッチをプロセスカラーに変換しておきます。Preflight Pro は、見つけた特色を名前つきで一覧にします。
`,
      },
    ],
    faq: [
      {
        q: 'Acrobat Pro がなくても、PDF が CMYK かどうかを確認できますか？',
        a: 'Preflight Pro にドロップすれば確認できます。ブラウザの中ですべてのオブジェクトの色を読み取り、RGB のものをページごとに一覧にします。無料の Acrobat Reader には、この確認機能がありません。',
      },
      {
        q: 'CMYK に変換すると、色は変わりますか？',
        a: 'ほとんどの色は近い色になります。ただし、彩度の高い緑、オレンジ、青、紫は、インキでは再現できないため、くすんで見えます。自分で変換すれば、印刷の前にそれを確かめて調整できます。',
      },
      {
        q: 'JPEG や PNG は RGB ですか、CMYK ですか？',
        a: 'PNG は必ず RGB（またはグレースケール）です。JPEG はどちらの場合もありますが、カメラやスマートフォンで撮った写真は RGB です。Preflight Pro では、画像ファイルのカラーモードも確認できます。',
      },
      {
        q: '入稿先が RGB 入稿に対応しています。それでも変換したほうがよいですか？',
        a: '印刷所が RGB での入稿を推奨しているなら、RGB のまま入稿してください。その印刷所の機械に合わせた変換が行われます。自分で変換したほうが安全なのは、CMYK での入稿を求められている場合です。',
      },
    ],
  },
};
