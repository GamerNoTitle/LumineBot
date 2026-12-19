/** 首次请求时自动建表（与 migrations/0001_init.sql 保持一致）。 */
export const SCHEMA_SQL = `-- Telegram 私信验证与归档机器人（D1 / SQLite 方言）
-- 时间戳统一为 epoch 毫秒（INTEGER）。

-- webhook 幂等：Telegram 收不到 200 会重投，按 update_id 去重
CREATE TABLE IF NOT EXISTS processed_updates (
  update_id   INTEGER PRIMARY KEY,
  received_at INTEGER NOT NULL
);

-- 运行期配置：优先读这里，缺省回退到 Worker 的 env / 默认值
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT,
  encrypted  INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  updated_by INTEGER
);

-- 审计日志：只追加的流水
CREATE TABLE IF NOT EXISTS audit_log (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  ts              INTEGER NOT NULL,
  actor_id        INTEGER NOT NULL,
  actor_type      TEXT NOT NULL, -- super_admin | system | user
  action          TEXT NOT NULL,
  chat_id         INTEGER,
  target_user_id  INTEGER,
  verification_id TEXT,
  detail          TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_ts     ON audit_log(ts DESC);
CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_log(target_user_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log(action, ts DESC);

-- 验证记录：一条记录 = 一次私聊使用权的验证流程
CREATE TABLE IF NOT EXISTS verifications (
  id           TEXT PRIMARY KEY,
  chat_id      INTEGER NOT NULL, -- 私聊场景下等于用户 id
  chat_title   TEXT,
  user_id      INTEGER NOT NULL,
  username     TEXT,
  display_name TEXT,
  status       TEXT NOT NULL,  -- pending | approved | declined | timeout | banned | blocked
  source       TEXT NOT NULL,  -- dm | admin
  method       TEXT,           -- captcha | github | github_oauth | admin | timeout | ...
  reason       TEXT,
  detail       TEXT,           -- JSON：语言、验证码解题时间、失败次数等
  operator_id  INTEGER,
  update_id    INTEGER,
  nonce        TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  decided_at   INTEGER
);

CREATE INDEX IF NOT EXISTS idx_verifications_pending ON verifications(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_verifications_user    ON verifications(user_id, created_at DESC);

-- 每日尝试次数限流：key = dm-verify:<user_id>，day = 北京时间的日序号
CREATE TABLE IF NOT EXISTS rate_limits (
  key        TEXT NOT NULL,
  day        INTEGER NOT NULL,
  count      INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (key, day)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_day ON rate_limits(day);

-- 浏览器后台登录的一次性票据：网页生成 nonce → Bot 确认超管身份 → 回一条带 ticket 的链接
CREATE TABLE IF NOT EXISTS admin_tickets (
  nonce      TEXT PRIMARY KEY,
  status     TEXT NOT NULL,
  ticket     TEXT,
  user_id    INTEGER,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);

CREATE INDEX IF NOT EXISTS idx_admin_tickets_ticket ON admin_tickets(ticket);

-- GitHub OAuth 绑定（可选验证方式）
CREATE TABLE IF NOT EXISTS github_accounts (
  telegram_user_id INTEGER PRIMARY KEY,
  github_id        INTEGER,
  github_login     TEXT NOT NULL,
  bound_at         INTEGER NOT NULL,
  method           TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_github_accounts_login ON github_accounts(github_login);

-- OAuth state（一次性，防 CSRF）
CREATE TABLE IF NOT EXISTS oauth_states (
  state            TEXT PRIMARY KEY,
  telegram_user_id INTEGER NOT NULL,
  verification_id  TEXT,
  created_at       INTEGER NOT NULL,
  expires_at       INTEGER NOT NULL,
  used_at          INTEGER
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);

-- 已通过私聊验证的用户（验证有效期可配置，默认 30 天）
CREATE TABLE IF NOT EXISTS dm_verified_users (
  user_id      INTEGER PRIMARY KEY,
  verified_at  INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  method       TEXT NOT NULL,
  username     TEXT,
  display_name TEXT,
  updated_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dm_verified_expires ON dm_verified_users(expires_at);

-- 私聊黑名单：命中后消息只归档、不转发、不提示验证
CREATE TABLE IF NOT EXISTS dm_blacklist (
  user_id    INTEGER PRIMARY KEY,
  username   TEXT,
  reason     TEXT,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dm_blacklist_username ON dm_blacklist(lower(username));

-- 私聊联系人（每个用户一行），用于收件箱列表、未读数和最后一条消息预览
CREATE TABLE IF NOT EXISTS dm_contacts (
  user_id                INTEGER PRIMARY KEY,
  username               TEXT,
  first_name             TEXT,
  last_name              TEXT,
  display_name           TEXT,
  first_seen_at          INTEGER NOT NULL,
  last_message_at        INTEGER,
  last_message_preview   TEXT,
  last_message_direction TEXT, -- in | out
  last_read_message_id   INTEGER NOT NULL DEFAULT 0,
  message_count          INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_dm_contacts_last ON dm_contacts(last_message_at DESC);

-- 私聊消息归档：用户发来的消息 + 管理员在 Telegram / MiniApp 的回复
CREATE TABLE IF NOT EXISTS dm_messages (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id          INTEGER NOT NULL, -- 对话的对方（普通用户）
  direction        TEXT NOT NULL,    -- in：用户 -> 管理员；out：管理员 -> 用户
  source           TEXT NOT NULL,    -- telegram | miniapp
  tg_chat_id       INTEGER NOT NULL, -- 消息原始所在聊天（用户私聊或管理员私聊）
  tg_message_id    INTEGER,          -- 消息在原始聊天的 message_id
  admin_chat_id    INTEGER,          -- 转发/回复所在的管理员私聊 id
  admin_message_id INTEGER,          -- 转发到管理员聊天的 message_id（in 时），或管理员回复的 message_id（out 时）
  reply_to_id      INTEGER,          -- 回复的归档消息 id
  content_type     TEXT NOT NULL,    -- text | photo | sticker | video | animation | voice | audio | document | ...
  text             TEXT,             -- 文本或媒体 caption
  media_file_id    TEXT,
  media_unique_id  TEXT,
  meta             TEXT,             -- JSON：文件名、大小、宽高、时长、emoji 等
  pre_verification INTEGER NOT NULL DEFAULT 0, -- 1 = 发送时用户尚未通过验证
  created_at       INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dm_messages_user  ON dm_messages(user_id, id);
CREATE INDEX IF NOT EXISTS idx_dm_messages_tg    ON dm_messages(tg_chat_id, tg_message_id);
CREATE INDEX IF NOT EXISTS idx_dm_messages_admin ON dm_messages(admin_chat_id, admin_message_id);
CREATE INDEX IF NOT EXISTS idx_dm_messages_reply ON dm_messages(reply_to_id);
`;

