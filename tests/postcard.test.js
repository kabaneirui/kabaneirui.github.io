import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSave, validateSave } from '../assets/arcade/save-data.js';
import { JOURNAL_DEFINITIONS } from '../assets/arcade/journal.js';
import { postcardModel, postcardFilename, wrapPostcardText, drawPostcard, renderPostcard, loadPostcardImage, POSTCARD_SIZE, POSTCARD_MASCOT } from '../assets/arcade/postcard.js';
const fresh = () => createSave(1000);
const knownModel = () => postcardModel(fresh(), 'arrival');
function fakeContext() {
  const calls = [], ctx = { calls, font: '20px sans-serif', textAlign: 'left', textBaseline: 'top' };
  for (const method of ['save','restore','beginPath','moveTo','lineTo','quadraticCurveTo','closePath','fill','stroke','fillRect','drawImage']) ctx[method] = (...args) => calls.push({ method, args });
  ctx.measureText = text => ({ width: Array.from(text).length * Number(ctx.font.match(/(\d+)px/)[1]) });
  ctx.fillText = (text, x, y) => calls.push({ method: 'fillText', text, x, y, width: ctx.measureText(text).width, size: Number(ctx.font.match(/(\d+)px/)[1]), align: ctx.textAlign });
  return ctx;
}
const assets = { illustration: { naturalWidth: 280, naturalHeight: 160 }, mascot: { naturalWidth: 420, naturalHeight: 420 } };
const png = () => new Blob(['png-test'], { type: 'image/png' });
function canvasWith(ctx = fakeContext(), encode = callback => callback(png())) { return { getContext: () => ctx, toBlob: encode }; }

