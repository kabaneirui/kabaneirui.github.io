import { createPixelTrail, pointerPreference, POINTER_EFFECTS_KEY } from './pointer-effects.js?pointer-fx-v1';
/** Decorative overlay; intentionally independent of the shared save/store modules. */
export function initPointerEffects({ document: doc = document, window: win = window } = {}) {
  const canvas = doc.getElementById('pointer-pixels'), toggle = doc.getElementById('pointer-effects-toggle');
  const label = doc.getElementById('pointer-effects-state'), status = doc.getElementById('pointer-effects-status');
  if (!canvas || !toggle || !label || !status) return null;
  let context = null;
  try { context = canvas.getContext('2d'); } catch { /* Older/private browsers keep a normal page. */ }
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  const mouse = win.matchMedia('(any-hover: hover) and (any-pointer: fine)');
  const trail = createPixelTrail(), listeners = [];
  let storage = null, enabled = true, frameId = null, width = 0, height = 0, dpr = 1, disposed = false;
  try { storage = win.localStorage; enabled = pointerPreference(storage.getItem(POINTER_EFFECTS_KEY)); } catch { /* Session-only fallback. */ }
  const gameOpen = () => { const player = doc.getElementById('arcade-player'); return player && !player.hidden; };
  const allowed = () => !disposed && !!context && enabled && !motion.matches && mouse.matches && !doc.hidden && doc.hasFocus() && !gameOpen() && !doc.querySelector('dialog[open]');
  const blocked = target => !target?.closest || !!target.closest('a, button, input, textarea, select, option, summary, [contenteditable]:not([contenteditable="false"]), [role="button"], [role="slider"], .lobby-card, #desktop-pet, #desktop-pet-menu, #pet-home, #music-corner, #pixel-doodle, #pixel-aquarium, dialog');
  function on(target, type, fn, options) { target.addEventListener(type, fn, options); listeners.push(() => target.removeEventListener(type, fn, options)); }
  function clear() {
    if (frameId !== null) win.cancelAnimationFrame(frameId);
    frameId = null; trail.reset();
    if (context && width && height) context.clearRect(0, 0, width, height);
    canvas.hidden = true;
  }
  function renderState(persisted = true) {
    toggle.disabled = !context;
    toggle.setAttribute('aria-pressed', String(enabled));
    label.textContent = !context ? '不可用' : !enabled ? 'OFF' : motion.matches ? '静态' : !mouse.matches ? '触屏' : 'ON';
    toggle.title = '移动鼠标留下短暂像素尾迹；空白处点击散开像素。游戏、输入和桌宠操作时避让。';
    status.textContent = !context ? '当前浏览器不支持像素尾迹，其他功能不受影响。' : !enabled ? '像素尾迹已关闭，保持原来的鼠标。' : motion.matches ? '已选择像素尾迹；系统减少动画已启用，当前不播放特效。' : !mouse.matches ? '已选择像素尾迹；触屏设备不播放鼠标特效。' : '像素尾迹已开启，移动鼠标或点击空白处试试。';
    if (!persisted) status.textContent += ' 浏览器无法保存这个偏好，仅本次有效。';
    if (!allowed()) clear();
  }
  function size() {
    const nextWidth = Math.max(1, Math.ceil(doc.documentElement.clientWidth || win.innerWidth));
    const nextHeight = Math.max(1, Math.ceil(win.innerHeight));
    const nextDpr = Math.min(2, Math.max(1, win.devicePixelRatio || 1));
    if (width === nextWidth && height === nextHeight && dpr === nextDpr) return;
    width = nextWidth; height = nextHeight; dpr = nextDpr;
    canvas.width = Math.ceil(width * dpr); canvas.height = Math.ceil(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0); context.imageSmoothingEnabled = false;
  }
  function frame(now) {
    frameId = null;
    if (!allowed()) { clear(); return; }
    const particles = trail.frame(now);
    context.clearRect(0, 0, width, height);
    if (!particles.length) { canvas.hidden = true; return; }
    for (const pixel of particles) {
      context.globalAlpha = pixel.alpha; context.fillStyle = pixel.color;
      context.fillRect(pixel.x, pixel.y, pixel.size, pixel.size);
    }
    context.globalAlpha = 1;
    frameId = win.requestAnimationFrame(frame);
  }
  function schedule() {
    size(); canvas.hidden = false;
    if (frameId === null) frameId = win.requestAnimationFrame(frame);
  }
  function pointer(event, burst = false) {
    if (!allowed() || event.pointerType !== 'mouse' || event.isPrimary === false || blocked(event.target) || !burst && event.buttons !== 0 || burst && event.button !== 0) { clear(); return; }
    const now = win.performance.now();
    if (burst ? trail.burst(event.clientX, event.clientY, now) : trail.move(event.clientX, event.clientY, now)) schedule();
  }
  on(doc, 'pointermove', event => pointer(event), { passive: true });
  on(doc, 'pointerdown', event => pointer(event, true), { passive: true });
  on(doc, 'pointerout', event => { if (!event.relatedTarget) clear(); }, { passive: true });
  on(doc, 'focusin', event => { if (blocked(event.target) || !allowed()) clear(); });
  for (const event of ['visibilitychange', 'arcade:game-change', 'scroll']) on(doc, event, clear, { passive: true });
  for (const event of ['blur', 'pagehide', 'resize']) on(win, event, clear, { passive: true });
  on(motion, 'change', () => renderState()); on(mouse, 'change', () => renderState());
  on(toggle, 'click', () => {
    enabled = !enabled; clear(); let persisted = false;
    try { storage?.setItem(POINTER_EFFECTS_KEY, enabled ? 'on' : 'off'); persisted = !!storage; } catch { /* Only this preference is affected. */ }
    renderState(persisted);
  });
  on(win, 'storage', event => { if (event.key === POINTER_EFFECTS_KEY || event.key === null) { enabled = pointerPreference(event.newValue); clear(); renderState(); } });
  renderState();
  return { dispose() { disposed = true; clear(); for (const remove of listeners) remove(); } };
}
if (typeof document !== 'undefined' && typeof window !== 'undefined') initPointerEffects();
