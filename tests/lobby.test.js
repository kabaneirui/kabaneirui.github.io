import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { GAME_CATALOG, GAME_IDS, gameCard, continueGame, randomGame } from '../assets/arcade/arcade-catalog.js';
import { shouldYieldPet } from '../assets/arcade/companion-geometry.js';
import { createSave, validateSave } from '../assets/arcade/save-data.js';
import { createBreakout, launchBreakout, pauseBreakout } from '../assets/arcade/breakout.js';
import { createMining, startMining, miningLevel } from '../assets/arcade/mining.js';
import { createBrawl } from '../assets/arcade/brawl.js';
import { createBubble } from '../assets/arcade/bubble.js';
import { createCoop, startCoop, pauseCoop } from '../assets/arcade/coop.js';
import { createHuarong, movePiece, solveHuarong } from '../assets/arcade/huarong.js';
import { createLinkup } from '../assets/arcade/linkup.js';
import { createMaze, seededRandom } from '../assets/arcade/maze.js';
const fresh = () => createSave(0);
function mazeSnapshot(mode = 'walk', steps = 1) {
  const maze = createMaze(11, seededRandom(10));
  return { size: 11, cells: maze.cells, mode, phase: steps ? 'running' : 'ready', player: maze.start, steps, elapsedMs: steps * 100, trail: [], visited: [], roundId: 'test-maze' };
}
test('catalog has exactly ten original local covers and no network runtime assets', () => {
  assert.equal(GAME_IDS.length, 10);
  for (const game of GAME_IDS) {
    const card = gameCard(fresh(), game);
    assert.equal(card.continuing, false); assert.equal(card.action, '进去玩一会儿'); assert.equal(card.wins, 0);
    assert.ok(existsSync(new URL(`..${card.cover}`, import.meta.url))); assert.equal(GAME_CATALOG[game].name, card.name);
    const svg = readFileSync(new URL(`..${card.cover}`, import.meta.url), 'utf8'); assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/);
  }
});
test('initialized but untouched cabinets never pretend to be unfinished games', () => {
  const s = fresh(); s.games.maze = mazeSnapshot('draw', 0);
  s.games.huarong = { level: 'practice', pieces: createHuarong('practice'), steps: 0, elapsedMs: 0 };
  s.games.breakout = createBreakout(); s.games.mining = createMining(); s.games.coop = createCoop(); s.games.linkup = createLinkup('sprout', 'test'); s.games.bubble = createBubble(); s.games.brawl = createBrawl();
  assert.equal(continueGame(s), null); for (const game of GAME_IDS) assert.equal(gameCard(s, game).continuing, false);
});
test('manual maze progress continues but an automatic search is never advertised as resumable', () => {
  const s = fresh(); s.games.maze = mazeSnapshot(); assert.equal(gameCard(s, 'maze').continuing, true); assert.match(gameCard(s, 'maze').progress, /已走 1 步/);
  s.games.maze.mode = 'draw'; assert.equal(gameCard(s, 'maze').continuing, false);
  s.games.maze.mode = 'walk'; s.games.maze.phase = 'won'; assert.equal(gameCard(s, 'maze').continuing, false);
});
test('Huarong cards recognize real escaped boards, current layout and zero versus moved progress', () => {
  const s = fresh(), original = createHuarong('practice');
  s.games.huarong = { level: 'practice', pieces: original, steps: 0, elapsedMs: 0 }; assert.equal(gameCard(s, 'huarong').continuing, false);
  s.games.huarong.steps = 1; assert.equal(gameCard(s, 'huarong').continuing, true);
  for (const move of solveHuarong(original).path) s.games.huarong.pieces = movePiece(s.games.huarong.pieces, move.id, move.direction);
  s.stats.huarongBest.practice = 6; assert.equal(gameCard(s, 'huarong').action, '看看纪录 / 再挑战'); assert.match(gameCard(s, 'huarong').record, /6 步/);
});
test('breakout cards distinguish parked progress, running, lost and won without launching or resetting', () => {
  const s = fresh(); s.games.breakout = pauseBreakout(launchBreakout(createBreakout()));
  assert.equal(gameCard(s, 'breakout').continuing, true);
  s.games.breakout.phase = 'ready'; s.games.breakout.lives = 2; assert.equal(gameCard(s, 'breakout').continuing, true);
  for (const phase of ['lost', 'won']) { s.games.breakout.phase = phase; assert.equal(gameCard(s, 'breakout').continuing, false); assert.equal(gameCard(s, 'breakout').action, '看看纪录 / 再挑战'); }
  s.stats.breakoutBest = 260; assert.match(gameCard(s, 'breakout').record, /260/);
});
test('mining cleared stages are continuable, finished runs are not, and the place name is accurate', () => {
  const s = fresh(); s.games.mining = startMining(createMining()); assert.equal(gameCard(s, 'mining').continuing, true);
  s.games.mining.level = 2; s.games.mining.phase = 'cleared'; assert.equal(gameCard(s, 'mining').continuing, true); assert.match(gameCard(s, 'mining').progress, new RegExp(miningLevel(2).name)); assert.match(gameCard(s, 'mining').progress, /下一关/);
  s.games.mining.phase = 'lost'; assert.equal(gameCard(s, 'mining').continuing, false);
});
test('link-up card tracks pairs and zero-time best records without new-game side effects', () => {
  const s = fresh(); s.games.linkup = createLinkup('patch', 'test'); s.games.linkup.phase = 'paused'; s.games.linkup.pairs = 3; s.stats.linkupBest.patch = 0;
  assert.equal(gameCard(s, 'linkup').continuing, true); assert.match(gameCard(s, 'linkup').progress, /3 \/ 18/); assert.match(gameCard(s, 'linkup').record, /00:00/);
  s.games.linkup.phase = 'won'; assert.equal(gameCard(s, 'linkup').continuing, false);
});
test('co-op card includes current stage, gems and preserved retries', () => {
  const s = fresh(); s.games.coop = pauseCoop(startCoop(createCoop('workshop'))); assert.equal(gameCard(s, 'coop').continuing, true); assert.match(gameCard(s, 'coop').progress, /蘑菇工坊/);
  s.games.coop.phase = 'ready'; s.games.coop.retries = 1; assert.equal(gameCard(s, 'coop').continuing, true);
  s.games.coop.phase = 'won'; assert.equal(gameCard(s, 'coop').continuing, false);
});
test('continue prioritizes the last selected unfinished game, falls back safely and never changes save data', () => {
  const s = fresh(); s.games.maze = mazeSnapshot(); s.games.coop = pauseCoop(startCoop(createCoop())); s.settings.activeGame = 'coop';
  const before = structuredClone(s); assert.equal(continueGame(s).game, 'coop'); assert.deepEqual(s, before);
  s.settings.activeGame = 'mining'; assert.equal(continueGame(s).game, 'maze');
});
test('all random selections are in range; selection never accepts invalid random values', () => {
  for (let i = 0; i < GAME_IDS.length; i++) assert.equal(randomGame(() => (i + .5) / GAME_IDS.length), GAME_IDS[i]);
  assert.equal(randomGame(() => 0), 'maze'); assert.equal(randomGame(() => .999999), 'minesweeper');
  for (const n of [-1, 1, Infinity, NaN, '0']) assert.throws(() => randomGame(() => n));
  assert.throws(() => gameCard(fresh(), 'constructor'));
});
test('lobby and random card models are pure for a fully validated real save', () => {
  const s = fresh(); s.games.breakout = pauseBreakout(launchBreakout(createBreakout())); s.games.coop = pauseCoop(startCoop(createCoop()));
  const clean = validateSave(s), before = structuredClone(clean);
  for (const game of GAME_IDS) gameCard(clean, game); continueGame(clean); randomGame(() => .4); assert.deepEqual(clean, before);
});
test('HTML exposes accessible lobby, resume, return, focus, scrapbook and each original cabinet', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="arcade-player" hidden/); assert.match(html, /id="maze-game" hidden/);
  for (const game of GAME_IDS) { assert.match(html, new RegExp(`id="lobby-open-${game}"`)); assert.match(html, new RegExp(`data-lobby-game="${game}"`)); }
  for (const id of ['arcade', 'arcade-lobby', 'lobby-continue-button', 'lobby-random', 'arcade-back', 'player-focus', 'travel-journal', 'journal-page', 'journal-empty']) assert.ok(html.includes(`id="${id}"`));
  assert.match(html, /aria-label="手帐分类"/); assert.match(html, /data-journal-filter="collection"/);
});

test('pet yields on the first tap over lobby or journal controls, without changing its placement', () => {
  const point={left:20,top:20}, pet={width:100,height:100}, before=structuredClone(point), button={left:60,top:70,width:100,height:44};
  assert.equal(shouldYieldPet(point,pet,{controls:[button]}),true);assert.deepEqual(point,before);
  assert.equal(shouldYieldPet(point,pet,{controls:[{left:300,top:20,width:100,height:44}]}),false);
  assert.equal(shouldYieldPet(point,pet,{controls:[{left:20,top:20,width:0,height:0}]}),false);
});
test('pet still yields over active cabinets but never hides during drag or an open care menu', () => {
  const point={left:20,top:20}, pet={width:100,height:100}, game={left:10,top:10,width:250,height:250};
  assert.equal(shouldYieldPet(point,pet,{game,busy:true}),true);assert.equal(shouldYieldPet(point,pet,{game,busy:false}),false);
  for(const flag of ['opened','dragging','minimized'])assert.equal(shouldYieldPet(point,pet,{controls:[game],game,busy:true,[flag]:true}),false);
});
