import { viewerType } from './viewer.js';

export const typeLabels = { html:'HTML', markdown:'Markdown', image:'Images', video:'Videos', pdf:'PDF', folder:'Folders', file:'Files' };
const byRecent = (a, b) => b.created_at.localeCompare(a.created_at);

// Groups keep the empty value ('') for artifacts without a publisher or collection; the library reads it back the same way.
function group(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups].map(([key, members]) => {
    members.sort(byRecent);
    return { key, count: members.length, latest: members[0].created_at, items: members };
  }).sort((a, b) => (a.key === '') - (b.key === '') || b.latest.localeCompare(a.latest) || a.key.localeCompare(b.key));
}
const tally = (items, keyOf) => [...items.reduce((counts, item) => counts.set(keyOf(item), (counts.get(keyOf(item)) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

export function summarize(items) {
  const recent = [...items].sort(byRecent);
  const typeOf = item => viewerType(item), publisherOf = item => item.publisher ?? '', collectionOf = item => item.collection ?? '';
  const detail = list => list.map(entry => ({ ...entry, types: tally(entry.items, typeOf), publishers: tally(entry.items, publisherOf), collections: tally(entry.items, collectionOf) }));
  return {
    total: items.length,
    latest: recent[0]?.created_at,
    recent: recent.slice(0, 8),
    collections: detail(group(items, collectionOf)),
    publishers: detail(group(items, publisherOf)),
    types: group(items, typeOf).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
  };
}
