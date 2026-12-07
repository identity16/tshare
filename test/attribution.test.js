import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { Store } from '../src/store.js';
import { callTool } from '../src/mcp.js';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tshare-attr-'));
  const file = path.join(root, 'report.html'); fs.writeFileSync(file, '<h1>Report</h1>');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, file };
}

test('publisher belongs to each revision; collection stays with the artifact until changed', t => {
  const { root, file } = fixture(t); const store = new Store(path.join(root, 'data')); t.after(() => store.close());
  store.share(file, { name: 'report', publisher: '  Claude Code ', collection: 'gwansang' });
  assert.deepEqual([store.get('report').publisher, store.get('report').collection], ['Claude Code', 'gwansang']);
  store.share(file, { name: 'report', publisher: 'Codex' });
  const [listed] = store.list();
  assert.deepEqual([listed.publisher, listed.collection, listed.revision], ['Codex', 'gwansang', 2]);
  assert.deepEqual(store.revisions('report').map(r => r.publisher), ['Codex', 'Claude Code']);
  store.share(file, { name: 'report', collection: 'mufi' });
  assert.deepEqual([store.get('report').publisher, store.get('report').collection], [null, 'mufi']);
  assert.throws(() => store.share(file, { name: 'report', collection: 'x'.repeat(65) }), /at most 64/);
  assert.throws(() => store.share(file, { name: 'report', publisher: 'a\nb' }), /control characters/);
  assert.equal(store.get('report').revision, 3);
});

test('a version 2 library gains empty publisher and collection without losing revisions', t => {
  const { root, file } = fixture(t); const data = path.join(root, 'data');
  const before = new Store(data); before.share(file, { name: 'old' }); before.close();
  const db = new DatabaseSync(path.join(data, 'library.sqlite'));
  // Recreate the version 2 shape: no attribution columns.
  db.exec('ALTER TABLE revisions DROP COLUMN thumb_ratio; ALTER TABLE revisions DROP COLUMN publisher; ALTER TABLE artifacts DROP COLUMN collection; PRAGMA user_version=2;'); db.close();
  const store = new Store(data); t.after(() => store.close());
  assert.equal(store.db.prepare('PRAGMA user_version').get().user_version, 4);
  assert.deepEqual([store.get('old').publisher, store.get('old').collection, store.get('old').revision], [null, null, 1]);
});

test('CLI takes --author, falls back to TSHARE_AUTHOR, and MCP publishes the same fields', t => {
  const { root, file } = fixture(t); const data = path.join(root, 'data');
  const cli = (env, ...args) => spawnSync(process.execPath, ['src/cli.js', '--data-dir', data, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(cli({ TSHARE_AUTHOR: 'nightly' }, file, 'a', '--collection', 'nightly').status, 0);
  assert.equal(cli({ TSHARE_AUTHOR: 'nightly' }, file, 'b', '--author', 'joon').status, 0);
  const rows = Object.fromEntries(JSON.parse(cli({}, 'list', '--json').stdout).map(r => [r.name, [r.publisher, r.collection]]));
  assert.deepEqual(rows, { a: ['nightly', 'nightly'], b: ['joon', null] });
  const store = new Store(data); t.after(() => store.close());
  const item = callTool(store, 'artifact_publish', { path: file, name: 'c', publisher: 'Codex', collection: 'tshare' });
  assert.deepEqual([item.publisher, item.collection], ['Codex', 'tshare']);
  assert.deepEqual(callTool(store, 'artifacts_list', { query: 'codex' }).map(i => i.name), ['c']);
});
