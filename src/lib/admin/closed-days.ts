/**
 * 管理画面用: お休みの日（臨時休業・ホームページの定休日）に入っている有効な予約を探す。
 * ホームページで定休日が増えたときに、すでに入っていた予約に気づけるようにする。
 * 予約は消さない・書き換えない（お店からお客様に連絡してもらう）。
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { effectiveDayCalendar } from "@/lib/calendar";
import { fetchCalendarOverrides } from "@/lib/reservation/queries";
import { dateStringAfterDays, formatDateJst, formatTimeJst, jstWallToUtc } from "@/lib/timezone";

export type ClosedDayReservation = {
  id: string;
  code: string;
  date: string;
  start: string;
  name: string;
  /** その日がお休みの理由（「定休日」など） */
  reason: string;
};

/** 今日から days 日先までを調べる（予約できるのは 3 か月先までなので、その少し先まで） */
export async function findReservationsOnClosedDays(days = 130): Promise<ClosedDayReservation[]> {
  const now = new Date();
  const from = formatDateJst(now);
  const to = dateStringAfterDays(now, days);
  const admin = createSupabaseAdminClient();
  const [{ data, error }, overrides] = await Promise.all([
    admin
      .from("reservations")
      .select("id, code, start_at, customer_name")
      .in("status", ["pending", "confirmed"])
      .gte("start_at", jstWallToUtc(from, "00:00").toISOString())
      .lt("start_at", new Date(jstWallToUtc(to, "00:00").getTime() + 86_400_000).toISOString())
      .order("start_at", { ascending: true }),
    fetchCalendarOverrides(from, to),
  ]);
  if (error) throw new Error(`予約を読めませんでした（${error.message}）`);

  const out: ClosedDayReservation[] = [];
  for (const r of data ?? []) {
    const start = new Date(r.start_at);
    const date = formatDateJst(start);
    const cal = effectiveDayCalendar(date, overrides);
    if (cal.isOpen) continue;
    out.push({ id: r.id, code: r.code, date, start: formatTimeJst(start), name: r.customer_name, reason: cal.reason });
  }
  return out;
}
