/** Pure viewport math shared by mouse, touch, keyboard, reload and resize. */
export const DEFAULT_COMPANION = Object.freeze({ x: 1, y: 1, minimized: false, size: 'normal', activity: 'free', chatter: true });
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
function limits(viewport, pet, margin = 12) {
  const left = Math.min(margin, Math.max(0, viewport.width - pet.width));
  const top = Math.min(margin, Math.max(0, viewport.height - pet.height));
  return { left, top, right: Math.max(left, viewport.width - pet.width - margin), bottom: Math.max(top, viewport.height - pet.height - margin) };
}
export function clampPetPoint(point, viewport, pet) {
  const edge = limits(viewport, pet);
  return { left: clamp(point.left, edge.left, edge.right), top: clamp(point.top, edge.top, edge.bottom) };
}
export function petPoint(preferences, viewport, pet) {
  const edge = limits(viewport, pet);
  return { left: edge.left + preferences.x * (edge.right - edge.left), top: edge.top + preferences.y * (edge.bottom - edge.top) };
}
export function petRatios(point, viewport, pet) {
  const edge = limits(viewport, pet);
  const safe = clampPetPoint(point, viewport, pet);
  return { x: edge.right === edge.left ? 1 : (safe.left - edge.left) / (edge.right - edge.left), y: edge.bottom === edge.top ? 1 : (safe.top - edge.top) / (edge.bottom - edge.top) };
}
export function isPetDrag(from, to) { return Math.hypot(to.x - from.x, to.y - from.y) >= 6; }
export function menuPoint(pet, menu, viewport) {
  const margin = 12;
  const gap = 10;
  const maxLeft = Math.max(margin, viewport.width - menu.width - margin);
  const maxTop = Math.max(margin, viewport.height - menu.height - margin);
  const above = pet.top - menu.height - gap;
  const below = pet.top + pet.height + gap;
  // Prefer the left side on a wide screen; otherwise sit above/below the pet.
  const side = pet.left - menu.width - gap;
  const right = pet.left + pet.width + gap;
  const hasSide = side >= margin || right + menu.width <= viewport.width - margin;
  return {
    left: clamp(hasSide ? side >= margin ? side : right : pet.left + pet.width - menu.width, margin, maxLeft),
    top: clamp(hasSide ? pet.top + pet.height - menu.height : above >= margin ? above : below, margin, maxTop),
  };
}

export function petOverlaps(point, pet, obstacle, gap = 8) {
  return point.left < obstacle.left + obstacle.width + gap && point.left + pet.width > obstacle.left - gap &&
    point.top < obstacle.top + obstacle.height + gap && point.top + pet.height > obstacle.top - gap;
}

/** A short, horizontal bottom-lane stroll. Never crosses a board/control. */
export function planPetWalk(point, viewport, pet, obstacles = [], direction = -1) {
  const bottom = petPoint({ x: 1, y: 1 }, viewport, pet).top;
  if (Math.abs(point.top - bottom) > 24 || obstacles.some((r) => petOverlaps(point, pet, r))) return null;
  for (const sign of [direction < 0 ? -1 : 1, direction < 0 ? 1 : -1]) {
    let distance = 0;
    for (let step = 4; step <= 112; step += 4) {
      const next = clampPetPoint({ left: point.left + sign * step, top: point.top }, viewport, pet);
      if (Math.abs(next.left - point.left) < step || obstacles.some((r) => petOverlaps(next, pet, r))) break;
      distance = step;
    }
    if (distance >= 36) return { from: { ...point }, to: { left: point.left + sign * distance, top: point.top }, direction: sign };
  }
  return null;
}

/** New lobby controls must also work on the first tap, before any game has focus. */
export function shouldYieldPet(point, pet, { busy = false, game = null, controls = [], opened = false, dragging = false, minimized = false } = {}) {
  if (opened || dragging || minimized) return false;
  const valid = rect => rect && rect.width > 0 && rect.height > 0;
  return controls.some(rect => valid(rect) && petOverlaps(point, pet, rect)) || Boolean(busy && valid(game) && petOverlaps(point, pet, game));
}
