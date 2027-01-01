import type { Guide } from './types';

export const imageResolution: Guide = {
  slug: 'image-resolution',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['bleed', 'rgb-vs-cmyk', 'print-ready-checklist'],

  en: {
    title: 'Image resolution for print: effective PPI and how to check it',
    metaTitle: 'Image Resolution for Print: 300 DPI and Effective PPI',
    description:
      'How many pixels an image needs for print, why the effective resolution changes when you scale an image, and how to check the resolution of images in a PDF.',
    lead:
      'For offset and digital printing, photos need about **300 pixels per inch at the size they are printed**. What matters is not the number stored in the image file but the **effective resolution**: the pixels the image has, divided by the size it is placed at. Enlarge an image to twice its size and its effective resolution is cut in half.',
    sections: [
      {
        id: 'effective',
        heading: 'Effective resolution',
        body: `
An image is a fixed grid of pixels. The "300 dpi" in its file information is only a note about the size at which it was meant to be printed. Once the image is placed in a layout, its real resolution depends on how large you make it:

**effective PPI = pixels across ÷ printed width in inches**

![figure:resolution]

A 1500-pixel-wide photo is 300 ppi when printed 5 inches (127 mm) wide, and 150 ppi when printed 10 inches wide. No setting in the layout program adds pixels.
`,
      },
      {
        id: 'need',
        heading: 'How much you need',
        body: `
| Content | Resolution at printed size |
|---|---|
| Photos and other color or grayscale images | 300 ppi (250 or more is usually fine) |
| The same, at Japanese print shops | 350 ppi |
| Black-and-white line art (1-bit) | 600–1200 ppi |
| Large posters and banners seen from a distance | 100–200 ppi |

Pixels needed for common sizes at 300 ppi:

| Printed size | Without bleed | With 3 mm / 0.125 in bleed |
|---|---|---|
| A4 (210 × 297 mm) | 2480 × 3508 | 2551 × 3579 |
| US Letter (8.5 × 11 in) | 2550 × 3300 | 2625 × 3375 |
| A5 (148 × 210 mm) | 1748 × 2480 | 1819 × 2551 |

Vector artwork and live text have no resolution: they are sharp at any size.
`,
      },
      {
        id: 'low',
        heading: 'What low resolution looks like',
        body: `
Below about 200 ppi, photos start to look soft. Below about 150 ppi, edges turn into visible steps and fine detail becomes blocky. Images saved from a website or a chat app, and screenshots, are the usual cause: they were sized for a screen, at a third of the resolution print needs.

Enlarging an image in Photoshop ("resampling") does not bring detail back. It only invents in-between pixels, and the result is smooth but blurred. The real fixes are a larger original, or printing the image smaller.
`,
      },
      {
        id: 'check',
        heading: 'How to check image resolution',
        body: `
- **Preflight Pro** — drop the file on the [preflight tool](/) and set the resolution you need. For a PDF or Illustrator file it follows every placed image through its scaling and rotation, works out the effective resolution at the printed size, and outlines each image that falls short on the proof. For a JPEG or PNG it checks the pixel size against the finished size plus bleed that you enter.
- **InDesign** — select the image and look at "Effective PPI" in the Links panel or the Info panel.
- **Illustrator** — select the image: the Control bar and the Document Info panel show its PPI at the placed size.
- **Acrobat Pro** — Print Production > Output Preview > Object Inspector, then click the image.
- **By hand** — divide the pixel width by the printed width in inches (millimeters ÷ 25.4).
`,
      },
    ],
    faq: [
      {
        q: 'Is 72 dpi enough for print?',
        a: 'No. At 72 ppi an image printed at its nominal size looks clearly pixelated. It only works if you print it at about a quarter of that size, which brings it to roughly 300 ppi.',
      },
      {
        q: 'What is the difference between DPI and PPI?',
        a: 'PPI (pixels per inch) describes an image; DPI (dots per inch) describes what a printer lays down. In everyday use, and in most print shops\' guides, "300 dpi" means 300 ppi.',
      },
      {
        q: 'Can I just change the image to 300 dpi in Photoshop?',
        a: 'Changing the number with resampling switched off changes nothing about the pixels. With resampling on, Photoshop invents pixels and the image becomes soft. Neither adds real detail.',
      },
      {
        q: 'Is more than 300 ppi better?',
        a: 'Not visibly, for photos. Far higher resolutions only make the file larger and slower to process. Line art is the exception and benefits from 600 ppi or more.',
      },
    ],
  },

  ja: {
    title: '印刷に必要な画像解像度と、実効解像度の確認方法',
    metaTitle: '印刷に必要な解像度は？350dpi の意味と実効解像度の確認方法',
    description:
      '印刷に必要な画像の解像度（350dpi）と必要なピクセル数、拡大すると下がる「実効解像度」の考え方、PDF や Illustrator の中の画像の解像度を確認する方法を解説します。',
    lead:
      '商業印刷では、写真は**印刷するサイズで 350dpi（ppi）**が目安です。大事なのは画像ファイルに書かれている数値ではなく、**実効解像度**です。これは、画像のピクセル数を配置したサイズで割った値です。画像を 2 倍に拡大して配置すると、実効解像度は半分になります。',
    sections: [
      {
        id: 'effective',
        heading: '実効解像度とは',
        body: `
画像は、決まった数のピクセルが並んだものです。ファイルの情報にある「350dpi」は、その大きさで印刷するつもりだった、という覚え書きにすぎません。レイアウトに配置したあとの本当の解像度は、どれだけの大きさにしたかで決まります。

**実効解像度（ppi）＝ 横のピクセル数 ÷ 印刷する幅（インチ）**

![figure:resolution]

横 1750 ピクセルの写真は、幅 127mm（5 インチ）で印刷すれば 350ppi、幅 254mm（10 インチ）で印刷すれば 175ppi です。レイアウトソフトの設定でピクセルが増えることはありません。
`,
      },
      {
        id: 'need',
        heading: '必要な解像度の目安',
        body: `
| 画像の種類 | 印刷サイズでの解像度 |
|---|---|
| カラー・グレースケールの写真 | 350dpi（300dpi 以上あれば実用上は問題ないことが多い） |
| モノクロ 2 階調の線画・文字 | 600〜1200dpi |
| 大判ポスター・看板（離れて見るもの） | 100〜200dpi |

350dpi で必要になるピクセル数は次のとおりです。

| 印刷サイズ | 塗り足しなし | 塗り足し 3mm 込み |
|---|---|---|
| A4（210×297mm） | 2894×4093 | 2976×4175 |
| B5（182×257mm） | 2508×3541 | 2591×3624 |
| はがき（100×148mm） | 1378×2039 | 1461×2122 |
| 名刺（91×55mm） | 1254×758 | 1337×841 |

ベクターデータ（パス）とテキストには解像度がなく、どの大きさでもくっきり印刷されます。
`,
      },
      {
        id: 'low',
        heading: '解像度が足りないとどうなるか',
        body: `
200ppi を下回ると写真がぼやけて見えはじめ、150ppi を下回ると輪郭のギザギザや細部のつぶれがはっきり分かるようになります。原因として多いのは、Web サイトやチャットアプリから保存した画像と、スクリーンショットです。どちらも画面用の大きさで、印刷に必要な解像度の数分の一しかありません。

Photoshop で画像を拡大（再サンプル）しても、細部は戻りません。あいだのピクセルが計算で補われるだけで、なめらかではあっても、ぼやけた画像になります。対処できるのは、より大きな元画像を用意するか、小さく配置するかのどちらかです。
`,
      },
      {
        id: 'check',
        heading: '解像度の確認方法',
        body: `
- **Preflight Pro** — [入稿データチェック](/)にファイルをドロップし、必要な解像度を設定します。PDF と Illustrator のファイルでは、配置されたすべての画像について、拡大・縮小や回転を追って印刷サイズでの実効解像度を計算し、足りない画像を校正画面で枠で示します。JPEG と PNG では、入力した仕上がりサイズと塗り足しに対して、ピクセル数が足りているかを判定します。
- **InDesign** — 画像を選び、リンクパネルか情報パネルの「実効 PPI」を見ます。
- **Illustrator** — 画像を選ぶと、コントロールパネルとドキュメント情報パネルに、配置サイズでの PPI が表示されます。
- **Acrobat Pro** — 「印刷工程」→「出力プレビュー」→「オブジェクトインスペクター」で画像をクリックします。
- **計算で確かめる** — 横のピクセル数を、印刷する幅のインチ数（mm ÷ 25.4）で割ります。
`,
      },
    ],
    faq: [
      {
        q: '72dpi の画像は印刷に使えますか？',
        a: 'そのままの大きさでは使えません。72ppi の画像を原寸で印刷すると、はっきり粗く見えます。およそ 5 分の 1 の大きさに縮小して配置すれば 350ppi 相当になります。',
      },
      {
        q: 'dpi と ppi はどう違いますか？',
        a: 'ppi（pixels per inch）は画像の細かさ、dpi（dots per inch）はプリンターが打つ点の細かさを表します。日常的には区別されず、印刷所のガイドにある「350dpi」は 350ppi のことです。',
      },
      {
        q: 'Photoshop で解像度を 350dpi に変えればよいですか？',
        a: '「再サンプル」をオフにして数値だけ変えても、ピクセルは何も変わりません。オンにすると Photoshop がピクセルを補うので、画像がぼやけます。どちらも細部は増えません。',
      },
      {
        q: '350dpi より高ければ、もっときれいになりますか？',
        a: '写真では、見た目の違いはほとんどありません。ファイルが重くなり、処理に時間がかかるだけです。線画は例外で、600dpi 以上が向いています。',
      },
    ],
  },
};
