/** Local-only keepsakes. The renderer reads a snapshot; it never changes a save. */
import { JOURNAL_DEFINITIONS, journalDate } from './journal.js';
import { validName } from './save-data.js';

export const POSTCARD_SIZE = Object.freeze({ width: 1200, height: 900 });
export const POSTCARD_MASCOT = '/assets/arcade/pet-art/idle.webp';
const palettes = Object.freeze({
  game: Object.freeze({ paper: '#f3f5e9', accent: '#42634d', soft: '#dce7ce', label: '游戏冒险', note: '把冒险装进口袋，下次再出发。' }),
  company: Object.freeze({ paper: '#fbf1e1', accent: '#795a44', soft: '#efdac0', label: '日常陪伴', note: '不用赶路，有你陪着就很好。' }),
  collection: Object.freeze({ paper: '#f3edf7', accent: '#715681', soft: '#e1d4eb', label: '收到的礼物', note: '小小的礼物，慢慢收藏。' }),
});

export function postcardModel(save, id) {
  if (!save || !validName(save.pet?.name) || !Array.isArray(save.journal?.entries)) throw Error('小兔的手帐还没有准备好。');
  const entry = save.journal.entries.find(item => item?.id === id);
  if (!entry || !Object.hasOwn(JOURNAL_DEFINITIONS, id)) throw Error('这段足迹已经不在当前手帐里了。');
  if (entry.at !== null && (!Number.isSafeInteger(entry.at) || entry.at < 0 || entry.at > 8640000000000000)) throw Error('这段足迹的日期不正确。');
  const definition = JOURNAL_DEFINITIONS[id];
  // Use authored definitions, not imported image paths or arbitrary text.
  return Object.freeze({ id, name: save.pet.name, at: entry.at, date: journalDate(entry.at), ...definition, palette: palettes[definition.category] });
}

export function postcardFilename(model) {
  const name = model.name.replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/[. ]+$/g, '') || '小兔';
  const date = model.at === null ? '日期未记录' : model.date.replace(/[^\p{L}\p{N}-]/gu, '');
  return `三月兔-${name}-${model.id.replace(/:/g, '-')}-${date}.png`;
}

const graphemes = text => typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter('zh-CN', { granularity: 'grapheme' }).segment(text)].map(item => item.segment) : Array.from(text);
const noLineStart = /^[，。！？、：；）》】」』,.!?;:]/;
/** Width-aware CJK wrapping, preserving emoji and explicit line breaks. */
export function wrapPostcardText(text, maxWidth, measure) {
  if (typeof text !== 'string' || !Number.isFinite(maxWidth) || maxWidth <= 0 || typeof measure !== 'function') throw Error('明信片文字布局不正确。');
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = [];
    for (const letter of graphemes(paragraph)) {
      if (line.length && measure(line.join('') + letter) > maxWidth) {
        let carry = '';
        // Carry the final grapheme with closing punctuation to avoid a dangling comma.
        if (noLineStart.test(letter) && line.length > 1) carry = line.pop();
        lines.push(line.join('')); line = carry ? [carry] : [];
      }
      line.push(letter);
    }
    lines.push(line.join(''));
  }
  return lines;
}

function rounded(ctx, x, y, width, height, radius, fill, stroke = null) {
  ctx.beginPath(); ctx.moveTo(x + radius, y); ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius); ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height); ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius); ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}
const font = (ctx, size, weight = 400) => { ctx.font = `${weight} ${size}px "PingFang SC", "Microsoft YaHei", sans-serif`; };
function textBlock(ctx, text, x, y, width, size, lineHeight, weight = 400) {
  font(ctx, size, weight);
  const lines = wrapPostcardText(text, width, value => ctx.measureText(value).width);
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], x, y + i * lineHeight);
  return y + lines.length * lineHeight;
}
function containImage(ctx, image, x, y, width, height) {
  const naturalWidth = image.naturalWidth ?? image.width, naturalHeight = image.naturalHeight ?? image.height;
  if (!(naturalWidth > 0 && naturalHeight > 0)) throw Error('小兔素材未能打开，请再试一次。');
  const scale = Math.min(width / naturalWidth, height / naturalHeight), w = naturalWidth * scale, h = naturalHeight * scale;
  ctx.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
}

