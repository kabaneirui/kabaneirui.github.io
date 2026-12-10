# 小小音乐角：音源配置

## 全站外部歌单（不托管音频）

编辑同目录的 `embeds.json`。这是所有访客都能看到的外部清单，与访客自己的本地收藏分开。
当前默认使用站长提供的 SoundCloud「传说之下」歌单，原 Spotify 歌单保留为备选。分享追踪参数已移除：

```json
{
  "version": 1,
  "defaultTrackId": "public:undertale-soundcloud",
  "autoplay": true,
  "tracks": [
    {
      "id": "public:undertale-soundcloud",
      "title": "传说之下 · SoundCloud 歌单",
      "url": "https://soundcloud.com/angrysausage/sets/undertale-toby-fox"
    },
    {
      "id": "public:undertale-spotify",
      "title": "传说之下 · 司空部的歌单",
      "url": "https://open.spotify.com/playlist/5NcNd8TO8fzQ3mReYiOjVn"
    }
  ]
}
```

`defaultTrackId` 必须指向清单内的条目，省略时没有站长默认。
`autoplay` 为布尔值，省略时为 `false`；目前自动播放尝试支持 Spotify / SoundCloud 默认条目。
它不保证浏览器允许开声，也不改变 Spotify 自己的试听、登录、地区或嵌入限制。

默认访客（未自定义本地音量／选曲／循环且没有本地音频）会自动载入迷你播放器并尝试播放；
已保存的来源和自动播放开关优先。明确关闭后刷新不自动连接平台，已有本地音乐也不强制切换。
「打开站长歌单」可主动选中；如果曾关闭自动播放，此按钮保留关闭状态。
自动选中与尝试本身不写存档，也不发宠物／游戏奖励。

Spotify 通过官方 iFrame API ready 后尝试一次 `play()`；若未确认播放，首次有效页面点击／Enter／空格可补充尝试一次。
「播放歌单」按钮也可手动重试，仍使用同一个控制器，不重建 iframe；仅真实播放事件才报告播放中。
未确认、失败或接口超时都有手动回退；不会把调用成功当成实际播放。
收起设置会保留同一个 iframe，并缩为迷你播放器；切换标签页时本站不主动暂停。
停止、切换来源、游戏声音互斥或离开页面才销毁控制器／移除 iframe、取消播放与监听，迟到回调不会重新开声。
浏览器或平台可能自行限制自动／后台播放，本站不能保证无需交互开声。
恢复 JSON 存档不会立即自动连接或播放。

### SoundCloud 自动播放

个人收藏中的 SoundCloud 曲目／歌单也可选中并开启自动播放，下一次访问自动载入该条目。
外部链接里的 `auto_play` 参数不会当作个人开关；仅明确开启或全站默认开启时传入 `auto_play=true`。
官方 Widget API READY 后尝试一次 `play()`，未确认时首次有效页面点击／Enter／空格可补充尝试一次。
只根据 PLAY 事件或真实 `isPaused` 查询确认播放；接口不可用时保留原 iframe 与平台内的手动控件，
不会重新载入一个可能已播放的 iframe。关闭开关、停止、切换来源、游戏声音互斥或离开页面时取消监听与迟到回调。
收起设置、切换标签页不主动中断；浏览器与平台仍可能限制无交互开声或后台播放。

音乐条会区分真实的加载、尝试、缓冲、播放、暂停和需要点击播放状态；仅载入不再显示为播放。
本地音频与 SoundCloud / Spotify 的已确认播放可以触发桌宠的短暂听歌动作，暂停／失败即停止。
动作最多每 24 秒一次，气泡最多每 90 秒一句，不检测节拍，不修改任何存档、奖励或游戏统计。
安静模式、减少动画、桌宠睡眠／收起、拖拽、菜单、输入、游戏及窗口失焦时不播放动作。
仅普通 iframe 或接口失败、无法确认实际播放时不触发；不为联动额外加载第三方 SDK。

当前 `defaultTrackId` 为 `public:undertale-soundcloud`，`autoplay: true`。
原 `public:undertale-spotify` 条目和编号保留，已有访客保存的 Spotify 来源不会被强制替换。
希望主动切换到新默认歌单时，可点「打开站长歌单」；已关闭的自动播放开关仍优先。
不会将访客私人收藏自动公开为全站歌单，也不会覆盖游戏、宠物或本地音频存档。

官方 Widget API 说明：https://developers.soundcloud.com/docs/api/html5-widget.html


下面是**字段说明示例**，不是可以直接复制运行的有效音源；将 `url` 替换为真实的完整公开 HTTPS 分享链接：

```json
{
  "version": 1,
  "tracks": [
    {
      "id": "public:radio",
      "title": "我的晚间电台",
      "url": "这里替换为平台允许嵌入的真实 HTTPS 分享链接"
    }
  ]
}
```

