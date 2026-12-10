import { store } from './store.js';
import { postcardModel, postcardFilename, renderPostcard } from './postcard.js?postcard-v2';
const $ = id => document.getElementById(id);
const dialog = $('postcard-dialog'), preview = $('postcard-preview'), download = $('postcard-download');
let request = 0, model = null, objectUrl = null, opener = null;
function releaseImage() {
  preview.hidden = true; preview.removeAttribute('src'); download.hidden = true; download.removeAttribute('href');
  if (objectUrl) { const url = objectUrl; objectUrl = null; setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
async function generate() {
  const token = ++request, snapshot = model;
  releaseImage(); $('postcard-retry').hidden = true;
  $('postcard-status').textContent = '小兔正在把这一段足迹装进明信片…';
  dialog.setAttribute('aria-busy', 'true');
  try {
    if (document.fonts?.ready) await document.fonts.ready;
    if (token !== request || !dialog.open) return;
    const blob = await renderPostcard(snapshot);
    if (token !== request || !dialog.open) return;
    objectUrl = URL.createObjectURL(blob); preview.src = objectUrl; preview.hidden = false;
    download.href = objectUrl; download.download = postcardFilename(snapshot); download.hidden = false;
    $('postcard-status').textContent = '做好啦。PNG 图片仅在本地生成；手机也可长按预览保存。';
  } catch (error) {
    if (token !== request || !dialog.open) return;
    $('postcard-status').textContent = error.message || '这次没能做出明信片，再试一次吧。';
    $('postcard-retry').hidden = false;
  } finally { if (token === request) dialog.setAttribute('aria-busy', 'false'); }
}
export function openPostcard(id, button) {
  try { model = postcardModel(store.get(), id); }
  catch (error) { $('journal-postcard-status').textContent = error.message; return; }
  opener = button;
  $('postcard-title').textContent = `${model.name}的纪念明信片`;
  $('postcard-caption').textContent = `${model.title} · ${model.date}`;
  preview.alt = `${model.name}的旅行明信片：${model.title}。${model.text} ${model.date}。`;
  dialog.showModal(); $('postcard-close').focus({ preventScroll: true });
  void generate();
}
$('postcard-close').addEventListener('click', () => dialog.close());
$('postcard-retry').addEventListener('click', () => { void generate(); });
download.addEventListener('click', () => { $('postcard-status').textContent = '已发起 PNG 下载。若未自动保存，可长按预览图片保存。'; });
dialog.addEventListener('close', () => {
  request++; releaseImage(); dialog.setAttribute('aria-busy', 'false');
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  else document.querySelector('[data-journal-filter][aria-pressed="true"]')?.focus({ preventScroll: true });
  opener = null;
});
