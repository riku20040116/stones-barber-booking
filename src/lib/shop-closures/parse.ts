/**
 * お店のホームページ（www.stonesbarber.com）のトップに書かれている「○月の定休日」を読む。
 *
 * 2026-12 時点の書き方（このまま読める）:
 *   12月の定休日
 *   7日㈪14日㈪
 *   21日㈪
 *   1月の定休日
 *   1.2.3.4日
 *   11日㈪18日㈪
 *   19日㈫25日㈪
 *
 * ほかに読める書き方: 「7・14・21日」「29日〜1月3日」「12/29〜1/3」「1〜4日」「毎週月曜日」「第3月曜日、火曜日連休」
 *
 * 決まりごと:
 *   - 「○月の定休日」の見出しがある月は、そこに書いてある日がその月の休みの全部（apply.ts）
 *   - 見出しの下は、日付の書かれた行が続くあいだ読む。区切り線（＿＿＿）や別の話題の行で終わり
 *   - 「時」「:」「営業」を含む行（営業時間の変更など）は読まない（休みと取り違えないため）
 *   - 曜日が書いてあれば、その日付の曜日と合っているか確かめる（合わない月には注意を付ける）
 *   - 年が書いていなければ、今日から見て近い年（3 か月前〜8 か月先）にする
 *
 * データベース・ネットワークを使わない純粋な処理。テスト: parse.test.ts（`npm test`）
 */
import { WEEKDAY_LABELS, daysInMonth, dowOfYmd, nthWeekdayDay } from "./rules.ts";

export type MonthClosures = {
  year: number;
  month: number;
  /** 休みの日（その月の何日か。小さい順） */
  days: number[];
  /** 「○月の定休日」の見出しがあった（＝この月の休みは全部書いてある） */
  listed: boolean;
  /** 読み取りで気になった点。1 つでもあれば、この月は「休みを足す」だけにする（apply.ts） */
  warnings: string[];
  /** 読み取った元の文字（管理画面で見せる） */
  lines: string[];
};

export type ClosureNotice = {
  months: MonthClosures[];
  /** 月に結び付かない注意 */
  warnings: string[];
};

type Ref = { y: number; m: number; d: number };

// =============================================================================
// HTML → 行
// =============================================================================

function normalizeLine(s: string): string {
  return s
    .normalize("NFKC") // 全角→半角、「㈪」→「(月)」
    .replace(/[〜～~]/g, "~")
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** HTML を、画面に見える文字の行にする（タグ・スクリプトを除く） */
export function htmlToLines(html: string): string[] {
  return html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(
      /<\/?(?:p|div|li|ul|ol|h[1-6]|tr|td|th|table|section|article|header|footer|aside|nav|figure|figcaption|blockquote|dd|dt|dl)\b[^>]*>/gi,
      "\n",
    )
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/gi, "&")
    .split("\n")
    .map(normalizeLine)
    .filter(Boolean);
}

// =============================================================================
// 見出し（「12月の定休日」）
// =============================================================================

const HEADER_RE =
  /^[^\d]{0,8}?(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(?:の\s*)?(?:定休日|休業日|店休日|お休み|休日|休み)(.*)$/;
/** 見出しの後ろに続いてよい言葉（「12月の定休日は以下の通りです」など） */
const HEADER_TAIL_RE =
  /^(?:は|です|のお知らせ|のご案内|について|となります|は以下(?:の通り)?(?:です)?|は下記(?:の通り)?(?:です)?)?[。.!！]*$/;

type Header = { year: number | null; month: number; rest: string };

function matchHeader(line: string): Header | null {
  const m = HEADER_RE.exec(line);
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  const rest = (m[3] ?? "").replace(/^[\s:：】\])）」』★☆💈■□◆◇]+/u, "").trim();
  // 「12月の休み明けは混雑します」のような文は見出しではない
  if (rest && !/\d/.test(rest) && !HEADER_TAIL_RE.test(rest)) return null;
  return { year: m[1] ? Number(m[1]) : null, month, rest: /\d/.test(rest) ? rest : "" };
}

