# 兔友共享农牧场后端

**已于 2026 年 12 月 10 日部署共享后端，并验证首次 GitHub 归档。**
`assets/farm/config.json` 已连接实际 HTTPS Worker 地址：
`https://march-rabbit-shared-farm.march-rabbit-shared-farm-server.workers.dev`。
公开状态保存在唯一 Durable Object，归档写入 `farm-save/world.json`；主页继续由 GitHub Pages 发布。
前端不含凭证；两个后端 Secret 已配置。GitHub 专用凭证到期日为 **2027 年 3 月 10 日**，
到期前须更新 `GITHUB_TOKEN`，不要将凭证值写入代码或聊天。
本机示例不会导入公共世界；仅在明确将 `apiBase` 设为 `null` 的独立配置中可主动试种。

## 架构与真实时间

- GitHub Pages 继续托管静态首页与 `/farm/` 页面。
- Cloudflare Worker 校验来源、接口、请求体，再将所有访问者路由到同一个 `SharedFarm` Durable Object。
- Durable Object 保存唯一公共世界。接受的操作先落持久存储，再返回确认。
- 服务器生成种植／照顾／采摘时间；客户端只提交操作，不接受金币、时间或整份世界上传。
- 作物是否成熟以 `当前服务器时间 - 种植时间` 判断，不靠每秒任务推进；无人在线也照常成长。
- GET `/world` 返回公共世界、服务器时间和归档状态；POST `/action` 执行八种照顾白名单操作和三种布局操作；另有三种装修操作，2026 年 12 月 11 日已部署。
- 页面可见且窗口聚焦时每 30 秒拉取一次；自己的操作立即返回新版本，其他人最迟下次刷新看见。
- 新版将庄园固定为北京，使用 `Asia/Shanghai`（UTC+8），由后端统一读取北京的现实天气模型数据；不收集访客定位。2026 年 12 月 10 日已部署新版 Worker，北京天气和共享布局能力已上线。

## GitHub 存档的含义

**Durable Object 是实时主存档，GitHub 是公开、可恢复的版本归档。** 不把每次点击直接提交成 Git commit。
第一次变更后约 60 秒归档一次；期间操作合并为一份快照。归档网络请求不会阻塞种植和收获；只串行取快照、合并归档状态，期间新增操作继续保存，不会被旧快照覆盖。

- 默认写入本站仓库的 **`farm-save` 分支 / `world.json`**，不是 `master`，不用于发布主页。
- 新世界也会安排初始归档；尚未写入时明确显示「待归档」。
- GitHub 不可用／权限到期时，共享状态仍保存在 Durable Object，页面显示归档失败；按指数退避重试，最长一小时。
- 使用 GitHub Contents API 的文件 SHA 防止覆盖外部编辑；有冲突就报错，不强制覆盖。
- 写入成功但响应丢失时，下次核对相同快照，不重复生成提交。DO alarm 可重复执行，归档设计为幂等。
- 新实例优先恢复本地持久状态，只有本地没有世界才尝试恢复 GitHub；坏存档、缺失分支、无法读取均拒绝自动重置。
- 公共归档包含昵称、农场日志和有限操作收据。**不要把姓名、联系方式或秘密填进昵称。**
- GitHub 归档是最终一致的；整个平台持久存储如果丢失，尚未归档的最近进度不在 GitHub 中。不要删除 Durable Object 命名空间或随意改变迁移／固定世界名称。

## 部署准备

后端开发工具使用 Node.js 22 或更高版本；静态主页和根目录测试仍不需要安装后端依赖。
需要你自己的 Cloudflare 账户与这个 GitHub 仓库的管理／写入权限。部署可能产生平台费用，请先查看账户方案与使用限额。
**不要把 GitHub token 发到聊天、写进前端、提交进仓库或放在 URL 中。**

1. 在 GitHub 为当前仓库创建 `farm-save` 分支（可从现有 `master` 创建），先不要创建 `world.json`。已有存档分支则沿用，不能删掉重建。
   保持 GitHub Pages 从原发布分支构建；若另有 Actions 自动部署，确保它不监听 `farm-save`。
2. 创建只授权这个仓库的 fine-grained GitHub token，仓库权限 **Contents: Read and write**。设置合适的到期时间。
3. 检查 `server/farm/wrangler.toml` 中的 OWNER、REPO、BRANCH、PATH 与允许的页面域名。
   自定义域名也要加入 `ALLOWED_ORIGINS`，多个完整 Origin 用逗号分隔；不要配置 `*`。
4. 在项目的后端目录安装开发工具并登录 Cloudflare：

   ```sh
   cd server/farm
   npm ci
   npx wrangler login
   npx wrangler secret put GITHUB_TOKEN
   npx wrangler secret put RATE_LIMIT_SALT
   ```

   两个 `secret put` 都在本机提示框输入，不把值放进命令参数。
   `RATE_LIMIT_SALT` 使用至少 32 字符的随机私密值，例如本机用 `openssl rand -hex 32` 生成。
   密钥存放在 Worker 后端；部署前不需要让前端知道它们。
5. 部署：

   ```sh
   npx wrangler deploy
   ```

6. 先确认 `/world` 返回 200、首次 GitHub 归档成功，再把部署实际返回的 HTTPS Worker 根地址填入 `assets/farm/config.json`：

   ```json
   {"version":1,"apiBase":"https://实际的Worker地址"}
   ```

   此处只是格式示例，不能把占位地址上线。然后发布静态主页版本。
7. 用两个不同浏览器进入 `/farm/`：应都显示「兔友共享农牧场」，一边种植后另一边刷新能看到同一格。
   等待归档，确认页面显示「已归档」且 `farm-save/world.json` 确实存在、revision 对应。
   未完成这个验证前，不能认为线上多人和 GitHub 存档已经生效。

