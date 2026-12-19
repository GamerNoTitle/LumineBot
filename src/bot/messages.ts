import type { InlineKeyboardMarkup } from "../lib/telegram";
import { escapeHtml } from "../lib/html";
import { DEFAULT_LANG, t, type Lang } from "../i18n";

export function verifyKeyboard(url: string, lang: Lang = DEFAULT_LANG): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: t(lang, "dm.openMiniApp"), web_app: { url } }]],
  };
}

export function adminPanelKeyboard(url: string, lang: Lang = DEFAULT_LANG): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: t(lang, "dm.openInbox"), web_app: { url } }]],
  };
}

export function loginLinkKeyboard(url: string, lang: Lang = DEFAULT_LANG): InlineKeyboardMarkup {
  return {
    inline_keyboard: [[{ text: t(lang, "dm.adminLoginOpen"), url }]],
  };
}

export function verifyPromptText(lang: Lang = DEFAULT_LANG): string {
  return t(lang, "dm.verifyPrompt");
}

export function adminPanelText(lang: Lang = DEFAULT_LANG): string {
  return t(lang, "dm.adminPanel");
}

export function loginIssuedText(lang: Lang = DEFAULT_LANG): string {
  return t(lang, "dm.adminLoginIssued");
}

export function adminHelpText(lang: Lang = DEFAULT_LANG): string {
  return t(lang, "dm.adminHelp");
}

export function userHelpText(lang: Lang = DEFAULT_LANG): string {
  return t(lang, "dm.userHelp");
}

export function verifiedHelpText(lang: Lang = DEFAULT_LANG): string {
  return t(lang, "dm.verifiedHelp");
}

export function blacklistItemText(
  lang: Lang,
  row: { user_id: number; username: string | null; reason: string | null; created_at: number },
  time: string,
): string {
  const name = row.username ? `@${escapeHtml(row.username)}` : row.reason ? escapeHtml(row.reason) : "";
  return t(lang, "dm.blacklist.item", { id: String(row.user_id), name, time: escapeHtml(time) });
}
