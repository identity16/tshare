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

test('the library grid is at /library and each artifact has its own page under it', async t => {
  const { base } = await setup(t);
  const library = await fetch(base + '/library');
  assert.equal(library.status, 200);
  assert.match(await library.text(), /Your work, within reach/);
  const page = await fetch(base + '/library/some-report');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<main id="viewer"[^>]*reader-page/);
  assert.match((await fetch(base + '/artifact.js')).headers.get('content-type'), /javascript/);
  for (const bad of ['/library/a/b', '/library/%2Fetc', '/library/.hidden']) assert.notEqual((await fetch(base + bad)).status, 200, bad);
});

test('/ is the workspace home; old library query links move to /library', async t => {
  const { base } = await setup(t);
  const home = await fetch(base + '/');
  assert.match(await home.text(), /<h1>Workspace<\/h1>/);
  for (const asset of ['/home.js', '/home-data.js']) assert.match((await fetch(base + asset)).headers.get('content-type'), /javascript/);
  const moved = await fetch(base + '/?type=image&q=plan', { redirect: 'manual' });
  assert.equal(moved.status, 308);
  assert.equal(moved.headers.get('location'), '/library?type=image&q=plan');
});

test('home groups artifacts by collection, publisher and type, keeping unlabelled work visible', async t => {
  const { summarize } = await import('../web/home-data.js');
  const at = day => `2026-12-0${day}T00:00:00.000Z`;
  const items = [
    { name:'a', title:'A', kind:'html', entry:'index.html', created_at:at(1), publisher:'Codex', collection:'gwansang' },
    { name:'b', title:'B', kind:'image', entry:'b.png', created_at:at(3), publisher:'Claude Code', collection:'gwansang' },
    { name:'c', title:'C', kind:'file', entry:'c.mp4', created_at:at(2), publisher:null, collection:null },
    { name:'d', title:'D', kind:'html', entry:'index.html', created_at:at(4), publisher:'Codex', collection:null }
  ];
  const s = summarize(items);
  assert.equal(s.total, 4);
  assert.deepEqual(s.recent.map(i => i.name), ['d', 'b', 'c', 'a']);
  assert.deepEqual(s.collections.map(c => [c.key, c.count]), [['gwansang', 2], ['', 2]]);
  assert.deepEqual(s.collections[0].publishers, [['Claude Code', 1], ['Codex', 1]]);
  assert.deepEqual(s.publishers.map(p => [p.key, p.count]), [['Codex', 2], ['Claude Code', 1], ['', 1]]);
  assert.deepEqual(s.types.map(t => [t.key, t.count]), [['html', 2], ['image', 1], ['video', 1]]);
});
