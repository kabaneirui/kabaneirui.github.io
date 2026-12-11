/** Static editorial data only; no saves, network requests or user-generated HTML. */
export const SHARING_TYPES = Object.freeze({ novel: '小说书架', anime: '动画放映室', game: '游戏推荐' });
export const SHARING_REVIEW_PENDING = '站长还没有写下这部作品的个人感想。先把它放在分享角，喜欢的理由以后慢慢补。';
export const SHARING_PAGE_SIZE = 6;
export const SHARING_QUERY_LIMIT = 60;
export function normalizeSharingQuery(value) {
  return typeof value === 'string' ? value.slice(0, 240).normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ').slice(0, SHARING_QUERY_LIMIT) : '';
}
export function sharingLink(value) {
  if (typeof value !== 'string' || value.length > 2000 || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && url.hostname ? url.href : null;
  } catch { return null; }
}
function text(value, name, limit, required = false) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.length > limit || required && !value.trim()) throw Error(`分享配置：${name} 缺失或超出长度限制。`);
  return value.trim();
}
export function validateSharingCatalog(value) {
  if (!Array.isArray(value) || value.length > 200) throw Error('分享配置：作品列表必须是数组，最多 200 条。');
  const ids = new Set();
  return Object.freeze(Array.from(value, entry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id) || entry.id.length > 64 || ids.has(entry.id)) throw Error('分享配置：作品 ID 无效或重复。');
    if (typeof entry.type !== 'string' || !Object.hasOwn(SHARING_TYPES, entry.type)) throw Error('分享配置：类别只能是 novel、anime 或 game。');
    if (entry.example !== undefined && typeof entry.example !== 'boolean') throw Error('分享配置：example 必须为布尔值。');
    ids.add(entry.id);
    const tags = entry.tags ?? [];
    if (!Array.isArray(tags) || tags.length > 6) throw Error('分享配置：每条作品最多 6 个标签。');
    const link = entry.link ? sharingLink(entry.link) : null;
    if (entry.link !== undefined && entry.link !== '' && !link) throw Error('分享配置：来源链接必须是无凭据的 HTTPS 地址。');
    return Object.freeze({
      id: entry.id, type: entry.type, example: entry.example === true,
      title: text(entry.title, '标题', 100, true), creator: text(entry.creator, '创作者', 120),
      summary: text(entry.summary, '简介', 1200, true), review: text(entry.review, '分享理由', 3000),
      spoiler: text(entry.spoiler, '剧透感想', 3000),
      tags: Object.freeze(Array.from(tags, tag => text(tag, '标签', 24, true))), link,
      linkLabel: text(entry.linkLabel, '来源名称', 60) || '前往作品来源',
    });
  }));
}
export function sharingResults(catalog, { type = 'all', query = '', page = 1 } = {}) {
  const category = Object.hasOwn(SHARING_TYPES, type) ? type : 'all';
  const words = normalizeSharingQuery(query).split(' ').filter(Boolean);
  const matches = catalog.filter(entry => {
    if (category !== 'all' && category !== entry.type) return false;
    // Search all editorial text, but never index hidden spoilers or external URLs.
    const haystack = [entry.title, entry.creator, ...entry.tags, entry.summary, entry.review].join(' ').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
    return words.every(word => haystack.includes(word));
  });
  const pages = Math.max(1, Math.ceil(matches.length / SHARING_PAGE_SIZE));
  const current = typeof page === 'number' && Number.isFinite(page) ? Math.max(1, Math.min(pages, Math.floor(page))) : 1;
  return { entries: matches.slice((current - 1) * SHARING_PAGE_SIZE, current * SHARING_PAGE_SIZE), total: matches.length, pages, page: current, type: category };
}
