import { nowMs } from "../lib/time";

export type VerificationStatus = "pending" | "approved" | "declined" | "timeout" | "banned" | "blocked";
export type VerificationSource = "dm" | "admin";

export interface VerificationRow {
  id: string;
  chat_id: number;
  chat_title: string | null;
  user_id: number;
  username: string | null;
  display_name: string | null;
  status: VerificationStatus;
  source: VerificationSource;
  method: string | null;
  reason: string | null;
  detail: string | null;
  operator_id: number | null;
  update_id: number | null;
  nonce: string;
  created_at: number;
  expires_at: number;
  decided_at: number | null;
}

export interface NewVerification {
  id: string;
  chatId: number;
  chatTitle: string | null;
  userId: number;
  username: string | null;
  displayName: string | null;
  source: VerificationSource;
  status: VerificationStatus;
  reason?: string | null;
  updateId: number | null;
  nonce: string;
  createdAt: number;
  expiresAt: number;
  detail?: Record<string, unknown> | null;
}

const PENDING = "pending";

export function parseDetail(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** 返回 true 表示这条 update 是第一次见到（应该继续处理）。 */
export async function dedupeUpdate(db: D1Database, updateId: number): Promise<boolean> {
  const result = await db
    .prepare("INSERT OR IGNORE INTO processed_updates (update_id, received_at) VALUES (?, ?)")
    .bind(updateId, nowMs())
    .run();
  return (result.meta.changes ?? 0) > 0;
}

// ---------------------------------------------------------------- verifications

export async function createVerification(db: D1Database, row: NewVerification): Promise<void> {
  await db
    .prepare(
      `INSERT INTO verifications
        (id, chat_id, chat_title, user_id, username, display_name, status, source, method, reason, detail,
         operator_id, update_id, nonce, created_at, expires_at, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?, ?, ?, ?, NULL)`,
    )
    .bind(
      row.id,
      row.chatId,
      row.chatTitle,
      row.userId,
      row.username,
      row.displayName,
      row.status,
      row.source,
      row.reason ?? null,
      row.detail ? JSON.stringify(row.detail) : null,
      row.updateId,
      row.nonce,
      row.createdAt,
      row.expiresAt,
    )
    .run();
}

export async function getVerification(db: D1Database, id: string): Promise<VerificationRow | null> {
  return db.prepare("SELECT * FROM verifications WHERE id = ?").bind(id).first<VerificationRow>();
}

/** 某个用户当前还能用的 pending 记录（优先最近一条）。 */
export async function findOpenVerification(db: D1Database, userId: number): Promise<VerificationRow | null> {
  return db
    .prepare(
      `SELECT * FROM verifications
       WHERE user_id = ? AND status = ? AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(userId, PENDING, nowMs())
    .first<VerificationRow>();
}

/** 条件更新（CAS）：只有 status='pending' 时才会改，保证并发时只生效一次。 */
export async function decideVerification(
  db: D1Database,
  id: string,
  patch: {
    status: VerificationStatus;
    method?: string | null;
    reason?: string | null;
    operatorId?: number | null;
    detail?: Record<string, unknown> | null;
  },
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE verifications
          SET status = ?, method = COALESCE(?, method), reason = COALESCE(?, reason),
              operator_id = COALESCE(?, operator_id), decided_at = ?,
              detail = COALESCE(?, detail)
        WHERE id = ? AND status = 'pending'`,
    )
    .bind(
      patch.status,
      patch.method ?? null,
      patch.reason ?? null,
      patch.operatorId ?? null,
      nowMs(),
      patch.detail ? JSON.stringify(patch.detail) : null,
      id,
    )
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function updateVerificationDetail(
  db: D1Database,
  id: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const row = await getVerification(db, id);
  if (!row) return;
  const current = parseDetail(row.detail);
  await db
    .prepare("UPDATE verifications SET detail = ? WHERE id = ?")
    .bind(JSON.stringify({ ...current, ...patch }), id)
    .run();
}

export async function listExpiredPending(db: D1Database, limit = 50): Promise<VerificationRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM verifications WHERE status = 'pending' AND expires_at <= ? ORDER BY expires_at ASC LIMIT ?")
    .bind(nowMs(), limit)
    .all<VerificationRow>();
  return results ?? [];
}

export interface VerifyFilter {
  userId?: number;
  status?: string;
  cause?: string;
  query?: string;
  limit?: number;
  offset?: number;
}

export async function listVerifications(
  db: D1Database,
  filter: VerifyFilter = {},
): Promise<{ rows: VerificationRow[]; total: number }> {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filter.userId) {
    where.push("user_id = ?");
    params.push(filter.userId);
  }
  if (filter.status) {
    where.push("status = ?");
    params.push(filter.status);
  }
  if (filter.cause) {
    where.push("(method = ? OR reason = ?)");
    params.push(filter.cause, filter.cause);
  }
  if (filter.query) {
    const q = `%${filter.query}%`;
    where.push(
      "(CAST(user_id AS TEXT) LIKE ? OR display_name LIKE ? OR username LIKE ? OR id LIKE ? OR method LIKE ? OR reason LIKE ?)",
    );
    params.push(q, q, q, q, q, q);
  }
  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(200, Math.max(1, filter.limit ?? 50));
  const offset = Math.max(0, filter.offset ?? 0);

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS total FROM verifications ${clause}`)
    .bind(...params)
    .first<{ total: number }>();
  const { results } = await db
    .prepare(`SELECT * FROM verifications ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .bind(...params, limit, offset)
    .all<VerificationRow>();

  return { rows: results ?? [], total: countRow?.total ?? 0 };
}

