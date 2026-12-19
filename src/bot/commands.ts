import { approveAdminNonce } from "../db";
import { appendAudit } from "../db/audit";
import { normalizeLang, t } from "../i18n";
import { randomToken } from "../lib/crypto";
import type { InlineKeyboardMarkup, TgMessage } from "../lib/telegram";
import { isSuperAdmin } from "./auth";
import type { BotContext } from "./context";
import { miniAppUrl } from "./context";
import {
  adminPanelKeyboard,
  adminPanelText,
  loginIssuedText,
  loginLinkKeyboard,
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

/** 只保留 /start 和 /id；返回 true 表示这条命令已处理。 */
export async function handleCommand(ctx: BotContext, message: TgMessage, isAdmin: boolean): Promise<boolean> {
  const from = message.from;
  if (!from || from.is_bot || !message.text) return false;
  const parsed = parseArgs(message.text);
  if (!parsed) return false;

  const lang = normalizeLang(from.language_code);
  const chatId = message.chat.id;
  const { command, args } = parsed;

  if (command === "id") {
    await reply(ctx, chatId, t(lang, "dm.idInfo", { id: String(from.id) }));
    return true;
  }

  if (command === "start") {
    if (isAdmin) {
      await handleAdminStart(ctx, message, args, lang);
      return true;
    }
    // 普通用户的 /start 也走 /start 的既有验证流程；已通过验证就提示可以直接发消息
    await reply(ctx, chatId, verifiedHelpText(lang));
    return true;
  }

  return false;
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
