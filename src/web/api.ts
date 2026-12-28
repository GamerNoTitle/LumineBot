import { Hono, type Context } from "hono";
import {
  addDmBlacklist,
  consumeDailyQuota,
  consumeOAuthState,
  createAdminNonce,
  createOAuthState,
  createVerification,
  deleteDmVerifiedUser,
  dmStats,
  findOpenVerification,
  getConversation,
  getDmMessage,
  getDmVerifiedUser,
  getGithubAccount,
  getVerification,
  insertDmMessage,
  listBindings,
  listConversations,
  listDmMessages,
  listVerifications,
  markAllConversationsRead,
  markConversationRead,
  parseDetail,
  removeDmBlacklist,
  touchContact,
  updateVerificationDetail,
  upsertGithubAccount,
  verificationCauses,
  verificationStats,
  type ConversationRow,
  type DmMessageRow,
  type VerificationRow,
} from "../db";
import { appendAudit, listAudit as listAuditLog } from "../db/audit";
import { ensureSchema } from "../db/schema";
import { isSuperAdmin } from "../bot/auth";
import type { BotContext } from "../bot/context";
import { botUsername } from "../bot/identity";
import { displayName } from "../lib/html";
import { randomToken } from "../lib/crypto";
import { TelegramApi, type TgMessage, type TgUser } from "../lib/telegram";
import { ADMIN_COOKIE, readCookie, verifySession } from "../lib/session";
import { loadConfig, getDb, type Config, type Env } from "../env";
import { createProviderRegistry } from "../verify/registry";
import { approveVerification } from "../verify/finalize";
import { SETTINGS, SETTING_MAP, validateSetting, writeSettings } from "../config/settings";
import { authorizeUrl, exchangeCode, fetchGithubAccount, oauthEnabled } from "../lib/github-oauth";
import { validateInitData, type InitDataUser } from "./initdata";
import { normalizeGithubUsername, isValidGithubUsername } from "../lib/github";

export type AppBindings = { Bindings: Env; Variables: { ctx: BotContext } };

export async function buildContext(env: Env, origin: string): Promise<BotContext> {
  const db = getDb(env);
  await ensureSchema(db);
  const config = await loadConfig(env);
  return {
    env,
    config,
    db,
    tg: new TelegramApi(config.botToken, config.apiBase),
    providers: createProviderRegistry(config),
    origin,
  };
}

function publicVerification(row: VerificationRow) {
  const detail = parseDetail(row.detail);
  return {
    id: row.id,
    status: row.status,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    method: row.method,
    captchaPassed: Boolean(detail.captcha_passed),
    captchaSolved: Boolean(detail.cap_solved_at),
  };
}

function serializeMessage(row: DmMessageRow) {
  return {
    id: row.id,
    userId: row.user_id,
    direction: row.direction,
    source: row.source,
    contentType: row.content_type,
    text: row.text,
    meta: parseDetail(row.meta),
    mediaUrl: row.media_file_id ? `/api/dm/media/${row.id}` : null,
    replyToId: row.reply_to_id,
    preVerification: row.pre_verification === 1,
    createdAt: row.created_at,
  };
}

function serializeConversation(row: ConversationRow) {
  return {
    userId: row.user_id,
    username: row.username,
    firstName: row.first_name,
    lastName: row.last_name,
    displayName: row.display_name ?? row.username ?? `用户 ${row.user_id}`,
    firstSeenAt: row.first_seen_at,
    lastMessageAt: row.last_message_at,
    lastMessagePreview: row.last_message_preview,
    lastMessageDirection: row.last_message_direction,
    messageCount: row.message_count,
    verified: row.verified,
    verifiedUntil: row.verified_until,
    blocked: row.blocked,
    unread: row.unread,
  };
}

async function readInitUser(
  c: Context<AppBindings>,
): Promise<{ user: InitDataUser | null; reason: string; via: "telegram" | "cookie" | "none" }> {
  const initData = c.req.header("x-telegram-init-data") ?? "";
  const ctx = c.get("ctx");
  if (initData) {
    const result = await validateInitData(initData, ctx.config.botToken);
    return result.ok
      ? { user: result.user, reason: "", via: "telegram" }
      : { user: null, reason: result.reason, via: "telegram" };
  }

  const raw = readCookie(c.req.header("cookie") ?? null, ADMIN_COOKIE);
  if (raw) {
    const userId = await verifySession(raw, ctx.config.sessionKey);
    if (userId !== null) {
      return {
        user: { id: userId, first_name: "管理员" } as InitDataUser,
        reason: "",
        via: "cookie",
      };
    }
  }
  return { user: null, reason: "missing", via: "none" };
}

async function requireAdmin(
  c: Context<AppBindings>,
): Promise<{ ctx: BotContext; userId: number } | { error: string; status: 401 | 403 }> {
  const auth = await readInitUser(c);
  if (!auth.user) {
    return { error: "请从 Telegram 里打开，或先在浏览器完成 Telegram 身份验证", status: 401 };
  }
  const ctx = c.get("ctx");
  if (!isSuperAdmin(ctx.config, auth.user.id)) {
    return { error: "只有超级管理员可以访问", status: 403 };
  }
  return { ctx, userId: auth.user.id };
}

async function ensureVerificationForUser(
  ctx: BotContext,
  user: InitDataUser,
): Promise<{ verification: VerificationRow | null; quotaExceeded: boolean }> {
  const open = await findOpenVerification(ctx.db, user.id);
  if (open) return { verification: open, quotaExceeded: false };

  const quota = await consumeDailyQuota(ctx.db, `dm-verify:${user.id}`, ctx.config.dailyAttempts);
  if (!quota.allowed) return { verification: null, quotaExceeded: true };

  const id = crypto.randomUUID();
  const now = Date.now();
  await createVerification(ctx.db, {
    id,
    chatId: user.id,
    chatTitle: null,
    userId: user.id,
    username: user.username ?? null,
    displayName: displayName({ ...user, id: user.id }),
    source: "dm",
    status: "pending",
    updateId: null,
    nonce: randomToken(16),
    createdAt: now,
    expiresAt: now + ctx.config.ttlSeconds * 1000,
    detail: { lang: user.language_code ?? null },
  });
  const row = await getVerification(ctx.db, id);
  await appendAudit(ctx.db, {
    actorId: 0,
    actorType: "system",
    action: "verification.created",
    targetUserId: user.id,
    verificationId: id,
    detail: { source: "dm", username: user.username ?? null },
  });
  return { verification: row, quotaExceeded: false };
}

