# 原创庄园素材 v2

使用本机已安装的 `genimg` CLI（image-gen 技能）生成，而非内置生图工具。图集原始尺寸：1536 × 1024。
参考用户上传图片的明亮、圆润、斜俯视气质，没有直接截取参考图或使用《星露谷物语》的游戏素材。

最终提示词（verbatim）：

> Create an ORIGINAL production game asset sprite sheet for a cozy isometric 2.5D rabbit manor web game, inspired by colorful rounded storybook farming games, not copied from any existing game. Six isolated objects in a precisely aligned 3-column by 2-row grid, each centered with generous padding and absolutely no overlapping cells. Row 1: a charming red tiled roof cream stone cottage with blue window shutters and flower boxes; a lush rounded apple tree with orange-red fruits and thick brown trunk; a cute glass greenhouse with pale mint framing and potted flowers. Row 2: a small turquoise oval garden pond with stones and a tiny wooden jetty; a fluffy white sheep with tiny face and hooves; an adorable cream-white rabbit with pink ears and a mint bandana. Three-quarter isometric view, rounded toy-like forms, hand-painted clean shading, vibrant fresh lime grass accents, warm sunlight, crisp detailed silhouettes, subtle contact shadows. Same camera and art direction for every item. Entire background must be perfectly solid bright magenta #ff00ff, including between objects. No ground tiles, no text, no logo, no border, no UI, no watermark. Make every silhouette wholly inside its cell. Landscape 1536x1024, cells 512x512.

由图集分格、去除品红色底、裁剪透明边界得到：
- cottage-v2.png：458 × 472
- apple-tree-v2.png：408 × 471
- greenhouse-v2.png：462 × 473
- pond-v2.png：473 × 410
- sheep-v2.png：382 × 362
- rabbit-v2.png：270 × 427

cover-v2.png 是本机庄园实机截图缩放得到的 960 × 630 封面，不是另一次生图。


## 统一动物与转向 v3

使用同一本机 `genimg` CLI 生成 `animals-atlas-v3.png`（1536 × 1024），不是内置生图工具。三种动物在同一次生成中统一奶油色绒毛、薄荷围巾、圆润比例、光照和童话手绘风。

最终提示词（verbatim）：

> Create an ORIGINAL production sprite sheet for a cozy isometric 2.5D storybook farming game. Exactly 6 separate full-body animal sprites in a perfectly aligned 3-column by 2-row grid, landscape image 1536x1024, each cell 512x512. Columns, left to right: a cream-white fluffy rabbit with long pink-lined ears and a plain mint-green neckerchief; a round fluffy ivory sheep with a warm beige small face, tiny brown hooves and the same plain mint neckerchief; a plump cream-yellow little chicken with tiny coral-red comb, orange beak and feet and the same plain mint neckerchief. These three species must look like ONE unified cute chibi toy-like hand-painted game art set: matching glossy dark button eyes, rounded volume, soft painterly shading, clean silhouettes, warm pastel cream/mint palette, similar level of detail, same camera height and illumination. Rabbit about 340px high, sheep 270px high, chicken 245px high. In each cell center the animal horizontally, all feet near the same horizontal baseline 440px down, with generous empty padding. Top row: three-quarter FRONT-RIGHT view, facing diagonally toward the viewer and screen RIGHT, noses and beak point to the right edge, visible face and chest. Bottom row: the EXACT SAME three animals in three-quarter BACK-RIGHT view, facing diagonally AWAY from the viewer and screen RIGHT, their BACK and tail toward the camera, clearly show a rear silhouette, not another front view. Rabbit in a compact natural walking stance on four paws, sheep standing on four hooves, chicken standing on two feet. Consistent proportions and neckerchief colors between front and back. Entire background must be PERFECTLY UNIFORM PURE MAGENTA #ff00ff, including space between sprites, with no shadows on the background, no grass, no scenery, no ground, no text, no numbers, no labels, no borders, no watermark, no duplicate animals, no overlapping cells. No pixel art. Do not use magenta anywhere on the animals; inner ears and comb warm coral pink. Every silhouette must be wholly inside its assigned cell. This is a directional sprite asset sheet, not an illustration scene.

通过 `scripts/prepare-manor-animals.py` 去除品红底并修复半透明边缘，导出六张 **256 × 256 RGBA PNG**：`rabbit-front-v3.png`、`rabbit-back-v3.png`、`sheep-front-v3.png`、`sheep-back-v3.png`、`chicken-front-v3.png`、`chicken-back-v3.png`。每种动物的正背面使用同一缩放比例，脚底锚点统一为 (128, 232)。左右由 Canvas 镜像，前后使用真正不同的原画，不将正面旋转伪装成背面。原有 v2 图片和像素 SVG 保留，没有覆盖其他小游戏或主页桌宠。

