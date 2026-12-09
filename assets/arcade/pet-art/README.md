# 团团 · 原创网页桌宠素材

## 生成与加工

使用 Codex 已安装的 `image-gen` 技能，经 `genimg` CLI 生成原始 PNG。
输出原稿 `tuantuan-sheet.png` 为 **1536 × 1024 RGB**，布局为三列、两行。
没有使用 QQ 宠物的企鹅、商标或网上抓取的角色素材。

服务返回的透明预览棋盘格实际烘焙在 RGB 中，并非真实 alpha。
`scripts/prepare-pet-art.py` 仅移除与外缘连通的中性灰背景，保留暖色绒毛、眼睛与气泡，
随后裁切、对齐并缩放为六张 **384 × 384、含真实 alpha 的 WebP**。
网页只加载 WebP，两个 PNG 留作可编辑的源素材，不参与运行时预加载。

加工需要 Python 3 与 Pillow，在仓库根目录执行：

```sh
python3 scripts/prepare-pet-art.py
```

## 设计提示词（生成要求整理版）

> Create an original adorable anime / chibi baby lop-eared rabbit mascot for a
> cozy browser companion. Warm ivory fluffy fur, huge lavender eyes, pink blush
> and pink inner ears, a mint-green bow with a tiny carrot hair clip. Soft clean
> anime illustration with delicate outlines and consistent character identity.
> A three-column, two-row sprite sheet: top row idle sitting, happily waving,
> eating a carrot; bottom row curled up asleep, bathing with pastel bubbles,
> surprised while being gently lifted with dangling paws. Isolated full-body
> poses, generous spacing, transparent background, no room or scenery, no text,
> no logo, no watermark. Original character only: no QQ penguin or Tencent marks.

## 文件对应

- `idle.webp`：待机／档案头像。
- `happy.webp`：摸摸／睡醒。
- `feed.webp`：吃胡萝卜。
- `sleep.webp`：睡觉（持续到叫醒）。
- `wash.webp`：洗澡。
- `drag.webp`：被拎起拖动。
- `tuantuan-sheet.png`：生图原稿，1536 × 1024。
- `tuantuan-transparent.png`：去背景总图，1536 × 1024。
- `tuantuan-preview.jpg`：奶油背景的六姿态设计预览，1152 × 768，仅供审阅。

原始照顾动作通过姿态切换与少量 CSS 动画表达；日常版本新增四帧行走，不是 Live2D 或骨骼动画。
用户开启减少动态效果时关闭 CSS 动画。

## 日常动作补充

同样使用 `image-gen` 技能与 `genimg` CLI，保持奶油色垂耳、紫眼睛、薄荷蝴蝶结和胡萝卜发饰。
完整实际使用的提示词保存于 `daily-prompt.txt`，要求四列两行：上排四个向右行走的连续步态，
下排眨眼、歪头、伸懒腰、犯困。请求的品红纯色背景只用于抠图，不在网页中显示。
CLI 实际返回的 `daily-sheet.png` 是 **1024 × 1024 RGB**，不是提示词中请求的横向尺寸；
按实际四列两行裁切，不依赖请求尺寸。

执行 `python3 scripts/prepare-daily-art.py`，仅对高饱和品红进行色键提取、轻微去边缘溢色，
然后对齐底线、归一化到 **384 × 384 RGBA WebP**，每张约 20～24 KB。
`daily-transparent.png` 保留抠图总稿，`daily-preview.jpg`（1536 × 768）供设计审阅。
原稿、预览和提示词均不参与网页运行时预加载。

- `walk-1.webp`～`walk-4.webp`：四帧行走，网页向左走时镜像，仅在散步期间循环。
- `blink.webp`：眨眼。
- `look.webp`：好奇地歪头看看。
- `stretch.webp`：伸懒腰。
- `doze.webp`：短暂犯困，不改变存档里的 `sleeping` 或宠物状态。

日常素材是按文字设定续作，不是基于原稿的逐像素编辑；形象特征保持一致，但存在细微画风差别。
