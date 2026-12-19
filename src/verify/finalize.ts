import {
  decideVerification,
  getVerification,
  parseDetail,
  upsertDmVerifiedUser,
  type VerificationRow,
} from "../db";
import { appendAudit, type ActorType } from "../db/audit";
import type { Config } from "../env";
import { DEFAULT_LANG, normalizeLang, t } from "../i18n";
import type { TelegramApi } from "../lib/telegram";

/**
 * 状态机的唯一出口：所有「通过 / 失败 / 超时」都必须走这里，保证
 *   1) CAS 更新只生效一次（webhook 重投 / 双端并发不会重复处理）
 *   2) 私聊验证通过后写入 dm_verified_users
 *   3) 审计一定落库，且带 operator
 */

export interface FinalizeDeps {
  db: D1Database;
  tg: TelegramApi;
  config: Config;
}

export interface ApproveOptions {
  method: string;
  actorId: number;
  actorType: ActorType;
  proof?: Record<string, unknown>;
  notify?: boolean;
}

export async function approveVerification(
  deps: FinalizeDeps,
  verification: VerificationRow,
  options: ApproveOptions,
): Promise<boolean> {
  const row = await getVerification(deps.db, verification.id);
  if (!row || row.status !== "pending") return false;

  const now = Date.now();
  const detail: Record<string, unknown> = { ...parseDetail(row.detail), proof: options.proof ?? null };
  const changed = await decideVerification(deps.db, row.id, {
    status: "approved",
    method: options.method,
    detail,
  });
  if (!changed) return false;

  const expiresAt = now + deps.config.dmVerifyTtlDays * 24 * 3600 * 1000;
  await upsertDmVerifiedUser(deps.db, {
    userId: row.user_id,
    verifiedAt: now,
    expiresAt,
    method: options.method,
    username: row.username,
    displayName: row.display_name,
  });

  await appendAudit(deps.db, {
    actorId: options.actorId,
    actorType: options.actorType,
    action: "verification.approved",
    targetUserId: row.user_id,
    verificationId: row.id,
    detail: { method: options.method, source: row.source, proof: options.proof ?? null },
  });

  if (options.notify !== false) {
    const lang = normalizeLang(typeof detail.lang === "string" ? detail.lang : null);
    await deps.tg.trySendMessage({
      chat_id: row.user_id,
      text: t(lang, "dm.verified"),
      parse_mode: "HTML",
    });
  }
  return true;
}

export type RejectStatus = "declined" | "timeout" | "banned" | "blocked";

export interface RejectOptions {
  status: RejectStatus;
  method: string;
  reason: string;
  actorId: number;
  actorType: ActorType;
  notify?: boolean;
}

export async function rejectVerification(
  deps: FinalizeDeps,
  verification: VerificationRow,
  options: RejectOptions,
): Promise<boolean> {
  const row = await getVerification(deps.db, verification.id);
  if (!row || row.status !== "pending") return false;

  const changed = await decideVerification(deps.db, row.id, {
    status: options.status,
    method: options.method,
    reason: options.reason,
  });
  if (!changed) return false;

  await appendAudit(deps.db, {
    actorId: options.actorId,
    actorType: options.actorType,
    action: `verification.${options.status}`,
    targetUserId: row.user_id,
    verificationId: row.id,
    detail: { reason: options.reason, source: row.source, method: options.method },
  });

  if (options.notify !== false) {
    const detail = parseDetail(row.detail);
    const lang = normalizeLang(typeof detail.lang === "string" ? detail.lang : null);
    const key = options.status === "timeout" ? "dm.verifyTimeout" : "dm.verifyFailed";
    await deps.tg.trySendMessage({ chat_id: row.user_id, text: t(lang || DEFAULT_LANG, key), parse_mode: "HTML" });
  }
  return true;
}
