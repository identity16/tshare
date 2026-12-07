import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '../src/store.js';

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
