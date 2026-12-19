/**
 * 管理画面 / 休業日: ホームページから読んだ「○月の定休日」と、お休みの日に入っている予約。
 */
import Link from "next/link";
import { AlertTriangleIcon, ExternalLinkIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { CLOSURE_SOURCE_URL, type WebsiteClosures } from "@/lib/shop-closures/server";
import { isAuthoritative, openedStandingDays } from "@/lib/shop-closures/apply";
import { WEEKDAY_LABELS, dowOfYmd } from "@/lib/shop-closures/rules";
import type { ClosedDayReservation } from "@/lib/admin/closed-days";
import { formatDateJst, formatTimeJst } from "@/lib/timezone";
import { RefreshWebsiteButton } from "./refresh-website-button";

function when(iso: string): string {
  const d = new Date(iso);
  const [, m, day] = formatDateJst(d).split("-");
  return `${Number(m)}月${Number(day)}日 ${formatTimeJst(d)}`;
}

function dayList(year: number, month: number, days: number[]): string {
  return days.map((d) => `${d}日(${WEEKDAY_LABELS[dowOfYmd(year, month, d)]})`).join("・");
}

function dateLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return `${m}月${d}日(${WEEKDAY_LABELS[dowOfYmd(y, m, d)]})`;
}

export function WebsiteClosuresCard({
  website,
  today,
}: {
  website: WebsiteClosures;
  today: string;
}) {
  const thisMonth = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7));
  // 今月以降の月だけ見せる
  const months = (website.notice?.months ?? []).filter((m) => m.year * 12 + m.month >= thisMonth);
  const host = CLOSURE_SOURCE_URL.replace(/^https?:\/\//, "").replace(/\/$/, "");

  return (
    <Card>
      <CardContent className="space-y-4 py-2">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-sm font-medium text-zinc-700">ホームページの定休日（自動で合わせています）</h2>
            <p className="text-sm text-zinc-600">
              お店のホームページ（
              <a href={CLOSURE_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline">
                {host}
                <ExternalLinkIcon className="size-3" aria-hidden />
              </a>
              ）の「○月の定休日」を読んで、ネット予約のお休みを決めています。
              ホームページを書き換えると、5 分ほどで反映されます。
            </p>
          </div>
          <RefreshWebsiteButton />
        </div>

        {website.source === "live" && website.readAt && (
          <p className="text-xs text-zinc-500">最後に読んだ時刻: {when(website.readAt)}</p>
        )}
        {website.source === "snapshot" && (
          <p className="flex gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              いまホームページを読めません（{website.error}）。
              {website.readAt ? `前回（${when(website.readAt)}）に読んだ内容で受け付けています。` : ""}
            </span>
          </p>
        )}
        {website.source === "none" && (
          <p className="flex gap-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              ホームページの定休日を読めていません（{website.error}）。
              いつもの定休日（毎週月曜・第3月曜とその翌日の火曜）で受け付けています。
            </span>
          </p>
        )}

        {months.length > 0 && (
          <ul className="space-y-3">
            {months.map((m) => {
              const opened = openedStandingDays(m);
              return (
                <li key={`${m.year}-${m.month}`} className="rounded-md border border-zinc-200 p-3 text-sm">
                  <p className="font-medium">
                    {m.year}年{m.month}月
                    {!m.listed && <span className="ml-2 text-xs font-normal text-zinc-500">（見出しの無い月。休みを足すだけ）</span>}
                  </p>
                  <p className="mt-1 text-zinc-700">
                    お休み: {m.days.length > 0 ? dayList(m.year, m.month, m.days) : "読み取れませんでした"}
                  </p>
                  {opened.length > 0 && (
                    <p className="mt-1 text-zinc-600">
                      いつもなら休みの {dayList(m.year, m.month, opened)} は、ホームページに書いていないので営業日にしています。
                    </p>
                  )}
                  {m.warnings.length > 0 && (
                    <div className="mt-2 rounded bg-amber-50 p-2 text-amber-900">
                      <ul className="list-disc space-y-0.5 pl-5">
                        {m.warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                      {m.listed && !isAuthoritative(m) && (
                        <p className="mt-1 text-xs">
                          この月は念のため、いつもの定休日（月曜など）を営業日にはしていません。
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-xs text-zinc-500">
          ホームページに書いていない月は、いつもの定休日（毎週月曜・第3月曜とその翌日の火曜）です。
          下の「新規登録」で登録した日は、ホームページより優先されます。
        </p>
      </CardContent>
    </Card>
  );
}

/** お休みの日に入っている有効な予約（ホームページで休みが増えたときなど） */
export function ClosedDayReservationsCard({ items }: { items: ClosedDayReservation[] }) {
  if (items.length === 0) return null;
  return (
    <Card className="border-2 border-amber-400">
      <CardContent className="space-y-2 py-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-amber-900">
          <AlertTriangleIcon className="size-4" aria-hidden />
          お休みの日に予約が入っています（{items.length} 件）
        </h2>
        <p className="text-sm text-zinc-700">
          予約はそのまま残しています。必要ならお客様に連絡し、日時の変更かキャンセルをしてください。
        </p>
        <ul className="divide-y divide-zinc-100">
          {items.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/reservations/${r.id}`} className="flex flex-wrap items-center gap-3 py-2 text-sm hover:bg-zinc-50">
                <span className="tabular-nums">
                  {dateLabel(r.date)} {r.start}
                </span>
                <span className="font-medium">{r.name} 様</span>
                <span className="text-xs text-zinc-500">（{r.reason}）</span>
                <span className="ml-auto font-mono text-xs text-zinc-400">{r.code}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
