/** 站长在这里维护分享内容。
 * 必填：id（小写英文/数字/连字符）、type（novel / anime / game）、title、summary。
 * 选填：creator、tags（最多 6 个）、review（站长的个人感想）、spoiler、link、linkLabel。
 * 本批作品名单由站长提供；简介是无剧透资料整理，不等同于站长的推荐理由。
 * 不抓取封面，不放小说正文或视频。资料来源见 sources.md。
 */
export const SHARING_CATALOG = [
  {
    id: 'lord-of-the-mysteries', type: 'novel', title: '诡秘之主', creator: '爱潜水的乌贼',
    tags: ['奇幻', '悬疑', '非凡世界'],
    summary: '在蒸汽机械与神秘力量交织的世界里，克莱恩逐步接触非凡者、隐秘组织与古老谜团。',
    link: 'https://www.qidian.com/book/1010868264/', linkLabel: '起点中文网作品页',
  },
  {
    id: 'high-iq-crime', type: 'novel', title: '高智商犯罪', creator: '紫金陈',
    tags: ['犯罪悬疑', '推理', '系列作品'],
    summary: '以犯罪策划、调查和心理博弈为核心的悬疑系列。在追查与反追查之间，线索和动机逐渐显露。',
    link: 'https://www.dookbook.com/book-detail?id=1806', linkLabel: '读客图书系列作品资料',
  },
  {
    id: 'game-invasion', type: 'novel', title: '游戏入侵', creator: '猫不秃',
    tags: ['游戏规则', '生存', '博弈'],
    summary: '此条按猫不秃的《游戏入侵：抢男女主机缘会上瘾诶》收录。现实逐渐被游戏规则改变，虞寻歌在重来一次的机会中争取自己的生存与主动权。',
    link: 'https://fanqienovel.com/keyword/7244216789209483295', linkLabel: '番茄小说作品检索',
  },
  {
    id: 'my-healing-game', type: 'novel', title: '我的治愈系游戏', creator: '我会修空调',
    tags: ['悬疑', '惊悚', '游戏世界'],
    summary: '韩非进入了一款不同寻常的游戏。诡异的邻里、隐藏的往事和现实线索交织，让“治愈”有了另一种含义。',
    link: 'https://www.qidian.com/book/1025290563/', linkLabel: '起点中文网作品页',
  },
  {
    id: 'gui-she', type: 'novel', title: '诡舍', creator: '夜来风雨声丶',
    tags: ['惊悚', '悬疑', '规则求生'],
    summary: '一群被卷入迷雾与诡舍的人，必须面对血门背后的危险。在有限线索和未知规则中寻找活下去的办法。',
    link: 'https://fanqienovel.com/keyword/52549862', linkLabel: '番茄小说作品检索',
  },
  {
    id: 'ten-days-end', type: 'novel', title: '十日终焉', creator: '杀虫队队员',
    tags: ['悬疑', '生存游戏', '群像'],
    summary: '一群人被困在异常的终焉之地，面对不断出现的生存考验。规则、身份与记忆，都可能藏着新的谜题。',
    link: 'https://fanqienovel.com/page/7143038691944959011', linkLabel: '番茄小说作品页',
  },
  {
    id: 'not-a-drama-god', type: 'novel', title: '我不是戏神', creator: '三九音域',
    tags: ['幻想', '戏剧', '异能'],
    summary: '在秩序与灾厄交错的世界里，陈伶走上与“戏”有关的道路。舞台、面具和身份，成为故事的重要线索。',
    link: 'https://fanqienovel.com/page/7276384138653862966', linkLabel: '番茄小说作品页',
  },
  {
    id: 'clannad', type: 'anime', title: 'CLANNAD', creator: '原作：Key',
    tags: ['校园', '日常', '家庭'],
    summary: '冈崎朋也与古河渚相遇后，逐渐与身边的人建立联系。故事从校园日常出发，描绘人与人之间的陪伴。',
    link: 'https://www.tbs.co.jp/clannad/clannad1/story/story.html', linkLabel: '动画官方故事资料',
  },
  {
    id: 'xxxholic', type: 'anime', title: '四月一日君寻', creator: '原作：CLAMP',
    tags: ['xxxHOLiC', '奇幻', '怪谈'],
    summary: '能看见异常事物的四月一日君寻，来到壹原侑子的店。围绕愿望、代价与人与人之间的缘分，展开一段段奇异故事。',
    link: 'https://www.tbs.co.jp/holic/1st/13staffcast/staffcast.html', linkLabel: '动画官方制作资料',
  },
  {
    id: 'tsubasa', type: 'anime', title: '翼 年代记', creator: '原作：CLAMP',
    tags: ['Tsubasa', '异世界', '旅途'],
    summary: '为找回小樱散落的记忆羽毛，小狼与伙伴们穿行于不同世界。旅途中的相遇、选择与代价，串起这场冒险。',
    link: 'https://www.bandainamcoarts.co.jp/company/press/39.pdf', linkLabel: '动画官方发行资料（PDF）',
  },
  {
    id: 'dark-souls', type: 'game', title: '黑暗之魂', creator: 'FromSoftware',
    tags: ['Dark Souls', '动作角色扮演', '探索'],
    summary: '在衰败而充满谜团的世界中探索，面对险境、敌人与首领。此条收录《黑暗之魂》，不替你预设具体版本或通关记录。',
    link: 'https://www.darksouls.jp/', linkLabel: '黑暗之魂系列官网',
  },
  {
    id: 'sekiro', type: 'game', title: '只狼', creator: 'FromSoftware',
    tags: ['SEKIRO', '动作冒险', '忍者'],
    summary: '在战国时代背景下，独臂忍者“狼”为守护主人而战。潜行、钩绳移动与正面交锋共同构成冒险。',
    link: 'https://store.steampowered.com/app/814380/', linkLabel: 'Steam 作品页',
  },
  {
    id: 'undertale', type: 'game', title: '传说之下', creator: 'Toby Fox',
    tags: ['UNDERTALE', '角色扮演', '选择'],
    summary: '一个孩子落入地下怪物世界，踏上回家的旅程。战斗并不总是唯一的答案，与角色相处的方式也会影响故事。',
    link: 'https://store.steampowered.com/app/391540/', linkLabel: 'Steam 作品页',
  },
  {
    id: 'celeste', type: 'game', title: '蔚蓝', creator: 'Maddy Makes Games',
    tags: ['Celeste', '平台跳跃', '攀登'],
    summary: '陪伴玛德琳攀登蔚蓝山，在一次次跳跃与尝试中越过险境。登山旅途也承载着她与自己相处的故事。',
    link: 'https://store.steampowered.com/app/504230/', linkLabel: 'Steam 作品页',
  },
];