function initUserAsTgUser(user: InitDataUser): TgUser {
  return {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name,
    username: user.username,
    language_code: user.language_code,
  };
}

async function resolveVerification(
  ctx: BotContext,
  userId: number,
  verificationId?: string,
): Promise<VerificationRow | null> {
  if (verificationId) {
    const row = await getVerification(ctx.db, verificationId);
    if (!row || row.user_id !== userId) return null;
    if (row.status !== "pending" || row.expires_at <= Date.now()) return null;
    return row;
  }
  return findOpenVerification(ctx.db, userId);
}

function effectiveSettings(config: Config, origin: string): Record<string, string> {
  return {
    ADMIN_IDS: config.adminIds.join(","),
    MINI_APP_URL: config.miniAppUrl ?? "",
    DM_WHITELIST_IDS: config.whitelistIds.join(","),
    DM_VERIFY_TTL_DAYS: String(config.dmVerifyTtlDays),
    VERIFY_TTL_SECONDS: String(config.ttlSeconds),
    VERIFY_DAILY_LIMIT: String(config.dailyAttempts),
    AUDIT_RETENTION_DAYS: String(config.retentionDays),
    CAPTCHA_ENABLED: config.captchaEnabled ? "true" : "false",
    CAPTCHA_PROVIDER: config.captchaProvider ?? "",
    CAPTCHA_CAPJS_URL: config.capjsUrl ?? "",
    TURNSTILE_SITE_KEY: config.turnstileSiteKey ?? "",
    TURNSTILE_SECRET: config.turnstileSecret ?? "",
    GITHUB_SSH_ENABLED: config.githubSshEnabled ? "true" : "false",
    GITHUB_OAUTH_ENABLED: config.githubOauthEnabled ? "true" : "false",
    GITHUB_MIN_ACCOUNT_AGE_DAYS: String(config.githubMinAccountAgeDays),
    GITHUB_REQUIRED_ORG: config.githubRequiredOrg ?? "",
    GITHUB_TOKEN: config.githubToken ?? "",
    GITHUB_OAUTH_CLIENT_ID: config.oauthClientId ?? "",
    GITHUB_OAUTH_SECRET: config.oauthSecret ?? "",
    GITHUB_OAUTH_REDIRECT: config.oauthRedirect ?? `${origin}/api/oauth/github/callback`,
  };
}

function inferMediaType(row: DmMessageRow): string {
  const meta = parseDetail(row.meta);
  if (row.content_type === "sticker") {
    if (meta.is_video) return "video/webm";
    if (meta.is_animated) return "application/x-tgsticker";
    return "image/webp";
  }
  if (typeof meta.mime_type === "string" && meta.mime_type) return meta.mime_type;
  switch (row.content_type) {
    case "photo":
      return "image/jpeg";
    case "video":
    case "video_note":
    case "animation":
      return "video/mp4";
    case "voice":
      return "audio/ogg";
    case "audio":
      return "audio/mpeg";
    default:
      return "application/octet-stream";
  }
}