- `version` 必须为 `1`，`tracks` 最多 20 个条目。
- `id` 必须唯一，使用 1～100 个英文字母、数字、冒号、短横线或下划线。
  建议全站条目使用 `public:` 前缀；不能用 `constructor`、`__proto__` 或 `prototype`。
- `title` 为 1～100 个字符，不要首尾空格或控制字符。
- `url` 必须是支持的平台完整 HTTPS 分享链接，不是 iframe HTML、下载地址、私密链接或跳转短链接。
  同一规范化链接不能重复；`provider` 和 iframe 地址由程序解析，不需要配置。
- 页面读取本站清单。默认／个人启用自动播放时，正常打开主页会连接所选的 Spotify / SoundCloud；
  其他条目、个人添加／选曲、导入恢复不自动连接。可点「载入平台播放器」，再用平台内播放按钮。
- 播放权、嵌入许可、地区限制及平台提示仍由原平台决定。选择有权公开分享、允许嵌入的来源；
  不要绕过限制、下载、代理或转存原音频。播放器可能显示平台广告、Cookie 或登录提示。
- Spotify 自动播放尝试按需加载官方 iFrame API，不需要 OAuth 或 Web Playback SDK；
  SoundCloud 自动播放模式按需加载官方 Widget API，其余平台不请求 SDK 或 oEmbed API。不会伪造播放状态、进度或频谱。
  停止、切换来源、音游／音效互斥或离开页面时卸载 iframe，重新载入可能从头开始；收起设置与切换标签页不会主动卸载。
- 在本地预览确认清单与播放器后，再按平常流程提交并推送。修改本地文件不会自动上线。

### 支持的分享链接

| 平台 | 支持内容 | 说明 |
| --- | --- | --- |
| YouTube | 视频、播放列表 | 支持 watch、youtu.be、shorts、live 及标准播放列表链接；使用 youtube-nocookie 嵌入，关闭自动播放。 |
| SoundCloud | 公开曲目、sets 歌单 | 使用 soundcloud.com 的完整链接；on.soundcloud.com 短链接先在原平台展开，不保存 secret_token 私密链接。 |
| Spotify | track、album、playlist、episode、show | 使用 open.spotify.com 完整链接；实际内容长度及可播放范围由平台决定。 |
| Apple Podcasts | 节目、单集 | 使用 podcasts.apple.com 分享链接；单集保留 `i` 编号。 |

分享追踪参数会移除；目前不会保留视频时间戳或自动播放参数。
所有平台都是白名单解析，不接受任意外站 iframe。YouTube 与保留的 Spotify 歌单均已实测显示。
新的 SoundCloud 默认歌单也在本地预览中确认真实嵌入：显示「Undertale - Toby Fox」及曲目列表。
测试浏览器仍需要一次点击；点击「播放歌单」后收到真实 PLAY 状态，展开／收起设置仍保持播放中。
此结果不代表所有浏览器都能无需交互开声；其他来源仍应逐一确认可播放性。

官方参考：
- https://developer.spotify.com/personal/documentation/embeds/tutorials/using-the-iframe-api
- https://developer.spotify.com/personal/documentation/embeds/references/iframe-api（Notes 提醒自动播放不适用于所有浏览器／用户）

## 访客「我的收藏」

访客也可以在页面添加自己的链接与标题，最多 20 个。仅存在当前浏览器的本站存档里，
不修改 `embeds.json`、不上传到 GitHub、不会出现在其他访客页面；可以随 JSON 备份导出与恢复。
不能从页面移除全站条目，只能移除自己的收藏。

存档可选字段为：

```text
settings.music.external = {
  mode: "local" 或 "embed",
  selectedId: 已选条目编号或 null,
  tracks: [{ id, title, url, provider }],
  autoplay: 可选布尔值（Spotify / SoundCloud 使用，未填写不自动播放）
}
```

直到主动修改来源、收藏或自动播放开关才保存该字段；旧存档保持原有 volume、loop、trackId 三个音乐字段。
导入会重新验证链接，不恢复 iframe、音频文件或播放进度，也不会发宠物／游戏奖励。

## 本站或本地音频

`playlist.json` 仍是本地音乐来源的预置曲目清单，当前四首 UNDERTALE 条目只有名称与作者，`src: null`。
本地导入的音频只保存在浏览器 IndexedDB，JSON 备份不包含音频。

只有确认自己有权公开在网站提供音频时，才将文件放进本目录并在 `playlist.json` 配置实际 `src`。
不要把平台分享链接填写到 `src`；平台链接应放在 `embeds.json`。
网页不需要安装音乐依赖或增加构建步骤。
