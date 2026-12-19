import {
  consumeDailyQuota,
  createVerification,
  dedupeUpdate,
  findInboundByAdminMessage,
  findOpenVerification,
  findOutboundByUserMessage,
  getDmVerifiedUser,
  getVerification,
  insertDmMessage,
  isDmBlacklisted,
  markConversationRead,
  parseDetail,
  setMessageForwarded,
  touchContact,
  updateVerificationDetail,
} from "../db";
import { appendAudit } from "../db/audit";
import { normalizeLang, t } from "../i18n";
import { randomToken } from "../lib/crypto";
import { displayName } from "../lib/html";
import type { TgMessage, TgUpdate } from "../lib/telegram";
import { isSuperAdmin } from "./auth";
import { handleCommand } from "./commands";
import { extractMessageContent } from "./content";
import type { BotContext } from "./context";
import { miniAppUrl } from "./context";
import { verifyKeyboard, verifyPromptText } from "./messages";

export async function handleUpdate(ctx: BotContext, update: TgUpdate): Promise<void> {
  if (!(await dedupeUpdate(ctx.db, update.update_id))) return;

  if (update.message) {
    await handleMessage(ctx, update.message, update.update_id);
  }
}

async function handleMessage(ctx: BotContext, message: TgMessage, updateId: number): Promise<void> {
  if (message.chat.type !== "private") return;
  const from = message.from;
  if (!from || from.is_bot) return;

  if (isSuperAdmin(ctx.config, from.id)) {
    await handleAdminMessage(ctx, message);
    return;
  }
  await handleUserMessage(ctx, message, updateId);
}

async function handleAdminMessage(ctx: BotContext, message: TgMessage): Promise<void> {
  const from = message.from!;

  if (message.text?.startsWith("/")) {
    const handled = await handleCommand(ctx, message, true);
    if (handled) return;
  }

  const reply = message.reply_to_message;
  if (!reply) return;

  const inbound = await findInboundByAdminMessage(ctx.db, message.chat.id, reply.message_id);
  let targetUserId: number | null = inbound?.user_id ?? null;
  let replyToId: number | null = inbound?.id ?? null;

  if (!targetUserId && reply.forward_from && !reply.forward_from.is_bot) {
    targetUserId = reply.forward_from.id;
  }

  if (!targetUserId) {
    await ctx.tg.trySendMessage({
      chat_id: message.chat.id,
      text: t(normalizeLang(from.language_code), "dm.replyNotFound"),
      parse_mode: "HTML",
    });
    return;
  }

  let copied: { message_id: number };
  try {
    copied = await ctx.tg.copyMessage({
      chat_id: targetUserId,
      from_chat_id: message.chat.id,
      message_id: message.message_id,
    });
  } catch (err) {
    console.warn("[webhook] 管理员回复发送失败:", err instanceof Error ? err.message : err);
    await ctx.tg.trySendMessage({
      chat_id: message.chat.id,
      text: `发送给用户失败：${err instanceof Error ? err.message : String(err)}`,
    });
    return;
  }

  const content = extractMessageContent(message);
  const at = message.date ? message.date * 1000 : Date.now();
  const messageId = await insertDmMessage(ctx.db, {
    userId: targetUserId,
    direction: "out",
    source: "telegram",
    tgChatId: targetUserId,
    tgMessageId: copied.message_id,
    adminChatId: message.chat.id,
    adminMessageId: message.message_id,
    replyToId,
    contentType: content.contentType,
    text: content.text,
    mediaFileId: content.mediaFileId,
    mediaUniqueId: content.mediaUniqueId,
    meta: content.meta,
    preVerification: false,
    createdAt: at,
  });

  await touchContact(ctx.db, {
    userId: targetUserId,
    preview: content.preview,
    direction: "out",
    at,
  });
  await markConversationRead(ctx.db, targetUserId, replyToId ?? undefined);

  await appendAudit(ctx.db, {
    actorId: from.id,
    actorType: "super_admin",
    action: "dm.reply_sent",
    targetUserId,
    detail: { source: "telegram", messageId, contentType: content.contentType },
  });
}

