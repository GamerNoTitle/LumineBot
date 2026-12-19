# 荧 Bot · 私信

一个跑在 Cloudflare Workers + D1 上的 Telegram 私聊验证与消息归档机器人，前端和验证框架复用自 [PaffBot](https://github.com/GamerNoTitle/Paffbot)。

简单说，它的作用是：**陌生人想私聊你之前，先打开 MiniApp 过一遍人机验证；通过之后就能直接发消息，所有消息还会留档在 MiniApp 里，你可以随时翻看、直接回复，也可以在 Telegram 里回复转发消息。**

## 功能

- 私聊验证：未验证用户发消息不会直接转给你，只会收到一个 MiniApp 验证入口
- 默认只开启人机验证（Cap.js），通过后直接获得私聊权限，不需要管理员再点通过
- 验证前的消息也会归档，并标记「验证前消息」，不会被直接丢掉
- 管理员在 Telegram 回复转发的消息，会自动复制回复给原用户（支持所有消息类型）
- MiniApp 收件箱：会话列表、未读统计、搜索筛选、图片/贴纸/视频/语音/文件预览、直接回复、拉黑/解除拉黑
- 浏览器访问后台需要先通过 Telegram 验证管理员身份，不需要额外密码
- 保留 PaffBot 的审计和设置页，GitHub SSH / OAuth 验证作为可选能力保留，默认关闭
- 支持私聊黑名单、白名单、每日验证次数限制、验证超时自动清理

## 快速开始

在部署之前，你需要有：

- Cloudflare 账号
- 找 [@BotFather](https://t.me/BotFather) 拿到的 Bot Token
- 你的 Telegram 数字 ID
- 一个域名（现在线上用的是 `dm.bili33.top`，没有的话 `.workers.dev` 也能跑，但国内访问可能不太稳）

首先安装依赖并登录 Wrangler：

```bash
npm install
npx wrangler login
```

然后在 Cloudflare D1 建一个数据库：

```bash
npx wrangler d1 create dm
```

把输出的 `database_id` 填进 `wrangler.jsonc` 的 `d1_databases`：

```jsonc
"d1_databases": [
  {
    "binding": "database",
    "database_name": "dm",
    "database_id": "<YOUR_DATABASE_ID_HERE>",
    "migrations_dir": "migrations"
  }
]
```

建表可以直接跑迁移：

```bash
npx wrangler d1 migrations apply database --remote
```

也可以不手动跑，Worker 第一次收到请求时会自动建表（`src/db/schema.ts`，和 `migrations/0001_init.sql` 保持一致）。

接下来配置环境变量。新名字和旧名字代码都认，按你方便来：

```bash
npx wrangler secret put BOT_TOKEN        # BotFather 给的 token
npx wrangler secret put WEBHOOK_SECRET   # 至少 16 位，既是 webhook 路径段，也是 secret_token
npx wrangler secret put ADMIN_IDS        # 你的 Telegram 数字 ID，多个用逗号分隔；第一个接收私聊转发
npx wrangler secret put SETTINGS_KEY     # （可选）配置加密用，不填会拿 BOT_TOKEN 兜底
```

旧变量名也兼容：`ENV_BOT_TOKEN`、`ENV_ADMIN_UID`、`ENV_BOT_SECRET`。

随机串可以用：

```bash
openssl rand -hex 32
```

部署有两种方式：

- 推送到 `master` 分支，Cloudflare Workers Builds 会自动部署
- 或者本地直接 `npm run deploy`

部署完之后，把 Telegram webhook 切到带 secret 的 `/tg/<secret>`，顺手设置 MiniApp 菜单按钮：

```bash
curl https://<YOUR_DOMAIN>/setWebhook
```

或者用仓库里的脚本：

```bash
npm run webhook -- --url https://<YOUR_DOMAIN>
```

健康检查：

```bash
curl https://<YOUR_DOMAIN>/health
# {"ok":true,"service":"telegram-dm-assistant","database":true,...}
```

## 默认配置

不需要手动填任何设置就能跑起来，默认是：

- 验证码：`CAPTCHA_ENABLED=true`，`CAPTCHA_PROVIDER=cap`，`CAPTCHA_CAPJS_URL=https://cap.bili33.top`
- 验证码有效期：10 分钟（`VERIFY_TTL_SECONDS=600`）
- 每天最多验证次数：10 次（`VERIFY_DAILY_LIMIT=10`）
- 验证通过后可以私聊 30 天（`DM_VERIFY_TTL_DAYS=30`）
- GitHub SSH / OAuth 验证：默认都关闭（`GITHUB_SSH_ENABLED=false`、`GITHUB_OAUTH_ENABLED=false`）

这些都可以在 MiniApp 的「设置」页里改，保存后写入 D1 的 `settings` 表。

如果想切 Cloudflare Turnstile，把 `CAPTCHA_PROVIDER` 改成 `turnstile`，再填 `TURNSTILE_SITE_KEY` 和 `TURNSTILE_SECRET` 就行。

## 怎么用

普通用户：

1. 私聊 Bot 发任意消息
2. Bot 回复一条带「打开 MiniApp 验证」按钮的消息
3. 点按钮进入 MiniApp 完成验证码
4. 验证通过后回到聊天框，就能直接发消息了
5. 验证有效期过期后会重新要求验证

管理员：

- 私聊 Bot 发 `/start` 或 `/inbox`，打开 MiniApp 收件箱
- 在 Telegram 里直接回复 Bot 转发的消息，就会把回复复制给原用户
- 在 MiniApp 收件箱里可以查看所有会话、媒体和验证前消息，直接文字回复或拉黑用户
- 在浏览器打开 `https://<YOUR_DOMAIN>/admin`，点「通过 Telegram 验证身份」，Bot 会发一条一次性后台登录链接，点开就能进后台

常用管理员命令：

- `/start` / `/inbox`：打开收件箱
- `/id`：查看自己的 Telegram ID
- `/blacklist`：查看私聊黑名单
- `/addblacklist <uid|@user>`：拉黑用户
- `/delblacklist <uid>`：移出黑名单
- `/unban <uid>`：移出黑名单

## 数据表

- `verifications`：验证记录
- `dm_verified_users`：已验证用户及有效期
- `dm_contacts`：会话联系人、未读数、最后一条消息
- `dm_messages`：私聊消息归档（含 `pre_verification` 标记）
- `dm_blacklist`：私聊黑名单
- `audit_log`、`settings`、`admin_tickets`、`rate_limits` 等

## 安全提醒

这个 Bot 按单管理员使用场景设计，不要把它当成多租户服务共享给别人用。

- `WEBHOOK_SECRET` 同时出现在 webhook 路径和 `X-Telegram-Bot-Api-Secret-Token` 头里，不要泄露
- 建议配置 `SETTINGS_KEY`，以后轮换 `BOT_TOKEN` 时不会导致数据库里的密钥类配置解不开
- 私聊消息归档在 D1 里，包含用户发来的媒体文件引用；如果介意，请自行做好数据库权限和备份管理
