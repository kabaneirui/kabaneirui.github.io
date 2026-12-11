# 兔兔信箱后端（独立共享服务）

这是公开留言板和私密树洞的独立 Worker / Durable Object，不读取或修改共享农场、游戏存档、相册及 GitHub 农场归档。生产 `assets/mailbox/config.json` 的 `apiBase` 指向独立 Worker 的公开 HTTPS 地址，不含任何密钥。Worker 名称 `march-rabbit-mailbox`，与农场的 Worker 和存储完全分离。

## 行为与隐私边界

- 新前端公开留言走 `/post`，发送成功即公开，无需审核；保留站长鉴权删除。旧 `/submit` 仍创建 `pending`，防止缓存的旧前端违背原审核告知；既有 pending 不自动公开。公共墙只返回 `approved` 的正文和公开计数，每页 6 张；不带 page 的旧列表仍最多 20 张。
- `treehole` 不收集昵称，状态固定为 `private`；没有公开读取接口，即使站长密钥正确，也不能执行公开操作。
- 管理页 `/mailbox-admin/` 与主页分离，默认只读取公开留言；私密内容须站长主动选择树洞。站长可删除单条评论或整张留言（级联回信与评论），均需二次确认，没有一键重置。新能力启用后不再显示审核按钮；旧后端回退保留旧管理方式。回信扩展只用于已公开留言；树洞没有回复入口。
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
- 数据保存在进程内存，重启清空；合成示例为 13 封公开信（首封带回信、7 条评论）、一封私密信及一封旧版待审核信，所有正文均明确标为本机演示。
- 自动生成的临时演示站长密钥只写到 `/private/tmp/march-rabbit-mailbox-demo-4184.token`（0600），不打印、不入仓库；不是生产密钥。
- 管理页为 `http://localhost:4184/mailbox-admin/?mailbox-demo=1`，只在手动登录后读取管理列表。
- 本机演示模式的管理页／返回主页链接保留 `?mailbox-demo=1`，不会因跳转意外使用生产 API；普通本机页面与生产链接不被修改。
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
5. 检查 `/health` 与 `/community` 的 `ready` 为 `true`，并用合成数据验证直接发布／评论／分页／删除权限／私密隔离。不用访客真实信做演示。
6. 已有 API 和 secrets 保持原样，先升级 Worker，再推送前端。仅首次接入才把公开配置 `assets/mailbox/config.json` 的 `apiBase` 更新为新的 Worker HTTPS 根地址（只包含地址，不含任何凭证）。前端发布后才能真实投递。
7. 用独立管理页查看／删除，保管密钥；仅 CORS 允许不代表有管理权限，所有管理请求仍需要 bearer token。

缺少 secret 或 binding 时 `/health` 返回未就绪，投递拒绝；不会默认允许匿名管理。上线前需要同时确认平台配置和站长实际隐私告知。

## API 与数据完整性

| 方法 | 路径 | 权限与输出 |
| --- | --- | --- |
| GET | `/health` | 只返回版本、ready |
| GET | `/community` | 独立能力 DTO：`{version:1,ready,posting:"direct",comments:true,pagination:true}` |
| POST | `/post` | 严格 guestbook DTO，直接 approved；回执增加 `published:true`；树洞拒绝 |
| GET | `/letters?replies=1&page=1` | 公开留言每页 6 条，`page/pages/total/limit`；只统计公开信 |
| POST | `/comments` | `{version:1,id,letterId,nickname,avatar,text}`，仅已公开 guestbook 可以评论 |
| GET | `/comments?letterId=...&page=1` | 每页 5 条；不返回客户端标记／摘要／revision |
| GET | `/admin/comments?letterId=...&page=1` | 两层 bearer 鉴权；返回 parent revision 和 comment revision |
| GET | `/admin/letters?kind=guestbook&page=1` | 两层 bearer 鉴权；每页 10 条，treehole 同理；回信可显式 opt-in |
| GET | `/letters` | 旧 DTO：仅已审核公开信，不读取回信、私密／待审核正文或数量 |
| GET | `/letters?replies=1` | 已审核公开信，附 `reply: null` 或 `{text,updatedAt}` |
| POST | `/submit` | 可信 Origin、严格公开／私密 DTO；返回通用回执，无正文回显 |
| GET | `/admin/letters?kind=guestbook` | 独立 bearer token，旧 DTO，公开信（含待审核） |
| GET | `/admin/letters?kind=guestbook&replies=1` | 独立 bearer token，公开信及回信；待审核只附 `reply:null` |
| GET | `/admin/letters?kind=treehole` | 独立 bearer token，仅私密信，无昵称 |
| POST | `/admin/action` | 独立 bearer token、可信 Origin、选中信 ID + revision；approve（旧客户端兼容） / delete / reply / withdraw-reply / delete-comment（额外 commentId） |

