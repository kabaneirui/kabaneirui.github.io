import { WALK_FRAMES } from './companion-life.js';

// Visual-only mapping. Pose names, growth rules and version-1 saves are unchanged.
export const PIXEL_PET_POSES = Object.freeze([
  'idle', 'happy', 'feed', 'sleep', 'wash', 'drag',
  'blink', 'look', 'stretch', 'doze', ...WALK_FRAMES,
]);
export function pixelPetArt(pose) {
  const safePose = PIXEL_PET_POSES.includes(pose) ? pose : 'idle';
  return `/assets/arcade/pixel-pet/${safePose}.webp`;
}
