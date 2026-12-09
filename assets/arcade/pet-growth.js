/** Additive v1 progression. Only intentional care / first puzzle wins earn affection. */
export const MAX_AFFECTION = 100;
export const CARE_REWARD = 2;
export const GAME_REWARD = 8;
export const CARE_COOLDOWN_MS = 60000;
export const SHARED_COOLDOWN_MS = 10000;
export const CARE_WINDOW_LIMIT = 3;
export const CARE_ACTIONS = Object.freeze(['pat', 'feed', 'wash', 'rest']);
export const GIFTS = Object.freeze({
  'star-pin': Object.freeze({ name: '星星发夹', at: 2, slot: 'accessory', description: '一颗奶油色小星星，轻轻夹在耳边。' }),
  yarn: Object.freeze({ name: '薄荷毛线球', at: 12, slot: 'toy', description: '放在脚边的小玩具，可以陪它滚一滚。' }),
  hearts: Object.freeze({ name: '爱心回应', at: 24, slot: 'reaction', description: '照顾和庆祝时，用小爱心回应你。' }),
  'moon-pin': Object.freeze({ name: '月亮别针', at: 36, slot: 'accessory', description: '一枚淡紫月亮，与星星发夹轮流佩戴。' }),
  carrot: Object.freeze({ name: '胡萝卜玩偶', at: 60, slot: 'toy', description: '软软的布偶胡萝卜，陪小兔一起玩。' }),
});
const STAGES = Object.freeze([
  { at: 0, name: '初次见面' }, { at: 12, name: '慢慢熟悉' },
  { at: 36, name: '安心伙伴' }, { at: 60, name: '亲密朋友' }, { at: 100, name: '心有默契' },
]);
const timestamp = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
const check = (condition, message) => { if (!condition) throw new Error(message); };
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function createGrowth() {
  return { xp: 0, careAt: { pat: null, feed: null, wash: null, rest: null }, recentCare: [], rewardedPuzzles: [], equipped: { accessory: null, toy: null, reaction: null } };
}
export function unlockedGifts(growth) { return Object.keys(GIFTS).filter((key) => growth.xp >= GIFTS[key].at); }
export function growthProgress(growth) {
  const stage = STAGES.findLast((item) => growth.xp >= item.at);
  const nextGift = Object.entries(GIFTS).find(([, item]) => growth.xp < item.at);
  return { stage: stage.name, nextGift: nextGift ? { key: nextGift[0], ...nextGift[1], remaining: nextGift[1].at - growth.xp } : null, unlocked: unlockedGifts(growth).length };
}
/** Missing growth is an old save, not corruption; never infer XP from old counters. */
export function validateGrowth(raw) {
  if (raw === undefined) return createGrowth();
  check(object(raw) && Number.isSafeInteger(raw.xp) && raw.xp >= 0 && raw.xp <= MAX_AFFECTION, '亲密度不正确。');
  check(object(raw.careAt) && object(raw.equipped), '亲密度记录不完整。');
  const careAt = Object.fromEntries(CARE_ACTIONS.map((action) => {
    const value = raw.careAt[action];
    check(value === null || timestamp(value), '照顾奖励时间不正确。');
    return [action, value];
  }));
  check(Array.isArray(raw.recentCare) && raw.recentCare.length <= CARE_WINDOW_LIMIT && raw.recentCare.every(timestamp) && raw.recentCare.every((value, i) => i === 0 || value >= raw.recentCare[i - 1] + SHARED_COOLDOWN_MS), '照顾奖励冷却不正确。');
  check(Array.isArray(raw.rewardedPuzzles) && raw.rewardedPuzzles.length <= 50 && new Set(raw.rewardedPuzzles).size === raw.rewardedPuzzles.length && raw.rewardedPuzzles.every((key) => typeof key === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(key)), '亲密度通关记录不正确。');
  const equipped = Object.fromEntries(['accessory', 'toy', 'reaction'].map((slot) => {
    const key = raw.equipped[slot];
    check(key === null || (typeof key === 'string' && Object.hasOwn(GIFTS, key) && GIFTS[key].slot === slot && raw.xp >= GIFTS[key].at), '收藏尚未解锁或佩戴位置不正确。');
    return [slot, key];
  }));
  return { xp: raw.xp, careAt, recentCare: [...raw.recentCare], rewardedPuzzles: [...raw.rewardedPuzzles], equipped };
}
export function rewardCare(growth, action, now = Date.now()) {
  check(CARE_ACTIONS.includes(action) && timestamp(now), '照顾奖励参数不正确。');
  const next = structuredClone(growth);
  if (next.xp >= MAX_AFFECTION) return next;
  // A clock rolling backwards cannot bypass the persisted cooldowns.
  const last = next.careAt[action];
  const latest = next.recentCare.at(-1);
  if ((last !== null && now - last < CARE_COOLDOWN_MS) || (latest !== undefined && now - latest < SHARED_COOLDOWN_MS)) return next;
  const recent = next.recentCare.filter((time) => now - time < CARE_COOLDOWN_MS);
  if (recent.length >= CARE_WINDOW_LIMIT) return next;
  next.xp = Math.min(MAX_AFFECTION, next.xp + CARE_REWARD);
  next.careAt[action] = now;
  next.recentCare = [...recent, now];
  return next;
}
export function rewardPuzzle(growth, puzzleKey) {
  check(typeof puzzleKey === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(puzzleKey), '亲密度通关编号不正确。');
  const next = structuredClone(growth);
  if (next.xp >= MAX_AFFECTION || next.rewardedPuzzles.length >= 50 || next.rewardedPuzzles.includes(puzzleKey)) return next;
  next.xp = Math.min(MAX_AFFECTION, next.xp + GAME_REWARD);
  next.rewardedPuzzles.push(puzzleKey);
  return next;
}
export function equipGift(growth, key) {
  check(Object.hasOwn(GIFTS, key), '没有这件收藏。');
  check(growth.xp >= GIFTS[key].at, '这份小礼物还没有解锁，慢慢来就好。');
  const next = structuredClone(growth);
  const slot = GIFTS[key].slot;
  next.equipped[slot] = next.equipped[slot] === key ? null : key;
  return next;
}
export function growthFeedback(before, after) {
  const gained = after.xp - before.xp;
  if (gained <= 0) return '';
  const gifts = unlockedGifts(after).filter((key) => !unlockedGifts(before).includes(key)).map((key) => GIFTS[key].name);
  return `亲密度 +${gained}${gifts.length ? ` · 解锁了${gifts.join('、')}，去收藏页看看吧！` : ' · 又熟悉了一点。'}`;
}