export async function verificationStats(db: D1Database): Promise<Record<string, number>> {
  const { results } = await db
    .prepare("SELECT status, COUNT(*) AS total FROM verifications GROUP BY status")
    .all<{ status: string; total: number }>();
  const out: Record<string, number> = {};
  for (const row of results ?? []) out[row.status] = row.total;
  return out;
}

export interface VerificationCauseRow {
  status: string;
  cause: string | null;
  total: number;
}

export async function verificationCauses(db: D1Database): Promise<VerificationCauseRow[]> {
  const { results } = await db
    .prepare(
      "SELECT status, COALESCE(reason, method) AS cause, COUNT(*) AS total FROM verifications GROUP BY status, COALESCE(reason, method)",
    )
    .all<VerificationCauseRow>();
  return results ?? [];
}

/** 清理陈旧（已结案）的验证记录；审计日志不动。 */
export async function pruneOldVerifications(db: D1Database, retentionDays: number): Promise<number> {
  const cutoff = nowMs() - retentionDays * 24 * 3600 * 1000;
  const result = await db
    .prepare("DELETE FROM verifications WHERE created_at < ? AND status <> 'pending'")
    .bind(cutoff)
    .run();
  return result.meta.changes ?? 0;
}

// ---------------------------------------------------------------- rate limits

/** 北京时间（UTC+8）的日序号，用于「一天内」的窗口。 */
export function dayIndexOf(now = nowMs()): number {
  return Math.floor((now + 8 * 3600 * 1000) / 86_400_000);
}

export interface QuotaResult {
  allowed: boolean;
  used: number;
  limit: number;
}

export async function consumeDailyQuota(
  db: D1Database,
  key: string,
  limit: number,
  day = dayIndexOf(),
): Promise<QuotaResult> {
  const row = await db
    .prepare("SELECT count FROM rate_limits WHERE key = ? AND day = ?")
    .bind(key, day)
    .first<{ count: number }>();
  const used = row?.count ?? 0;

  if (used >= limit) return { allowed: false, used, limit };

  await db
    .prepare(
      `INSERT INTO rate_limits (key, day, count, updated_at) VALUES (?, ?, 1, ?)
       ON CONFLICT(key, day) DO UPDATE SET count = count + 1, updated_at = excluded.updated_at`,
    )
    .bind(key, day, nowMs())
    .run();

  return { allowed: true, used: used + 1, limit };
}

export async function pruneRateLimits(db: D1Database, keepDays = 7): Promise<number> {
  const cutoff = dayIndexOf() - keepDays;
  const result = await db.prepare("DELETE FROM rate_limits WHERE day < ?").bind(cutoff).run();
  return result.meta.changes ?? 0;
}

// ---------------------------------------------------------------- github binding

export interface GithubAccountRow {
  telegram_user_id: number;
  github_id: number | null;
  github_login: string;
  bound_at: number;
  method: string;
}

