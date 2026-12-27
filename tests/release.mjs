// Run after the production build. A broken asset URL prevents the entire offline install.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const output = new URL('../dist/', import.meta.url);
const read = (path) => readFile(new URL(path, output), 'utf8');

test('the release keeps its name, launch URL and share preview', async () => {
  const page = await read('index.html');
  assert.ok(page.includes('<title>Bridge Assault</title>'));
  assert.doesNotMatch(page, /noindex|%VITE_/);
  assert.match(page, /property="og:image" content="[^"]*share\.jpg"/);
  assert.ok((await readFile(new URL('share.jpg', output))).length > 20000);
  const manifest = JSON.parse(await read('manifest.webmanifest'));
  assert.equal(manifest.name, 'Bridge Assault');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal((await read('build.txt')).trim(), process.env.VITE_GAME_BUILD || 'local');
});

test('every file the offline install lists is in the build', async () => {
  const paths = JSON.parse((await read('sw.js')).match(/const paths = (\[.*?\]);/)[1]);
  assert.ok(paths.includes('index.html'));
  assert.ok(!paths.includes('build.txt'));
  for (const path of paths) await readFile(new URL(path, output));
});

test('a challenge link opens the installed game offline', async () => {
  for (const prefix of ['']) {
    const scope = 'https://example.test/bridge-assault/' + prefix;
    const handlers = {};
    runInNewContext(await read(prefix + 'sw.js'), {
      URL, Request,
      fetch() { throw new Error('offline'); },
      self: { registration: { scope }, addEventListener(type, handler) { handlers[type] = handler; } },
      caches: { open: async () => ({ match: async url => url === scope + 'index.html' ? 'cached game' : undefined }) },
    });
    for (const page of ['', 'index.html', '?gfx=mobile']) {
      let response;
      handlers.fetch({
        request: { method: 'GET', mode: 'navigate', url: scope + page + '#by=Mia&race=AbCz' },
        respondWith(pending) { response = pending; },
      });
      assert.equal(await response, 'cached game', prefix + page);
    }
  }
});