/** 年の書いていない月を、今日から見て近い年にする（3 か月前〜8 か月先） */
function resolveYear(month: number, today: string): number {
  const ty = Number(today.slice(0, 4));
  const tm = Number(today.slice(5, 7));
  const base = ty * 12 + (tm - 1);
  for (const y of [ty - 1, ty, ty + 1]) {
    const diff = y * 12 + (month - 1) - base;
    if (diff >= -3 && diff <= 8) return y;
  }
  return ty;
}

/** 区間の中で月だけ書かれた日付（「1月3日」）の年を、区間の月にいちばん近い年にする */
function nearYear(month: number, base: { y: number; m: number }): number {
  let best = base.y;
  let bestDiff = Infinity;
  for (const y of [base.y - 1, base.y, base.y + 1]) {
    const diff = Math.abs(y * 12 + month - (base.y * 12 + base.m));
    if (diff < bestDiff) {
      best = y;
      bestDiff = diff;
    }
  }
  return best;
}

// =============================================================================
// 1 行から日付を取り出す
// =============================================================================

const WD = "[月火水木金土日]";

function wdIndex(ch: string): number {
  return (WEEKDAY_LABELS as readonly string[]).indexOf(ch);
}

type LineResult = {
  refs: Ref[];
  /** 「7日(月)」のように曜日が書いてあったもの（あとで合っているか確かめる） */
  checks: { ref: Ref; wd: number }[];
  warnings: string[];
};

/** 営業時間の変更などの行（休みと取り違えないよう、読まない） */
const HOURS_RE = /\d{1,2}\s*時|\d{1,2}:\d{2}|営業/;