- Unicode 正文 1～240 个 codepoints，昵称最多 12；严格字段／ID／时间／控制字符校验，规范化 NFC 和换行，纯 textContent 展示，不解析投稿 HTML。
- 请求体实际流式上限 4 KB，客户端响应上限 256 KB，客户端超时 12 秒。请求 omit credentials、no-store、no-referrer。
- 公开留言／私密信／评论共用投递每访客每分钟一次、每小时六次；全局写入每分钟 30 次。读取每访客每分钟 120 次、全局 600 次；每小时最多 512 个访客标记。重试原回执不消耗新的投递配额，但仍受读取上限保护。
- 串行队列 + storage transaction 保存正文／索引／回执，原子失败不安装新索引。管理 revision 防止旧页面覆盖新决定。
- 网络结果不明时，前端冻结原文字和原编号，重试同一投递；成功回执到达后才清正文。已知拒绝保留文字，允许修正。
- 相同 ID、访客标记和规范化正文返回原回执；另一个访客或不同正文不能覆盖原信。同 ID 管理重试返回原结果。最近 400 条之外不保证仍能找回回执；不要主动反复生成编号投递相同私密内容。
- 损坏索引／正文／回执／防刷数据拒绝处理，不重置或公开；删除不影响农场或其他信件。

## 直接发布与访客评论扩展（2026-12-11 已部署，前端随本版本发布）

- 不迁移、不重置 DO，名称、binding、class、实例和 meta version 仍为原值；不读生产密钥。
- 新前端检测 `/community`。明确 404 才视为旧后端：公开投递与评论禁用，可看旧墙、投递私密树洞；其他失败不静默降级或假报成功。Worker 必须先升级，再发布前端。
- 旧 `/submit` 的公开投递与新 `/post` 共享 post 回执编号，但 digest 区分 publication intent。相同 ID 不能从 pending 重试变为 approved。旧信不会批量公开。
- 每张公开信最多 50 条评论，`comments:<letterId>` → `{version:1,comments:[{id,nickname,avatar,text,createdAt,revision}]}`。时间和 revision 由服务端赋值。读取或评论前先校验 parent，pending/private/missing/deleted 一律 404，不读取私密正文或其 comments key。管理员同样不能评论树洞。
- `receipt:comment:<id>` 只保存访客标记、摘要和通用结果，不存正文，纳入原最近 400 条回执上限。同编号重试不会重建被删除的评论／留言。超回执保留期不保证幂等，沿用旧约定。
- 评论新增／删除更新 parent revision，阻止 stale parent delete；`delete-comment` 需要 `letterId/revision/commentId`，仅删除指定评论。整信 delete 原子级联 letter/reply/comments；损坏评论不覆盖重置，但可确认删除整个 parent。
- 公开列表每页 6、管理每页 10、评论每页 5；页码严格正整数，重复／额外查询字段拒绝，超末页夹到最后一页。计数仅统计对应允许读取的记录，不跨私密隔离。
- UI 按 parent 在内存保存评论草稿及未确认 snapshot，不持久化。断网冻结原编号和文字；确认成功后清草稿，刷新失败不谎称写失败。迟到读取不能覆盖已切换的 parent/page。站长删除二次确认；锁定、切后台、离开清密钥和管理评论。
- 部署后不要回退到不支持 comments 回执索引的 Worker，否则索引会 fail closed，旧 delete 也不会级联 comments。可回滚前端，保持兼容后端；需要后端回滚时另做有备份的维护，不清 DO。

本轮新增端到端／隐私／幂等／分页／跨域预检／事务失败测试；小兔新增自动 idle 与布局噪声回归。全量 **1416 / 1416** 测试通过，Chrome 验证 13 张留言 / 3 页、7 条评论 / 2 页、草稿恢复、树洞隔离，以及 320 / 390 px 无横向溢出。演示服务 4187，仅合成内存数据。

