import { openPostcard } from './postcard-ui.js?postcard-v2';
import { store } from './store.js';
import { journalCards, journalDate, journalLocation } from './journal.js';
const $ = id => document.getElementById(id);
const filters = [...document.querySelectorAll('[data-journal-filter]')];
const PAGE_SIZE = 4;
let category = 'all', page = 0, latest = store.get(), signature = '';
function render(save = latest) {
  latest = save;
  const entries = journalCards(save.journal, category), totalPages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  page = Math.min(page, totalPages - 1);
  const nextSignature = JSON.stringify([save.pet.name, save.journal.entries, category, page]);
  if (signature === nextSignature) return; signature = nextSignature;
  $('journal-title').textContent = `${save.pet.name}的旅行手帐`;
  $('journal-count').textContent = `这一栏留了 ${entries.length} 段足迹`;
  $('journal-empty').hidden = entries.length > 0;
  const nodes = entries.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(entry => {
    const article = document.createElement('article'); article.className = `journal-entry journal-${entry.category}`; article.dataset.journalId = entry.id; article.tabIndex = -1;
    const image = document.createElement('img'); image.src = entry.image; image.width = 90; image.height = 72; image.alt = ''; image.loading = 'lazy';
    const copy = document.createElement('div');
    const date = document.createElement(entry.at === null ? 'span' : 'time'); date.className = 'journal-date'; date.textContent = journalDate(entry.at);
    if (entry.at !== null) date.dateTime = new Date(entry.at).toISOString();
    const heading = document.createElement('h3'); heading.textContent = entry.title;
    const text = document.createElement('p'); text.textContent = entry.text;
    const tag = document.createElement('span'); tag.className = 'journal-entry-tag'; tag.textContent = { game: '游戏冒险', company: '日常陪伴', collection: '收到的礼物' }[entry.category];
    const keepsake = document.createElement('button'); keepsake.type = 'button'; keepsake.className = 'journal-postcard-button';
    keepsake.textContent = '制作纪念卡 ↗'; keepsake.setAttribute('aria-label', `制作纪念卡：${entry.title}`);
    keepsake.addEventListener('click', () => openPostcard(entry.id, keepsake));
    copy.append(date, heading, text, tag, keepsake); article.append(image, copy); return article;
  });
  $('journal-pages').replaceChildren(...nodes);
  $('journal-prev').disabled = page === 0; $('journal-next').disabled = page >= totalPages - 1;
  $('journal-page').textContent = entries.length ? `第 ${page + 1} / ${totalPages} 页 · ${entries.length} 段足迹` : '这一栏还没有足迹';
  for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.journalFilter === category));
  document.dispatchEvent(new Event('arcade:journal-change'));
}
for (const button of filters) button.addEventListener('click', () => { category = button.dataset.journalFilter; page = 0; render(); });
$('journal-prev').addEventListener('click', () => { page = Math.max(0, page - 1); render(); if ($('journal-prev').disabled) $('journal-next').focus({ preventScroll: true }); });
$('journal-next').addEventListener('click', () => { page++; render(); if ($('journal-next').disabled) $('journal-prev').focus({ preventScroll: true }); });
document.addEventListener('arcade:journal-open', event => {
  const location = journalLocation(latest.journal, event.detail?.id, PAGE_SIZE);
  if (!location) return;
  category = location.category; page = location.page; render();
  const article = [...$('journal-pages').children].find(node => node.dataset.journalId === location.id);
  if (article) { article.focus({ preventScroll: true }); article.scrollIntoView({ block: 'center', behavior: 'instant' }); }
});
store.subscribe(render); render();
