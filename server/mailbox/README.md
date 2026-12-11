# 兔兔信箱后端（独立共享服务）

这是公开留言板和私密树洞的独立 Worker / Durable Object，不读取或修改共享农场、游戏存档、相册及 GitHub 农场归档。生产 `assets/mailbox/config.json` 的 `apiBase` 指向独立 Worker 的公开 HTTPS 地址，不含任何密钥。Worker 名称 `march-rabbit-mailbox`，与农场的 Worker 和存储完全分离。

## 行为与隐私边界

- `guestbook` 投递先进入 `pending`；只有站长明确审核通过后，公开接口才返回昵称、邮票、正文和投递日期。公开墙最近最多 20 张。
- `treehole` 不收集昵称，状态固定为 `private`；没有公开读取接口，即使站长密钥正确，也不能执行公开操作。
- 管理页 `/mailbox-admin/` 与主页分离，默认只读取公开留言；私密内容须站长主动选择树洞。站长可单张删除，审核／删除都需要确认，没有一键重置。
- **不是端到端加密，也不承诺绝对匿名。** 正文由服务提供方存储、处理，获得独立站长密钥的人可以读取管理列表。不保证回复。不要提交姓名、联系方式、密码或其他敏感身份信息。
- Worker 根据边缘请求 IP 生成加盐 SHA-256 访客标记；应用不持久保存明文 IP。防刷记录在下一次请求进入新小时后替换；信件记录保存访客标记和正文摘要，删除信件会删除该记录。投递回执也保存访客标记／摘要，直到被最近 400 条回执的上限淘汰；删除正文不会立即删除回执，以防原编号重试重新创建信件。标记并非“发送后立即清除”。
- 正文保留到站长删除，没有自动到期删除。每栏最多 100 张，满了拒绝新投递，不默默丢弃旧信。
- 私密信不归档到公开 GitHub，不写浏览器 localStorage / sessionStorage / IndexedDB；草稿和重试编号只在本页内存。收起保留本页草稿，离开页面清掉私密输入，刷新要重新写。
- 站长密钥只在本页闭包内存中，通过 `Authorization` 请求头发送；不放进网址、Cookie、JSON body 或浏览器存档。页面切后台、离开或锁定时清除密钥和管理卡片，并忽略迟到响应。
- 关闭 Worker observability，应用不输出正文／凭证日志；这不是对平台基础设施日志、备份或浏览器扩展的绝对保证。

## 本机演示（不会操作生产环境）

在项目根目录执行：

```sh
npm run dev:mailbox -- --seed-demo
```

打开 `http://localhost:4184/?mailbox-demo=1#rabbit-mailbox`。

- 仅监听 `127.0.0.1:4184`，静态站和 API 同源。
- 数据保存在进程内存，重启清空；合成示例一封已审核公开信、一封私密信明确标为本机演示。
- 自动生成的临时演示站长密钥只写到 `/private/tmp/march-rabbit-mailbox-demo-4184.token`（0600），不打印、不入仓库；不是生产密钥。
- 管理页为 `http://localhost:4184/mailbox-admin/?mailbox-demo=1`，只在手动登录后读取管理列表。
- 生产页面即使带 `?mailbox-demo=1`，也不会启用本机覆写。
- 不访问生产农场；不请求 GitHub API。静态服务器拒绝提供 server、tests、scripts、隐藏文件及目录穿越路径。

## 后续部署与密钥维护（需要站长授权）

必须使用本目录的独立配置，不得复用农场 Worker、Durable Object、管理员凭证或归档接口。

1. 检查 `wrangler.toml`：名称 `march-rabbit-mailbox`，binding `MAILBOX`，SQLite class `RabbitMailbox`，实例 `rabbit-mailbox-v1`。`ALLOWED_ORIGINS` 当前仅允许 `https://kabaneirui.github.io`；如果更换域名，填写精确 origin，不用 `*`。
2. 做本机打包检查（不部署）：

   ```sh
   node server/farm/node_modules/wrangler/bin/wrangler.js deploy --dry-run --config server/mailbox/wrangler.toml --outdir dist/mailbox-worker
   ```

   复用已有 CLI 安装只是本机运行工具，不使用其农场配置。
3. 获得上线授权后，才以 `--config server/mailbox/wrangler.toml` 部署新的独立 Worker。
4. 安全生成并保存 **两份不同的 32-byte 随机值**，分别编码为 64 个小写十六进制字符，配置为 Worker secrets `MAILBOX_ADMIN_TOKEN` 与 `MAILBOX_RATE_SALT`。站长密钥不是 Cloudflare API Token；不要写进任何源码、公开 JSON、命令日志或 GitHub。通过可信密钥输入流程设置，不能复用农场凭证。
5. 检查 `/health` 的 `ready` 为 `true`，并用合成数据验证权限／审核／私密隔离。不用访客真实信做演示。
6. 把公开配置 `assets/mailbox/config.json` 的 `apiBase` 更新为新的 Worker HTTPS 根地址（只包含地址，不含任何凭证）。前端发布后才能真实投递。
7. 用独立管理页查看／审核，保管密钥；仅 CORS 允许不代表有管理权限，所有管理请求仍需要 bearer token。

