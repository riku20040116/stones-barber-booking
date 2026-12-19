/**
 * ホームページから読んだ「○月の定休日」を、予約システムのカレンダーの例外（休業・営業）にする。
 *
 *   ホームページに見出しがある月（listed）で、読み取りに気になる点が無いとき:
 *     - 書いてある日      → 休み
 *     - 書いていない日で、いつもなら休みの日（月曜・第3月曜の翌日の火曜）→ 営業日（いつもの営業時間）
 *       例）2026年12月の定休日は「7・14・21日」なので、28日（月）は営業日になる
 *   見出しが無い月・気になる点がある月:
 *     - 書いてある日だけ休みを足す（いつもの定休日を営業日にはしない。間違えて開けないため）
 *   ホームページに何も無い月:
 *     - 何もしない（いつもの定休日のまま。rules.ts）
 *
 * 管理画面の「休業日」で登録した日は、これより優先される（queries.ts で先に並べる）。
 * データベース・ネットワークを使わない純粋な処理。テスト: apply.test.ts
 */
import type { ClosureNotice, MonthClosures } from "./parse.ts";
import { daysInMonth, standardHours, standingClosureReason, ymd } from "./rules.ts";

/** calendar.ts の HolidayOverride と同じ形 */
export type ClosureOverride = {
  date: string;
  type: "closed" | "special_hours";
  open_time: string | null;
  close_time: string | null;
  reason: string | null;
};

/** お客様の画面の「休」の欄に出す言葉（縦書きで出るので短く） */
export const WEBSITE_CLOSED_REASON = "定休日";
export const WEBSITE_OPEN_REASON = "ホームページの定休日に無い日（営業）";

/** この月は「書いていない日は営業」として扱ってよいか */
export function isAuthoritative(m: MonthClosures): boolean {
  return m.listed && m.warnings.length === 0 && m.days.length > 0;
}

export function closureOverrides(notice: ClosureNotice, from: string, to: string): ClosureOverride[] {
  const out: ClosureOverride[] = [];
  for (const m of notice.months) {
    const full = isAuthoritative(m);
    const last = daysInMonth(m.year, m.month);
    for (let d = 1; d <= last; d++) {
      const date = ymd(m.year, m.month, d);
      if (date < from || date > to) continue;
      if (m.days.includes(d)) {
        out.push({ date, type: "closed", open_time: null, close_time: null, reason: WEBSITE_CLOSED_REASON });
      } else if (full && standingClosureReason(date)) {
        const h = standardHours(date);
        out.push({ date, type: "special_hours", open_time: h.open, close_time: h.close, reason: WEBSITE_OPEN_REASON });
      }
    }
  }
  return out;
}

/** いつもなら休みだが、ホームページに書いていないので営業日にする日（管理画面で見せる） */
export function openedStandingDays(m: MonthClosures): number[] {
  if (!isAuthoritative(m)) return [];
  const out: number[] = [];
  for (let d = 1; d <= daysInMonth(m.year, m.month); d++) {
    if (!m.days.includes(d) && standingClosureReason(ymd(m.year, m.month, d))) out.push(d);
  }
  return out;
}
