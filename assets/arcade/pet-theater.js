import { dailyAllowed, unitRandom } from './companion-life.js?pet-theater-v1';

/** Beijing's fixed artistic dayparts, not sunrise, weather or a pet-care clock. */
export const PET_THEATER_PLAYS = Object.freeze([
  { id: 'theater-morning', label: '早晨揉眼', period: '早晨', hours: '05:00–12:00', duration: 4500, line: '揉揉眼睛，把今天的第一缕阳光接住。', frames: [[0,'blink'],[650,'scratch-up'],[1350,'head-blink'],[2050,'stretch'],[3350,'happy'],[4250,'idle']] },
  { id: 'theater-afternoon', label: '午后玩耍', period: '午后', hours: '12:00–17:00', duration: 4800, line: '拍拍手，再和自己的小影子玩一会儿。', frames: [[0,'look'],[700,'happy'],[1500,'head-left'],[2400,'happy'],[3300,'head-right'],[4500,'idle']] },
  { id: 'theater-evening', label: '傍晚看风景', period: '傍晚', hours: '17:00–19:00', duration: 4600, line: '晚风轻轻的，陪你看看远处的小风景。', frames: [[0,'look'],[700,'peek-right'],[1800,'head-left'],[2800,'head-right'],[3700,'blink'],[4350,'idle']] },
  { id: 'theater-night', label: '夜里抱枕打盹', period: '夜间', hours: '19:00–次日05:00', duration: 5000, line: '抱住软软的小枕头，打个小盹就回来。', frames: [[0,'sit-open'],[850,'doze-down'],[1750,'doze'],[3100,'doze-down'],[4050,'blink'],[4700,'idle']] },
].map(play => Object.freeze({ ...play, frames: Object.freeze(play.frames.map(frame => Object.freeze(frame))) })));
export const PET_THEATER_FRAMES = Object.freeze(Object.fromEntries(PET_THEATER_PLAYS.map(play => [play.id, play.frames])));
export const PET_THEATER_DURATIONS = Object.freeze(Object.fromEntries(PET_THEATER_PLAYS.map(play => [play.id, play.duration])));
export const PET_THEATER_RULES = Object.freeze({ idle: 20000, chance: .22, cooldown: 600000 });
export function petTheaterPlay(id) { return PET_THEATER_PLAYS.find(play => play.id === id) ?? null; }
export function beijingTheaterTime(stamp = Date.now()) {
  if (!Number.isFinite(stamp)) return null;
  const date = new Date(stamp + 8 * 3600000);
  if (!Number.isFinite(date.getTime())) return null;
  const hour = date.getUTCHours();
  const index = hour >= 5 && hour < 12 ? 0 : hour >= 12 && hour < 17 ? 1 : hour >= 17 && hour < 19 ? 2 : 3;
  return { day: date.toISOString().slice(0, 10), hour, dayIndex: Math.floor(date.getTime() / 86400000), play: PET_THEATER_PLAYS[index] };
}
/** No timer, save or catch-up queue: sampled only at existing idle/music opportunities. */
export function createPetTheater({ now = () => performance.now(), wallNow = Date.now, random = Math.random } = {}) {
  const seen = new Map(); // At most four IDs, shared by daily and music playback in this page.
  let lastStarted = null;
  return {
    current: () => beijingTheaterTime(wallNow()),
    pick(context, { enabled = true, lastAction = null } = {}) {
      if (!enabled || !dailyAllowed(context) || context.dailyActive || context.speechActive || !Number.isFinite(context.idleMs) || context.idleMs < PET_THEATER_RULES.idle) return null;
      const time = now(), current = beijingTheaterTime(wallNow());
      if (!Number.isFinite(time) || !current || (lastStarted !== null && time - lastStarted < PET_THEATER_RULES.cooldown) || seen.get(current.play.id) >= current.dayIndex || current.play.id === lastAction) return null;
      return unitRandom(random) < PET_THEATER_RULES.chance ? current.play : null;
    },
    // Call only after actual automatic playback starts. Preview never consumes a turn.
    markStarted(id) {
      const current = beijingTheaterTime(wallNow()), time = now();
      if (!current || current.play.id !== id || !Number.isFinite(time) || seen.get(id) >= current.dayIndex) return false;
      seen.set(id, current.dayIndex); lastStarted = time; return true;
    },
  };
}
