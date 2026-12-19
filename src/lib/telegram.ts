/** Telegram Bot API 的最小类型定义与客户端封装。只覆盖本项目实际用到的方法。 */

export interface TgUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
}

export interface TgChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel" | string;
  title?: string;
  username?: string;
  first_name?: string;
  last_name?: string;
  photo?: { small_file_id: string; big_file_id: string };
  linked_chat_id?: number;
}

export interface TgPhotoSize {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  file_size?: number;
}

export interface TgSticker {
  file_id: string;
  file_unique_id: string;
  type?: string;
  width: number;
  height: number;
  is_animated: boolean;
  is_video: boolean;
  emoji?: string;
  set_name?: string;
  thumbnail?: TgPhotoSize;
  file_size?: number;
}

export interface TgAnimation {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  duration: number;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TgVideo {
  file_id: string;
  file_unique_id: string;
  width: number;
  height: number;
  duration: number;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TgVideoNote {
  file_id: string;
  file_unique_id: string;
  length: number;
  duration: number;
  file_size?: number;
}

export interface TgVoice {
  file_id: string;
  file_unique_id: string;
  duration: number;
  mime_type?: string;
  file_size?: number;
}

export interface TgAudio {
  file_id: string;
  file_unique_id: string;
  duration: number;
  performer?: string;
  title?: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TgDocument {
  file_id: string;
  file_unique_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
}

export interface TgLocation {
  latitude: number;
  longitude: number;
}

export interface TgContact {
  phone_number: string;
  first_name: string;
  last_name?: string;
  user_id?: number;
}

export interface TgPoll {
  id: string;
  question: string;
  options?: Array<{ text: string; voter_count?: number }>;
  total_voter_count?: number;
  is_closed?: boolean;
}

export interface TgFile {
  file_id: string;
  file_unique_id: string;
  file_size?: number;
  file_path?: string;
}

export interface TgMessage {
  message_id: number;
  date: number;
  chat: TgChat;
  from?: TgUser;
  /** 以频道/群组身份发出的消息（匿名频道发言） */
  sender_chat?: TgChat;
  text?: string;
  caption?: string;
  reply_to_message?: TgMessage;
  media_group_id?: string;
  forward_from?: TgUser;
  forward_sender_name?: string;
  forward_origin?: unknown;
  new_chat_members?: TgUser[];
  left_chat_member?: TgUser;
  photo?: TgPhotoSize[];
  sticker?: TgSticker;
  animation?: TgAnimation;
  video?: TgVideo;
  video_note?: TgVideoNote;
  voice?: TgVoice;
  audio?: TgAudio;
  document?: TgDocument;
  location?: TgLocation;
  contact?: TgContact;
  poll?: TgPoll;
  dice?: { emoji: string; value: number };
  web_app_data?: { data: string; button_text: string };
}

export interface TgCallbackQuery {
  id: string;
  from: TgUser;
  message?: TgMessage;
  data?: string;
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  edited_message?: TgMessage;
  callback_query?: TgCallbackQuery;
}

export interface InlineKeyboardButton {
  text: string;
  url?: string;
  web_app?: { url: string };
  callback_data?: string;
}

export interface InlineKeyboardMarkup {
  inline_keyboard: InlineKeyboardButton[][];
}

export interface TgEntity {
  type: "text_mention" | "bold" | "italic" | "code";
  offset: number;
  length: number;
  user?: { id: number; first_name?: string; is_bot?: boolean };
}

export interface SendMessageParams {
  chat_id: number | string;
  text: string;
  entities?: TgEntity[];
  parse_mode?: "HTML" | "MarkdownV2";
  disable_web_page_preview?: boolean;
  reply_markup?: InlineKeyboardMarkup;
  reply_to_message_id?: number;
  allow_sending_without_reply?: boolean;
  message_thread_id?: number;
}

export interface TgMessageId {
  message_id: number;
}

export class TelegramError extends Error {
  constructor(
    readonly method: string,
    readonly code: number,
    message: string,
    readonly parameters?: Record<string, unknown>,
  ) {
    super(`Telegram ${method} 失败 (${code}): ${message}`);
    this.name = "TelegramError";
  }
}

export class TelegramApi {
  constructor(
    private readonly token: string,
    private readonly base = "https://api.telegram.org",
  ) {}

