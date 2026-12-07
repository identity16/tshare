import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import { Store } from '../src/store.js';
import { createServer } from '../src/server.js';
import { createThumbnails, findChrome, removeProfile } from '../src/thumbnails.js';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tshare-thumb-'));
  for (const [name, body] of [['report.html', '<h1>Report</h1>'], ['chart.png', 'png'], ['notes.md', '# Notes']]) fs.writeFileSync(path.join(root, name), body);
  const store = new Store(path.join(root, 'data'));
  t.after(() => { if (store.db.isOpen) store.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { root, store };
}

test('only current HTML and image revisions wait for a thumbnail, until one is recorded', t => {
  const { root, store } = fixture(t);
  for (const file of ['report.html', 'chart.png', 'notes.md']) store.share(path.join(root, file));
  assert.deepEqual(store.thumbnailTodo().map(item => item.name).sort(), ['chart', 'report']);
  const report = store.get('report');
  store.setThumbnail(report.object, 1.3, Buffer.from('webp'));
  store.setThumbnail(store.get('chart').object, 0.6);
  assert.deepEqual(store.thumbnailTodo(), []);
  assert.equal(fs.readFileSync(store.thumbnailPath(report.object), 'utf8'), 'webp');
  assert.equal(fs.existsSync(store.thumbnailPath(store.get('chart').object)), false);
  assert.deepEqual(Object.fromEntries(store.list().map(item => [item.name, item.thumbRatio])), { report: 1.3, chart: 0.6, notes: null });
  // A new revision needs its own capture; the old file stays with the old revision.
  store.share(path.join(root, 'report.html'), { name: 'report' });
  assert.deepEqual(store.thumbnailTodo().map(item => item.name), ['report']);
  store.remove('report');
  assert.equal(fs.existsSync(store.thumbnailPath(report.object)), false);
});

test('thumbnail inputs are validated', t => {
  const { store } = fixture(t);
  assert.throws(() => store.thumbnailPath('../library.sqlite'), /Invalid revision/);
  for (const ratio of [0, -1, NaN, Infinity]) assert.throws(() => store.setThumbnail('00000000-0000-0000-0000-000000000000', ratio), /Invalid thumbnail ratio/);
});

test('a version 3 library gains an empty thumbnail ratio', t => {
  const { root, store } = fixture(t); const data = path.join(root, 'data');
  store.share(path.join(root, 'report.html')); store.close();
  const db = new DatabaseSync(path.join(data, 'library.sqlite'));
  db.exec('ALTER TABLE revisions DROP COLUMN thumb_ratio; PRAGMA user_version=3;'); db.close();
  const upgraded = new Store(data); t.after(() => upgraded.close());
  assert.equal(upgraded.db.prepare('PRAGMA user_version').get().user_version, 4);
  assert.equal(upgraded.list()[0].thumbRatio, null);
});

async function serve(t, store, options) {
  const server = createServer(store, options); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return `http://127.0.0.1:${server.address().port}`;
}

test('the thumbnail route serves only revision thumbnails, cached for good', async t => {
  const { root, store } = fixture(t);
  const item = store.share(path.join(root, 'report.html')); store.setThumbnail(item.object, 1, Buffer.from('webp'));
  const origin = await serve(t, store, { ui: true });
  const response = await fetch(`${origin}/thumb/${item.object}.webp`);
  assert.deepEqual([response.status, response.headers.get('content-type'), response.headers.get('cache-control'), await response.text()], [200, 'image/webp', 'private, max-age=31536000, immutable', 'webp']);
  assert.equal((await fetch(`${origin}/thumb/..%2Flibrary.sqlite.webp`)).status, 400);
  assert.equal((await fetch(`${origin}/thumb/00000000-0000-0000-0000-000000000000.webp`)).status, 404);
  assert.equal((await fetch(`${origin.replace(/:\d+$/, '')}:${new URL(await serve(t, store, {})).port}/thumb/${item.object}.webp`)).status, 404);
});

test('a headless Chrome captures HTML at its own height and images by their ratio', { skip: !findChrome() && 'no Chrome on this machine', timeout: 120000 }, async t => {
  const { root, store } = fixture(t);
  fs.writeFileSync(path.join(root, 'short.html'), '<body style="margin:0"><div style="height:400px">short</div>');
  fs.writeFileSync(path.join(root, 'long.html'), '<body style="margin:0"><div style="height:5000px">long</div>');
  fs.writeFileSync(path.join(root, 'wide.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"/>');
  for (const file of ['short.html', 'long.html', 'wide.svg']) store.share(path.join(root, file));
  const origin = await serve(t, store, { ui: true });
  const thumbnails = createThumbnails(store, { origin, log: message => t.diagnostic(message) });
  await thumbnails.kick(); await thumbnails.stop();
  const ratios = Object.fromEntries(store.list().map(item => [item.name, item.thumbRatio]));
  assert.deepEqual(ratios, { short: 0.5, long: 1.3, wide: 0.5 });
  const image = fs.readFileSync(store.thumbnailPath(store.get('long').object));
  assert.equal(image.subarray(8, 12).toString(), 'WEBP');
});

test('removing a Chrome profile never throws, even when the delete fails', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tshare-profile-')), profile = path.join(root, 'profile');
  fs.mkdirSync(path.join(profile, 'Default'), { recursive: true }); fs.writeFileSync(path.join(profile, 'Default', 'Cookies'), 'x');
  // A read-only parent makes every unlink fail, standing in for a profile Chrome is still writing to.
  fs.chmodSync(path.join(profile, 'Default'), 0o500);
  t.after(() => { fs.chmodSync(root, 0o700); fs.rmSync(root, { recursive: true, force: true }); });
  await removeProfile(profile);
  assert.equal(fs.existsSync(profile), true);
  fs.chmodSync(path.join(profile, 'Default'), 0o700);
  await removeProfile(profile);
  assert.equal(fs.existsSync(profile), false);
});