export function createApi(): Hono<AppBindings> {
  const api = new Hono<AppBindings>();

  api.use("*", async (c, next) => {
    c.set("ctx", await buildContext(c.env, new URL(c.req.url).origin));
    await next();
  });

  api.get("/api/meta", async (c) => {
    const ctx = c.get("ctx");
    const username = await botUsername(ctx.tg);
    const raw = readCookie(c.req.header("cookie") ?? null, ADMIN_COOKIE);
    const userId = raw ? await verifySession(raw, ctx.config.sessionKey) : null;
    return c.json({
      ok: true,
      botUsername: username,
      admin: userId !== null && isSuperAdmin(ctx.config, userId),
    });
  });

  api.post("/api/admin/login/start", async (c) => {
    const ctx = c.get("ctx");
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    await createAdminNonce(ctx.db, nonce, 10 * 60_000);
    const username = await botUsername(ctx.tg);
    return c.json({
      ok: true,
      nonce,
      url: username ? `https://t.me/${username}?start=admin_${nonce}` : null,
    });
  });

  api.get("/api/session", async (c) => {
    const auth = await readInitUser(c);
    if (!auth.user) {
      return c.json(
        { ok: false, error: `没拿到 Telegram 的登录信息（${auth.reason}），请从 Telegram 里打开` },
        401,
      );
    }
    const user = auth.user;
    const ctx = c.get("ctx");
    const superAdmin = isSuperAdmin(ctx.config, user.id);

    let dmVerified: { verified: boolean; expiresAt: number | null; method: string | null } = {
      verified: false,
      expiresAt: null,
      method: null,
    };
    let verification: VerificationRow | null = null;
    let quotaExceeded = false;

    if (superAdmin) {
      dmVerified = { verified: true, expiresAt: null, method: "admin" };
    } else {
      const verifiedRow = await getDmVerifiedUser(ctx.db, user.id);
      if (verifiedRow) {
        dmVerified = { verified: true, expiresAt: verifiedRow.expires_at, method: verifiedRow.method };
      } else if (ctx.config.whitelistIds.includes(user.id)) {
        dmVerified = { verified: true, expiresAt: null, method: "whitelist" };
      } else {
        const ensured = await ensureVerificationForUser(ctx, user);
        verification = ensured.verification;
        quotaExceeded = ensured.quotaExceeded;
      }
    }

    const bound = await getGithubAccount(ctx.db, user.id);
    return c.json({
      ok: true,
      user: {
        id: user.id,
        name: displayName({ ...user, id: user.id }),
        username: user.username ?? null,
      },
      superAdmin,
      botUsername: await botUsername(ctx.tg),
      methods: ctx.providers.list().map((p) => ({ id: p.id, label: p.label, description: p.description })),
      ttlSeconds: ctx.config.ttlSeconds,
      dmVerifyTtlDays: ctx.config.dmVerifyTtlDays,
      dmVerified,
      quotaExceeded,
      verification: verification ? publicVerification(verification) : null,
      github: bound ? { login: bound.github_login } : null,
      oauth: { enabled: oauthEnabled(ctx.config) },
    });
  });

  api.get("/api/verify/status", async (c) => {
    const auth = await readInitUser(c);
    if (!auth.user) return c.json({ ok: false, error: "unauthorized" }, 401);
    const ctx = c.get("ctx");
    const id = c.req.query("id");
    if (!id) return c.json({ ok: false, error: "missing id" }, 400);

    const row = await getVerification(ctx.db, id);
    if (!row || row.user_id !== auth.user.id) return c.json({ ok: false, error: "not found" }, 404);

    const detail = parseDetail(row.detail);
    return c.json({
      ok: true,
      status: row.status,
      captchaPassed: Boolean(detail.captcha_passed),
      captchaSolved: Boolean(detail.cap_solved_at),
      expiresAt: row.expires_at,
    });
  });

  const casProxy = async (c: Context<AppBindings>, path: "challenge" | "redeem") => {
    const ctx = c.get("ctx");
    const base = ctx.config.capjsUrl;
    if (!ctx.config.captchaEnabled || ctx.config.captchaProvider !== "cap" || !base) {
      return c.json({ success: false, error: "人机验证未启用" }, 404);
    }

    const id = c.req.param("id") ?? "";
    const verification = await getVerification(ctx.db, id);
    if (!verification || verification.status !== "pending" || verification.expires_at <= Date.now()) {
      return c.json({ success: false, error: "验证已过期，请重新申请" }, 409);
    }

    const upstream = await fetch(`${base.replace(/\/+$/, "")}/api/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: path === "challenge" ? "{}" : await c.req.text(),
    }).catch(() => null);
    if (!upstream) return c.json({ success: false, error: "人机验证服务连接失败" }, 502);

    const payload = (await upstream.json().catch(() => null)) as Record<string, unknown> | null;
    if (!payload) return c.json({ success: false, error: "人机验证服务返回异常" }, 502);

    if (path === "redeem" && payload.success === true) {
      await updateVerificationDetail(ctx.db, verification.id, { cap_solved_at: Date.now() });
    }
    return c.json(payload, upstream.status as 200);
  };

  api.post("/api/captcha/:id/challenge", (c) => casProxy(c, "challenge"));
  api.post("/api/captcha/:id/redeem", (c) => casProxy(c, "redeem"));

  api.get("/api/verify/start", async (c) => {
    const auth = await readInitUser(c);
    if (!auth.user) {
      return c.json(
        { ok: false, error: `没拿到 Telegram 的登录信息（${auth.reason}），请从 Telegram 里打开` },
        401,
      );
    }
    const user = auth.user;
    const ctx = c.get("ctx");

    const method = c.req.query("method") ?? "";
    const provider = ctx.providers.get(method);
    if (!provider) return c.json({ ok: false, error: "未知的验证方式" }, 400);

    let verification = await resolveVerification(ctx, user.id, c.req.query("verificationId") || undefined);
    if (!verification) {
      const ensured = await ensureVerificationForUser(ctx, user);
      verification = ensured.verification;
      if (!verification) {
        return c.json(
          { ok: false, error: ensured.quotaExceeded ? "今日验证次数过多，请明天再试" : "没有待完成的验证" },
          404,
        );
      }
    }

    try {
      const payload = await provider.start({
        config: ctx.config,
        db: ctx.db,
        verification,
        user: initUserAsTgUser(user),
      });
      return c.json({
        ok: true,
        method: provider.id,
        verification: publicVerification(verification),
        ...payload,
      });
    } catch (err) {
      return c.json({ ok: false, error: err instanceof Error ? err.message : "没能开始验证" }, 400);
    }
  });

  api.post("/api/verify/submit", async (c) => {
    const auth = await readInitUser(c);
    if (!auth.user) {
      return c.json(
        { ok: false, error: `没拿到 Telegram 的登录信息（${auth.reason}），请从 Telegram 里打开` },
        401,
      );
    }
    const user = auth.user;
    const ctx = c.get("ctx");

    const body = (await safeJson(c.req.raw)) as Record<string, unknown>;
    const method = typeof body.method === "string" ? body.method : "";
    const provider = ctx.providers.get(method);
    if (!provider) return c.json({ ok: false, error: "未知的验证方式" }, 400);

    const verification = await resolveVerification(
      ctx,
      user.id,
      typeof body.verificationId === "string" ? body.verificationId : undefined,
    );
    if (!verification) return c.json({ ok: false, error: "没有待完成的验证，请刷新页面重试" }, 404);

    const detail = parseDetail(verification.detail);
    const failed = typeof detail.failed_attempts === "number" ? detail.failed_attempts : 0;
    if (failed >= 20) {
      return c.json({ ok: false, error: "失败次数过多，请稍后再试" }, 429);
    }

    const result = await provider.submit(
      { config: ctx.config, db: ctx.db, verification, user: initUserAsTgUser(user) },
      body,
    );

    if (!result.ok) {
      await updateVerificationDetail(ctx.db, verification.id, {
        failed_attempts: failed + 1,
        last_error: result.error,
      });
      await appendAudit(ctx.db, {
        actorId: user.id,
        actorType: "user",
        action: "verification.failed",
        targetUserId: user.id,
        verificationId: verification.id,
        detail: { method, error: result.error },
      });
      return c.json({ ok: false, error: result.error }, 400);
    }

    const approved = await approveVerification(
      { db: ctx.db, tg: ctx.tg, config: ctx.config },
      verification,
      {
        method: provider.id,
        actorId: user.id,
        actorType: "user",
        proof: result.proof,
      },
    );
    if (!approved) return c.json({ ok: false, error: "这条验证刚刚已经处理过了，刷新看看" }, 409);

    const login = (result.proof as { githubUsername?: string } | undefined)?.githubUsername;
    if (typeof login === "string" && login) {
      await upsertGithubAccount(ctx.db, user.id, login, null, "signature");
    }

    const verified = await getDmVerifiedUser(ctx.db, user.id);
    return c.json({ ok: true, approved: true, verifiedUntil: verified?.expires_at ?? null });
  });

  // ------------------------------------------------------------ GitHub OAuth（可选能力）

  api.get("/api/oauth/github/start", async (c) => {
    const ctx = c.get("ctx");
    if (!oauthEnabled(ctx.config)) {
      return c.json({ ok: false, error: "OAuth 未配置" }, 503);
    }
    const auth = await readInitUser(c);
    if (!auth.user) {
      return c.json({ ok: false, error: "请从 Telegram 里打开" }, 401);
    }
    let verification = await resolveVerification(
      ctx,
      auth.user.id,
      c.req.query("verificationId") || undefined,
    );
    if (!verification) {
      const ensured = await ensureVerificationForUser(ctx, auth.user);
      verification = ensured.verification;
    }
    if (!verification) return c.json({ ok: false, error: "没有待完成的验证" }, 404);

    const state = randomToken(24);
    await createOAuthState(ctx.db, state, auth.user.id, verification.id, 10 * 60 * 1000);
    const redirectUri = ctx.config.oauthRedirect ?? `${new URL(c.req.url).origin}/api/oauth/github/callback`;
    return c.json({ ok: true, state, url: authorizeUrl(ctx.config, state, redirectUri) });
  });

  api.get("/api/oauth/github/callback", async (c) => {
    const ctx = c.get("ctx");
    const code = c.req.query("code");
    const state = c.req.query("state");
    if (!code || !state) return c.html(callbackPage("参数缺失", "GitHub 没有带回 code/state。"), 400);

    const row = await consumeOAuthState(ctx.db, state);
    if (!row) return c.html(callbackPage("链接已失效", "这次授权已过期或已被使用，请回到 Mini App 重新发起。"), 400);

    const redirectUri = ctx.config.oauthRedirect ?? `${new URL(c.req.url).origin}/api/oauth/github/callback`;
    const token = await exchangeCode(ctx.config, code, redirectUri);
    if (!token) return c.html(callbackPage("授权失败", "GitHub 没有返回 access token，请重试。"), 400);

    const account = await fetchGithubAccount(token);
    if (!account) return c.html(callbackPage("读取账号失败", "GitHub 账号信息读取失败，请重试。"), 400);

    await upsertGithubAccount(ctx.db, row.telegram_user_id, account.login, account.id, "oauth");

    let approved = false;
    if (row.verification_id) {
      const pending = await getVerification(ctx.db, row.verification_id);
      if (pending && pending.status === "pending" && pending.user_id === row.telegram_user_id) {
        approved = await approveVerification(
          { db: ctx.db, tg: ctx.tg, config: ctx.config },
          pending,
          {
            method: "github_oauth",
            actorId: row.telegram_user_id,
            actorType: "user",
            proof: { githubLogin: account.login, githubId: account.id, via: "oauth" },
          },
        );
      }
    }

    return c.html(
      callbackPage(
        approved ? "验证通过" : "绑定完成",
        approved
          ? `已绑定 GitHub 账号 ${account.login}，并完成私聊验证。可以关闭这个页面回到 Telegram。`
          : `已绑定 GitHub 账号 ${account.login}。可以关闭这个页面回到 Telegram。`,
      ),
    );
  });

  api.get("/api/oauth/github/status", async (c) => {
    const ctx = c.get("ctx");
    const auth = await readInitUser(c);
    if (!auth.user) return c.json({ ok: false, error: "请从 Telegram 里打开" }, 401);
    const account = await getGithubAccount(ctx.db, auth.user.id);
    const verified = await getDmVerifiedUser(ctx.db, auth.user.id);
    return c.json({
      ok: true,
      bound: account ? { login: account.github_login, githubId: account.github_id, at: account.bound_at } : null,
      verified: Boolean(verified),
      verifiedUntil: verified?.expires_at ?? null,
    });
  });

  // ------------------------------------------------------------ 设置（超管）

  const settingsAdmin = async (c: Context<AppBindings>) => {
    const auth = await readInitUser(c);
    if (!auth.user) {
      return { error: "请从 Telegram 里打开", errorKey: "settings.error.openFromTelegram", status: 401 as const };
    }
    const ctx = c.get("ctx");
    if (!isSuperAdmin(ctx.config, auth.user.id)) {
      return { error: "只有超级管理员能修改配置", errorKey: "settings.error.forbidden", status: 403 as const };
    }
    return { ctx, userId: auth.user.id };
  };

  api.get("/api/admin/settings", async (c) => {
    const auth = await settingsAdmin(c);
    if ("error" in auth) {
      return c.json({ ok: false, error: auth.error, errorKey: auth.errorKey }, auth.status);
    }
    const ctx = auth.ctx;
    const effective = effectiveSettings(ctx.config, ctx.origin);
    const fields = SETTINGS.map((spec) => {
      const raw = spec.readOnly ? effective[spec.key] ?? "" : effective[spec.key] ?? "";
      if (spec.secret) {
        return {
          key: spec.key,
          group: spec.group,
          type: spec.type,
          hintKey: spec.hintKey ?? "",
          min: spec.min ?? null,
          max: spec.max ?? null,
          options: spec.options ?? null,
          secret: true,
          readOnly: false,
          value: "",
          hasValue: raw !== "",
          effective: "",
        };
      }
      return {
        key: spec.key,
        group: spec.group,
        type: spec.type,
        hintKey: spec.hintKey ?? "",
        min: spec.min ?? null,
        max: spec.max ?? null,
        options: spec.options ?? null,
        secret: false,
        readOnly: Boolean(spec.readOnly),
        value: raw,
        hasValue: raw !== "",
        effective: raw,
      };
    });
    return c.json({ ok: true, fields });
  });

  api.put("/api/admin/settings", async (c) => {
    const auth = await settingsAdmin(c);
    if ("error" in auth) {
      return c.json({ ok: false, error: auth.error, errorKey: auth.errorKey }, auth.status);
    }
    const ctx = auth.ctx;
    const body = (await safeJson(c.req.raw)) as { values?: Record<string, unknown> };
    const input = body.values ?? {};
    const writes: Array<{ key: string; value: string }> = [];
    const changed: string[] = [];

    for (const spec of SETTINGS) {
      if (spec.readOnly) continue;
      if (!(spec.key in input)) continue;
      const raw = input[spec.key];
      const next = typeof raw === "string" ? raw.trim() : String(raw ?? "").trim();
      const checked = validateSetting(spec, next);
      if (!checked.ok) return c.json({ ok: false, error: checked.error }, 400);
      writes.push({ key: spec.key, value: checked.value });
      changed.push(spec.key);
    }

    if (changed.length === 0) {
      return c.json({ ok: false, error: "没有要保存的配置", errorKey: "settings.error.nothing" }, 400);
    }

    if (changed.includes("ADMIN_IDS")) {
      const next = writes.find((w) => w.key === "ADMIN_IDS")?.value ?? "";
      if (next.split(/[,\s]+/).filter(Boolean).length === 0) {
        return c.json({ ok: false, error: "至少要保留一个超级管理员", errorKey: "settings.error.needAdmin" }, 400);
      }
    }

    const effective = effectiveSettings(ctx.config, ctx.origin);
    const next = (key: string) => writes.find((w) => w.key === key)?.value ?? effective[key] ?? "";
    if (next("CAPTCHA_ENABLED") === "true") {
      const provider = next("CAPTCHA_PROVIDER");
      if (!provider) {
        return c.json(
          { ok: false, error: "启用后必须选择一种人机验证", errorKey: "settings.error.captchaProvider" },
          400,
        );
      }
      const missing =
        provider === "cap"
          ? next("CAPTCHA_CAPJS_URL") === ""
          : next("TURNSTILE_SITE_KEY") === "" || next("TURNSTILE_SECRET") === "";
      if (missing) {
        return c.json(
          { ok: false, error: "选了这种方式但必填项为空", errorKey: "settings.error.captchaConfig" },
          400,
        );
      }
    }

    await writeSettings(ctx.env, writes, auth.userId);
    await appendAudit(ctx.db, {
      actorId: auth.userId,
      actorType: "super_admin",
      action: "settings.updated",
      detail: { keys: changed },
    });
    return c.json({ ok: true, updated: changed });
  });

  api.post("/api/admin/settings/reset", async (c) => {
    const auth = await settingsAdmin(c);
    if ("error" in auth) {
      return c.json({ ok: false, error: auth.error, errorKey: auth.errorKey }, auth.status);
    }
    const ctx = auth.ctx;
    const body = (await safeJson(c.req.raw)) as { keys?: unknown };
    const keys = Array.isArray(body.keys) ? body.keys.filter((k): k is string => typeof k === "string") : [];
    const allowed = keys.filter((k) => SETTING_MAP.has(k));
    if (allowed.length === 0) {
      return c.json({ ok: false, error: "没有要重置的配置", errorKey: "settings.error.nothing" }, 400);
    }
    if (allowed.includes("ADMIN_IDS")) {
      return c.json(
        { ok: false, error: "超级管理员不能通过重置清空，请直接填写", errorKey: "settings.error.resetAdmin" },
        400,
      );
    }
    await writeSettings(
      ctx.env,
      allowed.map((key) => ({ key, value: "" })),
      auth.userId,
    );
    await appendAudit(ctx.db, {
      actorId: auth.userId,
      actorType: "super_admin",
      action: "settings.reset",
      detail: { keys: allowed },
    });
    return c.json({ ok: true, reset: allowed });
  });

  // ------------------------------------------------------------ 用户绑定

  api.get("/api/admin/bindings", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const limit = Number.parseInt(c.req.query("limit") ?? "50", 10);
    const offset = Number.parseInt(c.req.query("offset") ?? "0", 10);
    const { rows, total } = await listBindings(ctx.db, {
      limit: Number.isFinite(limit) ? limit : 50,
      offset: Number.isFinite(offset) ? offset : 0,
    });
    return c.json({
      ok: true,
      total,
      rows: rows.map((row) => ({
        userId: row.user_id,
        displayName: row.display_name ?? row.username ?? String(row.user_id),
        username: row.username,
        method: row.method,
        viaCaptcha: row.via_captcha === 1,
        decidedAt: row.decided_at,
        github: row.github_login
          ? { login: row.github_login, id: row.github_id, boundAt: row.bound_at }
          : null,
      })),
    });
  });

  api.get("/api/admin/bindings.csv", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const rows: Awaited<ReturnType<typeof listBindings>>["rows"] = [];
    const pageSize = 200;
    for (let offset = 0; offset < 10000; offset += pageSize) {
      const page = await listBindings(ctx.db, { limit: pageSize, offset });
      rows.push(...page.rows);
      if (page.rows.length < pageSize || rows.length >= page.total) break;
    }
    const header = [
      "telegram_user_id",
      "display_name",
      "username",
      "method",
      "via_captcha",
      "decided_at",
      "github_login",
      "github_id",
      "github_bound_at",
    ];
    const lines = [header.join(",")];
    for (const row of rows) {
      lines.push(
        [
          row.user_id,
          row.display_name ?? "",
          row.username ?? "",
          row.method ?? "",
          row.via_captcha === 1 ? "true" : "false",
          row.decided_at ? new Date(row.decided_at).toISOString() : "",
          row.github_login ?? "",
          row.github_id ?? "",
          row.bound_at ? new Date(row.bound_at).toISOString() : "",
        ]
          .map(csvCell)
          .join(","),
      );
    }
    return new Response("\uFEFF" + lines.join("\r\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="dm-bindings-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    });
  });

  api.get("/api/github/avatar/:login", async (c) => {
    const login = normalizeGithubUsername(c.req.param("login") ?? "");
    if (!isValidGithubUsername(login)) return c.text("bad request", 400);
    const sources = [
      `https://avatars.githubusercontent.com/${encodeURIComponent(login)}`,
      `https://github.com/${encodeURIComponent(login)}.png?size=160`,
    ];
    let res: Response | null = null;
    for (const url of sources) {
      try {
        const attempt = await fetch(url, {
          headers: { accept: "image/*", "user-agent": "telegram-dm-assistant" },
          redirect: "follow",
        });
        if (attempt.ok) {
          res = attempt;
          break;
        }
      } catch {
        /* 换下一个来源 */
      }
    }
    if (!res) return c.text("not found", 404);
    return new Response(res.body, {
      headers: {
        "content-type": (() => {
          const type = res.headers.get("content-type") ?? "";
          return type.startsWith("image/") ? type : "image/png";
        })(),
        "cache-control": "public, max-age=86400",
      },
    });
  });

  // ------------------------------------------------------------ 审计

  api.get("/api/audit/overview", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const [stats, causes, recent, verifications] = await Promise.all([
      verificationStats(ctx.db),
      verificationCauses(ctx.db),
      listAuditLog(ctx.db, { limit: 20 }),
      listVerifications(ctx.db, { limit: 20 }),
    ]);
    return c.json({
      ok: true,
      superAdmin: true,
      stats,
      causes,
      audit: recent.rows.map(serializeAudit),
      auditTotal: recent.total,
      verifications: verifications.rows.map(serializeVerification),
      verificationsTotal: verifications.total,
    });
  });

  api.get("/api/audit/verifications", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const page = Math.max(1, Number.parseInt(c.req.query("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(5, Number.parseInt(c.req.query("pageSize") ?? "20", 10) || 20));
    const status = c.req.query("status") || undefined;
    const cause = c.req.query("cause") || undefined;
    const query = (c.req.query("q") ?? "").trim() || undefined;
    const { rows, total } = await listVerifications(ctx.db, {
      status,
      cause,
      query,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });
    return c.json({
      ok: true,
      page,
      pageSize,
      total,
      rows: rows.map(serializeVerification),
    });
  });

  api.get("/api/audit/log", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const page = Math.max(1, Number.parseInt(c.req.query("page") ?? "1", 10) || 1);
    const pageSize = Math.min(100, Math.max(5, Number.parseInt(c.req.query("pageSize") ?? "20", 10) || 20));
    const action = c.req.query("action") || undefined;
    const query = (c.req.query("q") ?? "").trim() || undefined;
    const { rows, total } = await listAuditLog(ctx.db, {
      action,
      query,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    });
    return c.json({ ok: true, page, pageSize, total, rows: rows.map(serializeAudit) });
  });

  api.get("/api/audit/export.csv", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const rows: VerificationRow[] = [];
    const pageSize = 200;
    for (let offset = 0; offset < 10000; offset += pageSize) {
      const page = await listVerifications(ctx.db, { limit: pageSize, offset });
      rows.push(...page.rows);
      if (page.rows.length < pageSize || rows.length >= page.total) break;
    }
    const header = [
      "verification_id",
      "user_id",
      "username",
      "display_name",
      "status",
      "source",
      "method",
      "reason",
      "operator_id",
      "created_at",
      "decided_at",
    ];
    const lines = [header.join(",")];
    for (const row of rows) {
      lines.push(
        [
          row.id,
          row.user_id,
          row.username ?? "",
          row.display_name ?? "",
          row.status,
          row.source,
          row.method ?? "",
          row.reason ?? "",
          row.operator_id ?? "",
          new Date(row.created_at).toISOString(),
          row.decided_at ? new Date(row.decided_at).toISOString() : "",
        ]
          .map(csvCell)
          .join(","),
      );
    }
    return new Response("\uFEFF" + lines.join("\r\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="dm-verifications-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  });

  // ------------------------------------------------------------ 私聊收件箱（管理员）

  api.get("/api/dm/conversations", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const now = Date.now();
    const filterRaw = c.req.query("filter") ?? "all";
    const filter = ["all", "unread", "verified", "unverified", "blocked"].includes(filterRaw)
      ? (filterRaw as "all" | "unread" | "verified" | "unverified" | "blocked")
      : "all";
    const query = (c.req.query("q") ?? "").trim() || undefined;
    const limit = Math.min(100, Math.max(1, Number.parseInt(c.req.query("limit") ?? "50", 10) || 50));
    const offset = Math.max(0, Number.parseInt(c.req.query("offset") ?? "0", 10) || 0);

    const [{ rows, total }, stats] = await Promise.all([
      listConversations(ctx.db, {
        filter,
        query,
        whitelistIds: ctx.config.whitelistIds,
        now,
        limit,
        offset,
      }),
      dmStats(ctx.db, ctx.config.whitelistIds, now),
    ]);
    return c.json({
      ok: true,
      conversations: rows.map(serializeConversation),
      total,
      stats,
    });
  });

  api.get("/api/dm/conversations/:userId/messages", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const userId = Number.parseInt(c.req.param("userId") ?? "", 10);
    if (!Number.isSafeInteger(userId) || userId <= 0) return c.json({ ok: false, error: "userId 不合法" }, 400);

    const contact = await getConversation(ctx.db, userId, ctx.config.whitelistIds, Date.now());
    if (!contact) return c.json({ ok: false, error: "会话不存在" }, 404);

    const beforeRaw = Number.parseInt(c.req.query("before") ?? "", 10);
    const beforeId = Number.isFinite(beforeRaw) ? beforeRaw : undefined;
    const limit = Math.min(100, Math.max(1, Number.parseInt(c.req.query("limit") ?? "50", 10) || 50));
    const { rows, hasMore } = await listDmMessages(ctx.db, userId, { beforeId, limit });
    return c.json({
      ok: true,
      contact: serializeConversation(contact),
      messages: rows.map(serializeMessage),
      hasMore,
    });
  });

  api.post("/api/dm/read-all", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const changes = await markAllConversationsRead(auth.ctx.db);
    return c.json({ ok: true, changes });
  });

  api.post("/api/dm/conversations/:userId/read", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const userId = Number.parseInt(c.req.param("userId") ?? "", 10);
    if (!Number.isSafeInteger(userId) || userId <= 0) return c.json({ ok: false, error: "userId 不合法" }, 400);
    const body = (await safeJson(c.req.raw)) as { lastMessageId?: unknown };
    const lastMessageId =
      typeof body.lastMessageId === "number" && Number.isSafeInteger(body.lastMessageId)
        ? body.lastMessageId
        : undefined;
    await markConversationRead(ctx.db, userId, lastMessageId);
    return c.json({ ok: true });
  });

  api.post("/api/dm/conversations/:userId/reply", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const userId = Number.parseInt(c.req.param("userId") ?? "", 10);
    if (!Number.isSafeInteger(userId) || userId <= 0) return c.json({ ok: false, error: "userId 不合法" }, 400);

    const contact = await getConversation(ctx.db, userId, ctx.config.whitelistIds, Date.now());
    if (!contact) return c.json({ ok: false, error: "会话不存在" }, 404);

    const body = (await safeJson(c.req.raw)) as { text?: unknown; replyToId?: unknown };
    const text = typeof body.text === "string" ? body.text : "";
    if (!text.trim()) return c.json({ ok: false, error: "回复内容不能为空" }, 400);
    if (text.length > 4096) return c.json({ ok: false, error: "回复内容不能超过 4096 个字符" }, 400);

    const requestedReplyToId =
      typeof body.replyToId === "number" && Number.isSafeInteger(body.replyToId) ? body.replyToId : null;
    let replyToId: number | null = null;
    let replyToMessageId: number | undefined;
    if (requestedReplyToId) {
      const target = await getDmMessage(ctx.db, requestedReplyToId);
      if (target && target.user_id === userId) {
        replyToId = requestedReplyToId;
        if (target.direction === "in" && target.tg_message_id) {
          replyToMessageId = target.tg_message_id;
        }
      }
    }

    let sent: TgMessage;
    try {
      sent = await ctx.tg.sendMessage({
        chat_id: userId,
        text,
        ...(replyToMessageId ? { reply_to_message_id: replyToMessageId, allow_sending_without_reply: true } : {}),
      });
    } catch (err) {
      return c.json(
        { ok: false, error: `发送失败：${err instanceof Error ? err.message : String(err)}` },
        502,
      );
    }

    const now = Date.now();
    const messageId = await insertDmMessage(ctx.db, {
      userId,
      direction: "out",
      source: "miniapp",
      tgChatId: userId,
      tgMessageId: sent.message_id,
      adminChatId: null,
      adminMessageId: null,
      replyToId,
      contentType: "text",
      text,
      mediaFileId: null,
      mediaUniqueId: null,
      meta: {},
      preVerification: false,
      createdAt: now,
    });
    await touchContact(ctx.db, {
      userId,
      preview: text.replace(/\s+/g, " ").trim().slice(0, 80),
      direction: "out",
      at: now,
    });
    await markConversationRead(ctx.db, userId);
    await appendAudit(ctx.db, {
      actorId: auth.userId,
      actorType: "super_admin",
      action: "dm.reply_sent",
      targetUserId: userId,
      detail: { source: "miniapp", messageId },
    });

    const row = await getDmMessage(ctx.db, messageId);
    return c.json({ ok: true, message: row ? serializeMessage(row) : null });
  });

  api.post("/api/dm/conversations/:userId/block", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const userId = Number.parseInt(c.req.param("userId") ?? "", 10);
    if (!Number.isSafeInteger(userId) || userId <= 0) return c.json({ ok: false, error: "userId 不合法" }, 400);
    const body = (await safeJson(c.req.raw)) as { reason?: unknown };
    const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim() : "manual";
    const contact = await getConversation(ctx.db, userId, ctx.config.whitelistIds, Date.now());
    await addDmBlacklist(ctx.db, userId, contact?.username ?? null, reason, auth.userId);
    await deleteDmVerifiedUser(ctx.db, userId);
    await appendAudit(ctx.db, {
      actorId: auth.userId,
      actorType: "super_admin",
      action: "dm.blocked",
      targetUserId: userId,
      detail: { via: "miniapp", reason },
    });
    return c.json({ ok: true });
  });

  api.post("/api/dm/conversations/:userId/reverify", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const userId = Number.parseInt(c.req.param("userId") ?? "", 10);
    if (!Number.isSafeInteger(userId) || userId <= 0) return c.json({ ok: false, error: "userId 不合法" }, 400);
    const removed = await deleteDmVerifiedUser(ctx.db, userId);
    await appendAudit(ctx.db, {
      actorId: auth.userId,
      actorType: "super_admin",
      action: "dm.reverify",
      targetUserId: userId,
      detail: { via: "miniapp", removed },
    });
    return c.json({ ok: true, removed });
  });

  api.post("/api/dm/conversations/:userId/unblock", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const userId = Number.parseInt(c.req.param("userId") ?? "", 10);
    if (!Number.isSafeInteger(userId) || userId <= 0) return c.json({ ok: false, error: "userId 不合法" }, 400);
    const removed = await removeDmBlacklist(ctx.db, userId);
    await appendAudit(ctx.db, {
      actorId: auth.userId,
      actorType: "super_admin",
      action: "dm.unblocked",
      targetUserId: userId,
      detail: { via: "miniapp", removed },
    });
    return c.json({ ok: true, removed });
  });

  api.get("/api/dm/media/:id", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const id = Number.parseInt(c.req.param("id") ?? "", 10);
    if (!Number.isSafeInteger(id) || id <= 0) return c.text("bad request", 400);
    const row = await getDmMessage(ctx.db, id);
    if (!row || !row.media_file_id) return c.text("not found", 404);

    const cacheKey = new Request(`${new URL(c.req.url).origin}/__media_cache/${id}`, { method: "GET" });
    try {
      const cached = await caches.default.match(cacheKey);
      if (cached) return cached;
    } catch {
      /* 忽略缓存不可用 */
    }

    const file = await ctx.tg.safe<{ file_path?: string }>("getFile", { file_id: row.media_file_id });
    if (!file?.file_path) return c.text("not found", 404);
    const res = await ctx.tg.downloadFile(file.file_path);
    if (!res.ok) return c.text("not found", 404);

    const meta = parseDetail(row.meta);
    const filename = typeof meta.file_name === "string" && meta.file_name ? meta.file_name : null;
    const headers = new Headers();
    headers.set("content-type", inferMediaType(row));
    headers.set("cache-control", "public, max-age=3600");
    headers.set(
      "content-disposition",
      row.content_type === "document" && filename
        ? `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`
        : "inline",
    );
    const response = new Response(res.body, { headers });
    try {
      await caches.default.put(cacheKey, response.clone());
    } catch {
      /* 忽略缓存写入失败 */
    }
    return response;
  });

  api.get("/api/dm/avatar/:userId", async (c) => {
    const auth = await requireAdmin(c);
    if ("error" in auth) return c.json({ ok: false, error: auth.error }, auth.status);
    const ctx = auth.ctx;
    const userId = Number.parseInt(c.req.param("userId") ?? "", 10);
    if (!Number.isSafeInteger(userId) || userId <= 0) return c.text("bad request", 400);

    const cacheKey = new Request(`${new URL(c.req.url).origin}/__avatar_cache/${userId}`, { method: "GET" });
    try {
      const cached = await caches.default.match(cacheKey);
      if (cached) return cached;
    } catch {
      /* 本地开发或缓存不可用时忽略 */
    }

    const photos = await ctx.tg.safe<{ photos?: Array<Array<{ file_id: string }>> }>("getUserProfilePhotos", {
      user_id: userId,
      limit: 1,
    });
    const fileId = photos?.photos?.[0]?.[0]?.file_id;
    if (!fileId) return c.text("not found", 404);
    const file = await ctx.tg.safe<{ file_path?: string }>("getFile", { file_id: fileId });
    if (!file?.file_path) return c.text("not found", 404);
    const res = await ctx.tg.downloadFile(file.file_path);
    if (!res.ok) return c.text("not found", 404);
    const response = new Response(res.body, {
      headers: {
        "content-type": "image/jpeg",
        "cache-control": "public, max-age=86400",
      },
    });
    try {
      await caches.default.put(cacheKey, response.clone());
    } catch {
      /* 忽略缓存写入失败 */
    }
    return response;
  });

  return api;
}

