import type { TgMessage } from "../lib/telegram";
import { truncate } from "../lib/html";

export interface MessageContent {
  contentType: string;
  text: string | null;
  mediaFileId: string | null;
  mediaUniqueId: string | null;
  meta: Record<string, unknown>;
  preview: string;
}

function labelPreview(label: string, detail?: string | null): string {
  return detail ? `${label} ${detail}` : label;
}

/** 从 Telegram 消息里提取可归档的内容（文本 / caption / 媒体 file_id / 元信息）。 */
export function extractMessageContent(message: TgMessage): MessageContent {
  const caption = message.caption ?? null;
  const base = { mediaFileId: null as string | null, mediaUniqueId: null as string | null };

  if (message.text !== undefined) {
    const text = message.text;
    return {
      contentType: "text",
      text,
      ...base,
      meta: {},
      preview: truncate(text.replace(/\s+/g, " ").trim(), 80) || "[文本]",
    };
  }

  if (message.sticker) {
    const s = message.sticker;
    const meta = {
      emoji: s.emoji ?? null,
      is_animated: Boolean(s.is_animated),
      is_video: Boolean(s.is_video),
      set_name: s.set_name ?? null,
      width: s.width,
      height: s.height,
      file_size: s.file_size ?? null,
    };
    return {
      contentType: "sticker",
      text: s.emoji ?? null,
      mediaFileId: s.file_id,
      mediaUniqueId: s.file_unique_id,
      meta,
      preview: labelPreview("[贴纸]", s.emoji ?? null),
    };
  }

  if (message.photo?.length) {
    const photo = message.photo[message.photo.length - 1]!;
    return {
      contentType: "photo",
      text: caption,
      mediaFileId: photo.file_id,
      mediaUniqueId: photo.file_unique_id,
      meta: {
        width: photo.width,
        height: photo.height,
        file_size: photo.file_size ?? null,
        mime_type: "image/jpeg",
      },
      preview: caption ? truncate(caption.replace(/\s+/g, " ").trim(), 80) : "[图片]",
    };
  }

  if (message.animation) {
    const a = message.animation;
    return {
      contentType: "animation",
      text: caption,
      mediaFileId: a.file_id,
      mediaUniqueId: a.file_unique_id,
      meta: {
        width: a.width,
        height: a.height,
        duration: a.duration,
        file_name: a.file_name ?? null,
        mime_type: a.mime_type ?? "video/mp4",
        file_size: a.file_size ?? null,
      },
      preview: caption ? truncate(caption.replace(/\s+/g, " ").trim(), 80) : "[动图]",
    };
  }

  if (message.video) {
    const v = message.video;
    return {
      contentType: "video",
      text: caption,
      mediaFileId: v.file_id,
      mediaUniqueId: v.file_unique_id,
      meta: {
        width: v.width,
        height: v.height,
        duration: v.duration,
        file_name: v.file_name ?? null,
        mime_type: v.mime_type ?? "video/mp4",
        file_size: v.file_size ?? null,
      },
      preview: caption ? truncate(caption.replace(/\s+/g, " ").trim(), 80) : "[视频]",
    };
  }

  if (message.video_note) {
    const v = message.video_note;
    return {
      contentType: "video_note",
      text: null,
      mediaFileId: v.file_id,
      mediaUniqueId: v.file_unique_id,
      meta: {
        length: v.length,
        duration: v.duration,
        mime_type: "video/mp4",
        file_size: v.file_size ?? null,
      },
      preview: "[视频消息]",
    };
  }

  if (message.voice) {
    const v = message.voice;
    return {
      contentType: "voice",
      text: caption,
      mediaFileId: v.file_id,
      mediaUniqueId: v.file_unique_id,
      meta: {
        duration: v.duration,
        mime_type: v.mime_type ?? "audio/ogg",
        file_size: v.file_size ?? null,
      },
      preview: "[语音]",
    };
  }

  if (message.audio) {
    const a = message.audio;
    const title = [a.performer, a.title].filter(Boolean).join(" - ");
    return {
      contentType: "audio",
      text: caption,
      mediaFileId: a.file_id,
      mediaUniqueId: a.file_unique_id,
      meta: {
        duration: a.duration,
        performer: a.performer ?? null,
        title: a.title ?? null,
        file_name: a.file_name ?? null,
        mime_type: a.mime_type ?? "audio/mpeg",
        file_size: a.file_size ?? null,
      },
      preview: title ? labelPreview("[音频]", title) : "[音频]",
    };
  }

  if (message.document) {
    const d = message.document;
    return {
      contentType: "document",
      text: caption,
      mediaFileId: d.file_id,
      mediaUniqueId: d.file_unique_id,
      meta: {
        file_name: d.file_name ?? null,
        mime_type: d.mime_type ?? "application/octet-stream",
        file_size: d.file_size ?? null,
      },
      preview: labelPreview("[文件]", d.file_name ?? null),
    };
  }

  if (message.location) {
    const loc = message.location;
    return {
      contentType: "location",
      text: `${loc.latitude}, ${loc.longitude}`,
      ...base,
      meta: { latitude: loc.latitude, longitude: loc.longitude },
      preview: "[位置]",
    };
  }

  if (message.contact) {
    const c = message.contact;
    const name = [c.first_name, c.last_name].filter(Boolean).join(" ");
    return {
      contentType: "contact",
      text: `${name} ${c.phone_number}`.trim(),
      ...base,
      meta: { phone_number: c.phone_number, first_name: c.first_name, last_name: c.last_name ?? null, user_id: c.user_id ?? null },
      preview: labelPreview("[联系人]", name || c.phone_number),
    };
  }

  if (message.poll) {
    const p = message.poll;
    return {
      contentType: "poll",
      text: p.question,
      ...base,
      meta: { options: p.options?.map((o) => o.text) ?? [] },
      preview: labelPreview("[投票]", p.question),
    };
  }

  if (message.dice) {
    return {
      contentType: "dice",
      text: `${message.dice.emoji} ${message.dice.value}`,
      ...base,
      meta: { emoji: message.dice.emoji, value: message.dice.value },
      preview: `${message.dice.emoji} ${message.dice.value}`,
    };
  }

  if (message.web_app_data) {
    return {
      contentType: "web_app_data",
      text: message.web_app_data.data,
      ...base,
      meta: { button_text: message.web_app_data.button_text },
      preview: "[MiniApp 数据]",
    };
  }

  return {
    contentType: "other",
    text: message.text ?? caption ?? null,
    ...base,
    meta: {},
    preview: "[消息]",
  };
}
