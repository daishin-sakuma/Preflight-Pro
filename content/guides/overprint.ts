import type { Guide } from './types';

export const overprint: Guide = {
  slug: 'overprint',
  published: '2027-01-01',
  updated: '2027-01-01',
  related: ['rich-black', 'pdf-x', 'print-ready-checklist'],

  en: {
    title: 'Overprint and white overprint: why objects vanish in print',
    metaTitle: 'Overprint Explained: White Overprint and How to Check a PDF',
    description:
      'What overprint and knockout mean, why a white object set to overprint disappears on press, and how to preview and find overprint settings in a PDF.',
    lead:
      'Normally an object **knocks out** whatever is underneath it: the colors below are removed, and only the top color prints there. An object set to **overprint** prints on top instead, and the inks mix. That is useful for black text. It is a disaster for white, because white is not an ink — a white object set to overprint prints nothing at all and simply disappears.',
    sections: [
      {
        id: 'what',
        heading: 'Knockout and overprint',
        body: `
![figure:overprint]

- **Knockout** — the default. A yellow circle on a cyan background is printed by leaving a circular hole in the cyan plate. The circle prints yellow.
- **Overprint** — no hole is made. The yellow prints on top of the cyan, and the circle comes out green.

Overprint is an attribute of an object, stored separately for its fill and its stroke. It does nothing when the object sits on blank paper, which is why it can stay unnoticed for a long time.
`,
      },
      {
        id: 'white',
        heading: 'White overprint',
        body: `
White in print means "no ink here": the paper shows through. A white object normally works by knocking a hole in what is below it. Set to overprint, it no longer makes the hole and has no ink of its own to add, so nothing is printed. White text on a colored background vanishes completely.

It usually happens like this: a black object was set to overprint, which is reasonable; later it was changed to white, or copied and recolored, and the attribute came along. Most screens, and many office printers, do not simulate overprint, so the white text looks perfect until the job comes back from the press.
`,
      },
      {
        id: 'black',
        heading: 'Black overprint is normal',
        body: `
Black text is usually overprinted on purpose. If small black text knocked out of a colored background, the slightest misregistration would leave a white halo around every letter. Printing the black on top avoids that, and the shop's workflow often applies it to K100 objects automatically, whatever the file says.

One side effect: a large K100 shape over a photo lets the photo show through faintly, because black ink is not fully opaque. For large black areas over other artwork, use a [rich black](/guide/rich-black), which is not overprinted automatically.
`,
      },
      {
        id: 'check',
        heading: 'How to check for overprint',
        body: `
- **Preflight Pro** — drop the file on the [preflight tool](/). It tells you when overprint is switched on anywhere in the file, and reports white objects in such a file as a suspected white overprint, marked on the proof. The white-overprint simulation then shows the page the way it would print, with those objects gone.
- **Acrobat** — Preferences > Page Display > "Use Overprint Preview: Always". With it off, Acrobat shows overprinting objects as if they knocked out. Acrobat Pro also has Print Production > Output Preview, which simulates overprint.
- **Illustrator** — View > Overprint Preview shows the result. The setting is in Window > Attributes: "Overprint Fill" and "Overprint Stroke".
- **InDesign** — View > Overprint Preview, and Window > Output > Attributes for the setting.

To fix it, select the object and untick the overprint boxes. In Illustrator, Select > Same > Fill Color on a white object finds the others.
`,
      },
    ],
    faq: [
      {
        q: 'Why did my white text disappear when printed?',
        a: 'Almost certainly the text was set to overprint. White has no ink to print, so an overprinting white object leaves the background untouched. Switch overprint off for that object and export again.',
      },
      {
        q: 'Should I turn overprint off for everything?',
        a: 'For everything except black text, yes, unless you are using overprint deliberately. The shop will normally overprint K100 text itself.',
      },
      {
        q: 'Why does the PDF look right on my screen?',
        a: 'Because the viewer is not simulating overprint. Turn on Overprint Preview in Acrobat, or use the simulation in Preflight Pro, to see what the press will do.',
      },
      {
        q: 'Is overprint the same as the Multiply blend mode?',
        a: 'The result can look similar, but they are different mechanisms. Overprint is an instruction about plates; Multiply is transparency, which is calculated when the file is flattened or rendered.',
      },
    ],
  },

  ja: {
    title: 'オーバープリントと白ノセ：印刷で白が消える原因と確認方法',
    metaTitle: 'Acrobat なしでオーバープリントを確認する方法｜白ノセの原因',
    description:
      'オーバープリント（ノセ）とノックアウト（抜き）の違い、白いオブジェクトが印刷で消える「白ノセ」の原因、PDF・Illustrator・Acrobat での確認方法と直し方を解説します。',
    lead:
      '通常、オブジェクトは下にあるものを**ノックアウト（抜き）**します。下の色を取り除き、その場所には上の色だけを刷ります。**オーバープリント（ノセ）**に設定したオブジェクトは、下の色を抜かずに上から重ねて刷るので、インキが混ざります。黒い文字には便利な設定ですが、白に設定されていると事故になります。白はインキではないため、オーバープリントの白いオブジェクトは何も刷られず、消えてしまいます。',
    sections: [
      {
        id: 'what',
        heading: 'ノックアウトとオーバープリント',
        body: `
![figure:overprint]

- **ノックアウト（抜き）** — 初期設定です。シアンの背景に黄色の円を置くと、シアンの版に円形の穴があき、円は黄色で刷られます。
- **オーバープリント（ノセ）** — 穴をあけません。シアンの上に黄色を重ねて刷るので、円は緑になります。

オーバープリントはオブジェクトの属性で、塗りと線に別々に設定されます。オブジェクトが白い紙の上にあるあいだは何も起きないため、設定されたまま気づかれないことがあります。
`,
      },
      {
        id: 'white',
        heading: '白のオーバープリント（白ノセ）',
        body: `
印刷の白は「そこにはインキを乗せない」という意味で、紙の色がそのまま見えます。白いオブジェクトは、下の色に穴をあけることで白く見えています。オーバープリントに設定されていると、穴をあけず、重ねるインキもないので、何も刷られません。色の背景に置いた白い文字は、跡形もなく消えます。

よくある経緯はこうです。黒いオブジェクトにオーバープリントを設定した（これ自体は正しい使い方です）。あとでその色を白に変えた、またはコピーして色を変えたときに、属性がそのまま残った。多くの画面表示や事務用プリンターはオーバープリントを再現しないので、刷り上がるまで白い文字は正常に見えます。
`,
      },
      {
        id: 'black',
        heading: '黒のオーバープリント（スミノセ）は通常の処理',
        body: `
黒い文字は、意図的にオーバープリントにするのが一般的です。小さな黒い文字を色の背景から抜くと、わずかな見当ずれで文字のまわりに白いすき間が出ます。黒を上から重ねればそれを防げるので、多くの印刷所では、データの設定にかかわらず K100 のオブジェクトを自動的にオーバープリントにします。

注意点がひとつあります。写真の上に大きな K100 の図形を置くと、ブラックのインキは完全には不透明でないため、下の写真がうっすら透けて見えます。絵柄の上に広い黒を置くときは、自動でオーバープリントにならない[リッチブラック](/guide/rich-black)を使います。
`,
      },
      {
        id: 'check',
        heading: 'オーバープリントの確認方法',
        body: `
- **Preflight Pro** — [入稿データチェック](/)にファイルをドロップします。ファイルの中でオーバープリントが使われているかを報告し、その場合に白いオブジェクトがあれば、白ノセの疑いとして校正画面に場所を示します。「白ノセ再現」に切り替えると、そのオブジェクトが消えた、印刷したときの見え方を確認できます。
- **Acrobat** — 「環境設定」→「ページ表示」の「オーバープリントプレビューを使用」を「常に」にします。オフのままだと、オーバープリントのオブジェクトが抜きのように表示されます。Acrobat Pro では「印刷工程」→「出力プレビュー」でも再現できます。
- **Illustrator** — 「表示」→「オーバープリントプレビュー」で結果を確認できます。設定は「ウィンドウ」→「属性」の「塗りにオーバープリント」「線にオーバープリント」です。
- **InDesign** — 「表示」→「オーバープリントプレビュー」で確認し、「ウィンドウ」→「出力」→「プリント属性」で設定します。

直すには、オブジェクトを選んでオーバープリントのチェックを外します。Illustrator では、白いオブジェクトを選んで「選択」→「共通」→「カラー（塗り）」を使うと、同じ色のオブジェクトをまとめて選べます。
`,
      },
    ],
    faq: [
      {
        q: '印刷したら白い文字が消えていました。なぜですか？',
        a: 'その文字にオーバープリントが設定されていた可能性が高いです。白には刷るインキがないので、オーバープリントの白いオブジェクトは背景をそのまま残します。オーバープリントを解除して、書き出し直してください。',
      },
      {
        q: 'オーバープリントはすべて解除したほうがよいですか？',
        a: '意図して使っている場合を除き、黒い文字以外は解除しておくのが安全です。K100 の文字は、通常は印刷所側でオーバープリントにします。',
      },
      {
        q: '画面の PDF では正しく見えるのはなぜですか？',
        a: '表示ソフトがオーバープリントを再現していないためです。Acrobat のオーバープリントプレビューをオンにするか、Preflight Pro の白ノセ再現で、印刷したときの見え方を確認してください。',
      },
      {
        q: 'オーバープリントと「乗算」は同じですか？',
        a: '見た目は似ることがありますが、別の仕組みです。オーバープリントは版に対する指示で、乗算は透明効果です。透明効果は、分割・統合や描画のときに計算されます。',
      },
    ],
  },
};
