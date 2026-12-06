import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { once } from 'node:events';
import { Store } from '../src/store.js';
import { createServer } from '../src/server.js';

async function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tshare-home-'));
  const store = new Store(path.join(root, 'data'));
  const server = createServer(store, { ui: true }); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(() => { store.close(); fs.rmSync(root, { recursive: true, force: true }); resolve(); }); }));
  return { root, store, base: `http://127.0.0.1:${server.address().port}` };
}

test('the library grid is served at /library', async t => {
  const { base } = await setup(t);
  const library = await fetch(base + '/library');
  assert.equal(library.status, 200);
  assert.match(await library.text(), /Your work, within reach/);
  assert.equal((await fetch(base + '/library/x')).status, 404);
});