2026-12-11（Asia/Shanghai）获站长授权后，独立 `march-rabbit-mailbox` 部署成功，版本 `411b9848-2b8c-4d85-a6fb-759e0798a3a0`。保留原 secrets、DO binding／class／实例和迁移历史，农场服务未修改。线上只读检查 `/health`、`/community`、旧列表、新分页与评论列表通过；未授权管理返回 401，公开 POST 跨域预检返回 204，精确 CORS 与 no-store 正确。没有读取站长密钥，未创建、编辑或删除任何生产信件；前端随后提交推送，由 master 根目录 GitHub Pages 发布。

## 站长回信扩展（2026-12-11 已部署，前端随本提交发布）

### 管理行为

仅已审核的 `guestbook` 可以发布、修改或撤下回信；署名由前端固定为「三月兔」。回信 1～240 个 Unicode codepoints，规范化与控制字符规则沿用留言；不接受 author、updatedAt 或身份字段输入。

- 新命令 `reply` 为 `{version:1,id,action:"reply",letterId,revision,text}`；`withdraw-reply` 为 `{version:1,id,action:"withdraw-reply",letterId,revision}`。
- 旧 approve/delete 命令与回执格式不变。管理请求仍须独立 bearer token、可信 Origin 和选中信件 revision。pending/treehole 回信操作拒绝，且不读取其 reply key；私密管理查询携带 `replies` 也拒绝。
- 编辑不提交，发布／修改／撤下均需独立确认。草稿在本页内存，切后台、pagehide、锁定或卸载时清除；迟到响应不能重新恢复管理内容。
- 不明结果允许同编号重试；已知冲突要求取消、退出编辑并刷新。确认写入后的管理列表失败不会重建待提交命令或鼓励再次发布。
- 撤下仅删除当前回信，不删除原留言。删除留言同时清除选中 letter/reply，其他信件与树洞不受影响；回执保留规则不变，旧发布回执重试不会复活已撤下的回信或已删除的信。
- 不添加楼中楼、点赞、自动回复、通知、账号或额外身份记录。**这不是树洞回信功能，树洞的隐私边界完全不变。**

### 数据格式与兼容发布

每封回信独立存为 `reply:<letterId>` → `{text,updatedAt}`；时间来自 Worker 时钟。meta 仍为 version:1，仅更新现有全局／选中信件 revision，原 createdAt 与正文不改变。reply/meta/receipt 在同一 transaction 写入；失败不安装新内存索引。损坏回信拒绝新列表／编辑／撤下，不覆盖或重置；默认旧列表仍能读取原留言。

`replies=1` 是显式 opt-in，只支持公共列表与 guestbook 管理列表，值只能为单个 `1`。默认接口不读 reply key、不输出新增字段，因此缓存的旧前端仍能通过精确 DTO 校验。新客户端只有在 opt-in 请求得到 400 时回退旧路径，并在本页关闭回复入口；401/403/429/503 与损坏成功响应不降级、不假报成功。

2026-12-11 获站长授权，独立 `march-rabbit-mailbox` 已部署回信扩展，版本 `65426071-dbab-4e28-8c0f-36332a00a5fe`，前端随本提交发布。现有 API、secrets、DO binding／class／实例和迁移历史不变，公共农场未修改。生产只读验收 `/health` 就绪、默认旧 DTO 不增加回信字段、`/letters?replies=1` 返回严格新 DTO、精确 CORS 和未授权管理 401 均通过；没有读取站长密钥或创建／编辑／删除任何生产信件。后续维护仍按以下顺序：

1. 先获得授权，以现有 `server/mailbox/wrangler.toml` 更新独立 `march-rabbit-mailbox` Worker；保留 `MAILBOX` binding、`RabbitMailbox` class、`rabbit-mailbox-v1` 实例和迁移历史。
2. 保留现有两份 secrets，不重新生成、不覆盖、不打印。生产 API 地址不变，`assets/mailbox/config.json` 无需修改。
3. 兼容 Worker 发布后再推送前端；旧前端仍使用默认 DTO。不要把农场 Worker 纳入本次发布。
4. 已写入回信后不要盲目回滚到旧 Worker：旧后端不读 reply key，旧 delete 不会清除它，可能产生遗留回信。优先保持新后端并回滚前端，或先做有备份的专门兼容维护；不要重置 DO 或迁移历史。

