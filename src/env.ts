/**
 * 运行时配置。
 *
 * 读取顺序：数据库 settings 表 → Worker env → 代码默认值。
 * 私聊场景默认只开启人机验证（Cap.js），GitHub 验证默认关闭，可在设置页开启。
 */

import { readSettings } from "./config/settings";
import { sha256Hex } from "./lib/crypto";

export interface Env {
  /** 线上 Worker 绑定的 D1 名称 */
  database: D1Database;
  /** 兼容旧名字（本地 / 其它部署） */
  DB?: D1Database;
  ASSETS: Fetcher;

  // 新名字
  BOT_TOKEN?: string;
  WEBHOOK_SECRET?: string;
  SETTINGS_KEY?: string;
  ADMIN_IDS?: string;

  // 线上旧 Worker 已有的环境变量
  ENV_BOT_TOKEN?: string;
  ENV_ADMIN_UID?: string;
  ENV_BOT_SECRET?: string;

  VERIFY_TTL_SECONDS?: string;
  VERIFY_DAILY_LIMIT?: string;
  DM_VERIFY_TTL_DAYS?: string;
  DM_WHITELIST_IDS?: string;

  MINI_APP_URL?: string;
  TELEGRAM_API_BASE?: string;

  GITHUB_SSH_ENABLED?: string;
  GITHUB_OAUTH_ENABLED?: string;
  /** 旧开关，兼容旧配置：新开关没填时作为两者的默认值 */
  GITHUB_VERIFY_ENABLED?: string;
  GITHUB_TOKEN?: string;
  GITHUB_KEYS_BASE?: string;
  GITHUB_OAUTH_CLIENT_ID?: string;
  GITHUB_OAUTH_SECRET?: string;
  GITHUB_OAUTH_REDIRECT?: string;
  GITHUB_MIN_ACCOUNT_AGE_DAYS?: string;
  GITHUB_REQUIRED_ORG?: string;

  AUDIT_RETENTION_DAYS?: string;
  CAPTCHA_ENABLED?: string;
  CAPTCHA_PROVIDER?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_VERIFY_URL?: string;
  CAPTCHA_CAPJS_URL?: string;
  /** 旧名字，保留兼容 */
  CAPTCHA_URL?: string;
  ENVIRONMENT?: string;
}

export interface Config {
  botToken: string;
  /** 浏览器会话 cookie 的签名材料：SETTINGS_KEY 优先，回退 BOT_TOKEN */
  sessionKey: string;
  webhookSecret: string;
  adminIds: number[];
  /** 接收用户私聊转发的管理员（ADMIN_IDS 的第一个） */
  primaryAdminId: number | null;
  ttlSeconds: number;
  dailyAttempts: number;
  dmVerifyTtlDays: number;
  whitelistIds: number[];
  miniAppUrl: string | null;
  apiBase: string;
  githubSshEnabled: boolean;
  githubOauthEnabled: boolean;
  githubToken: string | null;
  githubKeysBase: string;
  oauthClientId: string | null;
  oauthSecret: string | null;
  oauthRedirect: string | null;
  githubMinAccountAgeDays: number;
  githubRequiredOrg: string | null;
  retentionDays: number;
  captchaEnabled: boolean;
  captchaProvider: "cap" | "turnstile" | null;
  capjsUrl: string | null;
  turnstileSiteKey: string | null;
  turnstileSecret: string | null;
  turnstileVerifyUrl: string;
  environment: string;
}

function resolveCaptchaProvider(provider: string): "cap" | "turnstile" | null {
  const value = provider.trim().toLowerCase();
  return value === "cap" || value === "turnstile" ? value : null;
}

function parseIntList(raw: string | undefined): number[] {
  if (!raw) return [];
  return raw
    .split(/[,\s]+/)
    .map((v) => Number.parseInt(v.trim(), 10))
    .filter((v) => Number.isSafeInteger(v) && v !== 0);
}

function parseIntOr(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = raw.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(value)) return true;
  if (["0", "false", "no", "off"].includes(value)) return false;
  return fallback;
}

/** 兜底：base 必须是完整 URL，配错了就退回官方地址，别让所有 Telegram 调用静默失败。 */
function safeBase(value: string, fallback: string, label: string): string {
  const trimmed = value.replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed) console.error(`[config] ${label} 不是合法地址（${trimmed}），已回退到 ${fallback}`);
  return fallback;
}

export function getDb(env: { database?: D1Database; DB?: D1Database }): D1Database {
  const db = env.database ?? env.DB;
  if (!db) throw new Error("D1 binding `database` 未配置");
  return db;
}

