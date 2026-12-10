/** Bounded, short-lived mosaic particles. No DOM, random timers or game state. */
export const PIXEL_TRAIL = Object.freeze({ max: 64, lifetime: 480, spacing: 12, interval: 18, burstCooldown: 180, grid: 4 });
export const PIXEL_COLORS = Object.freeze(['#74e5eb', '#be9bff', '#ff86c8', '#eee8ff']);
export const POINTER_EFFECTS_KEY = 'march-rabbit:pointer-pixels:v1';
export const pointerPreference = value => value !== 'off';
const valid = (x, y, now) => [x, y, now].every(Number.isFinite) && now >= 0;
const snap = value => Math.round(value / PIXEL_TRAIL.grid) * PIXEL_TRAIL.grid;
export function createPixelTrail() {
  let particles = [], last = null, lastBurst = -Infinity, serial = 0;
  const add = (x, y, now, vx = 0, vy = -10, burst = false) => {
    const id = serial++;
    particles.push({ x: snap(x), y: snap(y), born: now, vx, vy, size: burst ? 6 : id % 3 === 0 ? 8 : 4, color: PIXEL_COLORS[id % PIXEL_COLORS.length] });
    if (particles.length > PIXEL_TRAIL.max) particles.splice(0, particles.length - PIXEL_TRAIL.max);
  };
  return {
    move(x, y, now) {
      if (!valid(x, y, now) || last && now < last.now) return false;
      if (last && (now - last.now < PIXEL_TRAIL.interval || Math.hypot(x - last.x, y - last.y) < PIXEL_TRAIL.spacing)) return false;
      const distance = last ? Math.hypot(x - last.x, y - last.y) : 0;
      const count = last && distance <= 120 ? Math.min(3, Math.floor(distance / PIXEL_TRAIL.spacing)) : 1;
      for (let i = 0; i < count; i++) {
        const progress = (i + 1) / count;
        const px = last && distance <= 120 ? last.x + (x - last.x) * progress : x;
        const py = last && distance <= 120 ? last.y + (y - last.y) * progress : y;
        // Offset from the actual pointer; never replace or obscure the native cursor.
        add(px - 10 + (serial % 2 ? 4 : -4), py + 12, now);
      }
      last = { x, y, now }; return true;
    },
    burst(x, y, now) {
      if (!valid(x, y, now) || now - lastBurst < PIXEL_TRAIL.burstCooldown) return false;
      lastBurst = now;
      for (const [dx, dy] of [[-1,-1],[0,-1],[1,-1],[-1,1],[0,1],[1,1]]) add(x + dx * 8, y + dy * 8, now, dx * 36, dy * 36, true);
      return true;
    },
    frame(now) {
      if (!Number.isFinite(now)) return [];
      particles = particles.filter(p => now >= p.born && now - p.born < PIXEL_TRAIL.lifetime);
      return particles.map(p => {
        const age = (now - p.born) / PIXEL_TRAIL.lifetime;
        return { x: snap(p.x + p.vx * age), y: snap(p.y + p.vy * age), size: p.size, color: p.color, alpha: .55 * (1 - age) ** 2 };
      });
    },
    reset() { particles = []; last = null; lastBurst = -Infinity; },
  };
}
