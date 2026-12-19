import {
  decideVerification,
  listExpiredPending,
  parseDetail,
  pruneAdminTickets,
  pruneOldVerifications,
  pruneRateLimits,
} from "./db";
import { appendAudit } from "./db/audit";
import { loadConfig, getDb, type Env } from "./env";
import { ensureSchema } from "./db/schema";

/**
 * Cron（每 5 分钟）：
 *   1. 把超时的 pending 验证标记为 timeout
 *   2. 每天 03:0x UTC 清理陈旧验证记录、限流、登录票据、过期 update 去重记录
 *
 * 私聊消息归档不参与清理，方便随时翻阅。
 */
export async function runScheduled(env: Env): Promise<void> {
  const db = getDb(env);
  await ensureSchema(db);
  const config = await loadConfig(env);
  const now = Date.now();

  const expired = await listExpiredPending(db, 100);
  for (const row of expired) {
    const changed = await decideVerification(db, row.id, {
      status: "timeout",
      method: "timeout",
      reason: "expired",
      detail: { ...parseDetail(row.detail), expired_at: now },
    });
    if (!changed) continue;
    await appendAudit(db, {
      actorId: 0,
      actorType: "system",
      action: "verification.timeout",
      targetUserId: row.user_id,
      verificationId: row.id,
      detail: { reason: "expired", source: row.source },
    });
  }
  if (expired.length > 0) console.log(`[cron] 处理超时验证 ${expired.length} 条`);

  const date = new Date(now);
  if (date.getUTCHours() === 3 && date.getUTCMinutes() < 5) {
    const pruned = config.retentionDays > 0 ? await pruneOldVerifications(db, config.retentionDays) : 0;
    await pruneAdminTickets(db);
    const quotas = await pruneRateLimits(db);
    await db
      .prepare("DELETE FROM oauth_states WHERE expires_at < ?")
      .bind(now - 24 * 3600 * 1000)
      .run();
    await db
      .prepare("DELETE FROM processed_updates WHERE received_at < ?")
      .bind(now - 7 * 24 * 3600 * 1000)
      .run();
    console.log(`[cron] 清理验证记录 ${pruned} 条、配额 ${quotas} 条`);
  }
}