export async function loadConfig(env: Env): Promise<Config> {
  const stored = await readSettings(env).catch(() => new Map<string, string>());
  const get = (name: keyof Env, fallback = ""): string => {
    const fromDb = stored.get(name as string);
    if (fromDb !== undefined && fromDb !== "") return fromDb;
    const fromEnv = env[name] as string | undefined;
    if (fromEnv !== undefined && fromEnv !== "") return fromEnv;
    return fallback;
  };
  /** 能区分「没配置」和「显式配置为空 / false」 */
  const raw = (name: keyof Env): string | undefined => {
    const fromDb = stored.get(name as string);
    if (fromDb !== undefined) return fromDb;
    const fromEnv = env[name] as string | undefined;
    return fromEnv !== undefined ? fromEnv : undefined;
  };

  const botToken = (get("BOT_TOKEN") || env.ENV_BOT_TOKEN || "").trim();
  if (!botToken) throw new Error("BOT_TOKEN / ENV_BOT_TOKEN 未配置");

  let webhookSecret = (get("WEBHOOK_SECRET") || env.ENV_BOT_SECRET || "").trim();
  if (!webhookSecret) {
    // 兜底：由 bot token 派生一个稳定的 webhook secret，避免升级部署时直接不可用
    webhookSecret = await sha256Hex(`telegram-dm-webhook:${botToken}`);
  }
  if (webhookSecret.length < 16) throw new Error("WEBHOOK_SECRET / ENV_BOT_SECRET 至少 16 个字符");

  const adminIds = (() => {
    const fromDb = parseIntList(stored.get("ADMIN_IDS") ?? "");
    if (fromDb.length > 0) return fromDb;
    const fromEnv = parseIntList(env.ADMIN_IDS);
    if (fromEnv.length > 0) return fromEnv;
    return parseIntList(env.ENV_ADMIN_UID);
  })();

  const captchaRaw = raw("CAPTCHA_PROVIDER");
  const captchaProvider =
    captchaRaw === undefined || captchaRaw.trim() === ""
      ? "cap"
      : resolveCaptchaProvider(captchaRaw);

  const miniAppUrl = (get("MINI_APP_URL") ?? "").trim() || null;
  const legacyGithubVerify = parseBool(raw("GITHUB_VERIFY_ENABLED"), false);
  const githubSshEnabled = parseBool(raw("GITHUB_SSH_ENABLED"), legacyGithubVerify);
  const githubOauthEnabled = parseBool(raw("GITHUB_OAUTH_ENABLED"), legacyGithubVerify);

  return {
    botToken,
    sessionKey: (env.SETTINGS_KEY ?? "").trim() || botToken,
    webhookSecret,
    adminIds,
    primaryAdminId: adminIds[0] ?? null,
    ttlSeconds: parseIntOr(get("VERIFY_TTL_SECONDS"), 600, 60, 86400),
    dailyAttempts: parseIntOr(get("VERIFY_DAILY_LIMIT"), 10, 1, 50),
    dmVerifyTtlDays: parseIntOr(get("DM_VERIFY_TTL_DAYS"), 30, 1, 3650),
    whitelistIds: parseIntList(get("DM_WHITELIST_IDS")),
    miniAppUrl,
    apiBase: safeBase(get("TELEGRAM_API_BASE"), "https://api.telegram.org", "TELEGRAM_API_BASE"),
    githubSshEnabled,
    githubOauthEnabled,
    githubToken: (get("GITHUB_TOKEN") ?? "").trim() || null,
    githubKeysBase: safeBase(get("GITHUB_KEYS_BASE"), "https://github.com", "GITHUB_KEYS_BASE"),
    oauthClientId: (get("GITHUB_OAUTH_CLIENT_ID") ?? "").trim() || null,
    oauthSecret: (get("GITHUB_OAUTH_SECRET") ?? "").trim() || null,
    oauthRedirect: (get("GITHUB_OAUTH_REDIRECT") ?? "").trim() || null,
    githubMinAccountAgeDays: parseIntOr(get("GITHUB_MIN_ACCOUNT_AGE_DAYS"), 0, 0, 3650),
    githubRequiredOrg: (get("GITHUB_REQUIRED_ORG") ?? "").trim() || null,
    retentionDays: parseIntOr(get("AUDIT_RETENTION_DAYS"), 365, 1, 3650),
    captchaEnabled: parseBool(raw("CAPTCHA_ENABLED"), true),
    captchaProvider,
    capjsUrl: (get("CAPTCHA_CAPJS_URL") || get("CAPTCHA_URL") || "https://cap.bili33.top").trim() || null,
    turnstileSiteKey: (get("TURNSTILE_SITE_KEY") ?? "").trim() || null,
    turnstileSecret: (get("TURNSTILE_SECRET") ?? "").trim() || null,
    turnstileVerifyUrl: get("TURNSTILE_VERIFY_URL", "https://challenges.cloudflare.com/turnstile/v0/siteverify"),
    environment: (get("ENVIRONMENT") ?? "production").trim(),
  };
}
