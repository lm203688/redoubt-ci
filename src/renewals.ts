/**
 * Renewals —— 保固 / 续约内核（纯 TypeScript，零依赖、零平台 API）
 *
 * 这一层是从 SureKeep 的质保内核吸收进 Redoubt 的部分（0.5.0 起 Renewals tab）：
 *  - SureKeep 原先单独管「买完东西什么时候过保 / 退换期还剩几天」，现在并进 Redoubt，
 *    作为加密箱里的一类条目（kind = 'renewal'），仍然只存在本机、仍然随整箱 AES-256-GCM 重封。
 *  - 这里只做确定性日期计算：给定条目字段与"今天"，算出到期日、剩余天数、状态。
 *  - 所有日期按 UTC 午夜计算天数差，规避时区 / 夏令时导致的差一天问题。
 *  - 非法字段不抛异常，返回 status='invalid'，由 UI 提示用户补全，绝不静默算出一个错日期。
 */

import type { VaultItem } from './domain';

/** 提前多少天算"临近到期"（与 SureKeep 的 warn 窗口一致） */
export const RENEWAL_WARN_DAYS = 30;

export type RenewalStatus = 'active' | 'expiring' | 'expired' | 'invalid';

export interface RenewalView {
  itemId: string;
  title: string;
  merchant: string;
  provider: string;
  /** 购买日 / 保固起始日（YYYY-MM-DD） */
  startDate: string;
  /** 保固时长（月） */
  months: number | null;
  /** 到期日（YYYY-MM-DD）；字段非法时为 null */
  expiry: string | null;
  /** 距到期日天数（可为负）；字段非法时为 null */
  daysLeft: number | null;
  status: RenewalStatus;
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseYMD(s: string): { y: number; m: number; d: number } | null {
  const m = YMD.exec((s ?? '').trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  // 拒绝 2026-02-31 这类"格式对、日历上不存在"的日期
  const probe = new Date(Date.UTC(y, mo - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return null;
  return { y, m: mo, d };
}

function fmt(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** 天数差 = target - ref（整天数，可为负）。两端均按 UTC 午夜。 */
export function daysBetween(target: string, ref: string): number {
  const a = parseYMD(target), b = parseYMD(ref);
  if (!a || !b) return NaN;
  return Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86400000);
}

/**
 * 给定起始日加若干个月，返回到期日（ISO）。
 * 处理月末溢出（1 月 31 日 + 1 月 → 2 月最后一天）与闰年（2024-02-29 + 12 月 → 2025-02-28）。
 * 非法输入或负时长返回 null。
 */
export function addMonths(date: string, months: number): string | null {
  const p = parseYMD(date);
  if (!p || !Number.isFinite(months) || months < 0) return null;
  let y = p.y, mo = p.m + months, d = p.d;
  while (mo > 12) { mo -= 12; y += 1; }
  const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate(); // 目标月的最后一天
  if (d > dim) d = dim;
  return fmt(y, mo, d);
}

/** 今天是哪一天（UTC 口径的 YYYY-MM-DD），供 UI 传 refDate 用。 */
export function todayYMD(now: Date = new Date()): string {
  return fmt(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** 新建 renewal 条目时的默认字段，避免用户面对空字段不知道填什么。 */
export function defaultRenewalFields(now: Date = new Date()): Record<string, string> {
  return { merchant: '', purchased: todayYMD(now), warrantyMonths: '12', provider: 'Manufacturer' };
}

function num(v: string | undefined): number | null {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 600) return null;
  return n;
}

/** 把一个 renewal 条目投影成带到期日 / 剩余天数 / 状态的视图。 */
export function viewRenewal(item: VaultItem, refDate: string, warnDays = RENEWAL_WARN_DAYS): RenewalView {
  const f = item.fields ?? {};
  const start = (f.purchased || f.purchaseDate || '').trim();
  const months = num(f.warrantyMonths ?? f.months ?? f.warranty);
  const expiry = parseYMD(start) && months != null ? addMonths(start, months) : null;
  const daysLeft = expiry ? daysBetween(expiry, refDate) : null;
  let status: RenewalStatus;
  if (expiry == null || daysLeft == null || Number.isNaN(daysLeft)) status = 'invalid';
  else if (daysLeft < 0) status = 'expired';
  else if (daysLeft <= warnDays) status = 'expiring';
  else status = 'active';
  return {
    itemId: item.id,
    title: item.title || '(untitled)',
    merchant: (f.merchant ?? '').trim(),
    provider: (f.provider ?? '').trim(),
    startDate: start,
    months,
    expiry,
    daysLeft,
    status,
  };
}

/**
 * 全部 renewal 条目的排序：先按紧急度
 *   1) expiring（剩余天数最少在前，最急）
 *   2) active（剩余天数最少在前）
 *   3) expired（最近过期的在前，便于补续）
 *   4) invalid（字段不全，放最后提示补全）
 */
export function listRenewals(items: VaultItem[], refDate: string, warnDays = RENEWAL_WARN_DAYS): RenewalView[] {
  const views = items.filter((i) => i.kind === 'renewal').map((i) => viewRenewal(i, refDate, warnDays));
  const rank: Record<RenewalStatus, number> = { expiring: 0, active: 1, expired: 2, invalid: 3 };
  return views.sort((a, b) => {
    if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
    if (a.status === 'expired') return (b.daysLeft ?? 0) - (a.daysLeft ?? 0);
    if (a.daysLeft == null || b.daysLeft == null) return 0;
    return a.daysLeft - b.daysLeft;
  });
}

export interface RenewalSummary {
  total: number;
  active: number;
  expiring: number;
  expired: number;
  invalid: number;
  /** 最紧急的一条（任一状态里排第一的），没有则为 null */
  next: RenewalView | null;
}

export function renewalSummary(views: RenewalView[]): RenewalSummary {
  const s: RenewalSummary = { total: views.length, active: 0, expiring: 0, expired: 0, invalid: 0, next: null };
  for (const v of views) s[v.status] += 1;
  s.next = views[0] ?? null;
  return s;
}

/** 一行人类可读的状态文案，UI 与通知共用，避免两处口径漂移。 */
export function renewalLine(v: RenewalView): string {
  if (v.status === 'invalid') return 'Add purchase date (YYYY-MM-DD) and warranty months';
  if (v.status === 'expired') return `Expired ${Math.abs(v.daysLeft ?? 0)} days ago · ${v.expiry}`;
  if (v.daysLeft === 0) return `Expires today · ${v.expiry}`;
  return `${v.daysLeft} days left · ${v.expiry}`;
}