export async function upsertGithubAccount(
  db: D1Database,
  telegramUserId: number,
  login: string,
  githubId: number | null,
  method: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO github_accounts (telegram_user_id, github_id, github_login, bound_at, method)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(telegram_user_id) DO UPDATE SET github_id = excluded.github_id,
         github_login = excluded.github_login, bound_at = excluded.bound_at, method = excluded.method`,
    )
    .bind(telegramUserId, githubId, login, nowMs(), method)
    .run();
}

export async function getGithubAccount(
  db: D1Database,
  telegramUserId: number,
): Promise<GithubAccountRow | null> {
  return db
    .prepare("SELECT * FROM github_accounts WHERE telegram_user_id = ?")
    .bind(telegramUserId)
    .first<GithubAccountRow>();
}

export interface OAuthStateRow {
  state: string;
  telegram_user_id: number;
  verification_id: string | null;
  created_at: number;
  expires_at: number;
  used_at: number | null;
}

export async function createOAuthState(
  db: D1Database,
  state: string,
  telegramUserId: number,
  verificationId: string | null,
  ttlMs: number,
): Promise<void> {
  await db
    .prepare(
      "INSERT INTO oauth_states (state, telegram_user_id, verification_id, created_at, expires_at, used_at) VALUES (?, ?, ?, ?, ?, NULL)",
    )
    .bind(state, telegramUserId, verificationId, nowMs(), nowMs() + ttlMs)
    .run();
}

export async function consumeOAuthState(db: D1Database, state: string): Promise<OAuthStateRow | null> {
  const now = nowMs();
  const row = await db
    .prepare("SELECT * FROM oauth_states WHERE state = ? AND used_at IS NULL AND expires_at > ?")
    .bind(state, now)
    .first<OAuthStateRow>();
  if (!row) return null;
  const result = await db
    .prepare("UPDATE oauth_states SET used_at = ? WHERE state = ? AND used_at IS NULL")
    .bind(now, state)
    .run();
  return (result.meta.changes ?? 0) > 0 ? row : null;
}

// ---------------------------------------------------------------- admin tickets

export interface AdminTicketRow {
  nonce: string;
  status: string;
  ticket: string | null;
  user_id: number | null;
  created_at: number;
  expires_at: number;
  used_at: number | null;
}

export async function createAdminNonce(db: D1Database, nonce: string, ttlMs: number): Promise<void> {
  const now = nowMs();
  await db
    .prepare("INSERT INTO admin_tickets (nonce, status, created_at, expires_at) VALUES (?, 'waiting', ?, ?)")
    .bind(nonce, now, now + ttlMs)
    .run();
}

export async function approveAdminNonce(
  db: D1Database,
  nonce: string,
  userId: number,
  ticket: string,
): Promise<boolean> {
  const row = await db
    .prepare("SELECT nonce, status, expires_at FROM admin_tickets WHERE nonce = ?")
    .bind(nonce)
    .first<{ status: string; expires_at: number }>();
  if (!row || row.status !== "waiting" || row.expires_at < nowMs()) return false;
  await db
    .prepare("UPDATE admin_tickets SET status = 'approved', ticket = ?, user_id = ? WHERE nonce = ?")
    .bind(ticket, userId, nonce)
    .run();
  return true;
}

export async function consumeAdminTicket(db: D1Database, ticket: string): Promise<number | null> {
  const row = await db
    .prepare("SELECT nonce, user_id, expires_at, used_at FROM admin_tickets WHERE ticket = ?")
    .bind(ticket)
    .first<{ nonce: string; user_id: number; expires_at: number; used_at: number | null }>();
  if (!row || row.used_at !== null || row.expires_at < nowMs()) return null;
  await db.prepare("UPDATE admin_tickets SET used_at = ? WHERE nonce = ?").bind(nowMs(), row.nonce).run();
  return row.user_id;
}

export async function pruneAdminTickets(db: D1Database): Promise<void> {
  await db.prepare("DELETE FROM admin_tickets WHERE expires_at < ?").bind(nowMs() - 24 * 3600 * 1000).run();
}

// ---------------------------------------------------------------- dm verified users

export interface DmVerifiedRow {
  user_id: number;
  verified_at: number;
  expires_at: number;
  method: string;
  username: string | null;
  display_name: string | null;
  updated_at: number;
}

export async function upsertDmVerifiedUser(
  db: D1Database,
  row: {
    userId: number;
    verifiedAt: number;
    expiresAt: number;
    method: string;
    username: string | null;
    displayName: string | null;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO dm_verified_users (user_id, verified_at, expires_at, method, username, display_name, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         verified_at = excluded.verified_at,
         expires_at = excluded.expires_at,
         method = excluded.method,
         username = COALESCE(excluded.username, dm_verified_users.username),
         display_name = COALESCE(excluded.display_name, dm_verified_users.display_name),
         updated_at = excluded.updated_at`,
    )
    .bind(row.userId, row.verifiedAt, row.expiresAt, row.method, row.username, row.displayName, nowMs())
    .run();
}

