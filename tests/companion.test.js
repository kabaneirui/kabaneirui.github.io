import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_COMPANION, petPoint, petRatios, clampPetPoint, isPetDrag, menuPoint } from '../assets/arcade/companion-geometry.js';
import { createSave, validateSave, parseBackup } from '../assets/arcade/save-data.js';
import { createStore } from '../assets/arcade/store.js';
import { readFileSync } from 'node:fs';

const screen = { width: 1200, height: 800 };
const pet = { width: 156, height: 185 };

test('desktop pet defaults to the lower right with a safe viewport margin', () => {
  assert.deepEqual(petPoint(DEFAULT_COMPANION, screen, pet), { left: 1032, top: 603 });
  assert.deepEqual(petPoint({ x: 0, y: 0 }, screen, pet), { left: 12, top: 12 });
  assert.deepEqual(petPoint({ x: 0.5, y: 0.5 }, screen, pet), { left: 522, top: 307.5 });
});

test('dragging at any edge clamps the whole pet inside the viewport', () => {
  assert.deepEqual(clampPetPoint({ left: -500, top: -500 }, screen, pet), { left: 12, top: 12 });
  assert.deepEqual(clampPetPoint({ left: 9000, top: 9000 }, screen, pet), { left: 1032, top: 603 });
  for (const viewport of [{ width: 305, height: 700 }, { width: 120, height: 100 }]) {
    const point = petPoint(DEFAULT_COMPANION, viewport, pet);
    assert.ok(point.left >= 0 && point.top >= 0);
    assert.ok(Number.isFinite(point.left) && Number.isFinite(point.top));
    const normalized = petRatios(point, viewport, pet);
    assert.ok(normalized.x >= 0 && normalized.x <= 1 && normalized.y >= 0 && normalized.y <= 1);
  }
});

test('normalized positions round trip and remain valid after resize or size changes', () => {
  for (const x of [0, .1, .5, .9, 1]) for (const y of [0, .1, .5, .9, 1]) {
    const ratios = petRatios(petPoint({ x, y }, screen, pet), screen, pet);
    assert.ok(Math.abs(ratios.x - x) < 1e-9);
    assert.ok(Math.abs(ratios.y - y) < 1e-9);
    for (const viewport of [{ width: 305, height: 700 }, { width: 1200, height: 400 }]) {
      const small = { width: 96, height: 125 };
      const point = petPoint(ratios, viewport, small);
      assert.ok(point.left >= 12 && point.left + small.width <= viewport.width - 12);
      assert.ok(point.top >= 12 && point.top + small.height <= viewport.height - 12);
    }
  }
});

test('small pointer jitter stays a click, while actual movement becomes a drag', () => {
  const from = { x: 50, y: 50 };
  assert.equal(isPetDrag(from, { x: 53, y: 53 }), false);
  assert.equal(isPetDrag(from, { x: 56, y: 50 }), true);
  assert.equal(isPetDrag(from, { x: 46, y: 45 }), true);
});

test('menu placement avoids overflow at all corners on desktop and mobile', () => {
  for (const viewport of [{ width: 1200, height: 800 }, { width: 305, height: 700 }, { width: 390, height: 460 }]) {
    const menu = { width: Math.min(280, viewport.width - 24), height: 370 };
    for (const x of [0, .5, 1]) for (const y of [0, .5, 1]) {
      const p = menuPoint({ ...petPoint({ x, y }, viewport, pet), ...pet }, menu, viewport);
      assert.ok(p.left >= 12 && p.left + menu.width <= viewport.width - 12);
      assert.ok(p.top >= 12 && p.top + menu.height <= viewport.height - 12);
    }
  }
});

test('older version 1 backups upgrade display settings without losing pet progress', () => {
  const legacy = createSave(1000);
  legacy.pet.name = '旧小兔'; legacy.pet.coins = 37; legacy.pet.care.feed = 8;
  delete legacy.settings.companion;
  const upgraded = parseBackup(JSON.stringify(legacy));
  assert.deepEqual(upgraded.pet, legacy.pet);
  assert.deepEqual(upgraded.settings.companion, DEFAULT_COMPANION);
  assert.equal(upgraded.version, 1);
});

test('position, size and minimized preferences persist through reload and backup restore', (t) => {
  let disk = null;
  const storage = { getItem: () => disk, setItem: (_, value) => { disk = value; } };
  const original = createStore(storage, 1000); t.after(() => original.dispose());
  original.update((save) => { save.settings.companion = { x: .21, y: .68, size: 'small', minimized: true }; });
  original.flush();
  const restored = createStore(storage, 2000); t.after(() => restored.dispose());
  assert.deepEqual(restored.get().settings.companion, original.get().settings.companion);
  const exported = parseBackup(original.exportText());
  restored.replace(exported);
  assert.deepEqual(restored.get().settings.companion, original.get().settings.companion);
});

test('malformed desktop pet settings are rejected, and untrusted fields are stripped', () => {
  for (const change of [(c) => c.x = NaN, (c) => c.x = -1, (c) => c.y = 1.1, (c) => c.x = '0.5', (c) => c.minimized = 'false', (c) => c.size = 'huge']) {
    const save = createSave(1000); change(save.settings.companion);
    assert.throws(() => validateSave(save), /桌宠/);
  }
  const save = createSave(1000); save.settings.companion.html = '<script>';
  assert.equal(Object.hasOwn(validateSave(save).settings.companion, 'html'), false);
});

test('all six desktop pet poses are compact, real-alpha WebP assets', () => {
  for (const pose of ['idle', 'happy', 'feed', 'sleep', 'wash', 'drag']) {
    const file = readFileSync(new URL(`../assets/arcade/pet-art/${pose}.webp`, import.meta.url));
    assert.equal(file.toString('ascii', 0, 4), 'RIFF');
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
    // Extended WebP header contains the alpha flag at bit 4.
    assert.equal(file.toString('ascii', 12, 16), 'VP8X');
    assert.ok(file[20] & 0x10, `${pose} must retain transparency`);
    assert.ok(file.byteLength < 120000, `${pose} should be light enough for a web pet`);
  }
});