新增 39 项专项测试；信箱共 110 / 110，全项目 1296 / 1296 通过，dry-run 打包通过。本机 HTTP 用临时合成凭证完成发布／修改／撤下和同编号重试，精确删除合成测试信后原演示信／树洞不变。Chrome 只验收公开示例、树洞隔离和未登录管理页；未通过 GUI 输入管理员凭证或执行管理写入。桌面与 320／390 px 窄屏无横向溢出，已恢复默认视口。测试服务使用 4185，未重启原 4184 或触碰原 4182 画作／相册／贴纸。

## 验收记录

2026-12-11（Asia/Shanghai）：71 项信箱 schema、client、Worker、主页 UI 和管理 UI 测试通过；额外桌宠展开信箱避让回归通过；全项目 **1257 / 1257** 通过。独立 Worker dry-run 打包通过。Chrome 本机演示验证公开墙／树洞隔离、草稿切换、同意控件、无管理预读，以及桌面和 320／390 px 窄屏无横向溢出；HTTP 合成投递、原编号重试及未授权管理拒绝通过。

2026-12-11：独立 Worker 和两份专用 secrets 已配置，真实 API 验收通过：缺密钥时未就绪、管理鉴权拒绝、来源拒绝、公开留言待审核不可见／审核后可见、私密树洞无昵称／不公开／禁止审核公开，以及原编号重试。验收自然等待投递冷却，没有绕过防刷。两封测试信已按精确编号、类型和正文匹配后删除，不处理其他信件或农场数据。首页配置已接入该 Worker，通过 GitHub Pages 发布本提交后生效。浏览器未输入生产站长凭证。

站长生产密钥在本机私有目录 `/Users/admin/.config/march-rabbit-mailbox/` 保管：`admin.key` 是管理页所需的独立站长密钥，`secrets.json` 是两份 secret 的维护备份（目录 0700，文件 0600）。该目录不在网站或 Git 仓库中。不要把密钥贴进聊天、网页公开内容、URL 或 GitHub；请妥善私下备份。密钥不会自动显示在管理页，也不会发送给农场接口。

后续更新 Worker 继续使用本目录配置，保留现有 secrets 和迁移历史，不重新生成／覆盖已有密钥。发现泄漏时再单独授权轮换 `MAILBOX_ADMIN_TOKEN`；更换防刷盐会影响未淘汰回执的访客重试识别，不应无故轮换。

首次 Worker 部署版本：`2f9ea979-45d5-4e1c-8c22-28505a87a3f0`（其后配置 secrets 会生成新版本）；维护时以 `wrangler deployments list --config server/mailbox/wrangler.toml` 的实际部署为准。


## 公共分享扩展（2026-12-11，后端已部署，前端随本提交发布）

实现位于 `server/sharing/room.js`，共享契约在 `assets/sharing/community-schema.js`。本 Worker 仅增加 `/sharing/*` 分派；原信箱、评论、回信路由与数据格式不变。

- 使用现有 `MAILBOX` binding / `RabbitMailbox` class，**新名字 `rabbit-sharing-v1` 对应独立实例**。旧信箱继续 `rabbit-mailbox-v1`，不迁移、不重置、不改变原 secrets、公开 API 或农场。
- GET `/sharing/health` → `{version:1,ready,posting:"direct"}`。
- GET `/sharing/posts?type=all&page=1` → `{version:1,type,items,total,page,pages,limit:6}`。类别 all/novel/anime/game，页码严格正整数；最多同时保存 200 条公开分享，满时拒绝新增，不默默丢弃旧正文。匿名公开列表不返回访客标记、摘要或任何私密信箱内容。
- POST `/sharing/post` → 直接公开。正文 `{version:1,id,type,title,creator,nickname,summary,reason,link}`；标题最多 100 字、作者 100、昵称 24、介绍 500、理由 600、合法 HTTPS 来源 700 字符；只有标题/介绍必填。createdAt/revision 服务端赋值；无封面上传/远程播放器/HTML/账号/评分。
- GET `/sharing/admin/posts` 同分页，但要求有效旧信箱 bearer token；可用于确认站长权限。POST `/sharing/admin/delete` 要求 token、可信 Origin 与 `{version:1,id,postId,revision}`，只删选中正文，旧 revision 冲突返回 409；前端永久删除二次确认。
- 独立防刷：每访客每分钟写入 1、每小时 6；全局 30/min；读取每访客 120/min、全局 600/min，每小时最多 512 个加盐访客标记。原信箱配额不消耗。严格 Origin/CORS、POST 必须可信来源、no-store/no-referrer/nosniff、流式 8 KB 严格 UTF-8、前端响应 64 KB/12 秒上限。不保存明文 IP，不承诺匿名。
- `sharing:meta` 保存 bounded entries/revision/最近 400 条 adminReceipts；正文独立 key `sharing:body:<id>`。串行队列和 storage transaction 原子写 body/index/receipt；失败不安装新内存状态，损坏存储拒绝、不重置。
- `sharing:receipt:post:<id>` 保留加盐访客标记、规范化正文 SHA-256 摘要和成功回执，不保留正文。**发布回执不自动淘汰**，使删除后同 ID 重试仍只返回原结果，不重建正文；需要清理历史回执时单独进行有备份且明确幂等边界的维护。管理回执最近 400 条外不保证原结果可重放，但旧 revision/missing entry 仍防止删除新记录。
- UI 表单草稿只在本页，不写浏览器存档；未知写入结果锁定原 UUID 与正文供重试。服务器确认发布成功后才清稿；后续读列表失败不称发布失败。分类/页码迟到读取丢弃。管理密钥不放 URL、storage 或公开源码；离开分区、切后台或 pagehide 清除，迟到登录不能恢复权限。