## 动物自主生活 v4

同一本机 `genimg` CLI 生成 `animals-life-atlas-v4.png`，实际尺寸 **1536 × 1024**。保留 v3 的三个角色身份、奶油／薄荷配色和童话手绘光照。这不是把站立图旋转或压扁成卧睡图；六个姿势均为独立原画。

最终提示词（verbatim）：

> Create an ORIGINAL production animal action sprite sheet for the SAME cozy isometric 2.5D storybook rabbit manor art direction. Exactly 6 separate full-body sprites in a precisely aligned 3-column by 2-row grid, landscape 1536x1024, each cell 512x512, all centered horizontally with contact baseline 440px from cell top and generous empty margins. The three species form one matching set with round toy-like forms, cream warm pastel palette, soft painterly shading, glossy dark button eyes, identical plain pale mint-green triangular neckerchief, three-quarter front-right camera, noses pointing to screen RIGHT. Column 1 is a cream-white fluffy rabbit with long pink-lined ears, short round four-paw body, tiny rounded tail; column 2 a round fluffy ivory sheep with a warm beige little face, tiny brown hooves and two tiny ears; column 3 a plump cream-yellow chicken with tiny coral-red comb, orange beak and orange feet. Top row ACTION poses: rabbit sits upright on haunches, one front paw lifted to cheek visibly washing its face, ears gently tilted, eyes peacefully half-closed; sheep bends its neck and head ALL THE WAY down near its forehooves in an obvious GRAZING pose, back stays horizontal, a tiny separate green grass blade beside its mouth; chicken bends forward with head and beak lowered near its feet in an obvious PECKING pose, tail up. Bottom row SLEEP poses: same rabbit curled in a compact loaf with front paws tucked, ears relaxed along its back, eyes CLOSED; same sheep lying down on folded legs, head settled low at its side, eyes CLOSED; same chicken crouched down with feet tucked away, head tucked into wing, eyes CLOSED. Sleep animals noticeably lower and wider than standing but keep SAME character scale, body length, materials, scarf, camera and lighting. Rabbit original standing height 340px, sheep 270px, chicken 245px. Every silhouette must be completely within its own cell with no overlaps or cropped ears. Entire background perfectly uniform PURE MAGENTA #ff00ff, including between sprites, with NO cast shadows on the background, no scenery, no floor, no labels, no text or ZZZ, no border or watermark. No magenta on animals, use coral pink for ears and comb. No pixel art. This is a usable isolated game sprite sheet, not an illustration.

使用 `scripts/prepare-manor-animal-life.py`，复用 v3 去品红算法，导出六张 **256 × 256 RGBA PNG**：`rabbit-groom-v4.png`、`sheep-graze-v4.png`、`chicken-peck-v4.png` 以及三个物种的 `*-sleep-v4.png`。脚底仍为 (128, 232)，每个物种的生活和卧睡姿势采用同一缩放比例；卧睡自然更低、更宽。预览对照图只保存在被 Git 忽略的 `dist/` 中。

## 室外装修 v1

使用同一本机 `genimg` CLI 生成 `decorations-atlas-v1.png`，实际尺寸 **1536 × 1024 RGB**，六格原稿，与现有奶油／薄荷色童话庄园统一。不是从参考游戏截取的素材。

最终提示词（verbatim）：

> Create an ORIGINAL production decoration sprite sheet for a cozy isometric 2.5D storybook rabbit manor game. Precisely aligned 3 columns by 2 rows, 1536x1024 image, six isolated objects centered inside 512x512 cells. Art direction: round toy-like chunky clean forms, warm sunlit hand-painted shading, cream, pale mint green, honey oak, terracotta and pastel flower colors, no pixel art. Each object centered horizontally with bottom contact baseline near y=440 inside its cell, generous empty padding. TOP ROW left: a rectangular low honey-oak raised flowerbed packed with pink daisies, buttery yellow blooms and green leaves, long horizontal dimension points screen RIGHT in three-quarter isometric view. TOP middle: a terracotta round pot with a lush mint green plant and soft pale violet flowers. TOP right: a charming pale mint-painted wooden garden park bench with honey wood seat, three-quarter isometric camera, long seat runs toward screen RIGHT. BOTTOM left: a slim but sturdy dark forest-green garden lamppost with one round cream lantern, simple tiny golden finial, soft amber glass, not emitting light on background, no cast shadow. BOTTOM middle: another view of EXACT same raised flowerbed rotated by 90 degrees on the ground, long axis points screen LEFT, same size plants and wood. BOTTOM right: another view of EXACT same bench rotated 90 degrees on ground, long seat points screen LEFT, identical seat, supports and pale mint color. Flowerbeds and benches are in actual orthogonal ground orientations, not top-down or mirrored front/back. No scenery, no ground tiles, no text, no numbers, no labels, no border, no watermark. Entire background PERFECTLY UNIFORM PURE MAGENTA #ff00ff including empty areas between sprites. Absolutely no shadows on background. No magenta on objects. Every object silhouette fully inside its assigned cell. This is a usable isolated game asset sheet, not a scene.

