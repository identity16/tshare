import { summarize, typeLabels } from './home-data.js';

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// The sidebar lists every way into the library. On a phone the same lists become one row of chips.
// Each link is the library filter the home page already used, so a filtered library marks its own entry.
export function renderShell(items) {
  const s = summarize(items), params = new URLSearchParams(location.search), onLibrary = location.pathname === '/library';
  const link = (key, value, label, count) => {
    const current = onLibrary && params.get(key) === value && [...params.keys()].every(other => other === key || !['author', 'collection', 'type'].includes(other));
    return `<li><a href="/library?${new URLSearchParams({ [key]: value })}"${current ? ' aria-current="page"' : ''}><span class="facet-label">${label}</span><span class="facet-count">${count}</span></a></li>`;
  };
  const named = (key, fallback) => key ? escape(key) : `<em>${fallback}</em>`;
  const section = (id, title, entries) => entries.length ? `<section class="facet-group" aria-labelledby="${id}"><h2 id="${id}">${title}</h2><ul>${entries.join('')}</ul></section>` : '';
  document.querySelector('#facets').innerHTML = [
    section('nav-collections', 'Collections', s.collections.map(c => link('collection', c.key, named(c.key, 'No collection'), c.count))),
    section('nav-publishers', 'Publishers', s.publishers.map(p => link('author', p.key, named(p.key, 'Unknown publisher'), p.count))),
    section('nav-types', 'File types', s.types.map(t => link('type', t.key, escape(typeLabels[t.key] || 'Files'), t.count))),
  ].join('');
}
