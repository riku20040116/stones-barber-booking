/**
 * ホームページの定休日 → カレンダーの例外 のテスト。`npm test` で動く。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClosureNotice } from "./parse.ts";
import { closureOverrides, openedStandingDays } from "./apply.ts";

const TODAY = "2026-12-19";
const SITE = ["12月の定休日", "7日(月)14日(月)", "21日(月)", "1月の定休日", "1.2.3.4日", "11日(月)18日(月)", "19日(火)25日(月)"].join("\n");

function brief(rows: ReturnType<typeof closureOverrides>) {
  return rows.map((r) => `${r.date} ${r.type}${r.open_time ? ` ${r.open_time}-${r.close_time}` : ""}`);
}

test("12月: 書いてある日は休み、書いていない月曜（28日）と第3月曜の翌日（22日）は営業日", () => {
  const n = parseClosureNotice(SITE, TODAY);
  assert.deepEqual(brief(closureOverrides(n, "2026-12-19", "2026-12-31")), [
    "2026-12-21 closed",
    "2026-12-22 special_hours 09:30-19:30",
    "2026-12-28 special_hours 09:30-19:30",
  ]);
  assert.deepEqual(openedStandingDays(n.months[0]!), [22, 28]);
});

test("1月: 年始の 1〜3 日（金土日）も休み。月曜はすべて書いてあるので営業日は増えない", () => {
  const n = parseClosureNotice(SITE, TODAY);
  assert.deepEqual(brief(closureOverrides(n, "2027-01-01", "2027-01-31")), [
    "2027-01-01 closed",
    "2027-01-02 closed",
    "2027-01-03 closed",
    "2027-01-04 closed",
    "2027-01-11 closed",
    "2027-01-18 closed",
    "2027-01-19 closed",
    "2027-01-25 closed",
  ]);
  assert.deepEqual(openedStandingDays(n.months[1]!), []);
});

test("ホームページに書いていない月（2月）は何もしない（いつもの定休日のまま）", () => {
  const n = parseClosureNotice(SITE, TODAY);
  assert.deepEqual(closureOverrides(n, "2027-02-01", "2027-02-28"), []);
});

test("期間の外の日は入れない", () => {
  const n = parseClosureNotice(SITE, TODAY);
  assert.deepEqual(brief(closureOverrides(n, "2026-12-20", "2026-12-21")), ["2026-12-21 closed"]);
});

test("気になる点がある月は、休みを足すだけ（月曜などを営業日にしない）", () => {
  const n = parseClosureNotice("12月の定休日\n7日(火)14日(月)", TODAY); // 7日は月曜なのに（火）
  assert.deepEqual(brief(closureOverrides(n, "2026-12-01", "2026-12-31")), ["2026-12-07 closed", "2026-12-14 closed"]);
  assert.deepEqual(openedStandingDays(n.months[0]!), []);
});

test("見出しの無い月に入った休み（12月の欄の「29日〜1月3日」の 1 月分）は、休みを足すだけ", () => {
  const n = parseClosureNotice("12月の定休日\n7・14・21日\n29日~1月3日", TODAY);
  const jan = closureOverrides(n, "2027-01-01", "2027-01-31");
  assert.deepEqual(brief(jan), ["2027-01-01 closed", "2027-01-02 closed", "2027-01-03 closed"]);
});

test("見出しだけで日付が読めない月は何もしない", () => {
  const n = parseClosureNotice("1月の定休日\n未定", TODAY);
  assert.deepEqual(closureOverrides(n, "2027-01-01", "2027-01-31"), []);
});