实际生成的长椅第二张是背面视图；脚本按正面、背面与左右镜像组织成四个投影方向，没有旋转整张图片伪造背面。

`scripts/prepare-manor-decorations.py` 复用动物素材的去品红算法，先将强背景色差归一化为纯品红，保留浅紫花瓣，再切格、检查边界、统一同种物件缩放。
导出八张 **256 × 256 RGBA PNG**，脚底锚点统一为 (128, 232)：

- `decor-flowerbed-0-v1.png` / `decor-flowerbed-1-v1.png`：两个地面轴向；180° 与 0°、270° 与 90° 共用外观。
- `decor-pot-v1.png` / `decor-lamp-v1.png`：圆形物件，旋转不改变外观。
- `decor-bench-0-v1.png` 至 `decor-bench-3-v1.png`：四向长椅，正背面使用不同原画。

石板小路由 Canvas 程序绘制，不额外加载位图。暖光只在夜间由 Canvas 叠加，不烘焙进透明底。
预览图只保存在被 Git 忽略的 `dist/manor-decorations-preview.png`，没有将本机装修示例上传公共世界。

## 小兔之家家具 v1

同一本机 `genimg` CLI 生成 `cottage-furniture-atlas-v1.png`，实际尺寸 **1536 × 1024**。六个孤立原画：薄荷小床、书桌椅组合、奶油石壁炉、故事书架、带窗帘的窗框、胡萝卜地毯。家具沿用已有动物和庄园的圆润、奶油／薄荷配色与童话手绘风，不使用现有游戏素材。

最终提示词（verbatim）：

> Create an ORIGINAL production furniture sprite sheet for a cozy isometric 2.5D storybook rabbit cottage web game, matching round toy-like cream-white animals with pale mint neckerchiefs and a sunny honey-oak manor. EXACTLY six separate furniture objects in a precise 3 columns by 2 rows, 1536x1024 image, six 512x512 cells. Three-quarter isometric camera, rounded chunky clean shapes, soft hand-painted shading, warm cream, pale mint, honey oak, terracotta, muted coral. Each whole object isolated centered horizontally, full silhouette inside its cell with generous padding, bottom contact baseline near y=440. TOP LEFT: small cozy honey-oak single bed, fluffy cream pillow, pale mint quilt with tiny white rabbit motif, wooden footboard, long bed running toward lower-right screen. TOP MIDDLE: charming honey-oak writing desk with open cream book, tiny brass reading lamp, pencil cup and small pale mint chair pulled out at front, one compact complete set. TOP RIGHT: cream stone cottage fireplace with rounded arch, simple honey wood mantle, small tidy stack of logs, tiny warm orange flame inside hearth, no glow on background. BOTTOM LEFT: low honey-oak bookcase with three shelves of pastel colored books and small terracotta potted plant on top, three-quarter view. BOTTOM MIDDLE: wall-mounted mint-framed arched window with warm cream curtains and tiny flower box, transparent or pale blue glass; isolated window fitting, no surrounding wall. BOTTOM RIGHT: oval soft pale mint woven rug with cream rim and tiny central carrot embroidery, isometric ground view, no other furniture. Every furniture object must look like one matching original asset set, not copied from any existing game. Entire background PERFECTLY UNIFORM PURE MAGENTA #ff00ff including between objects, no cast shadow on background, no floor or room or scenery, no text, numbers, labels, borders, logos or watermark. Do not use magenta on furniture. No pixel art. These are isolated usable game sprites, not a full-room illustration.

`scripts/prepare-cottage-furniture.py` 复用 v3 动物去品红算法，切格并检查完整轮廓，导出六张 **256 × 256 RGBA PNG**：`cottage-bed-v1.png`、`cottage-desk-v1.png`、`cottage-fireplace-v1.png`、`cottage-bookshelf-v1.png`、`cottage-window-v1.png`、`cottage-rug-v1.png`。脚底锚点为 (128, 232)。加工不覆盖动物、屋外装饰或其他小游戏的素材。

墙、木地板、夜间暖光与天气叠加由 Canvas 程序绘制；小兔休息复用独立卧睡原画，看书／坐下复用理毛姿势与程序绘制书页。这不是一套独立逐帧家具动作动画。室内截图和家具预览仅存放在被 Git 忽略的 dist 中；本机室内位置与动作不上传公共世界。
