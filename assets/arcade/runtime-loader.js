import {createLazyModules} from './lazy-modules.js?runtime-v1';

/** Load each UI once without cloning/removing its live nodes, owning audio or changing saves. */
export function mountRuntimeLoader({loaders, document: doc = document, window: win = window}) {
  const games = ['maze','huarong','breakout','mining','linkup','coop','bubble','brawl','rhythm','minesweeper'];
  const groups = {
    studio: ['pixel-doodle'], mail: ['rabbit-mailbox'], aquarium: ['pixel-aquarium'],
    sharing: ['sharing-corner'], journal: ['travel-journal'],
  };
  for (const game of games) groups['game:' + game] = [game + '-game'];
  const records = new Map(), cleanups = [];
  let away = false, disposed = false, pendingJournal = null;
  const on = (target, type, fn, options) => {
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };
  const currentView = () => doc.documentElement.dataset.siteView ?? 'home';
  const activeGame = () => doc.getElementById('arcade-player')?.hidden === false
    ? games.find(id => doc.getElementById(id + '-game')?.hidden === false) ?? null : null;
  function selected() {
    const view = currentView(), game = view === 'arcade' ? activeGame() : null;
    const group = Object.hasOwn(groups, view) ? view : view === 'profile' ? 'journal' : null;
    return [...(group ? [group] : []), ...(game ? ['game:' + game] : [])];
  }
  function record(key) {
    if (records.has(key)) return records.get(key);
    const roots = (groups[key] ?? []).map(id => doc.getElementById(id)).filter(Boolean);
    if (!roots.length) return null;
    // A sibling outside the inert panel keeps loading feedback/retry accessible.
    const box = doc.createElement('div');
    box.className = 'runtime-load-state'; box.hidden = true; box.dataset.runtimeFor = key;
    const text = doc.createElement('p'); text.setAttribute('role', 'status');
    const retry = doc.createElement('button');
    retry.type = 'button'; retry.textContent = '重试加载 ↻'; retry.hidden = true;
    box.append(text, retry); roots[0].parentNode.insertBefore(box, roots[0]);
    const item = {roots, box, text, retry, lastState: 'idle', focusBefore: null, restoreFocus: false,
      original: roots.map(root => ({inert: root.inert, aria: root.getAttribute('aria-busy')}))};
    records.set(key, item);
    on(retry, 'click', () => {
      if (!away && !doc.hidden && selected().includes(key)) void modules.load(key, {retry: true});
    });
    return item;
  }
  function restoreRoots(item) {
    item.roots.forEach((root, i) => {
      root.inert = item.original[i].inert;
      if (item.original[i].aria === null) root.removeAttribute('aria-busy');
      else root.setAttribute('aria-busy', item.original[i].aria);
    });
  }
  function render(key, state = modules.state(key)) {
    const item = record(key); if (!item) return;
    if (state === 'loading' && item.lastState !== 'loading') {
      item.focusBefore = doc.activeElement;
      item.restoreFocus = key.startsWith('game:') && (item.focusBefore === item.retry || !!item.focusBefore?.closest?.(
        '.game-choice, [data-open-game], #lobby-random, #lobby-continue-button, #site-game-select, #lobby-recents button'));
    }
    item.lastState = state;
    const busy = state === 'loading' || state === 'error';
    if (busy) item.roots.forEach(root => {root.inert = true; root.setAttribute('aria-busy', 'true');});
    else restoreRoots(item);
    item.box.hidden = !busy || away || doc.hidden || !selected().includes(key);
    item.text.textContent = state === 'error'
      ? '这个角落暂时没加载成功。请检查网络后重试；仍不行可以刷新，原存档不会被清空。'
      : '正在打开这个角落…只在第一次进入时加载，不会自动开始游戏。';
    item.retry.hidden = state !== 'error';
  }
  function ready(key) {
    if (disposed || away || doc.hidden) return;
    if (key.startsWith('game:')) {
      // A late import must notify the CURRENT cabinet, never reopen the departed one.
      const game = activeGame();
      doc.dispatchEvent(new win.CustomEvent('arcade:game-change', {detail: {game, view: game ? 'game' : 'lobby'}}));
      const item = records.get(key), focus = doc.activeElement;
      if (item?.restoreFocus && selected().includes(key) &&
          (!focus || focus === doc.body || focus === item.focusBefore || focus === item.retry)) {
        const heading = item.roots[0].querySelector?.('h2');
        if (heading) {heading.tabIndex = -1; heading.focus({preventScroll: true});}
      }
      if (item) item.restoreFocus = false;
    }
    if (key === 'journal' && pendingJournal && currentView() === 'profile') {
      const id = pendingJournal; pendingJournal = null;
      doc.dispatchEvent(new win.CustomEvent('arcade:journal-open', {detail: {id}}));
    }
  }
  const modules = createLazyModules({loaders, onState: render, onReady: ready});
  function sync() {
    if (disposed) return;
    for (const [key] of records) render(key);
    if (away || doc.hidden) return;
    if (currentView() !== 'profile') pendingJournal = null;
    for (const key of selected()) void modules.load(key);
    // A journal import may finish in the background; locate the entry when returning.
    if (modules.state('journal') === 'ready' && pendingJournal && currentView() === 'profile') ready('journal');
  }
  on(doc, 'site:section-change', sync); on(doc, 'arcade:game-change', sync);
  on(doc, 'visibilitychange', sync);
  on(doc, 'arcade:journal-open', event => {
    if (modules.state('journal') !== 'ready' && typeof event.detail?.id === 'string') {
      pendingJournal = event.detail.id;
      if (!away && !doc.hidden) void modules.load('journal');
    }
  }, true);
  on(win, 'pagehide', () => {away = true; pendingJournal = null; sync();});
  on(win, 'pageshow', () => {away = false; sync();});
  if (doc.readyState === 'loading') on(doc, 'DOMContentLoaded', sync, {once: true}); else sync();
  return {
    state: modules.state,
    dispose() {
      if (disposed) return;
      disposed = true; modules.dispose();
      for (const cleanup of cleanups) cleanup();
      for (const [, item] of records) {restoreRoots(item); item.box.remove();}
      records.clear();
    },
  };
}
