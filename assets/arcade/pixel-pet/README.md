# 像素桌宠 2.0

原创奶油白小兔、紫色眼睛、紫色卫衣、胡萝卜发夹，沿用首屏角色设定。
使用已安装 `genimg` CLI（默认模型）生成 `sprite-sheet.png`，1024 × 1024。
实际提示词保存在 `prompt.txt`。4 × 4 格原稿前 14 格接入桌宠，最后两格为未使用备选。

用 `python3 scripts/prepare-pixel-pet.py` 去掉绿色背景；不模糊透明边缘，
使用统一缩放比例、NEAREST 重采样和统一 244px 地线，导出 256 × 256
**无损透明 WebP**。`manifest.json` 记录切格、边界和文件大小。
`pose-preview.png` 是检查用的深紫底拼图，不会在网页上请求。

姿态：idle / happy / feed / sleep / wash / drag / blink / look / stretch / doze /
walk-1 / walk-2 / walk-3 / walk-4。四个行走姿态面朝右，向左由已有样式镜像。
这是风格化四帧步态，不是原作动画素材。动作间保留自然的耳朵、身体姿态差异。

基础姿态使用本目录的 14 张透明 WebP（合计约 420 KB），不请求生图服务。
随机小动作另外使用 `gestures/` 中 19 张原素材派生帧，来源与重生成方式见该目录 README；本目录原 14 张素材不变。
原 `pet-art/` 完整保留，纪念卡仍使用原图；不替换存档结构、养成逻辑或旧存档。