let schemaPromise: Promise<void> | null = null;

/** 每个 isolate 只执行一次；D1 exec 支持多语句，失败则逐条执行。 */
export async function ensureSchema(db: D1Database): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const statements = SCHEMA_SQL.split(";")
        .map((s) => s.trim())
        .filter((s) => s && !s.split("\n").every((line) => !line.trim() || line.trim().startsWith("--")));
      try {
        await db.batch(statements.map((statement) => db.prepare(statement)));
      } catch (err) {
        console.warn("[schema] batch 建表失败，改为逐条执行:", err instanceof Error ? err.message : err);
        for (const statement of statements) {
          await db.prepare(statement).run();
        }
      }
      // 已有库的增量迁移：给老消息补上「验证前消息」标记列
      const columns = await db.prepare("PRAGMA table_info(dm_messages)").all<{ name: string }>();
      if (!(columns.results ?? []).some((col) => col.name === "pre_verification")) {
        try {
          await db
            .prepare("ALTER TABLE dm_messages ADD COLUMN pre_verification INTEGER NOT NULL DEFAULT 0")
            .run();
          await db
            .prepare(
              `UPDATE dm_messages
                  SET pre_verification = 1
                WHERE direction = 'in'
                  AND NOT EXISTS (
                    SELECT 1 FROM verifications v
                     WHERE v.user_id = dm_messages.user_id
                       AND v.status = 'approved'
                       AND v.decided_at IS NOT NULL
                       AND v.decided_at <= dm_messages.created_at
                  )`,
            )
            .run();
        } catch (err) {
          if (!/duplicate column name/i.test(String(err))) throw err;
        }
      }
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}
