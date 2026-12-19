import {
  addDmBlacklist,
  approveAdminNonce,
  deleteDmVerifiedUser,
  listDmBlacklist,
  removeDmBlacklist,
} from "../db";
import { appendAudit } from "../db/audit";
import { normalizeLang, t } from "../i18n";
import { randomToken } from "../lib/crypto";
import { escapeHtml } from "../lib/html";
import type { InlineKeyboardMarkup, TgMessage } from "../lib/telegram";
import { formatDateTime } from "../lib/time";
import { isSuperAdmin } from "./auth";
import type { BotContext } from "./context";
import { miniAppUrl } from "./context";
import {
  adminHelpText,
  adminPanelKeyboard,
  adminPanelText,
  blacklistItemText,
  loginIssuedText,
  loginLinkKeyboard,
  userHelpText,
  verifiedHelpText,
} from "./messages";

const COMMAND_RE = /^\/([a-zA-Z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/;

async function reply(
  ctx: BotContext,
  chatId: number,
  text: string,
  keyboard?: InlineKeyboardMarkup,
): Promise<void> {
  await ctx.tg.trySendMessage({
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    ...(keyboard ? { reply_markup: keyboard } : {}),
  });
}

function parseArgs(text: string): { command: string; args: string[] } | null {
  const match = COMMAND_RE.exec(text.trim());
  if (!match) return null;
  const command = (match[1] ?? "").toLowerCase();
  const argsText = (match[2] ?? "").trim();
  return { command, args: argsText ? argsText.split(/\s+/) : [] };
}

export async function handleCommand(ctx: BotContext, message: TgMessage, isAdmin: boolean): Promise<void> {
  const from = message.from;
  if (!from || from.is_bot || !message.text) return;
  const parsed = parseArgs(message.text);
  if (!parsed) return;

  const lang = normalizeLang(from.language_code);
  const chatId = message.chat.id;
  const { command, args } = parsed;

  if (isAdmin) {
    switch (command) {
      case "start":
        await handleAdminStart(ctx, message, args, lang);
        return;
      case "inbox":
      case "app":
        await reply(ctx, chatId, adminPanelText(lang), adminPanelKeyboard(`${miniAppUrl(ctx)}/admin`, lang));
        return;
      case "help":
        await reply(ctx, chatId, adminHelpText(lang));
        return;
      case "id":
        await reply(ctx, chatId, t(lang, "dm.idInfo", { id: String(from.id) }));
        return;
      case "blacklist":
        await handleBlacklistList(ctx, chatId, lang);
        return;
      case "addblacklist":
        await handleBlacklistAdd(ctx, message, args, lang);
        return;
      case "delblacklist":
      case "unban":
        await handleBlacklistRemove(ctx, message, args, lang);
        return;
      default:
        await reply(ctx, chatId, t(lang, "dm.unknownCommand"));
        return;
    }
  }

  // 普通用户命令
  switch (command) {
    case "start":
    case "help":
    case "verify":
      await reply(ctx, chatId, verifiedHelpText(lang));
      return;
    case "id":
      await reply(ctx, chatId, t(lang, "dm.idInfo", { id: String(from.id) }));
      return;
    default:
      await reply(ctx, chatId, t(lang, "dm.unknownCommand"));
      return;
  }
}

async function handleAdminStart(
  ctx: BotContext,
  message: TgMessage,
  args: string[],
  lang: ReturnType<typeof normalizeLang>,
): Promise<void> {
  const from = message.from!;
  const chatId = message.chat.id;
  const payload = args[0] ?? "";

  // 浏览器后台登录：/start admin_<nonce>
  if (payload.startsWith("admin_")) {
    const nonce = payload.slice("admin_".length);
    if (!isSuperAdmin(ctx.config, from.id)) {
      await reply(ctx, chatId, t(lang, "dm.adminOnly"));
      return;
    }
    const ticket = randomToken(24);
    const approved = await approveAdminNonce(ctx.db, nonce, from.id, ticket);
    if (!approved) {
      await reply(ctx, chatId, t(lang, "dm.adminLoginExpired"));
      return;
    }
    await appendAudit(ctx.db, {
      actorId: from.id,
      actorType: "user",
      action: "admin.login_issued",
      targetUserId: from.id,
      detail: { via: "browser" },
    });
    await reply(
      ctx,
      chatId,
      loginIssuedText(lang),
      loginLinkKeyboard(`${miniAppUrl(ctx)}/admin?t=${ticket}`, lang),
    );
    return;
  }

  await reply(ctx, chatId, adminPanelText(lang), adminPanelKeyboard(`${miniAppUrl(ctx)}/admin`, lang));
}

async function resolveTargetId(
  ctx: BotContext,
  message: TgMessage,
  args: string[],
): Promise<{ id: number; username: string | null } | null> {
  const replied = message.reply_to_message?.from;
  if (replied && !replied.is_bot) return { id: replied.id, username: replied.username ?? null };

  const raw = (args[0] ?? "").trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const id = Number.parseInt(raw, 10);
    if (Number.isSafeInteger(id) && id > 0) return { id, username: null };
    return null;
  }
  if (raw.startsWith("@")) {
    const username = raw.slice(1).trim();
    if (!username) return null;
    try {
      const chat = await ctx.tg.getChat(`@${username}`);
      if (chat && typeof chat.id === "number" && chat.id !== 0) {
        return { id: chat.id, username: chat.username ?? username };
      }
    } catch {
      /* 解析不到 */
    }
  }
  return null;
}

async function handleBlacklistList(
  ctx: BotContext,
  chatId: number,
  lang: ReturnType<typeof normalizeLang>,
): Promise<void> {
  const rows = await listDmBlacklist(ctx.db);
  if (rows.length === 0) {
    await reply(ctx, chatId, t(lang, "dm.blacklist.empty"));
    return;
  }
  const list = rows
    .map((row) => blacklistItemText(lang, row, formatDateTime(row.created_at)))
    .join("\n");
  await reply(ctx, chatId, t(lang, "dm.blacklist.list", { count: rows.length, list }));
}

async function handleBlacklistAdd(
  ctx: BotContext,
  message: TgMessage,
  args: string[],
  lang: ReturnType<typeof normalizeLang>,
): Promise<void> {
  const target = await resolveTargetId(ctx, message, args);
  if (!target) {
    await reply(ctx, message.chat.id, t(lang, "dm.blacklist.usage"));
    return;
  }
  await addDmBlacklist(ctx.db, target.id, target.username, "manual", message.from!.id);
  await deleteDmVerifiedUser(ctx.db, target.id);
  await appendAudit(ctx.db, {
    actorId: message.from!.id,
    actorType: "super_admin",
    action: "dm.blocked",
    targetUserId: target.id,
    detail: { via: "command", username: target.username },
  });
  await reply(
    ctx,
    message.chat.id,
    t(lang, "dm.blacklist.added", { id: String(target.id) }),
  );
}

async function handleBlacklistRemove(
  ctx: BotContext,
  message: TgMessage,
  args: string[],
  lang: ReturnType<typeof normalizeLang>,
): Promise<void> {
  const raw = (args[0] ?? "").trim();
  if (!/^\d+$/.test(raw)) {
    await reply(ctx, message.chat.id, t(lang, "dm.blacklist.needId"));
    return;
  }
  const id = Number.parseInt(raw, 10);
  const removed = await removeDmBlacklist(ctx.db, id);
  if (!removed) {
    await reply(ctx, message.chat.id, t(lang, "dm.blacklist.notFound", { id: String(id) }));
    return;
  }
  await appendAudit(ctx.db, {
    actorId: message.from!.id,
    actorType: "super_admin",
    action: "dm.unblocked",
    targetUserId: id,
    detail: { via: "command" },
  });
  await reply(ctx, message.chat.id, t(lang, "dm.blacklist.removed", { id: String(id) }));
}

/** 供 webhook 里非管理员未验证时的提示复用（避免重复拼 HTML） */
export function escapeName(name: string): string {
  return escapeHtml(name);
}
