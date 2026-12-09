import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINK_LEVELS, MAX_LINK_TIME, linkLevel, linkPoint, createLinkup, findLinkPath, findLinkPair, linkSolution, startLinkup, pauseLinkup, stepLinkup, selectLinkTile, hintLinkup, shuffleLinkup, validateLinkup, resumeLinkupSnapshot, formatLinkTime } from '../assets/arcade/linkup.js';
import { seededRandom } from '../assets/arcade/maze.js';
import { createSave, validateSave, parseBackup, rewardCompletion } from '../assets/arcade/save-data.js';
import { createStore, STORAGE_KEY } from '../assets/arcade/store.js';
const empty = (level = 'sprout') => Array(linkLevel(level).cols * linkLevel(level).rows).fill(0);
const blocked = [1, 2, 3, 4, 2, 1, 4, 3, 3, 4, 1, 2, 4, 3, 2, 1];
function playPair(state, pair = findLinkPair(state.cells, state.level)) {
  return selectLinkTile(selectLinkTile(state, pair.first).state, pair.second).state;
}
function complete(level = 'sprout') {
  let state = createLinkup(level, 'linkup-test', seededRandom(42));
  while (state.phase !== 'won') state = playPair(state);
  return state;
}
const win = (save, level = 'sprout', id = `linkup-${level}`, time = 12000) => rewardCompletion(save, { game: 'linkup', roundId: id, puzzleKey: `linkup:${level}`, level, steps: linkLevel(level).cols * linkLevel(level).rows / 2, elapsedMs: time });
function memoryStorage() { const items = new Map(); return { getItem: key => items.get(key) ?? null, setItem: (key, value) => items.set(key, value) }; }
function checkPath(cells, level, first, second, path) {
  const { rows, cols } = linkLevel(level);
  assert.ok(path.length >= 2 && path.length <= 4);
  assert.deepEqual(path[0], linkPoint(first, level)); assert.deepEqual(path.at(-1), linkPoint(second, level));
  const visited = new Set([`${path[0].row}:${path[0].col}`]);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]; assert.ok(a.row === b.row || a.col === b.col);
    const dr = Math.sign(b.row - a.row), dc = Math.sign(b.col - a.col);
    for (let row = a.row + dr, col = a.col + dc; ; row += dr, col += dc) {
      assert.ok(row >= 0 && row <= rows + 1 && col >= 0 && col <= cols + 1);
      const key = `${row}:${col}`; assert.equal(visited.has(key), false); visited.add(key);
      if (row >= 1 && row <= rows && col >= 1 && col <= cols) {
        const index = (row - 1) * cols + col - 1; assert.ok(!cells[index] || index === second);
      }
      if (row === b.row && col === b.col) break;
    }
  }
}
/** Independent direction-aware breadth-first oracle for route existence. */
function oracle(cells, level, first, second) {
  if (first === second || !cells[first] || cells[first] !== cells[second]) return false;
  const { rows, cols } = linkLevel(level), start = linkPoint(first, level), end = linkPoint(second, level);
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]], queue = [{ ...start, direction: -1, turns: 0 }], seen = new Set();
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (current.row === end.row && current.col === end.col) return true;
    directions.forEach(([dr, dc], direction) => {
      const row = current.row + dr, col = current.col + dc, turns = current.turns + (current.direction < 0 || current.direction === direction ? 0 : 1);
      if (turns > 2 || row < 0 || row > rows + 1 || col < 0 || col > cols + 1) return;
      const index = (row - 1) * cols + col - 1;
      if (row >= 1 && row <= rows && col >= 1 && col <= cols && cells[index] && index !== second) return;
      const key = `${row}:${col}:${direction}:${turns}`;
      if (!seen.has(key)) { seen.add(key); queue.push({ row, col, direction, turns }); }
    });
  }
  return false;
}

