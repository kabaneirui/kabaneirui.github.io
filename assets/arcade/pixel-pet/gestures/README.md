# 桌宠日常动作派生帧 v1

这 19 张帧由上一层项目原创兔子的 `idle / blink / look / doze / walk-2` 等现有素材派生，不是 QQ 宠物原作素材。保持奶油白毛、紫色卫衣与胡萝卜发夹，原基础 WebP 和原素材表不修改。

本次没有调用模型、下载第三方素材或新增角色。脚本使用 Pillow 的局部裁切、NEAREST 旋转 / 重采样、透明合成，并在原调色板内局部绘制哈欠嘴型、鬼脸和抬起的小手。摇尾巴从原侧身素材裁出原尾巴，改变角度；不是另加一个无关尾巴。

## 重新生成

需要 Python 3 和 Pillow，从项目根目录运行：

```sh
python3 scripts/prepare-pet-gestures.py
```

输出为 256 × 256、RGBA、无损透明 WebP。`manifest.json` 记录帧名、透明边界和大小；`preview.png` 是开发检查用深色底拼图，不在页面加载。脚本只重写本目录的帧、manifest 和 preview，不覆盖本 README 或上一层原素材。

## 帧组

- 歪头 / 眨眼：`head-left / head-right / head-blink`
- 表情：`yawn-open / grimace`
- 蹭屏幕：`nuzzle-left / nuzzle-right`
- 蹲坐：`sit-open / sit-blink`
- 挠头：`scratch-up / scratch-down`
- 摇尾巴：`tail-left / tail-right`
- 探头：`peek-left / peek-right`
- 打瞌睡：`doze-up / doze-down`
- 抖身子：`shake-left / shake-right`

动作顺序与时长在 `assets/arcade/companion-actions.js` 定义；单圈翻滚、一次蹦跳等由原 / 派生帧与有限次数 CSS 变换共同完成，不是新的完整逐帧手绘动画。派生图只改变展示，不移动点击区域、不写存档、不改变宠物数值。
