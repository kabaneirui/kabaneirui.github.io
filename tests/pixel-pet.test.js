import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PIXEL_PET_POSES, pixelPetArt } from '../assets/arcade/pixel-pet-art.js';
import { WALK_FRAMES } from '../assets/arcade/companion-life.js';
import { createSave, parseBackup } from '../assets/arcade/save-data.js';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const html = read('index.html'), css = read('assets/arcade/pixel-pet.css');
const manifest = JSON.parse(read('assets/arcade/pixel-pet/manifest.json'));

test('pixel companion maps all fourteen existing actions to local original assets', () => {
  assert.equal(PIXEL_PET_POSES.length, 14);
  assert.equal(new Set(PIXEL_PET_POSES).size, 14);
  assert.ok(Object.isFrozen(PIXEL_PET_POSES));
  assert.deepEqual(PIXEL_PET_POSES.slice(-4), WALK_FRAMES);
  for (const pose of PIXEL_PET_POSES) assert.equal(pixelPetArt(pose), `/assets/arcade/pixel-pet/${pose}.webp`);
  assert.doesNotMatch(read('assets/arcade/pixel-pet-art.js'), /store|localStorage|fetch|setInterval/);
});
test('unknown pose keys cannot inject URLs or escape the local asset directory', () => {
  for (const pose of [null, undefined, '../sleep', 'https://bad.example/pet', '<img>', 'toString']) {
    assert.equal(pixelPetArt(pose), pixelPetArt('idle'));
  }
});
test('all sprites are distinct compact lossless alpha WebP with a common canvas', () => {
  const seen = new Set(); let total = 0;
  for (const pose of PIXEL_PET_POSES) {
    const file = readFileSync(new URL(`..${pixelPetArt(pose)}`, import.meta.url));
    assert.equal(file.toString('ascii', 0, 4), 'RIFF');
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    assert.equal(file.toString('ascii', 12, 16), 'VP8L');
    assert.equal(file[20], 0x2f);
    const bits = file.readUInt32LE(21);
    assert.equal((bits & 0x3fff) + 1, 256);
    assert.equal(((bits >>> 14) & 0x3fff) + 1, 256);
    assert.ok(bits & 0x10000000, `${pose} needs transparency`);
    assert.ok(file.length < 40000); total += file.length; seen.add(file.toString('base64'));
  }
  assert.equal(seen.size, 14); assert.ok(total < 500000);
});
test('prepared sprites retain margins and one shared ground baseline', () => {
  assert.deepEqual(manifest.canvas, [256, 256]); assert.equal(manifest.ground, 244);
  assert.deepEqual(Object.keys(manifest.poses), PIXEL_PET_POSES);
  for (const [pose, { bounds, cell }] of Object.entries(manifest.poses)) {
    const [l,t,r,b] = bounds;
    assert.ok(l > 0 && t > 0 && r < 256 && b === 244, pose);
    assert.equal(cell, PIXEL_PET_POSES.indexOf(pose));
  }
});
test('HTML previews and first idle frame use new art, with no obsolete avatar flash', () => {
  assert.doesNotMatch(html, /\/pet-art\/idle.webp/);
  assert.equal((html.match(/\/pixel-pet\/idle.webp/g) || []).length, 4);
  assert.match(html, /id="desktop-pet-image"[^>]*width="256" height="256"/);
  assert.ok(html.indexOf('pixel-pet.css') > html.indexOf('retro.css'));
  assert.match(html, /app.js\?sharing-community-v1/);
  assert.match(read('assets/arcade/app.js'), /pet-ui.js\?sharing-community-v1/);
  assert.match(read('assets/arcade/pet-ui.js'), /pet-companion.js\?sharing-community-v1/);
});
test('care window retains real controls and semantic meters/progress with numeric status', () => {
  assert.match(html, /PET_COMPANION.EXE/);
  assert.match(html, /id="desktop-pet-menu"[^>]*role="dialog"[^>]*aria-modal="false"/);
  assert.match(html, /id="desktop-pet-growth"[^>]*aria-label="桌宠亲密度"/);
  const source = read('assets/arcade/pet-companion.js');
  assert.match(source, /desktop-pet-growth'\)\.value = pet.growth.xp/);
  assert.match(source, /desktop-\$\{key\}-value/);
  assert.match(source, /menu.style.maxWidth = .*screen.width - 24/);
  for (const key of ['fullness','mood','energy','cleanliness']) {
    assert.match(html, new RegExp(`<meter id="desktop-${key}"`));
    assert.match(html, new RegExp(`id="desktop-${key}-value"[^>]*aria-hidden="true"`));
  }
  for (const action of ['pat','feed','wash','rest']) assert.match(html, new RegExp(`data-care="${action}"`));
});
test('pixel skin keeps direction mirroring, hard edges, keyboard focus and reduced motion', () => {
  assert.match(css, /image-rendering:pixelated/);
  assert.match(css, /scaleX\(var\(--pet-facing\)\)/);
  assert.match(css, /steps\(2,end\)/);
  assert.match(css, /prefers-reduced-motion:reduce[^}]*animation:none!important/s);
  assert.doesNotMatch(css, /outline:none|pointer-events:none|display:none|filter:blur/);
  assert.match(html, /Alt 加方向键用键盘移动/);
});
test('visual upgrade round-trips version-1 names, growth, equipment and saved position unchanged', () => {
  const save = createSave(1000);
  save.pet.name = '旧小兔'; save.pet.coins = 47; save.pet.sleeping = true;
  save.pet.growth.xp = 88;
  save.pet.growth.equipped = { accessory:'star-pin', toy:'yarn', reaction:null };
  save.settings.companion = {...save.settings.companion, x:.2, y:.7, size:'small', minimized:true};
  const before = JSON.stringify(save);
  for (const pose of PIXEL_PET_POSES) pixelPetArt(pose);
  assert.equal(JSON.stringify(save), before);
  assert.deepEqual(parseBackup(before), save); assert.equal(save.version,1);
});
