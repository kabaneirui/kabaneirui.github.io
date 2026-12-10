import { MUSIC_LIMITS, musicTitle, matchMusicTrack, validateMusicFiles } from './music.js';
export const MUSIC_DB = 'march-rabbit:music:v1';

/** Audio blobs live separately from the small, portable JSON game save. */
export function createMusicLibrary(indexedDB = null) {
  let dbPromise = null, memory = [], sessionOnly = false;
  const open = () => dbPromise ??= indexedDB ? new Promise((resolve, reject) => {
    const request = indexedDB.open(MUSIC_DB, 1);
    let failed = false;
    request.onupgradeneeded = () => request.result.createObjectStore('tracks', { keyPath: 'id' });
    request.onsuccess = () => {
      const db = request.result;
      if (failed) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => { failed = true; reject(request.error); };
    request.onblocked = () => { failed = true; reject(Error('音乐存储被其他标签页占用。')); };
  }) : Promise.reject(Error('本地音乐存储不可用。'));
  const valid = e => e && typeof e.id === 'string' && /^[a-zA-Z0-9:_-]{1,100}$/.test(e.id)
    && !['constructor', '__proto__', 'prototype'].includes(e.id)
    && ['title', 'artist'].every(key => typeof e[key] === 'string' && e[key].trim().length > 0
      && e[key].length <= 100 && !/[\u0000-\u001f\u007f]/.test(e[key]))
    && e.file instanceof Blob && e.file.size > 0 && e.file.size <= MUSIC_LIMITS.fileBytes;
  function clean(entries) {
    const unique = new Map();
    let bytes = 0;
    for (const e of entries) {
      if (!valid(e) || unique.has(e.id) || unique.size >= MUSIC_LIMITS.tracks
        || bytes + e.file.size > MUSIC_LIMITS.totalBytes) continue;
      bytes += e.file.size;
      unique.set(e.id, { id: e.id, title: e.title, artist: e.artist, file: e.file });
    }
    return [...unique.values()];
  }
  async function list() {
    if (sessionOnly) return { entries: [...memory], persistent: false };
    try {
      const db = await open();
      const entries = await new Promise((resolve, reject) => {
        const tx = db.transaction('tracks', 'readonly'), req = tx.objectStore('tracks').getAll();
        let result = [];
        req.onsuccess = () => { result = clean(req.result); };
        req.onerror = () => reject(req.error);
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? Error('音乐读取已中止。'));
      });
      memory = entries;
      return { entries: [...memory], persistent: true };
    } catch { return { entries: [...memory], persistent: false }; }
  }
  async function add(files, presets, targetId = null) {
    const current = await list(), entries = [...current.entries], incoming = [];
    if (targetId && files.length !== 1) throw Error('给指定曲目添加音频时，请只选择一个文件。');
    for (const file of files) {
      const matched = targetId ?? matchMusicTrack(file.name, presets), preset = presets.find(t => t.id === matched);
      const id = preset?.id ?? `local:${crypto.randomUUID()}`;
      const index = entries.findIndex(e => e.id === id);
      if (index >= 0) entries.splice(index, 1);
      incoming.push({ id, title: preset?.title ?? musicTitle(file.name), artist: preset?.artist ?? '本地音频', file });
    }
    validateMusicFiles(Array.from(files), entries);
    const unique = new Map(entries.map(e => [e.id, e]));
    for (const entry of incoming) unique.set(entry.id, entry);
    let persistent = current.persistent;
    if (persistent) try {
      const db = await open();
      await new Promise((resolve, reject) => {
        const tx = db.transaction('tracks', 'readwrite'), objectStore = tx.objectStore('tracks');
        for (const entry of incoming) objectStore.put(entry);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? Error('音乐保存已中止。'));
      });
    } catch { persistent = false; }
    // A later successful disk read must not replace audio imported into the fallback session.
    if (!persistent) sessionOnly = true;
    memory = [...unique.values()];
    return { entries: [...memory], persistent, added: incoming.map(e => e.id) };
  }
  return { list, add, async close() {
    if (dbPromise) try { (await dbPromise).close(); }
    catch { /* Unavailable storage already fell back to this session. */ }
  } };
}
