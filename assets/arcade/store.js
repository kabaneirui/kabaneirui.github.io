import { captureJournal } from './journal.js';
import { createSave, validateSave, parseBackup } from './save-data.js';
export const STORAGE_KEY = 'march-rabbit:save:v1';

/** Injectable storage makes failed writes / corrupted saves testable without a DOM. */
export function createStore(storage = null, initialNow = Date.now()) {
  let state = createSave(initialNow);
  let storageState = storage ? 'saved' : 'unavailable';
  let dirty = false;
  let timer = null;
  let restoring = false;
  const listeners = new Set();
  const publish = (reason) => {
    const wasRestoring = restoring;
    if (reason === 'restore') restoring = true;
    const snapshot = structuredClone(state);
    try { for (const listener of listeners) listener(structuredClone(snapshot), { reason, storageState, dirty }); }
    finally { restoring = wasRestoring; }
  };
  const write = (value) => {
    if (!storage) throw new Error('浏览器无法保存存档。请先导出备份。');
    storage.setItem(STORAGE_KEY, JSON.stringify(value));
  };
  if (storage) {
    try {
      const text = storage.getItem(STORAGE_KEY);
      if (text !== null) {
        try { state = parseBackup(text); } catch { storageState = 'corrupt'; }
      } else {
        try { write(state); } catch { storageState = 'unavailable'; }
      }
    } catch { storageState = 'unavailable'; }
  }
  function flush() {
    clearTimeout(timer);
    timer = null;
    if (!dirty || storageState === 'corrupt') return;
    try { write(state); storageState = 'saved'; dirty = false; } catch { storageState = 'unavailable'; }
    publish('flush');
  }
  return {
    get: () => structuredClone(state),
    status: () => ({ storageState, dirty }),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    update(mutator, reason = 'change') {
      if (restoring) return;
      const next = structuredClone(state);
      mutator(next);
      const now = Math.max(Date.now(), next.createdAt);
      next.updatedAt = Math.max(now, state.updatedAt);
      const validated = validateSave(next);
      validated.journal = captureJournal(state, validated, now);
      state = validateSave(validated);
      dirty = true;
      publish(reason);
      clearTimeout(timer);
      timer = setTimeout(flush, 200);
    },
    flush,
    exportText() { flush(); return JSON.stringify(state, null, 2); },
    replace(raw) {
      const next = validateSave(raw);
      next.updatedAt = Math.max(Date.now(), next.createdAt, next.updatedAt);
      // Commit to disk before replacing the live state. A failed import is atomic.
      try { write(next); } catch { throw new Error('浏览器无法写入存档，导入未生效，当前进度没有改变。'); }
      clearTimeout(timer);
      timer = null;
      state = next;
      storageState = 'saved';
      dirty = false;
      publish('restore');
    },
    receiveExternal(text) {
      if (text === null) return;
      try {
        const next = parseBackup(text);
        if (next.updatedAt < state.updatedAt || dirty) return;
        clearTimeout(timer);
        state = next;
        storageState = 'saved';
        dirty = false;
        publish('restore');
      } catch { /* Never replace a valid session with an invalid external save. */ }
    },
    dispose() { clearTimeout(timer); listeners.clear(); },
  };
}
let browserStorage = null;
try { if (typeof window !== 'undefined') browserStorage = window.localStorage; } catch { /* Privacy settings must not prevent playing. */ }
export const store = createStore(browserStorage);
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => { if (event.key === STORAGE_KEY) store.receiveExternal(event.newValue); });
  window.addEventListener('pagehide', () => {
    document.dispatchEvent(new CustomEvent('arcade:before-export'));
    store.flush();
  });
}