export async function getDmVerifiedUser(db: D1Database, userId: number): Promise<DmVerifiedRow | null> {
  return db
    .prepare("SELECT * FROM dm_verified_users WHERE user_id = ? AND expires_at > ?")
    .bind(userId, nowMs())
    .first<DmVerifiedRow>();
}

export async function deleteDmVerifiedUser(db: D1Database, userId: number): Promise<boolean> {
  const result = await db.prepare("DELETE FROM dm_verified_users WHERE user_id = ?").bind(userId).run();
  return (result.meta.changes ?? 0) > 0;
}


/* ---------------------------------------------------------------- 用户绑定 */

export interface BindingRow {
  user_id: number;
  display_name: string | null;
  username: string | null;
  method: string | null;
  decided_at: number | null;
  via_captcha: number;
  github_login: string | null;
  github_id: number | null;
  bound_at: number | null;
}

/** 每个用户最近一次通过的验证 + 其 GitHub 绑定，用于后台「绑定」页展示。 */
export async function listBindings(
  db: D1Database,
  options: { limit?: number; offset?: number } = {},
): Promise<{ rows: BindingRow[]; total: number }> {
  const limit = Math.min(200, Math.max(1, options.limit ?? 50));
  const offset = Math.max(0, options.offset ?? 0);

  const { results } = await db
    .prepare(
      `SELECT * FROM (
         SELECT v.user_id, v.display_name, v.username, v.method, v.decided_at,
                CASE
                  WHEN v.method IN ('github', 'github_oauth') THEN 0
                  WHEN v.detail LIKE '%"captcha_passed":true%' THEN 1
                  WHEN v.method = 'captcha' THEN 1
                  ELSE 0
                END AS via_captcha,
                g.github_login, g.github_id, g.bound_at,
                ROW_NUMBER() OVER (PARTITION BY v.user_id ORDER BY COALESCE(v.decided_at, v.created_at) DESC) AS rn
         FROM verifications v
         LEFT JOIN github_accounts g ON g.telegram_user_id = v.user_id
         WHERE v.status = 'approved'
       ) WHERE rn = 1
       ORDER BY COALESCE(decided_at, 0) DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(limit, offset)
    .all<BindingRow>();

  const counted = await db
    .prepare("SELECT COUNT(DISTINCT user_id) AS n FROM verifications WHERE status = 'approved'")
    .first<{ n: number }>();

  return { rows: results ?? [], total: counted?.n ?? 0 };
}

// ---------------------------------------------------------------- dm blacklist

export interface DmBlacklistRow {
  user_id: number;
  username: string | null;
  reason: string | null;
  created_by: number;
  created_at: number;
}

export async function isDmBlacklisted(
  db: D1Database,
  userId: number,
  username?: string | null,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT user_id FROM dm_blacklist
       WHERE user_id = ? OR (? IS NOT NULL AND username IS NOT NULL AND lower(username) = lower(?))
       LIMIT 1`,
    )
    .bind(userId, username ?? null, username ?? null)
    .first<{ user_id: number }>();
  return Boolean(row);
}