/** Draw in fixed logical pixels; callers can preview the exact same PNG they download. */
export function drawPostcard(ctx, model, { illustration, mascot }) {
  const { width, height } = POSTCARD_SIZE, p = model.palette;
  ctx.save(); ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.lineWidth = 2;
  ctx.fillStyle = p.paper; ctx.fillRect(0, 0, width, height);
  rounded(ctx, 28, 28, width - 56, height - 56, 26, null, p.soft);
  ctx.fillStyle = p.accent; font(ctx, 18, 500); ctx.fillText('LITTLE PAWS / LITTLE MEMORIES', 72, 76);
  textBlock(ctx, `${model.name}的旅行明信片`, 70, 112, 830, 42, 54, 600);
  rounded(ctx, 998, 70, 126, 126, 8, '#fffaf3', p.soft);
  containImage(ctx, mascot, 1010, 79, 102, 102);
  ctx.fillStyle = p.accent; font(ctx, 12, 500); ctx.fillText('LITTLE ARCADE', 996, 205);
  ctx.strokeStyle = p.soft; ctx.beginPath(); ctx.moveTo(72, 238); ctx.lineTo(1128, 238); ctx.stroke();

  rounded(ctx, 72, 290, 382, 346, 20, '#fffcf5', p.soft);
  if (model.category === 'game') {
    containImage(ctx, illustration, 88, 304, 350, 260);
    containImage(ctx, mascot, 332, 528, 112, 108);
  } else containImage(ctx, illustration, 99, 302, 328, 320);
  ctx.fillStyle = p.accent; font(ctx, 19, 500); ctx.fillText(p.note, 74, 662);

  rounded(ctx, 516, 280, 146, 36, 9, p.soft);
  ctx.fillStyle = p.accent; font(ctx, 18, 500); ctx.fillText(p.label, 535, 289);
  const titleEnd = textBlock(ctx, model.title, 516, 344, 590, 43, 57, 600);
  ctx.fillStyle = '#626a5b'; textBlock(ctx, model.text, 516, titleEnd + 23, 590, 27, 43);
  ctx.fillStyle = p.accent; font(ctx, 22, 500); ctx.fillText(model.date, 516, 698);
  ctx.strokeStyle = p.soft; ctx.beginPath(); ctx.moveTo(72, 764); ctx.lineTo(1128, 764); ctx.stroke();
  ctx.fillStyle = '#737566'; font(ctx, 20); ctx.fillText('三月兔的街机角 · 给生活按一下暂停键', 72, 797);
  font(ctx, 16); ctx.fillText('一段小足迹，不必和别人比较。', 72, 835);
  ctx.textAlign = 'right'; font(ctx, 16); ctx.fillText('仅保存在你的手中 ♡', 1128, 813);
  ctx.restore();
}

/** The only URLs requested are the canonical, same-origin illustration assets. */
const imageCache = new Map();
export function loadPostcardImage(src) {
  const allowed = src === POSTCARD_MASCOT || Object.values(JOURNAL_DEFINITIONS).some(item => item.image === src);
  if (!allowed) return Promise.reject(Error('这张图片不是手帐里的本地素材。'));
  if (imageCache.has(src)) return imageCache.get(src);
  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    const finish = (error) => { clearTimeout(timer); image.onload = image.onerror = null; if (error) reject(error); else resolve(image); };
    const timer = setTimeout(() => finish(Error('素材打开得有点慢，请稍后再试。')), 8000);
    image.onload = () => finish(image.naturalWidth > 0 ? null : Error('小兔素材未能打开，请再试一次。'));
    image.onerror = () => finish(Error('小兔素材未能打开，请再试一次。'));
    image.src = src;
  });
  imageCache.set(src, promise);
  promise.catch(() => { if (imageCache.get(src) === promise) imageCache.delete(src); });
  return promise;
}

export async function renderPostcard(model, { createCanvas = () => document.createElement('canvas'), loadImage = loadPostcardImage } = {}) {
  const [illustration, mascot] = await Promise.all([loadImage(model.image), loadImage(POSTCARD_MASCOT)]);
  const canvas = createCanvas(); canvas.width = POSTCARD_SIZE.width; canvas.height = POSTCARD_SIZE.height;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.toBlob !== 'function') throw Error('这个浏览器暂时不能制作图片；你的手帐和进度仍然好好留着。');
  drawPostcard(ctx, model, { illustration, mascot });
  return new Promise((resolve, reject) => {
    try { canvas.toBlob(blob => blob && blob.type === 'image/png' && blob.size > 0 ? resolve(blob) : reject(Error('图片没有保存成功，请再试一次。')), 'image/png'); }
    catch { reject(Error('图片没有保存成功，请再试一次。')); }
  });
}