缺少 secret 或 binding 时 `/health` 返回未就绪，投递拒绝；不会默认允许匿名管理。上线前需要同时确认平台配置和站长实际隐私告知。

## API 与数据完整性

| 方法 | 路径 | 权限与输出 |
| --- | --- | --- |
| GET | `/health` | 只返回版本、ready |
| GET | `/letters` | 仅已审核公开信，不读取私密／待审核正文或数量 |
| POST | `/submit` | 可信 Origin、严格公开／私密 DTO；返回通用回执，无正文回显 |
| GET | `/admin/letters?kind=guestbook` | 独立 bearer token，公开信（含待审核） |
| GET | `/admin/letters?kind=treehole` | 独立 bearer token，仅私密信，无昵称 |
| POST | `/admin/action` | 独立 bearer token、可信 Origin、选中信 ID + revision；approve / delete |

- Unicode 正文 1～240 个 codepoints，昵称最多 12；严格字段／ID／时间／控制字符校验，规范化 NFC 和换行，纯 textContent 展示，不解析投稿 HTML。
- 请求体实际流式上限 4 KB，客户端响应上限 256 KB，客户端超时 12 秒。请求 omit credentials、no-store、no-referrer。
- 投递每访客每分钟一次、每小时六次，两栏合计；全局写入每分钟 30 次。读取每访客每分钟 120 次、全局 600 次；每小时最多 512 个访客标记。重试原回执不消耗新的投递配额，但仍受读取上限保护。
- 串行队列 + storage transaction 保存正文／索引／回执，原子失败不安装新索引。管理 revision 防止旧页面覆盖新决定。
- 网络结果不明时，前端冻结原文字和原编号，重试同一投递；成功回执到达后才清正文。已知拒绝保留文字，允许修正。
- 相同 ID、访客标记和规范化正文返回原回执；另一个访客或不同正文不能覆盖原信。同 ID 管理重试返回原结果。最近 400 条之外不保证仍能找回回执；不要主动反复生成编号投递相同私密内容。
- 损坏索引／正文／回执／防刷数据拒绝处理，不重置或公开；删除不影响农场或其他信件。

## 验收记录

2026-12-11（Asia/Shanghai）：71 项信箱 schema、client、Worker、主页 UI 和管理 UI 测试通过；额外桌宠展开信箱避让回归通过；全项目 **1257 / 1257** 通过。独立 Worker dry-run 打包通过。Chrome 本机演示验证公开墙／树洞隔离、草稿切换、同意控件、无管理预读，以及桌面和 320／390 px 窄屏无横向溢出；HTTP 合成投递、原编号重试及未授权管理拒绝通过。

2026-12-11：独立 Worker 和两份专用 secrets 已配置，真实 API 验收通过：缺密钥时未就绪、管理鉴权拒绝、来源拒绝、公开留言待审核不可见／审核后可见、私密树洞无昵称／不公开／禁止审核公开，以及原编号重试。验收自然等待投递冷却，没有绕过防刷。两封测试信已按精确编号、类型和正文匹配后删除，不处理其他信件或农场数据。首页配置已接入该 Worker，通过 GitHub Pages 发布本提交后生效。浏览器未输入生产站长凭证。

站长生产密钥在本机私有目录 `/Users/admin/.config/march-rabbit-mailbox/` 保管：`admin.key` 是管理页所需的独立站长密钥，`secrets.json` 是两份 secret 的维护备份（目录 0700，文件 0600）。该目录不在网站或 Git 仓库中。不要把密钥贴进聊天、网页公开内容、URL 或 GitHub；请妥善私下备份。密钥不会自动显示在管理页，也不会发送给农场接口。

后续更新 Worker 继续使用本目录配置，保留现有 secrets 和迁移历史，不重新生成／覆盖已有密钥。发现泄漏时再单独授权轮换 `MAILBOX_ADMIN_TOKEN`；更换防刷盐会影响未淘汰回执的访客重试识别，不应无故轮换。

首次 Worker 部署版本：`2f9ea979-45d5-4e1c-8c22-28505a87a3f0`（其后配置 secrets 会生成新版本）；维护时以 `wrangler deployments list --config server/mailbox/wrangler.toml` 的实际部署为准。
