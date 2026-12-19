# Telegram DM Assistant

基于 Cloudflare Workers + D1 的 Telegram 私聊验证与归档机器人，前端和验证框架复用自 [PaffBot](https://github.com/GamerNoTitle/Paffbot)。

- 用户想私聊 Bot：先打开 MiniApp 完成人机验证（默认只开启 Cap.js 验证码）
- 验证通过后直接回到聊天框即可发消息，不再需要管理员放行
- 用户的所有私聊消息（包括未验证时的消息）都会归档到 D1
- 管理员在 Telegram 里回复转发的消息，会自动复制回复给用户
- 管理员也可以在 MiniApp「收件箱」里翻阅所有会话、查看媒体、直接回复、拉黑/解除拉黑
- 浏览器打开需要 Telegram 身份验证：`/admin` 点「通过 Telegram 验证身份」，Bot 确认超管身份后发送一次性后台登录链接
- 默认只开启人机验证；GitHub SSH / OAuth 作为可选能力保留在设置页

## 部署

线上 Worker：`telegram-forward-bot`，自定义域名 `https://dm.bili33.top`，D1 绑定名 `database`（数据库 `dm`）。

```bash
npm install
npx tsc --noEmit
npx tsc -p ui --noEmit
npm run build:ui
```

推送 `master` 分支会触发 Cloudflare Workers Builds 自动部署。首次请求会自动执行建表 SQL（`src/db/schema.ts`，与 `migrations/0001_init.sql` 保持一致），也可以手动执行：

```bash
npx wrangler d1 migrations apply database --remote
```

### 环境变量

线上 Worker 已有旧变量（代码自动兼容）：

- `ENV_BOT_TOKEN`：BotFather 的 token
- `ENV_ADMIN_UID`：超管 Telegram 数字 ID（可逗号分隔多个；第一个接收私聊转发）
- `ENV_BOT_SECRET`：webhook 路径段 + `secret_token`，至少 16 位

新名字也支持：`BOT_TOKEN`、`ADMIN_IDS`、`WEBHOOK_SECRET`。所有配置也可以在 MiniApp「设置」页里改（写入 D1 `settings` 表）。

部署后执行一次 webhook 切换（把 Telegram webhook 切到带 secret 的 `/tg/<secret>` 并设置 MiniApp 菜单按钮）：

```bash
curl https://dm.bili33.top/setWebhook
```

或使用脚本：

```bash
npm run webhook -- --url https://dm.bili33.top
```

### 默认配置

- 验证方式：`CAPTCHA_ENABLED=true`，`CAPTCHA_PROVIDER=cap`，`CAPTCHA_CAPJS_URL=https://cap.bili33.top`
- 验证有效期：通过后 30 天（`DM_VERIFY_TTL_DAYS`）
- 验证码超时：600 秒（`VERIFY_TTL_SECONDS`）
- 每日验证次数：10 次（`VERIFY_DAILY_LIMIT`）
- GitHub 验证：默认关闭（`GITHUB_VERIFY_ENABLED=false`）

## 常用命令

管理员在 Bot 私聊里：

- `/start` 或 `/inbox`：打开 MiniApp 收件箱
- `/id`：查看自己的 ID
- `/blacklist`：查看私聊黑名单
- `/addblacklist <uid|@user>`：拉黑
- `/delblacklist <uid>`：移出黑名单
- 回复 Bot 转发的消息：把回复复制给原用户（支持所有消息类型）

普通用户：

- `/start`、`/help`：查看帮助
- `/id`：查看自己的 ID
- 直接发送任意消息（验证通过后转发给管理员）

## 数据表

- `verifications`：验证记录
- `dm_verified_users`：已验证用户及有效期
- `dm_contacts`：会话联系人、未读数、最后一条消息
- `dm_messages`：私聊消息归档（文本、图片、贴纸、视频、语音、文件等）
- `dm_blacklist`：私聊黑名单
- `audit_log`、`settings`、`admin_tickets`、`rate_limits` 等
