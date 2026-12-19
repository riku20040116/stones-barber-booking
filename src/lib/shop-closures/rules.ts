/**
 * いつもの定休日と営業時間（お店のホームページ www.stonesbarber.com の「💈定休日💈」「💈営業時間💈」）。
 *
 *   定休日   毎週月曜日 ／ 毎月第3月曜日・火曜日連休（= 第3月曜日とその翌日の火曜日）
 *   営業時間 平日 9:30〜19:30 ／ 土日 9:00〜19:00
 *
 * ホームページに「○月の定休日」が書いてある月は、そちらが優先（parse.ts・apply.ts）。
 * ここは、書いていない月に使う「いつもの」ルール。
 *
 * 画面（ブラウザ）とサーバーの両方で使う。日付は "YYYY-MM-DD"（日本時間の日付）。
 */

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function ymd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** その月の日数（month は 1〜12） */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 曜日（0=日 … 6=土）。日付だけを見るので、時差の影響は受けない */
export function dowOfYmd(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function dowOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return dowOfYmd(y, m, d);
}

/** その月の第 n 何曜日が何日か（無ければ null） */
export function nthWeekdayDay(year: number, month: number, n: number, dow: number): number | null {
  const first = dowOfYmd(year, month, 1);
  const day = 1 + ((dow - first + 7) % 7) + (n - 1) * 7;
  return day <= daysInMonth(year, month) ? day : null;
}

/**
 * 第3月曜日の翌日の火曜日か。
 * 第3月曜日は 15〜21 日のどれかなので、その翌日は「16〜22 日の火曜日」になる。
 *
 * 以前は「第3火曜日（15〜21 日の火曜日）」で判定していたが、月の 1 日が火曜日の月
 * （例: 2026年12月・2027年6月）では第3火曜日が第3月曜日より前に来てしまい、連休にならなかった。
 */
export function isTuesdayAfterThirdMonday(date: string): boolean {
  const dom = Number(date.slice(8, 10));
  return dowOf(date) === 2 && dom >= 16 && dom <= 22;
}

/** いつもの定休日なら、お客様に見せる理由。営業日なら null */
export function standingClosureReason(date: string): string | null {
  const dow = dowOf(date);
  if (dow === 1) return "毎週月曜は定休日です";
  if (isTuesdayAfterThirdMonday(date)) return "第3月曜・火曜は連休のため休業です";
  return null;
}

/** いつもの営業時間（土日 9:00〜19:00、それ以外 9:30〜19:30） */
export function standardHours(date: string): { open: string; close: string } {
  const dow = dowOf(date);
  return dow === 0 || dow === 6 ? { open: "09:00", close: "19:00" } : { open: "09:30", close: "19:30" };
}

export const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"] as const;