async function handleUserMessage(ctx: BotContext, message: TgMessage, updateId: number): Promise<void> {
  const from = message.from!;
  const userId = from.id;
  const chatId = message.chat.id;
  const content = extractMessageContent(message);
  const at = message.date ? message.date * 1000 : Date.now();

  let replyToId: number | null = null;
  if (message.reply_to_message?.message_id) {
    const replied = await findOutboundByUserMessage(ctx.db, userId, message.reply_to_message.message_id);
    replyToId = replied?.id ?? null;
  }

  const blocked = await isDmBlacklisted(ctx.db, userId, from.username);
  const verified = await isUserVerified(ctx, userId);

  const messageId = await insertDmMessage(ctx.db, {
    userId,
    direction: "in",
    source: "telegram",
    tgChatId: chatId,
    tgMessageId: message.message_id,
    adminChatId: null,
    adminMessageId: null,
    replyToId,
    contentType: content.contentType,
    text: content.text,
    mediaFileId: content.mediaFileId,
    mediaUniqueId: content.mediaUniqueId,
    meta: content.meta,
    preVerification: !verified,
    createdAt: at,
  });

  await touchContact(ctx.db, {
    userId,
    username: from.username ?? null,
    firstName: from.first_name ?? null,
    lastName: from.last_name ?? null,
    displayName: displayName(from),
    preview: content.preview,
    direction: "in",
    at,
  });

  if (blocked) return;

  if (verified) {
    if (message.text?.startsWith("/")) {
      const handled = await handleCommand(ctx, message, false);
      if (handled) return;
      return; // 不再支持其它命令，避免把 /help 之类发给管理员
    }

    const adminId = ctx.config.primaryAdminId;
    if (!adminId) return;
    try {
      const forwarded = await ctx.tg.forwardMessage({
        chat_id: adminId,
        from_chat_id: chatId,
        message_id: message.message_id,
      });
      await setMessageForwarded(ctx.db, messageId, adminId, forwarded.message_id);
    } catch (err) {
      console.warn(`[webhook] 转发用户 ${userId} 的消息失败:`, err instanceof Error ? err.message : err);
    }
    return;
  }

  await promptVerification(ctx, message, updateId);
}

async function isUserVerified(ctx: BotContext, userId: number): Promise<boolean> {
  if (ctx.config.adminIds.includes(userId) || ctx.config.whitelistIds.includes(userId)) return true;
  const row = await getDmVerifiedUser(ctx.db, userId);
  return Boolean(row);
}

async function promptVerification(ctx: BotContext, message: TgMessage, updateId: number): Promise<void> {
  const from = message.from!;
  const userId = from.id;
  const now = Date.now();

  let verification = await findOpenVerification(ctx.db, userId);
  let shouldPrompt = false;

  if (!verification) {
    const quota = await consumeDailyQuota(ctx.db, `dm-verify:${userId}`, ctx.config.dailyAttempts);
    if (!quota.allowed) {
      await ctx.tg.trySendMessage({
        chat_id: userId,
        text: t(normalizeLang(from.language_code), "dm.rateLimited"),
        parse_mode: "HTML",
      });
      return;
    }

    const id = crypto.randomUUID();
    await createVerification(ctx.db, {
      id,
      chatId: userId,
      chatTitle: null,
      userId,
      username: from.username ?? null,
      displayName: displayName(from),
      source: "dm",
      status: "pending",
      updateId,
      nonce: randomToken(16),
      createdAt: now,
      expiresAt: now + ctx.config.ttlSeconds * 1000,
      detail: { lang: from.language_code ?? null, prompt_sent_at: now },
    });
    verification = await getVerification(ctx.db, id);
    await appendAudit(ctx.db, {
      actorId: 0,
      actorType: "system",
      action: "verification.created",
      targetUserId: userId,
      verificationId: id,
      detail: { source: "dm", username: from.username ?? null },
    });
    shouldPrompt = true;
  } else {
    const detail = parseDetail(verification.detail);
    const lastPrompt = typeof detail.prompt_sent_at === "number" ? detail.prompt_sent_at : 0;
    if (now - lastPrompt >= 60_000) {
      await updateVerificationDetail(ctx.db, verification.id, { prompt_sent_at: now });
      shouldPrompt = true;
    }
  }

  if (!shouldPrompt) return;

  const lang = normalizeLang(from.language_code);
  await ctx.tg.trySendMessage({
    chat_id: userId,
    text: verifyPromptText(lang),
    parse_mode: "HTML",
    reply_markup: verifyKeyboard(miniAppUrl(ctx), lang),
  });
}
