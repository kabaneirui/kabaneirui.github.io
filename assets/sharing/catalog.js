/** 站长在这里维护分享内容。示例不是实际作品推荐，替换时将 example 改为 false。
 * 必填：id（小写英文/数字/连字符）、type（novel / anime）、title、summary、review。
 * 选填：creator、tags（最多 6 个）、spoiler、link（HTTPS 正版来源）、linkLabel。
 * 不放小说正文、视频文件或第三方封面；默认封面使用本地原创像素图。
 */
export const SHARING_CATALOG = [
  {
    id: 'novel-example', type: 'novel', example: true,
    title: '小说分享示例', creator: '待填写作者', tags: ['书架模板', '无剧透'],
    summary: '这里会放你想分享的小说：一段简短介绍，让来访的人知道这是什么样的故事。',
    review: '在这里写你为什么喜欢它，比如世界观、人物，或某一段带给你的感受。不需要长篇书评，几句话也很好。',
    spoiler: '这里可以放涉及情节的补充感想。默认折叠，先提醒读者，再由对方选择是否展开。',
  },
  {
    id: 'anime-example', type: 'anime', example: true,
    title: '动画分享示例', creator: '待填写创作者 / 制作方', tags: ['放映室模板', '无剧透'],
    summary: '这里会放你想分享的动画：用自己的话介绍题材、氛围与看点，不嵌入未经授权的视频。',
    review: '在这里留下一点观后感：喜欢的画面、音乐，或让你记住的角色。它是轻松的分享角，不是必须更新的博客。',
    spoiler: '',
  },
];
