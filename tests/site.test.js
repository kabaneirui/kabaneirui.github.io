import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
for (const file of ['index.html', 'blog/index.html']) {
  const html = readFileSync(join(root, file), 'utf8');
  test(`${file}: all local resources and navigation targets exist`, () => {
    for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const value = match[1];
      if (value.startsWith('#')) {
        assert.ok(html.includes(`id="${value.slice(1)}"`) || value === '#', `Missing anchor: ${value}`);
        continue;
      }
      if (!value.startsWith('/') || value.startsWith('//')) continue;
      const path = decodeURIComponent(value.split('#')[0].split('?')[0]);
      let target = resolve(root, `.${path}`);
      assert.ok(existsSync(target), `Missing resource: ${value}`);
      if (statSync(target).isDirectory()) target = join(target, 'index.html');
      assert.ok(existsSync(target), `Missing directory index: ${value}`);
    }
  });
  test(`${file}: no external scripts, duplicate IDs, or zoom restrictions`, () => {
    assert.doesNotMatch(html, /<script[^>]*src="(?:https?:)?\/\//);
    assert.doesNotMatch(html, /user-scalable=no/);
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(ids.length, new Set(ids).size);
    assert.match(html, /<html\b[^>]*\blang="zh-CN"[^>]*>/);
  });
}

test('old notebook links to all 11 original article URLs', () => {
  const html = readFileSync(join(root, 'blog/index.html'), 'utf8');
  const links = [...html.matchAll(/href="(\/20\d\d\/[^\"]+)"/g)];
  assert.equal(links.length, 11);
  assert.equal(new Set(links.map((match) => match[1])).size, 11);
  assert.ok(existsSync(join(root, 'blog/legacy.html')));
});