function serializeVerification(row: VerificationRow) {
  return {
    ...publicVerification(row),
    userId: row.user_id,
    userName: row.display_name ?? row.username ?? String(row.user_id),
    username: row.username,
    status: row.status,
    method: row.method,
    reason: row.reason,
    operatorId: row.operator_id,
    decidedAt: row.decided_at,
    detail: parseDetail(row.detail),
  };
}

function serializeAudit(row: {
  id: number;
  chat_title?: string | null;
  ts: number;
  actor_id: number;
  actor_type: string;
  action: string;
  chat_id: number | null;
  target_user_id: number | null;
  verification_id: string | null;
  detail: string | null;
}) {
  let detail: unknown = null;
  if (row.detail) {
    try {
      detail = JSON.parse(row.detail);
    } catch {
      detail = row.detail;
    }
  }
  return {
    id: row.id,
    ts: row.ts,
    actorId: row.actor_id,
    actorType: row.actor_type,
    action: row.action,
    chatId: row.chat_id,
    chatTitle: row.chat_title ?? null,
    targetUserId: row.target_user_id,
    verificationId: row.verification_id,
    detail,
  };
}

function callbackPage(title: string, message: string): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · DM Assistant</title>
<style>
:root{color-scheme:light dark}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#EEECF7;color:#1B1B21;
font:16px/1.6 "PingFang SC","Microsoft YaHei",system-ui,sans-serif}
@media (prefers-color-scheme: dark){body{background:#141218;color:#E7E0EC}}
.card{background:#fff;border-radius:28px;padding:40px 36px;max-width:420px;margin:24px;text-align:center;
box-shadow:0 18px 40px rgba(0,0,0,.08)}
@media (prefers-color-scheme: dark){.card{background:#1D1B20}}
h1{font-size:26px;font-weight:500;margin:0 0 12px}
p{margin:0;color:#5A5A66}
@media (prefers-color-scheme: dark){p{color:#A9A3B3}}
button{margin-top:22px;padding:13px 28px;border:0;border-radius:999px;background:#5060B0;color:#fff;
font:500 15px/1 inherit;cursor:pointer}
button:hover{background:#41509c}
.fallback{margin-top:14px;font-size:13px;color:#8b8b96}
</style></head><body><div class="card"><h1>${title}</h1><p>${message}</p>
<button type="button" id="done">好的，我知道了</button>
<p class="fallback" id="fallback" hidden>如果没有自动关闭，直接关掉这个页面即可。</p>
</div>
<script>
document.getElementById("done").addEventListener("click", function () {
  window.close();
  setTimeout(function () { document.getElementById("fallback").hidden = false; }, 250);
});
</script></body></html>`;
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function safeJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
