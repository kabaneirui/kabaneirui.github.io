import {mountPixelStickers} from './pixel-stickers-ui.js?stickers-v1';

// Saved viewport decorations belong to the whole page, not to the lazy paint editor.
// Both bootstrap and editor request the same instance for this document.
const instances = new WeakMap();
export function initStickerDesktop(doc = typeof document === 'undefined' ? null : document, options = {}) {
  if (!doc) return null;
  if (instances.has(doc)) return instances.get(doc);
  const root = doc.getElementById('pixel-stickers');
  const layer = doc.getElementById('sticker-layer');
  const dock = doc.getElementById('sticker-dock');
  if (!root || !layer || !dock) return null;
  const instance = mountPixelStickers(root, {...options, layer, dock});
  if (instance) instances.set(doc, instance);
  return instance;
}