test('postcard uses an isolated journal snapshot and does not alter pet, games, records or dates', () => {
  const s = fresh(); s.pet.name = '糯米'; const before = structuredClone(s), model = postcardModel(s, 'arrival');
  assert.equal(model.name, '糯米'); assert.equal(model.image, POSTCARD_MASCOT); assert.equal(model.at, 1000);
  assert.equal(Object.isFrozen(model), true); assert.equal(Object.isFrozen(model.palette), true);
  assert.deepEqual(s, before); assert.deepEqual(validateSave(s), validateSave(before));
});
test('undated memories remain explicitly undated in both the image copy and filename', () => {
  const s = fresh(); s.pet.care.feed = 1; s.journal.entries.push({ id: 'care:feed', at: null });
  const model = postcardModel(s, 'care:feed'); assert.equal(model.at, null); assert.equal(model.date, '早些时候 · 日期未记录');
  assert.match(postcardFilename(model), /日期未记录\.png$/);
});
test('postcards use canonical authored text and local artwork, never arbitrary imported fields', () => {
  const s = fresh(); Object.assign(s.journal.entries[0], { title: '<script>', text: 'bad', image: 'https://bad.example/track' });
  const model = postcardModel(s, 'arrival'); assert.equal(model.title, JOURNAL_DEFINITIONS.arrival.title); assert.equal(model.image, POSTCARD_MASCOT);
  assert.doesNotMatch(model.text, /bad|script/);
});
test('missing, deleted, malformed and unknown memories cannot be made into cards', () => {
  for (const id of ['constructor', '__proto__', 'missing', 'care:feed']) assert.throws(() => postcardModel(fresh(), id));
  for (const s of [null, {}, { pet: { name: '' }, journal: { entries: [] } }]) assert.throws(() => postcardModel(s, 'arrival'));
  for (const at of [undefined, -1, 1.5, '1000', Infinity, 8640000000000001]) { const s = fresh(); s.journal.entries[0].at = at; assert.throws(() => postcardModel(s, 'arrival')); }
});
test('filenames are local PNG names, strip path and bidi controls, and do not invent current dates', () => {
  const model = { ...knownModel(), name: '../<>:"\\|?*.', at: null, date: '日期未记录' };
  const name = postcardFilename(model); assert.equal(name, '三月兔-小兔-arrival-日期未记录.png'); assert.doesNotMatch(name, /[<>:"/\\|?*]/);
  assert.doesNotMatch(postcardFilename({ ...model, name: '糯米\u202e' }), /\u202e/);
  assert.match(postcardFilename(knownModel()), /1970年.*\.png$/);
});
test('text layout wraps by measured width, handles empty paragraphs and rejects invalid inputs', () => {
  const measure = text => Array.from(text).length * 10;
  assert.deepEqual(wrapPostcardText('小兔你好', 20, measure), ['小兔','你好']);
  assert.deepEqual(wrapPostcardText('小兔\n\n你好', 40, measure), ['小兔','','你好']);
  for (const width of [0, -1, Infinity, NaN]) assert.throws(() => wrapPostcardText('a', width, measure));
  assert.throws(() => wrapPostcardText(null, 20, measure)); assert.throws(() => wrapPostcardText('a', 20, null));
});
test('text wrapping avoids leading punctuation and preserves multi-codepoint emoji', () => {
  const measure = text => [...new Intl.Segmenter('zh-CN', { granularity:'grapheme' }).segment(text)].length * 10;
  assert.deepEqual(wrapPostcardText('小兔，你好。', 20, measure), ['小','兔，','你','好。']);
  assert.deepEqual(wrapPostcardText('🐰👩‍👩‍👧‍👦你好', 20, measure), ['🐰👩‍👩‍👧‍👦','你好']);
});
test('all 31 authored memories fit the postcard body with a maximum-length nickname', () => {
  for (const [id, definition] of Object.entries(JOURNAL_DEFINITIONS)) {
    const s = fresh(); s.pet.name = '兔'.repeat(12); s.journal.entries = [{ id, at: null }];
    const model = postcardModel(s, id), ctx = fakeContext(); drawPostcard(ctx, model, assets);
    const texts = ctx.calls.filter(call => call.method === 'fillText');
    for (const call of texts) {
      assert.ok(call.align === 'right' ? call.x - call.width >= 28 : call.x + call.width <= 1172, `${id}: ${call.text} horizontal overflow`);
      assert.ok(call.y + call.size <= 872, `${id}: vertical overflow`);
    }
    const body = texts.filter(call => call.x === 516 && call.size === 27);
    assert.ok(body.every(call => call.y + call.size < 698), `${definition.title}: body collides with date`);
  }
});
test('renderer draws authored illustration and mascot without distorting their aspect ratios', () => {
  const ctx = fakeContext(); drawPostcard(ctx, knownModel(), assets);
  const images = ctx.calls.filter(call => call.method === 'drawImage'); assert.equal(images.length, 2);
  for (const { args: [image,,,w,h] } of images) assert.ok(Math.abs(w / h - image.naturalWidth / image.naturalHeight) < 1e-8);
  assert.throws(() => drawPostcard(fakeContext(), knownModel(), { illustration: { naturalWidth:0, naturalHeight:1 }, mascot:assets.mascot }));
});
test('PNG creation uses fixed dimensions, canonical same-origin image requests and remains pure', async () => {
  const s = fresh(), before = structuredClone(s), requested = [], canvas = canvasWith();
  const result = await renderPostcard(postcardModel(s, 'arrival'), { createCanvas:()=>canvas, loadImage:async src => { requested.push(src); return assets.mascot; } });
  assert.equal(canvas.width, POSTCARD_SIZE.width); assert.equal(canvas.height, POSTCARD_SIZE.height);
  assert.equal(result.type, 'image/png'); assert.ok(result.size > 0); assert.deepEqual(requested, [POSTCARD_MASCOT,POSTCARD_MASCOT]); assert.deepEqual(s,before);
});
test('asset failures and unsupported canvases fail clearly instead of exporting an incomplete image', async () => {
  await assert.rejects(renderPostcard(knownModel(), { loadImage:async()=>{throw Error('asset failed');} }), /asset failed/);
  await assert.rejects(renderPostcard(knownModel(), { loadImage:async()=>assets.mascot, createCanvas:()=>({getContext:()=>null}) }), /暂时不能/);
  await assert.rejects(renderPostcard(knownModel(), { loadImage:async()=>assets.mascot, createCanvas:()=>({getContext:()=>fakeContext()}) }), /暂时不能/);
});
test('failed, empty or wrongly typed encodings never become a downloadable PNG', async () => {
  for (const encode of [callback=>callback(null), callback=>callback(new Blob([],{type:'image/png'})), callback=>callback(new Blob(['x'],{type:'image/jpeg'})), ()=>{throw Error('tainted');}]) {
    await assert.rejects(renderPostcard(knownModel(), { loadImage:async()=>assets.mascot, createCanvas:()=>canvasWith(fakeContext(),encode) }), /没有保存成功/);
  }
});
test('untrusted URLs are refused before creating an image or making a network request', async () => {
  for (const src of ['https://evil.example/a.png','//evil.example/a.png','data:image/png,abc','/assets/arcade/../secret.png',POSTCARD_MASCOT+'?tracking=1']) await assert.rejects(loadPostcardImage(src), /不是手帐里的本地素材/);
});
test('postcard UI provides a real preview, explicit download, retry, status and accessible close without changing saves', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url),'utf8');
  for (const id of ['postcard-dialog','postcard-title','postcard-caption','postcard-preview','postcard-download','postcard-retry','postcard-close','postcard-status','journal-postcard-status']) assert.ok(html.includes(`id="${id}"`));
  assert.match(html, /aria-label="关闭明信片预览"/); assert.match(html, /id="postcard-download"[^>]*download/);
  const ui = readFileSync(new URL('../assets/arcade/postcard-ui.js', import.meta.url),'utf8');
  assert.doesNotMatch(ui, /store\.(update|replace)|localStorage|fetch\(|innerHTML|navigator\.share/);
  assert.match(ui, /token !== request/); assert.match(ui, /revokeObjectURL/); assert.match(ui, /opener\?\.isConnected/);
});

test('local image loading shares successful requests and cleans failed requests for a retry', async t => {
  const previous = globalThis.Image; t.after(() => { if (previous === undefined) delete globalThis.Image; else globalThis.Image = previous; });
  let requests = 0, fail = false;
  globalThis.Image = class {
    naturalWidth = 64; naturalHeight = 64;
    set src(_value) { requests++; queueMicrotask(() => fail ? this.onerror?.() : this.onload?.()); }
  };
  const src = JOURNAL_DEFINITIONS['care:rest'].image;
  const first = loadPostcardImage(src), second = loadPostcardImage(src);
  assert.equal(first, second); assert.equal(await first, await second); assert.equal(requests, 1);
  fail = true; const retrySrc = JOURNAL_DEFINITIONS['care:wash'].image;
  await assert.rejects(loadPostcardImage(retrySrc), /未能打开/); assert.equal(requests, 2);
  fail = false; const retried = await loadPostcardImage(retrySrc); assert.equal(retried.naturalWidth, 64); assert.equal(requests, 3);
});
test('journal layout changes tell the companion to yield to newly positioned keepsake buttons', () => {
  const ui = readFileSync(new URL('../assets/arcade/journal-ui.js', import.meta.url), 'utf8');
  const companion = readFileSync(new URL('../assets/arcade/pet-companion.js', import.meta.url), 'utf8');
  assert.match(ui, /dispatchEvent\(new Event\('arcade:journal-change'\)\)/);
  assert.match(companion, /addEventListener\('arcade:journal-change'.*updateYield\(\)/);
});
