#!/usr/bin/env node
/**
 * 一键注册 webhook。
 *
 *   node scripts/set-webhook.mjs --url https://dm.bili33.top
 *   node scripts/set-webhook.mjs --info
 *   node scripts/set-webhook.mjs --delete
 *
 * 读取顺序: 命令行 > 环境变量 > .dev.vars
 * 兼容旧变量名 ENV_BOT_TOKEN / ENV_BOT_SECRET。
 */

import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);

function arg(name, fallback = undefined) {
  const index = args.indexOf(`--${name}`);
  if (index >= 0 && args[index + 1] && !args[index + 1].startsWith("--")) return args[index + 1];
  return fallback;
}

function loadDevVars() {
  const path = resolve(process.cwd(), ".dev.vars");
  const vars = {};
  if (!existsSync(path)) return vars;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    vars[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return vars;
}

const devVars = loadDevVars();
const token =
  arg("token") ?? process.env.BOT_TOKEN ?? process.env.ENV_BOT_TOKEN ?? devVars.BOT_TOKEN ?? devVars.ENV_BOT_TOKEN;
const secret =
  arg("secret") ??
  process.env.WEBHOOK_SECRET ??
  process.env.ENV_BOT_SECRET ??
  devVars.WEBHOOK_SECRET ??
  devVars.ENV_BOT_SECRET;
const baseUrl = arg("url") ?? process.env.WEBHOOK_URL ?? "https://dm.bili33.top";

if (!token) {
  console.error("缺少 BOT_TOKEN / ENV_BOT_TOKEN（--token / 环境变量 / .dev.vars）");
  process.exit(1);
}

const apiBase = (process.env.TELEGRAM_API_BASE ?? "https://api.telegram.org").replace(/\/+$/, "");
const proxy =
  process.env.HTTPS_PROXY || process.env.https_proxy || process.env.ALL_PROXY || process.env.all_proxy || "";

async function call(method, payload = {}) {
  const url = `${apiBase}/bot${token}/${method}`;
  let body;

  if (proxy) {
    const out = execFileSync(
      "curl",
      [
        "-sS",
        "-m",
        "30",
        "-x",
        proxy,
        "-X",
        "POST",
        "-H",
        "content-type: application/json",
        "--data-binary",
        JSON.stringify(payload),
        url,
      ],
      { encoding: "utf8" },
    );
    body = JSON.parse(out);
    if (!body?.ok) throw new Error(`${method} 失败: ${body?.description ?? "未知错误"}`);
    return body.result;
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  body = await res.json().catch(() => null);
  if (!res.ok || !body?.ok) {
    throw new Error(`${method} 失败: ${body?.description ?? res.status}`);
  }
  return body.result;
}

const info = await call("getWebhookInfo").catch((err) => ({ error: err.message }));
const me = await call("getMe").catch(() => null);
if (me) console.log(`bot: @${me.username ?? me.first_name} (${me.id})`);

if (args.includes("--info")) {
  console.log(JSON.stringify(info, null, 2));
  process.exit(0);
}

if (args.includes("--delete")) {
  await call("deleteWebhook", { drop_pending_updates: false });
  console.log("已删除 webhook。");
  process.exit(0);
}

if (!secret) {
  console.error("缺少 WEBHOOK_SECRET / ENV_BOT_SECRET。");
  process.exit(1);
}
if (secret.length < 16) {
  console.error("WEBHOOK_SECRET 至少 16 个字符。");
  process.exit(1);
}

const base = baseUrl.replace(/\/+$/, "").replace(/\/tg$/, "");
const webhookUrl = `${base}/tg/${secret}`;
await call("setWebhook", {
  url: webhookUrl,
  secret_token: secret,
  allowed_updates: ["message", "edited_message", "callback_query"],
  drop_pending_updates: false,
});
console.log(`webhook 已设置: ${webhookUrl.replace(secret, "<secret>")}`);

await call("setMyCommands", {
  commands: [
    { command: "start", description: "开始 / 打开 MiniApp" },
    { command: "help", description: "查看帮助" },
    { command: "id", description: "查看你的 Telegram ID" },
  ],
}).catch((err) => console.warn(`setMyCommands 跳过: ${err.message}`));

await call("setChatMenuButton", {
  menu_button: {
    type: "web_app",
    text: "Open App",
    web_app: { url: `${base}/` },
  },
}).catch((err) => console.warn(`setChatMenuButton 跳过: ${err.message}`));

const after = await call("getWebhookInfo");
if (after.url !== webhookUrl) {
  console.error("webhook 校验失败:");
  console.error(`  实际: ${String(after.url).replace(secret, "<secret>")}`);
  process.exit(1);
}
console.log(
  JSON.stringify(
    {
      url: String(after.url).replace(secret, "<secret>"),
      pending_update_count: after.pending_update_count,
      last_error_message: after.last_error_message ?? null,
      allowed_updates: after.allowed_updates ?? null,
    },
    null,
    2,
  ),
);
