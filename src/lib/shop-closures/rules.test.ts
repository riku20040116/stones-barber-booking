/**
 * いつもの定休日・営業時間のテスト。`npm test` で動く。
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { isTuesdayAfterThirdMonday, nthWeekdayDay, standardHours, standingClosureReason } from "./rules.ts";

test("毎週月曜は定休日", () => {
  assert.equal(standingClosureReason("2026-12-28"), "毎週月曜は定休日です");
  assert.equal(standingClosureReason("2026-12-29"), null);
});

test("第3月曜とその翌日の火曜は連休", () => {
  // 2027年1月: 第3月曜は 18 日 → 19 日（火）が休み
  assert.equal(standingClosureReason("2027-01-19"), "第3月曜・火曜は連休のため休業です");
  // 2027年2月: 第3月曜は 15 日 → 16 日（火）
  assert.ok(isTuesdayAfterThirdMonday("2027-02-16"));
});

test("月の 1 日が火曜日の月は、第3火曜日ではなく第3月曜日の翌日が休み", () => {
  // 2026年12月: 第3火曜は 15 日、第3月曜は 21 日 → 休みは 22 日（火）
  assert.equal(standingClosureReason("2026-12-15"), null);
  assert.equal(standingClosureReason("2026-12-22"), "第3月曜・火曜は連休のため休業です");
  // 2027年6月も同じ（第3月曜 21 日 → 22 日）
  assert.ok(!isTuesdayAfterThirdMonday("2027-06-15"));
  assert.ok(isTuesdayAfterThirdMonday("2027-06-22"));
});

test("第 n 何曜日", () => {
  assert.equal(nthWeekdayDay(2026, 12, 3, 1), 21); // 2026年12月の第3月曜
  assert.equal(nthWeekdayDay(2027, 1, 3, 1), 18);
  assert.equal(nthWeekdayDay(2026, 12, 5, 1), null); // 第5月曜は無い
});

test("いつもの営業時間", () => {
  assert.deepEqual(standardHours("2026-12-28"), { open: "09:30", close: "19:30" }); // 月
  assert.deepEqual(standardHours("2026-12-26"), { open: "09:00", close: "19:00" }); // 土
  assert.deepEqual(standardHours("2026-12-27"), { open: "09:00", close: "19:00" }); // 日
});
