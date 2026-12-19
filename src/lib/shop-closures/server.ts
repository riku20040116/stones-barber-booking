/**
 * お店のホームページから「○月の定休日」を読んでくる（サーバー専用）。
 *
 *   - 読んだ結果は 5 分間おぼえておく（読めなかったときは 1 分で読み直す）。
 *     ホームページを書き換えると、5 分ほどで予約の画面に反映される
 *   - 読めないとき（ホームページが止まっている・書き方が変わった）は、前回読めた内容（控え）を使う。
 *     控えはデータベースの settings 表に 1 行だけ持つ（本番だけ・内容が変わったときだけ書く）
 *   - 控えも無いときは、いつもの定休日（rules.ts）だけで受け付ける
 *   - 予約の画面が止まらないよう、ホームページの読み込みは 5 秒で打ち切る
 *
 * 費用はかからない（お店の公開ページを読むだけ。有料のサービスは使わない）。
 */
import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/types/database";
import { formatDateJst } from "@/lib/timezone";
import { parseClosureNotice, type ClosureNotice } from "./parse.ts";
import { closureOverrides, type ClosureOverride } from "./apply.ts";

export const CLOSURE_SOURCE_URL = process.env.CLOSURE_SOURCE_URL || "https://www.stonesbarber.com/";

const SNAPSHOT_KEY = "website_closures";
const FRESH_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const TIMEOUT_MS = 5_000;
/** これより古い控えは使わない */
const SNAPSHOT_MAX_AGE_MS = 62 * 24 * 60 * 60_000;

export type WebsiteClosures = {
  notice: ClosureNotice | null;
  /** live: いま読めた ／ snapshot: 読めなかったので前回の控え ／ none: 何も無い（いつもの定休日だけ） */
  source: "live" | "snapshot" | "none";
  /** 内容を読んだ時刻（ISO）。snapshot のときは控えを作った時刻 */
  readAt: string | null;
  /** 読めなかった理由（live のときは null） */
  error: string | null;
};

type Snapshot = { notice: ClosureNotice; readAt: string; url: string };

let memo: { at: number; ttl: number; value: WebsiteClosures } | null = null;
let inflight: Promise<WebsiteClosures> | null = null;
let lastSavedJson: string | null = null;

/** ホームページの定休日（5 分おぼえておく）。失敗しても例外は投げない */
export async function getWebsiteClosures(opts: { force?: boolean } = {}): Promise<WebsiteClosures> {
  if (!opts.force && memo && Date.now() - memo.at < memo.ttl) return memo.value;
  if (!inflight) {
    inflight = load().finally(() => {
      inflight = null;
    });
  }
  const value = await inflight;
  memo = { at: Date.now(), ttl: value.source === "live" ? FRESH_MS : RETRY_MS, value };
  return value;
}

/** 期間内の、ホームページの定休日から作ったカレンダーの例外。失敗したら空（いつもの定休日になる） */
export async function fetchWebsiteOverrides(from: string, to: string): Promise<ClosureOverride[]> {
  const w = await getWebsiteClosures();
  return w.notice ? closureOverrides(w.notice, from, to) : [];
}

async function load(): Promise<WebsiteClosures> {
  let error: string;
  try {
    const res = await fetch(CLOSURE_SOURCE_URL, {
      cache: "no-store",
      headers: { accept: "text/html", "user-agent": "StonesBarberBooking/1.0 (closed-day sync)" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const notice = parseClosureNotice(await res.text(), formatDateJst(new Date()));
    if (notice.months.some((m) => m.listed)) {
      const readAt = new Date().toISOString();
      await saveSnapshot({ notice, readAt, url: CLOSURE_SOURCE_URL });
      return { notice, source: "live", readAt, error: null };
    }
    error = notice.warnings[0] ?? "ホームページに「○月の定休日」が見つかりませんでした";
  } catch (e) {
    error = `ホームページを読めませんでした（${describeError(e)}）`;
  }
  console.warn(`[shop-closures] ${error}`);
  const snap = await readSnapshot();
  if (snap) return { notice: snap.notice, source: "snapshot", readAt: snap.readAt, error };
  return { notice: null, source: "none", readAt: null, error };
}

function describeError(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === "TimeoutError" || e.name === "AbortError") return "時間切れ";
    return e.message;
  }
  return String(e);
}

/** 控えを保存する（本番だけ・内容が変わったときだけ） */
async function saveSnapshot(snap: Snapshot): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  const json = JSON.stringify(snap.notice);
  if (json === lastSavedJson) return;
  try {
    const admin = createSupabaseAdminClient();
    const { data } = await admin.from("settings").select("value").eq("key", SNAPSHOT_KEY).maybeSingle();
    const prev = toSnapshot(data?.value);
    if (!prev || JSON.stringify(prev.notice) !== json) {
      const { error } = await admin
        .from("settings")
        .upsert({ key: SNAPSHOT_KEY, value: snap as unknown as Json }, { onConflict: "key" });
      if (error) throw new Error(error.message);
    }
    lastSavedJson = json;
  } catch (e) {
    console.warn("[shop-closures] 控えを保存できませんでした:", describeError(e));
  }
}

async function readSnapshot(): Promise<Snapshot | null> {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("settings").select("value").eq("key", SNAPSHOT_KEY).maybeSingle();
    if (error) throw new Error(error.message);
    const snap = toSnapshot(data?.value);
    if (!snap || Date.now() - new Date(snap.readAt).getTime() > SNAPSHOT_MAX_AGE_MS) return null;
    return snap;
  } catch (e) {
    console.warn("[shop-closures] 控えを読めませんでした:", describeError(e));
    return null;
  }
}

function toSnapshot(v: unknown): Snapshot | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Partial<Snapshot>;
  if (!s.notice || !Array.isArray(s.notice.months) || typeof s.readAt !== "string") return null;
  return { notice: s.notice, readAt: s.readAt, url: String(s.url ?? CLOSURE_SOURCE_URL) };
}