发布顺序：得到用户授权后，先使用本目录 `wrangler.toml` 更新 **march-rabbit-mailbox**，保留 binding/migration/secrets；只读确认旧接口和 `/sharing/health`、新列表与未授权 401；再提交推送主页。无需建立新的 Cloudflare 服务或准备新的 token。不要把农场 Worker 纳入部署。

全项目 **1786 / 1786** 测试通过，dry-run 打包通过。本机 4189 仅合成内存数据，Chrome 验证一条合成投稿在另一个页面可读、公共分页与分类、明信片连续不同、草稿切换保留；没有对生产服务执行写入或读取生产密钥。本机 adapter 改为按实例名字维护 Map，避免与信箱共用一个对象。


2026-12-11（Asia/Shanghai）获站长明确“推送并部署”授权，使用原 `server/mailbox/wrangler.toml` 部署成功，Worker 版本 `01bf402f-4d45-40f0-b478-de6dc993588a`。保持原 secrets、binding/class/迁移记录和信箱实例；共享农场服务未修改或部署。生产只读验收：原 `/health` 200、`/community` ready=true、公开信件分页 DTO 正确；新 `/sharing/health` ready=true/直接公开、`/sharing/posts?type=all&page=1` 返回有效空页，未授权 `/sharing/admin/posts` 401，`/sharing/post` OPTIONS 204，精确 CORS 和 no-store 正确。没有读取管理员密钥，没有创建/修改/删除生产分享或信件。前端随后提交推送到 GitHub Pages，实际 Pages 发布状态由 GitHub 记录确认。


## 公共推荐详情只读扩展（2026-12-11 已部署）

- 新增 `GET /sharing/item?id=<公开推荐 ID>`，严格校验 ID、查询参数与请求方法，只能读取仍在公共索引中的那一条推荐。不存在或已删除返回 404；不读取投递回执、信箱或树洞，不扫描整个分页书架。
- 与原公共列表共用 `readPublicBody` 的存储一致性验证，保留原 CORS、限流、鉴权、DTO 与存储键。不新增迁移、binding、服务或 secrets，不改变投稿和删除规则。
- 2026-12-11（Asia/Shanghai）获站长推送授权，使用原信箱配置与 `--keep-vars` 部署成功，Worker 版本 `4c2758ce-c328-45e9-a286-16115b8ae8cb`。保留现有变量、secrets、DO class / 实例和迁移；农场服务不修改、不部署。
- 生产只读验收：原健康状态、信箱能力和公开分页、公共分享健康状态和分页均正常，公开响应摘要与发布前相同。缺 ID 的详情 GET 返回 400，当前空书架中的不存在 ID 返回准确 404，未授权管理 GET 返回 401，详情 GET 预检返回 204，精确 CORS 与 no-store 正确。
- 没有读取管理密钥、创建 / 编辑 / 删除生产内容或填入虚构投稿。前端公告栏与详情随本次提交推送发布，Pages 实际构建以 GitHub 记录为准。全项目 **1944 / 1944** 测试与 Worker dry-run 打包通过。
