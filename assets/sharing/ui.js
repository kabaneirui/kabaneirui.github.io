import { SHARING_CATALOG } from './catalog.js?sharing-v2';
import { SHARING_TYPES, SHARING_REVIEW_PENDING, validateSharingCatalog, normalizeSharingQuery, sharingResults } from './sharing.js?sharing-v2';

export function mountSharingCorner(root, {
  hostWindow = typeof window === 'undefined' ? null : window, catalog = SHARING_CATALOG,
} = {}) {
  if (!root || !hostWindow) return null;
  const doc = root.ownerDocument, $ = id => doc.getElementById(id);
  const input = $('sharing-search'), form = $('sharing-search-form'), reset = $('sharing-reset'), controls = $('sharing-controls');
  const list = $('sharing-list'), empty = $('sharing-empty'), count = $('sharing-count'), note = $('sharing-note'), fallback = $('sharing-fallback');
  const prev = $('sharing-prev'), next = $('sharing-next'), pageLabel = $('sharing-page'), pagination = $('sharing-pagination');
  const dialog = $('sharing-dialog'), close = $('sharing-close'), title = $('sharing-detail-title'), meta = $('sharing-detail-meta');
  const summary = $('sharing-detail-summary'), review = $('sharing-detail-review'), spoiler = $('sharing-spoiler'), spoilerText = $('sharing-spoiler-text'), source = $('sharing-source');
  const categories = [...root.querySelectorAll('[data-sharing-type]')];
  if ([input, form, reset, controls, list, empty, count, note, fallback, prev, next, pageLabel, pagination, dialog, close, title, meta, summary, review, spoiler, spoilerText, source].some(node => !node) ||
    categories.length !== 4 || ['all', ...Object.keys(SHARING_TYPES)].some(type => !categories.some(node => node.dataset.sharingType === type))) return null;
  let entries;
  try { entries = validateSharingCatalog(catalog); }
  catch (error) { note.textContent = error.message; return null; }
  const cleanups = [], modalAvailable = typeof dialog.showModal === 'function';
  let type = 'all', query = '', page = 1, composing = false, disposed = false, opener = null, result;
  const on = (node, event, fn) => { node.addEventListener(event, fn); cleanups.push(() => node.removeEventListener(event, fn)); };
  const layout = () => doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  function element(tag, className, text) {
    const node = doc.createElement(tag); node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function dismiss(restore = false) {
    const destination = opener; opener = null;
    if (dialog.open) dialog.close();
    spoiler.open = false;
    if (restore && !disposed && !root.hidden) {
      (destination?.isConnected ? destination : input).focus({ preventScroll: true });
    }
    layout();
  }
  function show(entry, button) {
    if (disposed || root.hidden || !$('arcade-player')?.hidden || !modalAvailable || dialog.open) return;
    title.textContent = entry.title;
    meta.textContent = `${SHARING_TYPES[entry.type]}${entry.creator ? ` / ${entry.creator}` : ''}${entry.example ? ' / 展示模板，非实际推荐' : ''}`;
    summary.textContent = entry.summary; review.textContent = entry.review || SHARING_REVIEW_PENDING;
    spoiler.open = false; spoiler.hidden = !entry.spoiler; spoilerText.textContent = entry.spoiler;
    source.hidden = !entry.link;
    if (entry.link) { source.href = entry.link; source.textContent = `${entry.linkLabel} ↗（新窗口）`; }
    else { source.removeAttribute('href'); source.textContent = ''; }
    opener = button;
    try { dialog.showModal(); close.focus({ preventScroll: true }); layout(); }
    catch { opener = null; note.textContent = '详情窗口暂时无法打开；简介仍可在卡片里查看。'; }
  }
  function render() {
    if (disposed) return;
    result = sharingResults(entries, { type, query, page }); page = result.page;
    const cards = result.entries.map(entry => {
      const card = element('article', `sharing-card sharing-card--${entry.type}`);
      const cover = element('div', 'sharing-cover'), image = element('img', '');
      image.src = `/assets/sharing/art/${entry.type}.svg?${entry.type === 'game' ? 'sharing-v2' : 'sharing-v1'}`; image.alt = ''; image.width = 320; image.height = 192;
      const badge = element('span', 'sharing-cover-label', SHARING_TYPES[entry.type]); cover.append(image, badge);
      const body = element('div', 'sharing-card-body');
      if (entry.example) body.append(element('span', 'sharing-example', '展示模板 · 非实际推荐'));
      body.append(element('h3', '', entry.title));
      if (entry.creator) body.append(element('p', 'sharing-creator', entry.creator));
      const tags = element('div', 'sharing-tags');
      for (const tag of entry.tags) tags.append(element('span', '', tag));
      body.append(tags, element('p', 'sharing-summary', entry.summary));
      if (modalAvailable) {
        const button = element('button', 'sharing-open', '打开分享 →'); button.type = 'button'; button.dataset.sharingId = entry.id;
        button.setAttribute('aria-label', `打开${entry.title}的分享详情`); body.append(button);
      } else {
        body.append(element('p', 'sharing-summary', entry.review || SHARING_REVIEW_PENDING));
        if (entry.link) { const link = element('a', 'sharing-source', `${entry.linkLabel} ↗（新窗口）`); link.href = entry.link; link.target = '_blank'; link.rel = 'noopener noreferrer'; body.append(link); }
      }
      card.append(cover, body); return card;
    });
    list.replaceChildren(...cards);
    for (const button of categories) button.setAttribute('aria-pressed', String(button.dataset.sharingType === type));
    count.textContent = `${type === 'all' ? '全部分享' : SHARING_TYPES[type]} · ${result.total} 条${query ? ' · 搜索中' : ''}`;
    empty.hidden = result.total !== 0;
    pagination.hidden = result.pages <= 1;
    prev.disabled = page <= 1; next.disabled = page >= result.pages; pageLabel.textContent = `第 ${page} / ${result.pages} 页`;
    reset.disabled = type === 'all' && !query && !input.value;
    layout();
  }
  on(form, 'submit', event => event.preventDefault());
  on(input, 'compositionstart', () => { composing = true; });
  const search = () => { query = normalizeSharingQuery(input.value); page = 1; render(); };
  on(input, 'compositionend', () => { composing = false; search(); });
  on(input, 'input', event => { if (!composing && !event.isComposing) search(); });
  for (const button of categories) on(button, 'click', () => {
    if (!['all', ...Object.keys(SHARING_TYPES)].includes(button.dataset.sharingType)) return;
    type = button.dataset.sharingType; page = 1; render();
  });
  on(reset, 'click', () => { type = 'all'; query = ''; page = 1; composing = false; input.value = ''; render(); input.focus({ preventScroll: true }); });
  for (const [button, delta] of [[prev, -1], [next, 1]]) on(button, 'click', () => {
    if (button.disabled) return;
    page += delta; render(); count.focus({ preventScroll: true });
  });
  on(list, 'click', event => {
    const button = event.target?.closest?.('[data-sharing-id]');
    if (!button || !list.contains(button)) return;
    const entry = result.entries.find(item => item.id === button.dataset.sharingId);
    if (entry) show(entry, button);
  });
  on(close, 'click', () => dismiss(true));
  on(dialog, 'cancel', event => { event.preventDefault(); dismiss(true); });
  on(dialog, 'close', () => { if (!dialog.open) { opener = null; spoiler.open = false; layout(); } });
  on(doc, 'site:section-change', event => { if (event.detail?.view !== 'sharing') dismiss(); });
  on(doc, 'arcade:game-change', event => { if (event.detail?.view === 'game') dismiss(); });
  on(doc, 'sharing:audience-change', event => { if(event.detail?.shared) dismiss(); });
  on(hostWindow, 'pagehide', () => dismiss());
  note.textContent = entries.some(entry => entry.example)
    ? '目前是展示模板，不是站长的真实书单 / 片单。作品名称、简介与感想由站长维护；不要求定期更新。'
    : '作品名单由站长选定，简介为无剧透资料整理，不代写个人感想。小说、动画和游戏，都可以慢慢补上喜欢的理由。';
  if (!modalAvailable) note.textContent += ' 当前浏览器不支持详情窗口，分享理由直接显示在卡片中。';
  fallback.hidden = true; controls.hidden = false; render();
  return {
    get results() { return result; },
    dispose() {
      if (disposed) return; disposed = true; dismiss();
      for (const cleanup of cleanups) cleanup();
      list.replaceChildren(); controls.hidden = true; pagination.hidden = true; empty.hidden = true; fallback.hidden = false;
      note.textContent = '这里收集想与你分享的故事。不要求更新频率，欢迎到「大家分享」推荐喜欢的作品。'; count.textContent = '';
    },
  };
}
if (typeof document !== 'undefined') mountSharingCorner(document.getElementById('sharing-corner'));