test('three layouts use even sizes, distinct tile budgets and safe names', () => {
  assert.deepEqual(Object.keys(LINK_LEVELS), ['sprout', 'patch', 'garden']);
  assert.deepEqual(Object.values(LINK_LEVELS).map(l => [l.cols, l.rows, l.kinds]), [[4, 4, 4], [6, 6, 6], [6, 8, 8]]);
  assert.throws(() => linkLevel('unknown')); assert.throws(() => linkLevel('__proto__'));
});
test('straight paths prefer zero turns and never wrap rows', () => {
  const cells = empty(); cells[0] = cells[3] = 1;
  assert.deepEqual(findLinkPath(cells, 'sprout', 0, 3), [{ row: 1, col: 1 }, { row: 1, col: 4 }]);
  cells[0] = cells[3] = 0; cells[3] = cells[4] = 1;
  const path = findLinkPath(cells, 'sprout', 3, 4); assert.ok(path.length > 2); checkPath(cells, 'sprout', 3, 4, path);
});
test('one-bend corners are usable only if the corner and both legs are empty', () => {
  const cells = empty(); cells[0] = cells[5] = 1;
  assert.equal(findLinkPath(cells, 'sprout', 0, 5).length, 3);
  cells[1] = 2; const path = findLinkPath(cells, 'sprout', 0, 5);
  assert.deepEqual(path[1], { row: 2, col: 1 }); checkPath(cells, 'sprout', 0, 5, path);
});
test('two-bend interior routes and all four outside edges are supported', () => {
  for (const [first, second, obstacle, outside] of [[0, 3, 1, 'top'], [12, 15, 13, 'bottom'], [0, 12, 4, 'left'], [3, 15, 7, 'right']]) {
    const cells = Array(16).fill(2); cells[first] = cells[second] = 1; cells[obstacle] = 3;
    const path = findLinkPath(cells, 'sprout', first, second); assert.equal(path.length, 4); checkPath(cells, 'sprout', first, second, path);
    assert.ok(path.some(p => ({ top: p.row === 0, bottom: p.row === 5, left: p.col === 0, right: p.col === 5 })[outside]));
  }
  const cells = empty(); cells[4] = cells[7] = 1; cells[5] = 2;
  const path = findLinkPath(cells, 'sprout', 4, 7); assert.equal(path.length, 4); assert.equal(path[1].row, 1); checkPath(cells, 'sprout', 4, 7, path);
});
test('matching endpoints enclosed by occupied neighbors cannot be joined with three or more turns', () => {
  assert.equal(findLinkPair(blocked, 'sprout'), null); assert.equal(linkSolution(blocked, 'sprout'), null);
  const cells = Array(16).fill(2); cells[5] = cells[10] = 1;
  assert.equal(findLinkPath(cells, 'sprout', 5, 10), null);
});
test('different kinds, empty tiles, identical tiles and invalid indices are not matches', () => {
  const cells = empty(); cells[0] = 1; cells[1] = 2;
  for (const [a, b] of [[0, 1], [0, 0], [0, 2], [-1, 0], [0, 16], [0, .5], [0, '1']]) assert.equal(findLinkPath(cells, 'sprout', a, b), null);
});
test('route enumeration agrees with independent BFS on 800 randomized obstacle boards', () => {
  const random = seededRandom(20261209);
  for (let trial = 0; trial < 800; trial++) {
    const level = trial % 2 ? 'sprout' : 'garden', { cols, rows } = linkLevel(level);
    const cells = Array.from({ length: rows * cols }, () => random() < .55 ? 0 : 2);
    const first = Math.floor(random() * cells.length), second = Math.floor(random() * cells.length); cells[first] = cells[second] = 1;
    const path = findLinkPath(cells, level, first, second);
    assert.equal(Boolean(path), oracle(cells, level, first, second), `trial ${trial}`);
    if (path) checkPath(cells, level, first, second, path);
  }
});
test('every seeded new board has a complete legal clearing certificate, without mutating input', () => {
  for (const level of Object.keys(LINK_LEVELS)) for (let seed = 0; seed < 60; seed++) {
    const s = createLinkup(level, `linkup-${seed}`, seededRandom(seed)), original = structuredClone(s);
    assert.deepEqual(validateLinkup(s), s); assert.deepEqual(createLinkup(level, `linkup-${seed}`, seededRandom(seed)), s);
    const solution = linkSolution(s.cells, level); assert.equal(solution.length, s.cells.length / 2);
    const cells = [...s.cells]; for (const pair of solution) { checkPath(cells, level, pair.first, pair.second, pair.path); cells[pair.first] = cells[pair.second] = 0; }
    assert.ok(cells.every(value => value === 0)); assert.deepEqual(s, original);
  }
});
test('bounded shuffle fallback guarantees a solution even when randomness never changes an initially blocked board', () => {
  const s = startLinkup(createLinkup()); s.cells = [...blocked]; let calls = 0;
  const next = shuffleLinkup(s, () => { calls++; return .99999; });
  assert.ok(calls >= 12 * 15); assert.equal(next.shuffles, 1); assert.ok(linkSolution(next.cells, next.level));
  assert.deepEqual(next.cells.filter(Boolean).sort(), s.cells.filter(Boolean).sort()); assert.deepEqual(s.cells, blocked);
});
test('shuffle preserves partial progress, counters, time, round and the remaining multiset', () => {
  for (const level of Object.keys(LINK_LEVELS)) {
    let s = createLinkup(level, 'linkup-partial', seededRandom(4)); s = playPair(s); s.elapsedMs = 25100; s.selected = s.cells.findIndex(Boolean);
    const original = structuredClone(s), next = shuffleLinkup(s, seededRandom(14));
    assert.equal(next.pairs, s.pairs); assert.equal(next.elapsedMs, s.elapsedMs); assert.equal(next.roundId, s.roundId); assert.equal(next.selected, null);
    assert.deepEqual(next.cells.filter(Boolean).sort(), s.cells.filter(Boolean).sort()); assert.ok(linkSolution(next.cells, level)); assert.deepEqual(validateLinkup(next), next); assert.deepEqual(s, original);
  }
});
test('first click starts, same tile deselects, mismatch reselects and successful pair clears exactly two tiles', () => {
  const s = createLinkup('sprout', 'linkup-select', seededRandom(9)), original = structuredClone(s), pair = findLinkPair(s.cells, s.level);
  const first = selectLinkTile(s, pair.first); assert.equal(first.kind, 'selected'); assert.equal(first.state.phase, 'playing'); assert.equal(first.state.selected, pair.first);
  assert.equal(selectLinkTile(first.state, pair.first).kind, 'deselected');
  const different = s.cells.findIndex(value => value !== s.cells[pair.first]); const mismatch = selectLinkTile(first.state, different);
  assert.equal(mismatch.kind, 'blocked'); assert.equal(mismatch.state.selected, different); assert.equal(mismatch.state.mistakes, 1);
  const match = selectLinkTile(first.state, pair.second); assert.equal(match.kind, 'matched'); assert.equal(match.state.pairs, 1); assert.equal(match.state.selected, null);
  assert.equal(match.state.cells[pair.first], 0); assert.equal(match.state.cells[pair.second], 0); checkPath(s.cells, s.level, pair.first, pair.second, match.path);
  assert.deepEqual(validateLinkup(match.state), match.state); assert.deepEqual(s, original);
});
test('blocked identical tiles do not clear or incorrectly increment pair count', () => {
  const s = startLinkup(createLinkup()); s.cells = [...blocked]; s.selected = 0;
  const result = selectLinkTile(s, 15); assert.equal(result.kind, 'blocked'); assert.equal(result.state.pairs, 0); assert.equal(result.state.selected, 15); assert.deepEqual(result.state.cells, blocked);
});
test('invalid, empty, paused or terminal tile actions are ignored without restarting or awarding a win', () => {
  const s = createLinkup();
  for (const index of [-1, 16, NaN, '0', .5]) assert.deepEqual(selectLinkTile(s, index).state, s);
  const partial = playPair(s); assert.deepEqual(selectLinkTile(partial, partial.cells.indexOf(0)).state, partial);
  const paused = pauseLinkup(partial), won = complete();
  for (const data of [paused, won]) { assert.deepEqual(selectLinkTile(data, 0).state, data); assert.deepEqual(shuffleLinkup(data), data); assert.deepEqual(hintLinkup(data).state, data); }
});
test('hints identify a legal pair without clearing, consuming coins or changing time', () => {
  const s = createLinkup('patch', 'linkup-hint', seededRandom(13)); s.selected = null;
  const result = hintLinkup(s); assert.equal(result.state.hints, 1); assert.equal(result.state.phase, 'playing'); assert.equal(result.state.pairs, 0); assert.equal(result.state.elapsedMs, 0);
  assert.deepEqual(result.state.cells, s.cells); assert.ok(result.pair); checkPath(s.cells, s.level, result.pair.first, result.pair.second, result.pair.path);
  s.phase = 'playing'; s.cells = [...blocked]; s.level = 'sprout'; assert.equal(hintLinkup(s).pair, null); assert.equal(hintLinkup(s).state.hints, 0);
});
test('all three boards naturally end in a stable win after exactly their number of pairs', () => {
  for (const level of Object.keys(LINK_LEVELS)) {
    const s = complete(level); assert.equal(s.pairs, s.cells.length / 2); assert.equal(s.selected, null); assert.ok(s.cells.every(v => v === 0));
    assert.deepEqual(validateLinkup(s), s); assert.deepEqual(startLinkup(s), s); assert.deepEqual(stepLinkup(s, 100), s); assert.deepEqual(resumeLinkupSnapshot(s), s);
  }
});
test('stopwatch advances only while playing, caps a frame and total, and excludes offline intervals', () => {
  const ready = createLinkup(); assert.deepEqual(stepLinkup(ready, 100), ready);
  const running = stepLinkup(startLinkup(ready), 45.5); assert.equal(running.elapsedMs, 45.5);
  const paused = pauseLinkup(running); assert.deepEqual(stepLinkup(paused, 100), paused); assert.equal(startLinkup(paused).elapsedMs, 45.5);
  running.elapsedMs = MAX_LINK_TIME - 20; assert.equal(stepLinkup(running, 100).elapsedMs, MAX_LINK_TIME);
  for (const dt of [-1, 101, Infinity, '1', NaN]) assert.throws(() => stepLinkup(running, dt));
});
test('restoration pauses partially played games and preserves selected tile, counters and elapsed time', () => {
  let s = playPair(createLinkup()); s = selectLinkTile(s, s.cells.findIndex(Boolean)).state; s.elapsedMs = 24500; s.hints = 2; s.shuffles = 3;
  const restored = resumeLinkupSnapshot(JSON.parse(JSON.stringify(s))); assert.equal(restored.phase, 'paused');
  assert.deepEqual({ ...restored, phase: s.phase }, s); assert.deepEqual(stepLinkup(restored, 100), restored);
  assert.deepEqual(resumeLinkupSnapshot(createLinkup()).phase, 'ready'); assert.equal(validateLinkup(null), null); assert.equal(validateLinkup(undefined), null);
});
test('formatting differentiates zero time and missing records and supports minutes above 59', () => {
  assert.equal(formatLinkTime(null), '—'); assert.equal(formatLinkTime(0), '00:00'); assert.equal(formatLinkTime(61999), '01:01'); assert.equal(formatLinkTime(3600000), '60:00');
});
test('malformed board sizes, kinds, unmatched counts, selection, phases, counters and times are rejected', () => {
  for (const change of [s => s.level = 'constructor', s => s.cells.pop(), s => s.cells[0] = '1', s => s.cells[0] = 5, s => s.cells[0] = -1,
    s => s.cells[0] = 0, s => s.pairs = 1, s => s.selected = 0, s => s.selected = 16, s => s.selected = '0', s => s.phase = 'won', s => s.phase = 'unknown',
    s => s.elapsedMs = -1, s => s.elapsedMs = 1, s => s.elapsedMs = Infinity, s => s.elapsedMs = '0', s => s.elapsedMs = MAX_LINK_TIME + 1,
    s => s.mistakes = 1, s => s.hints = 1, s => s.shuffles = 1, s => s.hints = '0', s => s.shuffles = 1000001, s => s.roundId = '<script>', s => s.roundId = '',
  ]) { const s = createLinkup(); change(s); assert.throws(() => validateLinkup(s)); }
  assert.throws(() => validateLinkup({}));
  const sparse = createLinkup('sprout', 'sparse', () => .99999); const pair = findLinkPair(sparse.cells, sparse.level); delete sparse.cells[pair.first]; delete sparse.cells[pair.second]; assert.throws(() => validateLinkup(sparse));
  const odd = startLinkup(createLinkup()); odd.cells[0] = odd.cells[0] === 1 ? 2 : 1; assert.throws(() => validateLinkup(odd));
  const selectedEmpty = playPair(createLinkup()); selectedEmpty.selected = selectedEmpty.cells.indexOf(0); assert.throws(() => validateLinkup(selectedEmpty));
  const won = complete(); won.phase = 'paused'; assert.throws(() => validateLinkup(won));
});
test('new save fields whitelist and deeply clone imported game arrays and record objects', () => {
  const s = createSave(0); s.games.linkup = playPair(createLinkup()); s.games.linkup.extra = '<script>'; s.stats.linkupBest.extra = 'ignored';
  const clean = validateSave(s); assert.equal(Object.hasOwn(clean.games.linkup, 'extra'), false); assert.equal(Object.hasOwn(clean.stats.linkupBest, 'extra'), false);
  clean.games.linkup.cells[0] = 100; clean.stats.linkupBest.sprout = 1; assert.notEqual(s.games.linkup.cells[0], 100); assert.equal(s.stats.linkupBest.sprout, null);
});
test('older v1 backups gain an empty fifth game and records without touching pet or prior games', () => {
  const raw = createSave(0); raw.pet.name = '糯米'; raw.pet.coins = 8; raw.pet.growth.xp = 22; raw.stats.miningBest = 3220;
  delete raw.games.linkup; delete raw.stats.linkupWins; delete raw.stats.linkupBest;
  const clean = parseBackup(JSON.stringify(raw)); assert.equal(clean.games.linkup, null); assert.equal(clean.stats.linkupWins, 0); assert.deepEqual(clean.stats.linkupBest, { sprout: null, patch: null, garden: null });
  assert.deepEqual(clean.pet, raw.pet); assert.equal(clean.stats.miningBest, 3220); assert.deepEqual(clean.settings, raw.settings);
});
test('fifth game and current layout round-trip through the same v1 storage key and JSON backup', () => {
  const raw = createSave(0); raw.settings.activeGame = 'linkup'; raw.games.linkup = pauseLinkup(playPair(createLinkup('garden'))); raw.stats.linkupBest.patch = 0;
  assert.deepEqual(parseBackup(JSON.stringify(raw)), raw);
  for (const change of [s => s.stats.linkupWins = null, s => s.stats.linkupWins = -1, s => s.stats.linkupBest = null, s => s.stats.linkupBest = {},
    s => s.stats.linkupBest.patch = -1, s => s.stats.linkupBest.garden = '10', s => s.stats.linkupBest.sprout = 1.5, s => s.games.linkup = {},
  ]) { const invalid = structuredClone(raw); change(invalid); assert.throws(() => validateSave(invalid)); }
});
test('first completion of each layout gives 3/4/5 coins and eight affection, repeating only improves records', () => {
  const s = createSave(0);
  assert.equal(win(s), true); assert.equal(s.pet.coins, 23); assert.equal(s.pet.growth.xp, 8); assert.equal(s.stats.linkupWins, 1); assert.equal(s.stats.linkupBest.sprout, 12000);
  assert.equal(win(s), false); win(s, 'sprout', 'linkup-again', 10000); win(s, 'sprout', 'linkup-slower', 15000);
  assert.equal(s.pet.coins, 23); assert.equal(s.pet.growth.xp, 8); assert.equal(s.stats.linkupWins, 3); assert.equal(s.stats.linkupBest.sprout, 10000);
  win(s, 'patch'); win(s, 'garden'); assert.equal(s.pet.coins, 32); assert.equal(s.pet.growth.xp, 24); assert.equal(s.stats.linkupWins, 5); assert.deepEqual(validateSave(s), s);
});
test('link completion inputs are validated before any records mutate and saturation remains portable', () => {
  for (const change of [input => input.level = 'unknown', input => input.elapsedMs = -1, input => input.elapsedMs = 1.2, input => input.elapsedMs = undefined, input => input.steps = 0]) {
    const s = createSave(0), original = structuredClone(s), input = { game: 'linkup', roundId: 'l1', puzzleKey: 'linkup:sprout', level: 'sprout', steps: 8, elapsedMs: 0 };
    change(input); assert.throws(() => rewardCompletion(s, input)); assert.deepEqual(s, original);
  }
  const s = createSave(0); s.pet.coins = s.stats.linkupWins = 1000000; win(s, 'sprout', 'max', 0); assert.equal(s.stats.linkupBest.sprout, 0); assert.deepEqual(validateSave(s), s);
});
test('disk reload, export and atomic replacement retain link board together with unrelated progress', t => {
  const disk = memoryStorage(), store = createStore(disk, 0); t.after(() => store.dispose());
  store.update(s => { s.games.linkup = pauseLinkup(playPair(createLinkup())); s.settings.activeGame = 'linkup'; s.pet.name = '糯米'; s.stats.miningBest = 3220; win(s); });
  const backup = parseBackup(store.exportText()), reloaded = createStore(disk, 0); t.after(() => reloaded.dispose());
  assert.deepEqual(reloaded.get(), store.get()); reloaded.replace(backup); assert.equal(JSON.parse(disk.getItem(STORAGE_KEY)).games.linkup.pairs, 1);
  const original = reloaded.get(); disk.setItem = () => { throw Error('quota'); };
  assert.throws(() => reloaded.replace(createSave(0)), /导入未生效/); assert.deepEqual(reloaded.get(), original);
});
test('re-saving or restoring a won snapshot never repeats coins, affection or a completed round', t => {
  const disk = memoryStorage(), store = createStore(disk, 0); t.after(() => store.dispose());
  const completed = complete(); store.update(s => { s.games.linkup = completed; win(s, 'sprout', completed.roundId); });
  const backup = parseBackup(store.exportText()); store.replace(backup);
  store.update(s => win(s, 'sprout', completed.roundId)); assert.equal(store.get().pet.coins, 23); assert.equal(store.get().stats.linkupWins, 1); assert.equal(store.get().pet.growth.xp, 8);
});
test('cabinet has keyboard grid, local vector icons, labeled actions, status and passport records', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="choose-linkup"[^>]*aria-controls="linkup-game"/); assert.match(html, /id="linkup-board"[^>]*role="grid"[^>]*aria-describedby="linkup-instructions linkup-status"/);
  assert.match(html, /id="linkup-status"[^>]*role="status"/); assert.match(html, /id="linkup-hint"[^>]*type="button"/); assert.match(html, /id="linkup-shuffle"[^>]*type="button"/);
  assert.match(html, /id="record-linkup"/); assert.match(html, /href="\/assets\/arcade\/linkup.css"/);
  for (const id of ['link-strawberry', 'link-leaf', 'link-mushroom', 'link-star', 'link-moon', 'link-yarn']) assert.ok(html.includes(`id="${id}"`));
  const ui = readFileSync(new URL('../assets/arcade/linkup-ui.js', import.meta.url), 'utf8'); assert.match(ui, /aria-selected/); assert.match(ui, /visibilitychange/); assert.match(ui, /clearTimeout\(lineTimer\)/); assert.match(ui, /prefers-reduced-motion/);
});