## 防滥用与边界

- 精确来源白名单、只读 GET／操作 POST、2 KB 请求上限、严格字段校验；无公开管理接口，无任意存档覆盖。
- 可信 Cloudflare 请求 IP 配合私密盐散列，仅用于 DO 私有的短时限流；原始 IP、散列和密钥不进入世界／GitHub／页面。
- 每访客每分钟最多 24 次操作、120 次读取；全场每分钟最多 240 次操作、900 次读取。计数持久化，重启不能直接清空，窗口及访客数量有上限。
- Nickname **不是身份认证**，来源校验也不是防机器人的身份验证；公共匿名网站仍可能遭自动化访问或昵称冒用。
  人多时应再启用 Cloudflare 的流量限制／WAF，必要时接入 Turnstile，不能宣传为绝对防刷。
- 没有偷菜、拔苗、砍树、出售动物或死亡／离线惩罚。水与照顾免费；收获和礼物自动换为公共胡萝卜币。
- 重试使用同一操作 ID，最近 256 份收据去重；日志最多 40 条。不是无限期 exactly-once，不能无限久后重发历史 ID。
- DO 主存储不依赖浏览器本地时间。页面倒计时只是显示，最终能否收获仍由服务器判定。

## 本地检查

静态试玩使用项目根目录的 `npm run dev`，无需安装 Wrangler。所有纯规则／客户端／UI／后端 mock 测试仍在根目录执行 `npm test`。

后端打包检查（不会部署）：

```sh
cd server/farm
npm ci
npx wrangler deploy --dry-run --outdir /private/tmp/march-rabbit-farm-bundle
```

`wrangler dev` 的本地持久存储与生产存储分开。不要随意接入生产存档 token 做本地写入：它仍可能改动真实 GitHub 分支。
如需本地 API 联调，应另用测试仓库／测试分支，配置本机 Origin，并在已忽略的 `.dev.vars` 放测试密钥。
当前单元测试使用假存储与假 GitHub，不连接或改动任何线上世界。

## 官方参考

- GitHub Pages：<https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages>
- GitHub Contents API：<https://docs.github.com/en/rest/repos/contents>
- GitHub API 限额：<https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api>
- Durable Object alarms：<https://developers.cloudflare.com/durable-objects/api/alarms/>
- Wrangler 迁移：<https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/>
- Worker secrets：<https://developers.cloudflare.com/workers/configuration/secrets/>

## 童话庄园与布局升级

新版支持可选的 layout 存档字段和 move / pasture / rehome 命令；先部署新版 Worker，再推送前端。
旧世界按默认布局显示，不会重置资源；第一次规划时才写入布局。expectedRevision 防止多人规划覆盖。

真实天气使用北京的 Open-Meteo 天气模型估算。`wrangler.toml` 已配置 `MANOR_LATITUDE="39.9042"`、`MANOR_LONGITUDE="116.4074"`、`MANOR_LOCATION="北京"`、`MANOR_TIME_ZONE="Asia/Shanghai"`。
这些是公共庄园地点配置，不是用户定位或密钥。新版 Worker 已于 2026 年 12 月 10 日部署；有效缓存最多保留两小时，失败不会返回随机天气。
天气只影响画面，不自动补水。详情见 ../../assets/farm/PORTABILITY.md。


## 室外装修协议 v1

新增可选 decorations 字段，固定 24 位、免费摆放。decorate / redecorate / undecorate 和现有布局操作一起校验碰撞、边界与资源可达性。
命令必须带 expectedRevision，旧请求先匹配幂等收据，再检查版本；保存失败不改内存中的已确认世界。
公开 capabilities 新增 decorations:1；没有能力时前端禁用共享装修。
现有世界 schema、存储名称、归档分支和密钥保持不变。带装修的本地重启恢复、GitHub 快照恢复、并发冲突和失败原子性均使用 mock 测试。
**2026 年 12 月 11 日已部署兼容装修的 Worker，版本 597c0ce5-07c2-4611-b6d0-304d70ebabaa。**
线上 GET /world 只读验证装修能力开启、原世界仍为 schema:1 且归档已同步；未提交任何生产测试布置。前端随本次提交发布。
后续发布仍须先部署兼容 Worker，再发布前端。不能用旧的、不了解 decorations 的后端回滚，避免丢字段；详情见 ../../assets/farm/PORTABILITY.md。


## 室内布置协议 v1

可选 `cottageLayout:{version:1,positions}`；六个固定家具槽位只含 x/y，16 单位对齐。
`furnish` 白名单仅 id/type/slot/by/x/y/expectedRevision；免费移动已有家具，无旋转、增删、买卖、整体上传或重置。
浏览器与后端共用 cottage-layout 纯规则，校验边界、墙面、固体重叠、门口保留和家具互动可达。
沿用现有 revision、串行操作、先收据后版本、原子持久保存和归档；普通照顾不会丢字段。公开能力新增 cottageLayout:1。
全量 1021 项测试通过；持久重启、并发 409、失败不替换已确认状态、GitHub 归档和恢复使用 mock。
**2026 年 12 月 11 日已部署，版本 b3ae770f-1958-4f93-9dcf-81617c07d6aa。** GET /world 已只读确认 cottageLayout:1，公共世界仍为 schema:1、revision:30、内容未变且归档 synced。
发布顺序为部署兼容 Worker 再推前端，不改 Secret、DO／固定世界名、迁移或 farm-save 分支，不覆盖公共世界或上传试玩存档。
不可回滚到丢失 cottageLayout 的旧后端；保留完整存档，并使用兼容新字段的版本。
