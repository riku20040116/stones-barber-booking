/**
 * ホームページの「○月の定休日」の読み取りのテスト。`npm test` で動く。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlToLines, parseClosureNotice, type ClosureNotice } from "./parse.ts";

const TODAY = "2026-12-19";

function brief(n: ClosureNotice) {
  return n.months.map((m) => ({ ym: `${m.year}-${m.month}`, days: m.days, listed: m.listed, warnings: m.warnings }));
}

// -----------------------------------------------------------------------------
// 2026-12-19 に www.stonesbarber.com から取得した HTML（関係する部分だけ。中身はそのまま）
// -----------------------------------------------------------------------------
const SITE_2026_12 = `
<div id="cc-m-13316080690" class="j-module n j-text "><p style="text-align: center;">
    <span style="color: hsl(36, 100%, 50%); font-family: Meiryo, 'MS PGothic', arial, sans-serif; font-size: 14px;">￣￣￣￣￣￣￣￣￣￣￣￣￣￣￣￣￣￣￣￣</span>
</p>
<p style="text-align: center;">

</p>
<p style="text-align: center;">
    <span style="color: hsl(36, 100%, 50%);"><strong>12月の定休日</strong></span>
</p>
<p style="text-align: center;">
    <span style="color: hsl(36, 100%, 50%);"><strong>7日㈪14日㈪</strong></span>
</p>
<p style="text-align: center;">
    <span style="color: hsl(36, 100%, 50%);"><strong>21日㈪</strong></span><strong style="color: #ff9900; font-size: 1em;">　</strong>
</p>
<p style="text-align: center;">
    <strong style="font-size: 1em; color: #ff9900;">1月の定休日</strong>
</p>
<p style="text-align: center;">
    <strong style="font-size: 1em; color: #ff9900;">1.2.3.4日</strong>
</p>
<p style="text-align: center;">
    <strong style="font-size: 1em; color: #ff9900;">11日㈪18日㈪</strong>
</p>
<p style="text-align: center;">
    <strong style="font-size: 1em; color: #ff9900;">19日㈫25日㈪</strong>
</p>
<p style="text-align: center;">
    <strong style="font-size: 1em; color: #ff9900;">  </strong>
</p>
<p style="text-align: center;">
    <span style="color: hsl(36, 100%, 50%); font-family: Meiryo, 'MS PGothic', arial, sans-serif; font-size: 14px;">＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿＿</span>
</p></div><div id="cc-m-13433266590" class="j-module n j-hr ">    <hr/>
</div>
<p>当店は漢方薬でおなじみクラシエのBASARA薬用シャンプーをすべてのお客様に使用しております。</p>
<div>
    💈STONE'S BARBER💈
</div>
<div>
    福岡市東区若宮２丁目2-37 永正店舗105
</div>
<div>
    <span style="font-weight: 700 !important;"><a href="tel:0922318037" class="">092-231-8037<br/>
    <br/></a></span>
</div>
<div>
    <b>💈営業時間💈</b>
</div>
<div>
    <p>
        平日      9:30〜19:30
    </p>
    <div>
        土日祝  9:00〜19:00
    </div>
    <div>
        <span style="font-weight: bold;">💈定休日💈<br/></span>毎週月曜日
    </div>
    <div>
        毎月第３月曜日、火曜日連休
    </div>
</div>
<script>window.regModule("module_textWithImage", {"data":{"id":13183509090}});</script>
`;

test("実物の HTML: 12月と1月の定休日を読める", () => {
  const n = parseClosureNotice(SITE_2026_12, TODAY);
  assert.deepEqual(brief(n), [
    { ym: "2026-12", days: [7, 14, 21], listed: true, warnings: [] },
    { ym: "2027-1", days: [1, 2, 3, 4, 11, 18, 19, 25], listed: true, warnings: [] },
  ]);
  assert.deepEqual(n.warnings, []);
  // 管理画面に見せる元の文字
  assert.deepEqual(n.months[0]!.lines, ["12月の定休日", "7日(月)14日(月)", "21日(月)"]);
});

test("実物の HTML: いつもの定休日の説明（毎週月曜日）は月の休みとして読まない", () => {
  const n = parseClosureNotice(SITE_2026_12, TODAY);
  assert.equal(n.months.length, 2);
});

test("htmlToLines: スクリプトを除き、全角を半角にする", () => {
  const lines = htmlToLines("<p>１２月の定休日</p><script>var a = '1日';</script><p>７日㈪</p>");
  assert.deepEqual(lines, ["12月の定休日", "7日(月)"]);
});

// -----------------------------------------------------------------------------
// 書き方のゆれ
// -----------------------------------------------------------------------------

test("いろいろな書き方: 並び・期間・月をまたぐ期間", () => {
  const n = parseClosureNotice(
    ["12月の定休日", "7・14・21日", "年末年始", "29日~1月3日"].join("\n"),
    TODAY,
  );
  assert.deepEqual(brief(n), [
    { ym: "2026-12", days: [7, 14, 21, 29, 30, 31], listed: true, warnings: [] },
    // 1月は見出しが無いので「休みを足すだけ」（listed: false）
    { ym: "2027-1", days: [1, 2, 3], listed: false, warnings: [] },
  ]);
});

test("いろいろな書き方: 12/29~1/3、1~4日、見出しと同じ行の日付", () => {
  const a = parseClosureNotice("12月の定休日 7日(月)・14日(月)\n12/29~1/3", TODAY);
  assert.deepEqual(a.months.map((m) => [m.month, m.days]), [[12, [7, 14, 29, 30, 31]], [1, [1, 2, 3]]]);
  const b = parseClosureNotice("【1月の定休日】\n1~4日\n11日\n18日~19日", TODAY);
  assert.deepEqual(b.months.map((m) => [m.year, m.month, m.days]), [[2027, 1, [1, 2, 3, 4, 11, 18, 19]]]);
});

test("いろいろな書き方: 毎週月曜日・第3月曜日、火曜日連休", () => {
  const n = parseClosureNotice("2月の定休日\n毎週月曜日\n第3月曜日、火曜日連休", TODAY);
  // 2027年2月: 月曜は 1・8・15・22、第3月曜は 15 日でその翌日 16 日（火）
  assert.deepEqual(brief(n), [{ ym: "2027-2", days: [1, 8, 15, 16, 22], listed: true, warnings: [] }]);
});

test("見出しの後ろの「は以下の通りです」も見出しとして読む", () => {
  const n = parseClosureNotice("1月の定休日は以下の通りです。\n1・2・3・4日", TODAY);
  assert.deepEqual(n.months.map((m) => m.days), [[1, 2, 3, 4]]);
});

test("年の書いてある見出し", () => {
  const n = parseClosureNotice("2027年3月の定休日\n1日(月)", TODAY);
  assert.deepEqual(n.months.map((m) => [m.year, m.month, m.days, m.warnings]), [[2027, 3, [1], []]]);
});

test("年の書いていない月は、今日から見て近い年（3 か月前〜8 か月先）", () => {
  const n = parseClosureNotice("8月の定休日\n3日\n9月の定休日\n7日\n10月の定休日\n5日", TODAY);
  // 今日は 2026-12-19: 9・10 月は 2026 年（3 か月前まで）、8 月は 2027 年（2026 年 8 月は 4 か月前）
  assert.deepEqual(n.months.map((m) => `${m.year}-${m.month}`), ["2026-9", "2026-10", "2027-8"]);
});

// -----------------------------------------------------------------------------
// 間違えないための決まり
// -----------------------------------------------------------------------------

test("曜日が合わないときは注意を付ける", () => {
  const n = parseClosureNotice("12月の定休日\n7日(火)14日(月)", TODAY);
  assert.deepEqual(n.months[0]!.days, [7, 14]);
  assert.deepEqual(n.months[0]!.warnings, ["12月7日は（火）と書かれていますが、2026年のカレンダーでは月曜日です"]);
});

test("営業時間の変更の行は休みとして読まない", () => {
  const n = parseClosureNotice("12月の定休日\n7日(月)14日(月)21日(月)\n31日は17時まで\n28日(月)は営業します", TODAY);
  assert.deepEqual(n.months[0]!.days, [7, 14, 21]);
  assert.equal(n.months[0]!.warnings.length, 2);
  assert.match(n.months[0]!.warnings[0]!, /営業時間の変更などの行は読み取っていません（「31日は17時まで」）/);
});

test("区切り線・別の話題の行で読み終わる", () => {
  const n = parseClosureNotice(
    ["12月の定休日", "7日(月)", "＿＿＿＿＿＿", "15日はセール"].join("\n"),
    TODAY,
  );
  assert.deepEqual(n.months[0]!.days, [7]);
  const m = parseClosureNotice(["1月の定休日", "4日(月)", "ご予約はこちらから", "092-231-8037"].join("\n"), TODAY);
  assert.deepEqual(m.months.map((x) => x.days), [[4]]);
});

test("見出しだけで日付が読めないときは注意を付ける", () => {
  const n = parseClosureNotice("1月の定休日\n未定", TODAY);
  assert.deepEqual(brief(n), [
    { ym: "2027-1", days: [], listed: true, warnings: ["「1月の定休日」の日付を読み取れませんでした"] },
  ]);
});

test("ありえない日付は使わない", () => {
  const n = parseClosureNotice("2月の定休日\n30日", TODAY);
  assert.deepEqual(n.months[0]!.days, []);
  assert.ok(n.months[0]!.warnings.includes("2月30日という日はありません"));
});

test("「12月の休み明けは」のような文は見出しにしない", () => {
  const n = parseClosureNotice("12月の休み明けは混み合います\n5日", TODAY);
  assert.deepEqual(n.months, []);
  assert.deepEqual(n.warnings, ["ホームページに「○月の定休日」が見つかりませんでした"]);
});

test("お知らせが無いページ", () => {
  const n = parseClosureNotice("<p>ようこそ</p><p>092-231-8037</p>", TODAY);
  assert.deepEqual(n, { months: [], warnings: ["ホームページに「○月の定休日」が見つかりませんでした"] });
});
