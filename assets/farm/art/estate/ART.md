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
