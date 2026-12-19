import { Hono, type Context } from "hono";
import { consumeAdminTicket } from "./db";
import { handleUpdate } from "./bot/webhook";
import { botUsername } from "./bot/identity";
import { miniAppUrl, type BotContext } from "./bot/context";
import { runScheduled } from "./cron";
import { ensureSchema } from "./db/schema";
import { loadConfig, getDb, type Env } from "./env";
import { constantTimeEqual, utf8 } from "./lib/crypto";
import { ADMIN_COOKIE, signSession } from "./lib/session";
import type { TgUpdate } from "./lib/telegram";
import { buildContext, createApi, type AppBindings } from "./web/api";

const app = new Hono<AppBindings>();

async function health(db: D1Database) {
  let database = false;
  try {
    await ensureSchema(db);
    const row = await db.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    database = row?.ok === 1;
  } catch (err) {
    console.error("[health] D1 探活失败:", err instanceof Error ? err.message : err);
  }
  return { ok: true, service: "telegram-dm-assistant", database, time: Date.now() };
}

app.get("/health", async (c) => c.json(await health(getDb(c.env))));
app.get("/api/health", async (c) => c.json(await health(getDb(c.env))));

async function handleWebhookRequest(c: Context<AppBindings>, secretFromPath?: string): Promise<Response> {
  const ctx = await buildContext(c.env, new URL(c.req.url).origin);
  const header = c.req.header("x-telegram-bot-api-secret-token") ?? "";

  const pathOk = secretFromPath === undefined
    ? true
    : constantTimeEqual(utf8(secretFromPath), utf8(ctx.config.webhookSecret));
  const headerOk = constantTimeEqual(utf8(header), utf8(ctx.config.webhookSecret));
  if (!pathOk || !headerOk) return c.text("forbidden", 403);

  let update: TgUpdate;
  try {
    update = await c.req.json<TgUpdate>();
  } catch {
    return c.json({ ok: false, error: "invalid json" }, 400);
  }

  try {
    await handleUpdate(ctx, update);
  } catch (err) {
    // 已按 update_id 去重，这里吞掉异常返回 200，避免 Telegram 无限重投同一条坏数据。
    console.error(
      `[webhook] update ${update.update_id} 处理失败:`,
      err instanceof Error ? err.stack : err,
    );
  }
  return c.json({ ok: true });
}

/** 新 webhook：路径段 + secret_token 头双重校验 */
app.post("/tg/:secret", (c) => handleWebhookRequest(c, c.req.param("secret") ?? ""));

/** 兼容旧地址：仍然要求 secret_token 头，避免被伪造 update */
app.post("/webhook", (c) => handleWebhookRequest(c));

/** 一键把 Telegram webhook 切到 /tg/<secret>，并设置命令菜单与 MiniApp 菜单按钮 */
async function setWebhook(c: Context<AppBindings>): Promise<Response> {
  const origin = new URL(c.req.url).origin;
  let ctx: BotContext;
  try {
    ctx = await buildContext(c.env, origin);
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }

  const webhookUrl = `${origin}/tg/${ctx.config.webhookSecret}`;
  try {
    await ctx.tg.setWebhook(webhookUrl, ctx.config.webhookSecret);
  } catch (err) {
    return c.json({ ok: false, error: `setWebhook 失败：${err instanceof Error ? err.message : String(err)}` }, 502);
  }

  await ctx.tg.setMyCommands([
    { command: "start", description: "开始 / 打开 MiniApp" },
    { command: "help", description: "查看帮助" },
    { command: "id", description: "查看你的 Telegram ID" },
  ]);

  await ctx.tg.setChatMenuButton({
    type: "web_app",
    text: "Open App",
    web_app: { url: `${miniAppUrl(ctx)}/` },
  });

  const info = await ctx.tg.safe<Record<string, unknown>>("getWebhookInfo", {});
  return c.json({
    ok: true,
    bot: await botUsername(ctx.tg),
    webhook: info
      ? {
          pending_update_count: info.pending_update_count ?? null,
          last_error_message: info.last_error_message ?? null,
          allowed_updates: info.allowed_updates ?? null,
        }
      : null,
  });
}

app.all("/setWebhook", setWebhook);

// 浏览器后台：一次性票据换 Cookie；没有票据时交给 SPA 的 Telegram 验证门禁
app.get("/admin", async (c) => {
  const url = new URL(c.req.url);
  const ticket = url.searchParams.get("t");

  if (ticket) {
    const ctx = await buildContext(c.env, url.origin);
    const userId = await consumeAdminTicket(ctx.db, ticket);
    if (userId === null) return c.redirect("/admin?expired=1", 302);

    const session = await signSession(userId, 24 * 3600 * 1000, ctx.config.sessionKey);
    const secure = url.protocol === "https:" ? "; Secure" : "";
    const response = c.redirect("/admin", 302);
    response.headers.append(
      "Set-Cookie",
      `${ADMIN_COOKIE}=${session}; Path=/; HttpOnly${secure}; SameSite=Lax; Max-Age=86400`,
    );
    return response;
  }

  url.pathname = "/";
  url.search = "";
  return c.env.ASSETS.fetch(new Request(url.toString(), c.req.raw));
});

app.route("/", createApi());

// 其余请求交给 Static Assets（Mini App 的 index.html / app.js / styles.css）
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    try {
      await runScheduled(env);
    } catch (err) {
      console.error("[cron] 执行失败:", err instanceof Error ? err.message : err);
    }
  },
} satisfies ExportedHandler<Env>;