  async call<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const res = await fetch(`${this.base}/bot${this.token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
    });
    const body = (await res.json().catch(() => null)) as
      | { ok: boolean; result?: unknown; error_code?: number; description?: string; parameters?: Record<string, unknown> }
      | null;
    if (!res.ok || !body || body.ok !== true) {
      throw new TelegramError(
        method,
        body?.error_code ?? res.status,
        body?.description ?? `HTTP ${res.status}`,
        body?.parameters,
      );
    }
    return body.result as T;
  }

  /** 非关键调用：失败只记日志，不让整条业务流程崩掉。 */
  async safe<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T | null> {
    try {
      return await this.call<T>(method, params);
    } catch (err) {
      console.warn(`[telegram] ${method} 失败:`, err instanceof Error ? err.message : err);
      return null;
    }
  }

  getChat(chatId: number | string) {
    return this.call<TgChat>("getChat", { chat_id: chatId });
  }

  /** 下载文件（/file/bot<token>/<path>），返回原始响应。 */
  async downloadFile(filePath: string): Promise<Response> {
    return fetch(`${this.base}/file/bot${this.token}/${filePath}`);
  }

  getFile(fileId: string) {
    return this.call<TgFile>("getFile", { file_id: fileId });
  }

  sendMessage(params: SendMessageParams) {
    return this.call<TgMessage>("sendMessage", params as unknown as Record<string, unknown>);
  }

  trySendMessage(params: SendMessageParams) {
    return this.safe<TgMessage>("sendMessage", params as unknown as Record<string, unknown>);
  }

  forwardMessage(params: { chat_id: number | string; from_chat_id: number | string; message_id: number }) {
    return this.call<TgMessage>("forwardMessage", params);
  }

  copyMessage(params: { chat_id: number | string; from_chat_id: number | string; message_id: number }) {
    return this.call<TgMessageId>("copyMessage", params);
  }

  deleteMessage(chatId: number, messageId: number) {
    return this.safe<boolean>("deleteMessage", { chat_id: chatId, message_id: messageId });
  }

  editMessageText(params: {
    chat_id: number;
    message_id: number;
    text: string;
    parse_mode?: "HTML";
    reply_markup?: { inline_keyboard: unknown[] };
  }) {
    return this.safe<TgMessage | boolean>("editMessageText", {
      chat_id: params.chat_id,
      message_id: params.message_id,
      text: params.text,
      ...(params.parse_mode ? { parse_mode: params.parse_mode } : {}),
      ...(params.reply_markup ? { reply_markup: params.reply_markup } : {}),
    });
  }

  answerCallbackQuery(id: string, text: string, showAlert = false) {
    return this.safe<boolean>("answerCallbackQuery", { callback_query_id: id, text, show_alert: showAlert });
  }

  setWebhook(url: string, secretToken: string) {
    return this.call<boolean>("setWebhook", {
      url,
      secret_token: secretToken,
      allowed_updates: ["message", "edited_message", "callback_query"],
      drop_pending_updates: false,
    });
  }

  deleteWebhook() {
    return this.call<boolean>("deleteWebhook", { drop_pending_updates: false });
  }

  getWebhookInfo() {
    return this.call<Record<string, unknown>>("getWebhookInfo");
  }

  getMe() {
    return this.call<{ id: number; username?: string; first_name: string }>("getMe");
  }

  setMyCommands(commands: Array<{ command: string; description: string }>, scope?: Record<string, unknown>) {
    return this.safe<boolean>("setMyCommands", {
      commands,
      ...(scope ? { scope } : {}),
    });
  }

  deleteMyCommands(scope?: Record<string, unknown>) {
    return this.safe<boolean>("deleteMyCommands", scope ? { scope } : {});
  }

  setChatMenuButton(menuButton: Record<string, unknown>) {
    return this.safe<boolean>("setChatMenuButton", { menu_button: menuButton });
  }

  getUserProfilePhotos(userId: number, limit = 1) {
    return this.call<{ total_count: number; photos: TgPhotoSize[][] }>("getUserProfilePhotos", {
      user_id: userId,
      limit,
    });
  }
}
