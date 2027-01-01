// The overall verdict on a checked file — one function for the result screen
// and the PDF report, so the two can never disagree.
//
// A file passes only when every check ran on all of it. Image resolution and
// the ink estimate of placed images are measured page by page; while pages
// are still unmeasured, or could not be measured, the file has no "pass" and
// no "ready to submit", whatever order the pages were viewed in and whenever
// the report is downloaded. Problems already found are reported regardless.

import type { AnalysisResult } from './types.ts';
import { formatPages } from './types.ts';
import { L } from './i18n.ts';

export type VerdictLevel = 'fail' | 'incomplete' | 'warn' | 'pass';

export interface Verdict {
  level: VerdictLevel;
  errs: number;
  warns: number;
  oks: number;
  text: string;            // headline, in the active language
  note: string | null;     // what is still missing, when something is
  pending: number;         // pages not measured yet
  unverified: number;      // pages that could not be measured
  measuring: boolean;      // the remaining pages are being measured right now
}

export function verdictOf(result: Pick<AnalysisResult, 'findings' | 'coverage'>): Verdict {
  const count = (sev: string) => result.findings.filter((x) => x.severity === sev).length;
  const errs = count('error'), warns = count('warning'), oks = count('ok');
  const cov = result.coverage;
  const pending = cov?.pending ?? 0;
  const blind = cov ? [...new Set([...cov.failed, ...cov.imagesUnknown])] : [];
  const unresolved = cov?.unresolved ?? 0;
  const incomplete = pending > 0 || blind.length > 0 || unresolved > 0;

  const parts: string[] = [];
  if (cov && pending > 0) {
    parts.push(L(
      `${pending} of ${cov.total} pages not measured yet (image resolution, ink estimate).`,
      `${cov.total} ページ中 ${pending} ページが未測定です (画像解像度・インキ量の推定)。`));
  }
  if (blind.length > 0) {
    parts.push(L(
      `Page(s) ${formatPages(blind)} could not be measured.`,
      `${formatPages(blind)} ページは測定できませんでした。`));
  }
  if (unresolved > 0) {
    parts.push(L(
      `${unresolved} placed image(s) could not be measured.`,
      `配置画像 ${unresolved} 点を測定できませんでした。`));
  }
  const note = parts.length ? parts.join(L(' ', '')) : null;

  const level: VerdictLevel = errs ? 'fail' : incomplete ? 'incomplete' : warns ? 'warn' : 'pass';
  const text = level === 'fail'
    ? L('Problems were found that need fixing', '修正が必要な問題が見つかりました')
    : level === 'incomplete'
      ? (pending > 0
        ? L('Not all pages are measured yet — no verdict until they are', '未測定のページがあるため、まだ合否を判定できません')
        : L('Some of the file could not be checked — no verdict on those parts', '確認できなかった部分があるため、合否を判定できません'))
      : level === 'warn'
        ? L('Ready to submit, but some items are worth reviewing', '入稿できますが、確認しておきたい項目があります')
        : L('All checks passed', 'すべてのチェックに合格しました');

  return { level, errs, warns, oks, text, note, pending, unverified: blind.length, measuring: !!cov?.measuring };
}