function readDayLine(text: string, sec: { y: number; m: number }): LineResult {
  const out: LineResult = { refs: [], checks: [], warnings: [] };
  const inSec = (d: number): Ref => ({ y: sec.y, m: sec.m, d });
  const explicit = (m: number, d: number): Ref => ({ y: nearYear(m, sec), m, d });
  let s = ` ${text} `;
  const take = (re: RegExp, fn: (...g: string[]) => void) => {
    s = s.replace(re, (...args) => {
      fn(...(args.slice(0, -2) as string[]));
      return " ";
    });
  };

  // 毎週月曜日
  take(new RegExp(`毎週\\s*(${WD})\\s*曜日?`, "g"), (_a, w) => {
    const dow = wdIndex(w!);
    for (let d = 1; d <= daysInMonth(sec.y, sec.m); d++) {
      if (dowOfYmd(sec.y, sec.m, d) === dow) out.refs.push(inSec(d));
    }
  });

  // 第3月曜日（「第3月曜日、火曜日連休」は第3月曜日とその翌日）
  take(
    new RegExp(`第\\s*([1-5])\\s*(${WD})\\s*曜日?(?:\\s*[、・,と]\\s*(${WD})\\s*曜日?)?`, "g"),
    (_a, n, w1, w2) => {
      const dow1 = wdIndex(w1!);
      const d1 = nthWeekdayDay(sec.y, sec.m, Number(n), dow1);
      if (d1 == null) return;
      out.refs.push(inSec(d1));
      if (!w2) return;
      const dow2 = wdIndex(w2);
      if (dow2 === (dow1 + 1) % 7) {
        if (d1 + 1 <= daysInMonth(sec.y, sec.m)) out.refs.push(inSec(d1 + 1));
      } else {
        const d2 = nthWeekdayDay(sec.y, sec.m, Number(n), dow2);
        if (d2 != null) out.refs.push(inSec(d2));
      }
    },
  );

  // 「7(月)」→「7日(月)」
  s = s.replace(new RegExp(`(\\d{1,2})\\s*(?=\\(\\s*${WD}\\s*\\))`, "g"), "$1日");

  // 曜日の書かれた日付（確かめるために控える。日付そのものはあとで読む）
  for (const m of s.matchAll(
    new RegExp(`(?:(\\d{1,2})\\s*月\\s*)?(\\d{1,2})\\s*日\\s*\\(\\s*(${WD})\\s*(?:曜日?)?\\s*\\)`, "g"),
  )) {
    const ref = m[1] ? explicit(Number(m[1]), Number(m[2])) : inSec(Number(m[2]));
    out.checks.push({ ref, wd: wdIndex(m[3]!) });
  }
  s = s.replace(/\(\s*[月火水木金土日祝](?:曜日?)?\s*\)/g, " ");

  // 期間: 12/29~1/3
  take(/(\d{1,2})\s*\/\s*(\d{1,2})\s*(?:~|-|から)\s*(\d{1,2})\s*\/\s*(\d{1,2})/g, (_a, m1, d1, m2, d2) => {
    pushRange(out, explicit(Number(m1), Number(d1)), explicit(Number(m2), Number(d2)));
  });
  // 期間: 29日~1月3日 / 1~4日
  take(
    /(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*日?\s*(?:~|-|から)\s*(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*日/g,
    (_a, m1, d1, m2, d2) => {
      const start = m1 ? explicit(Number(m1), Number(d1)) : inSec(Number(d1));
      let end = m2 ? explicit(Number(m2), Number(d2)) : { ...start, d: Number(d2) };
      // 「29日~3日」のように月をまたぐ書き方
      if (!m2 && Number(d2) < start.d) {
        const nm = start.m === 12 ? 1 : start.m + 1;
        end = { y: start.m === 12 ? start.y + 1 : start.y, m: nm, d: Number(d2) };
      }
      pushRange(out, start, end);
    },
  );
  // 月のついた日付: 1月3日 / 12/29
  take(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/g, (_a, m1, d1) => out.refs.push(explicit(Number(m1), Number(d1))));
  take(/(?<!\d)(\d{1,2})\s*\/\s*(\d{1,2})(?!\d)/g, (_a, m1, d1) => out.refs.push(explicit(Number(m1), Number(d1))));
  // 並び: 1.2.3.4日 / 7・14・21日
  take(/(\d{1,2}(?:\s*[.・,、]\s*\d{1,2})+)\s*日/g, (_a, list) => {
    for (const n of list!.split(/[.・,、]/)) out.refs.push(inSec(Number(n.trim())));
  });
  // ひとつ: 7日
  take(/(\d{1,2})\s*日/g, (_a, d1) => out.refs.push(inSec(Number(d1))));

  // 読み残した数字があれば知らせる
  const left = s
    .replace(/休み|休業|お休み|定休日?|連休|臨時|年末年始|年末|年始|お盆|毎月|です|となります|いたします|致します|します|および|及び/g, " ")
    .trim();
  if (/\d/.test(left)) out.warnings.push(`読めなかった数字があります（「${text}」）`);
  return out;
}

function pushRange(out: LineResult, start: Ref, end: Ref): void {
  const a = Date.UTC(start.y, start.m - 1, start.d);
  const b = Date.UTC(end.y, end.m - 1, end.d);
  const days = Math.round((b - a) / 86_400_000);
  if (days < 0 || days > 40) {
    out.warnings.push(`期間の書き方が読めませんでした（${start.m}月${start.d}日〜${end.m}月${end.d}日）`);
    return;
  }
  for (let i = 0; i <= days; i++) {
    const t = new Date(a + i * 86_400_000);
    out.refs.push({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() });
  }
}

/** 日付は無いが、区間の中にあってもよい短い見出し（「年末年始」など） */
function isLabelLine(line: string): boolean {
  return !/\d/.test(line) && line.length <= 12 && /年末|年始|お盆|連休|休|臨時|祝/.test(line);
}

/** 文字も数字も無い行（＿＿＿ や ￣￣￣ の区切り線） */
function isSeparator(line: string): boolean {
  return !/[\p{L}\p{N}]/u.test(line);
}

const MAX_SECTION_LINES = 12;

// =============================================================================
// 全体
// =============================================================================

/**
 * ホームページの HTML（または文字）から「○月の定休日」を読む。
 * @param today 今日（日本時間の "YYYY-MM-DD"）。年の書いていない月の年を決めるのに使う
 */
export function parseClosureNotice(htmlOrText: string, today: string): ClosureNotice {
  const lines = /<[a-z!/][\s\S]*>/i.test(htmlOrText)
    ? htmlToLines(htmlOrText)
    : htmlOrText.split(/\r?\n/).map(normalizeLine).filter(Boolean);

  const byKey = new Map<string, MonthClosures>();
  const entry = (y: number, m: number): MonthClosures => {
    const k = `${y}-${m}`;
    let e = byKey.get(k);
    if (!e) {
      e = { year: y, month: m, days: [], listed: false, warnings: [], lines: [] };
      byKey.set(k, e);
    }
    return e;
  };
  const addWarning = (e: MonthClosures, w: string) => {
    if (!e.warnings.includes(w)) e.warnings.push(w);
  };

  let i = 0;
  while (i < lines.length) {
    const h = matchHeader(lines[i]!);
    if (!h) {
      i++;
      continue;
    }
    const sec = { y: h.year ?? resolveYear(h.month, today), m: h.month };
    const own = entry(sec.y, sec.m);
    own.listed = true;
    own.lines.push(lines[i]!);

    const contents: string[] = h.rest ? [h.rest] : [];
    let j = i + 1;
    for (; j < lines.length && j - i <= MAX_SECTION_LINES; j++) {
      const line = lines[j]!;
      if (matchHeader(line) || isSeparator(line)) break;
      if (HOURS_RE.test(line)) {
        own.lines.push(line);
        addWarning(own, `営業時間の変更などの行は読み取っていません（「${line}」）。必要なら管理画面の「休業日」で登録してください`);
        continue;
      }
      if (isLabelLine(line)) {
        own.lines.push(line);
        continue;
      }
      // 日付の無い行・電話番号などの行が来たら、この見出しの区間はおしまい
      if (!/\d\s*(?:日|\/|\()/.test(line) && !/毎週|第\s*[1-5]/.test(line)) break;
      own.lines.push(line);
      contents.push(line);
    }
    i = j;

    for (const text of contents) {
      const r = readDayLine(text, sec);
      for (const w of r.warnings) addWarning(own, w);
      for (const ref of r.refs) {
        const e = entry(ref.y, ref.m);
        if (ref.d < 1 || ref.d > daysInMonth(ref.y, ref.m)) {
          addWarning(e, `${ref.m}月${ref.d}日という日はありません`);
          continue;
        }
        if (!e.days.includes(ref.d)) e.days.push(ref.d);
      }
      for (const { ref, wd } of r.checks) {
        if (ref.d < 1 || ref.d > daysInMonth(ref.y, ref.m)) continue;
        const actual = dowOfYmd(ref.y, ref.m, ref.d);
        if (actual !== wd) {
          addWarning(
            entry(ref.y, ref.m),
            `${ref.m}月${ref.d}日は（${WEEKDAY_LABELS[wd]}）と書かれていますが、${ref.y}年のカレンダーでは${WEEKDAY_LABELS[actual]}曜日です`,
          );
        }
      }
    }
  }

  const months = [...byKey.values()]
    .map((e) => ({ ...e, days: [...e.days].sort((a, b) => a - b) }))
    .sort((a, b) => a.year - b.year || a.month - b.month);
  for (const e of months) {
    if (e.listed && e.days.length === 0) {
      addWarning(e, `「${e.month}月の定休日」の日付を読み取れませんでした`);
    }
  }
  const warnings = months.some((e) => e.listed) ? [] : ["ホームページに「○月の定休日」が見つかりませんでした"];
  return { months, warnings };
}
