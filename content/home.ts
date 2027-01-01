// Questions and answers of the home page. The page shows them and its
// structured data repeats them, so both read this one list.

import type { Locale } from '@/lib/i18n';

export interface QA { q: string; a: string }

export const HOME_FAQ: Record<Locale, QA[]> = {
  en: [
    {
      q: 'Is Preflight Pro free?',
      a: 'Yes. It is completely free, has no usage limit and does not need an account.',
    },
    {
      q: 'Are my files uploaded anywhere?',
      a: 'No. The file is read and analysed by your browser on your own computer, and nothing is sent to a server. See [privacy](#privacy).',
    },
    {
      q: 'Does it replace the print shop’s own check?',
      a: 'No. It is a self-check before you submit, to catch the common problems early. The shop still inspects the file against its own equipment and rules.',
    },
    {
      q: 'Which files can I check?',
      a: 'PDF, Adobe Illustrator (.ai) saved as PDF-compatible, JPEG and PNG, up to 500 MB. See [supported file types](#formats).',
    },
    {
      q: 'Can I check whether a PDF is CMYK without Acrobat Pro?',
      a: 'Yes. Drop the PDF in and every RGB object is reported and marked on the page. [How to check if a PDF is CMYK or RGB](/guide/rgb-vs-cmyk) explains what the result means.',
    },
    {
      q: 'Can it check total ink coverage?',
      a: 'Yes. Colors of vector objects are checked exactly against the ink limit you set, and the ink in images is estimated and shown as an overlay on the page. See [total ink coverage](/guide/total-ink-coverage).',
    },
    {
      q: 'Does it work with PDFs made in Canva, PowerPoint or Word?',
      a: 'Yes, any PDF can be checked. Files from these tools most often lack bleed or are in RGB; the [print-ready checklist](/guide/print-ready-checklist) shows what to look at.',
    },
    {
      q: 'Can it fix the problems it finds?',
      a: 'No. It shows what is wrong and where. Correct the file in the application you made it with, export it again and re-run the check.',
    },
    {
      q: 'Is it open source?',
      a: 'Yes. The source code is published on GitHub under the MIT License.',
    },
  ],
  ja: [
    {
      q: 'Preflight Pro は無料ですか？',
      a: 'はい。完全に無料で、回数の制限もアカウントの登録もありません。',
    },
    {
      q: 'ファイルはどこかにアップロードされますか？',
      a: 'いいえ。ファイルはお使いのコンピューターのブラウザの中で読み込まれ、解析されます。サーバーには何も送信されません。詳しくは[プライバシー](#privacy)をご覧ください。',
    },
    {
      q: '印刷所のデータチェックの代わりになりますか？',
      a: 'いいえ。よくある不備を早めに見つけるための、入稿前のセルフチェックです。印刷所は、自社の設備と基準に照らしてあらためてデータをチェックします。',
    },
    {
      q: 'どのファイルをチェックできますか？',
      a: 'PDF、PDF 互換で保存した Adobe Illustrator (.ai)、JPEG、PNG で、500MB までです。詳しくは[対応ファイル形式](#formats)をご覧ください。',
    },
    {
      q: 'Acrobat Pro がなくても、PDF が CMYK かどうかを確認できますか？',
      a: 'はい。PDF をドロップすると、RGB のオブジェクトをすべて報告し、ページ上の場所を示します。結果の見方は[PDF が CMYK か確認する方法](/guide/rgb-vs-cmyk)で解説しています。',
    },
    {
      q: '総インキ量 (TAC 値) は確認できますか？',
      a: 'はい。ベクターオブジェクトの色は、設定したインキ上限に対して正確に判定します。画像のインキ量は推定値で、濃い部分をページに重ねて表示します。詳しくは[総インキ量の解説](/guide/total-ink-coverage)をご覧ください。',
    },
    {
      q: 'Canva、PowerPoint、Word で作った PDF もチェックできますか？',
      a: 'はい、どの PDF でもチェックできます。これらのツールで作ったデータは、塗り足しがない、RGB のままになっている、といった不備が多く見られます。確認する点は[入稿前チェックリスト](/guide/print-ready-checklist)にまとめています。',
    },
    {
      q: '見つかった問題を修正することはできますか？',
      a: 'いいえ。どこに何の問題があるかを示すツールです。データを作成したアプリで修正し、書き出し直してから、もう一度チェックしてください。',
    },
    {
      q: 'オープンソースですか？',
      a: 'はい。ソースコードは MIT ライセンスで GitHub に公開しています。',
    },
  ],
};