export async function addDmBlacklist(
  db: D1Database,
  userId: number,
  username: string | null,
  reason: string | null,
  createdBy: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO dm_blacklist (user_id, username, reason, created_by, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         username = COALESCE(excluded.username, dm_blacklist.username),
         reason = COALESCE(excluded.reason, dm_blacklist.reason)`,
    )
    .bind(userId, username, reason, createdBy, nowMs())
    .run();
}

export async function removeDmBlacklist(db: D1Database, userId: number): Promise<boolean> {
  const result = await db.prepare("DELETE FROM dm_blacklist WHERE user_id = ?").bind(userId).run();
  return (result.meta.changes ?? 0) > 0;
}

export async function listDmBlacklist(db: D1Database, limit = 100): Promise<DmBlacklistRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM dm_blacklist ORDER BY created_at DESC LIMIT ?")
    .bind(limit)
    .all<DmBlacklistRow>();
  return results ?? [];
}

// ---------------------------------------------------------------- dm contacts / messages

export interface DmContactRow {
  user_id: number;
  username: string | null;
  first_name: string | null;
  last_name: string | null;
  display_name: string | null;
  first_seen_at: number;
  last_message_at: number | null;
  last_message_preview: string | null;
  last_message_direction: string | null;
  last_read_message_id: number;
  message_count: number;
}

export interface DmMessageRow {
  id: number;
  user_id: number;
  direction: "in" | "out";
  source: "telegram" | "miniapp";
  tg_chat_id: number;
  tg_message_id: number | null;
  admin_chat_id: number | null;
  admin_message_id: number | null;
  reply_to_id: number | null;
  content_type: string;
  text: string | null;
  media_file_id: string | null;
  media_unique_id: string | null;
  meta: string | null;
  pre_verification: number;
  created_at: number;
}

export interface NewDmMessage {
  userId: number;
  direction: "in" | "out";
  source: "telegram" | "miniapp";
  tgChatId: number;
  tgMessageId: number | null;
  adminChatId: number | null;
  adminMessageId: number | null;
  replyToId: number | null;
  contentType: string;
  text: string | null;
  mediaFileId: string | null;
  mediaUniqueId: string | null;
  meta: Record<string, unknown> | null;
  preVerification: boolean;
  createdAt: number;
}

export async function insertDmMessage(db: D1Database, row: NewDmMessage): Promise<number> {
  const result = await db
    .prepare(
      `INSERT INTO dm_messages
        (user_id, direction, source, tg_chat_id, tg_message_id, admin_chat_id, admin_message_id,
         reply_to_id, content_type, text, media_file_id, media_unique_id, meta, pre_verification, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id`,
    )
    .bind(
      row.userId,
      row.direction,
      row.source,
      row.tgChatId,
      row.tgMessageId,
      row.adminChatId,
      row.adminMessageId,
      row.replyToId,
      row.contentType,
      row.text,
      row.mediaFileId,
      row.mediaUniqueId,
      row.meta ? JSON.stringify(row.meta) : null,
      row.preVerification ? 1 : 0,
      row.createdAt,
    )
    .first<{ id: number }>();
  if (!result) throw new Error("写入私聊消息归档失败");
  return result.id;
}

export async function setMessageForwarded(
  db: D1Database,
  id: number,
  adminChatId: number,
  adminMessageId: number,
): Promise<void> {
  await db
    .prepare("UPDATE dm_messages SET admin_chat_id = ?, admin_message_id = ? WHERE id = ?")
    .bind(adminChatId, adminMessageId, id)
    .run();
}

export async function getDmMessage(db: D1Database, id: number): Promise<DmMessageRow | null> {
  return db.prepare("SELECT * FROM dm_messages WHERE id = ?").bind(id).first<DmMessageRow>();
}

export async function findInboundByAdminMessage(
  db: D1Database,
  adminChatId: number,
  adminMessageId: number,
): Promise<DmMessageRow | null> {
  return db
    .prepare(
      `SELECT * FROM dm_messages
       WHERE admin_chat_id = ? AND admin_message_id = ? AND direction = 'in'
       ORDER BY id DESC LIMIT 1`,
    )
    .bind(adminChatId, adminMessageId)
    .first<DmMessageRow>();
}

export async function findOutboundByUserMessage(
  db: D1Database,
  userId: number,
  tgMessageId: number,
): Promise<DmMessageRow | null> {
  return db
    .prepare(
      `SELECT * FROM dm_messages
       WHERE tg_chat_id = ? AND tg_message_id = ? AND direction = 'out'
       ORDER BY id DESC LIMIT 1`,
    )
    .bind(userId, tgMessageId)
    .first<DmMessageRow>();
}

export interface TouchContactParams {
  userId: number;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
  preview: string | null;
  direction: "in" | "out";
  at: number;
}

export async function touchContact(db: D1Database, params: TouchContactParams): Promise<void> {
  await db
    .prepare(
      `INSERT INTO dm_contacts
        (user_id, username, first_name, last_name, display_name, first_seen_at,
         last_message_at, last_message_preview, last_message_direction, message_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON CONFLICT(user_id) DO UPDATE SET
         username = COALESCE(excluded.username, dm_contacts.username),
         first_name = COALESCE(excluded.first_name, dm_contacts.first_name),
         last_name = COALESCE(excluded.last_name, dm_contacts.last_name),
         display_name = COALESCE(excluded.display_name, dm_contacts.display_name),
         last_message_at = excluded.last_message_at,
         last_message_preview = excluded.last_message_preview,
         last_message_direction = excluded.last_message_direction,
         message_count = dm_contacts.message_count + 1`,
    )
    .bind(
      params.userId,
      params.username ?? null,
      params.firstName ?? null,
      params.lastName ?? null,
      params.displayName ?? null,
      params.at,
      params.at,
      params.preview,
      params.direction,
    )
    .run();
}

export async function listDmMessages(
  db: D1Database,
  userId: number,
  options: { beforeId?: number; limit?: number } = {},
): Promise<{ rows: DmMessageRow[]; hasMore: boolean }> {
  const limit = Math.min(100, Math.max(1, options.limit ?? 50));
  const before = options.beforeId && Number.isSafeInteger(options.beforeId) ? options.beforeId : null;
  const sql = before
    ? `SELECT * FROM dm_messages WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT ?`
    : `SELECT * FROM dm_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?`;
  const stmt = before
    ? db.prepare(sql).bind(userId, before, limit + 1)
    : db.prepare(sql).bind(userId, limit + 1);
  const { results } = await stmt.all<DmMessageRow>();
  const rows = results ?? [];
  const hasMore = rows.length > limit;
  const sliced = rows.slice(0, limit).reverse();
  return { rows: sliced, hasMore };
}

export interface ConversationRow extends DmContactRow {
  verified: boolean;
  verified_until: number | null;
  blocked: boolean;
  unread: number;
}

interface RawConversationRow extends DmContactRow {
  verified_db: number;
  verified_until: number | null;
  blocked: number;
  unread: number;
}

function conversationSelect(now: number): string {
  return `
    SELECT c.*,
           CASE WHEN v.expires_at IS NOT NULL AND v.expires_at > ? THEN 1 ELSE 0 END AS verified_db,
           CASE WHEN v.expires_at IS NOT NULL AND v.expires_at > ? THEN v.expires_at ELSE NULL END AS verified_until,
           CASE WHEN b.user_id IS NOT NULL THEN 1 ELSE 0 END AS blocked,
           (SELECT COUNT(*) FROM dm_messages m
             WHERE m.user_id = c.user_id AND m.direction = 'in' AND m.id > c.last_read_message_id) AS unread
    FROM dm_contacts c
    LEFT JOIN dm_verified_users v ON v.user_id = c.user_id
    LEFT JOIN dm_blacklist b ON b.user_id = c.user_id
  `;
}

function mapConversation(row: RawConversationRow, whitelistIds: number[]): ConversationRow {
  const whitelisted = whitelistIds.includes(row.user_id);
  return {
    ...row,
    verified: row.verified_db === 1 || whitelisted,
    verified_until: row.verified_until ?? null,
    blocked: row.blocked === 1,
    unread: row.unread ?? 0,
  };
}

export interface ConversationFilter {
  filter?: "all" | "unread" | "verified" | "unverified" | "blocked";
  query?: string;
  whitelistIds: number[];
  now: number;
  limit?: number;
  offset?: number;
}

export async function listConversations(
  db: D1Database,
  options: ConversationFilter,
): Promise<{ rows: ConversationRow[]; total: number }> {
  const now = options.now;
  const whitelist = options.whitelistIds;
  const where: string[] = [];
  const params: (string | number)[] = [];

  const filter = options.filter ?? "all";
  if (filter === "unread") {
    where.push("t.unread > 0");
  } else if (filter === "blocked") {
    where.push("t.blocked = 1");
  } else if (filter === "verified") {
    if (whitelist.length > 0) {
      where.push(`(t.verified_db = 1 OR t.user_id IN (${whitelist.map(() => "?").join(",")}))`);
      params.push(...whitelist);
    } else {
      where.push("t.verified_db = 1");
    }
  } else if (filter === "unverified") {
    if (whitelist.length > 0) {
      where.push(`(t.verified_db = 0 AND t.user_id NOT IN (${whitelist.map(() => "?").join(",")}))`);
      params.push(...whitelist);
    } else {
      where.push("t.verified_db = 0");
    }
  }

  if (options.query) {
    const q = `%${options.query}%`;
    where.push("(CAST(t.user_id AS TEXT) LIKE ? OR t.username LIKE ? OR t.display_name LIKE ? OR t.last_message_preview LIKE ?)");
    params.push(q, q, q, q);
  }

  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(200, Math.max(1, options.limit ?? 50));
  const offset = Math.max(0, options.offset ?? 0);

  const inner = conversationSelect(now);
  const countRow = await db
    .prepare(`SELECT COUNT(*) AS total FROM (${inner}) t ${clause}`)
    .bind(now, now, ...params)
    .first<{ total: number }>();

  const { results } = await db
    .prepare(
      `SELECT * FROM (${inner}) t ${clause}
       ORDER BY COALESCE(t.last_message_at, t.first_seen_at) DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(now, now, ...params, limit, offset)
    .all<RawConversationRow>();

  return {
    rows: (results ?? []).map((row) => mapConversation(row, whitelist)),
    total: countRow?.total ?? 0,
  };
}

export async function getConversation(
  db: D1Database,
  userId: number,
  whitelistIds: number[],
  now: number,
): Promise<ConversationRow | null> {
  const row = await db
    .prepare(`SELECT * FROM (${conversationSelect(now)}) t WHERE t.user_id = ? LIMIT 1`)
    .bind(now, now, userId)
    .first<RawConversationRow>();
  return row ? mapConversation(row, whitelistIds) : null;
}

export async function markConversationRead(
  db: D1Database,
  userId: number,
  lastMessageId?: number,
): Promise<void> {
  if (lastMessageId !== undefined && Number.isSafeInteger(lastMessageId)) {
    await db
      .prepare(
        "UPDATE dm_contacts SET last_read_message_id = MAX(last_read_message_id, ?) WHERE user_id = ?",
      )
      .bind(lastMessageId, userId)
      .run();
    return;
  }
  await db
    .prepare(
      `UPDATE dm_contacts
          SET last_read_message_id = MAX(
            last_read_message_id,
            COALESCE((SELECT MAX(id) FROM dm_messages WHERE user_id = ?), 0)
          )
        WHERE user_id = ?`,
    )
    .bind(userId, userId)
    .run();
}

export async function markAllConversationsRead(db: D1Database): Promise<number> {
  const result = await db
    .prepare(
      `UPDATE dm_contacts
          SET last_read_message_id = COALESCE(
            (SELECT MAX(id) FROM dm_messages WHERE user_id = dm_contacts.user_id), 0
          )
        WHERE last_read_message_id < COALESCE(
          (SELECT MAX(id) FROM dm_messages WHERE user_id = dm_contacts.user_id), 0
        )`,
    )
    .run();
  return result.meta.changes ?? 0;
}

export interface DmStats {
  total: number;
  unread: number;
  verified: number;
  blocked: number;
}

export async function dmStats(
  db: D1Database,
  whitelistIds: number[],
  now: number,
): Promise<DmStats> {
  const whitelistSql =
    whitelistIds.length > 0 ? `OR t.user_id IN (${whitelistIds.map(() => "?").join(",")})` : "";
  const inner = conversationSelect(now);
  const row = await db
    .prepare(
      `SELECT
         COUNT(*) AS total,
         COALESCE(SUM(CASE WHEN t.unread > 0 THEN 1 ELSE 0 END), 0) AS unread,
         COALESCE(SUM(CASE WHEN t.verified_db = 1 ${whitelistSql} THEN 1 ELSE 0 END), 0) AS verified,
         COALESCE(SUM(CASE WHEN t.blocked = 1 THEN 1 ELSE 0 END), 0) AS blocked
       FROM (${inner}) t`,
    )
    .bind(...whitelistIds, now, now)
    .first<DmStats>();
  return {
    total: row?.total ?? 0,
    unread: row?.unread ?? 0,
    verified: row?.verified ?? 0,
    blocked: row?.blocked ?? 0,
  };
}
