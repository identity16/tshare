import { summarize, typeLabels } from './home-data.js';
import { viewerType, contentURL } from './viewer.js';
import { renderShell } from './shell.js';
const $ = selector => document.querySelector(selector);
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const date = value => new Date(value).toLocaleDateString('en', { month:'short', day:'numeric' });
const library = (key, value) => `/library?${new URLSearchParams({ [key]: value })}`;
const itemLink = item => `/library/${encodeURIComponent(item.name)}`;
const glyphs = { markdown:'#', pdf:'PDF', folder:'[ / ]', file:'{ }', video:'▷' };
// Same preview rules as the library grid: images as-is, HTML in a sandboxed frame scaled down from a desktop width.
const thumb = item => `<span class="thumb" aria-hidden="true">${item.kind === 'image' ? `<img loading="lazy" src="${escape(contentURL(item))}" alt="">` : item.kind === 'html' ? `<iframe loading="lazy" src="${escape(contentURL(item))}" sandbox tabindex="-1" title=""></iframe>` : `<span class="file-glyph">${glyphs[viewerType(item)] || '{ }'}</span>`}</span>`;
const typeName = key => typeLabels[key] || 'Files';
// Many agents publish without --title, leaving a bare file name; the artifact name says more.
const titleOf = item => /^[\w.-]+\.(html?|png|jpe?g|webp|gif|svg|md|pdf|mp4|mov)$/i.test(item.title) ? item.name : item.title;
const named = (key, fallback) => key ? escape(key) : `<em>${fallback}</em>`;
// Short "HTML 12 · Images 3" style breakdowns; the rest folds into "+N".
const mix = (pairs, label, fallback, limit = 3) => pairs.slice(0, limit).map(([key, count]) => `${label ? escape(label(key)) : named(key, fallback)} ${count}`).join(' · ') + (pairs.length > limit ? ` · +${pairs.length - limit}` : '');

// Links into the old single-page library (/#item=…, /?type=…) now belong to /library.
// /library forwards #item= on to the artifact page.
if (/(^|[#&])item=/.test(location.hash)) location.replace(`/library${location.hash}`);

function render(items) {
  renderShell(items);
  const s = summarize(items);
  const named_ = s.collections.filter(c => c.key).length, people = s.publishers.filter(p => p.key).length;
  $('#summary').textContent = s.total ? `${plural(s.total, 'artifact')} · ${plural(named_, 'collection')} · ${plural(people, 'publisher')} · last published ${date(s.latest)}` : 'Nothing published yet.';
  $('#empty').hidden = s.total > 0; $('#sections').hidden = s.total === 0;
  $('#recent').innerHTML = s.recent.map(item => `<li><a href="${itemLink(item)}">${thumb(item)}<span class="recent-body"><span class="recent-top"><span class="type-chip">${escape(typeName(viewerType(item)))}</span><time datetime="${escape(item.created_at)}">${date(item.created_at)}</time></span><span class="recent-title">${escape(titleOf(item))}</span><span class="recent-meta">${[item.publisher, item.collection].filter(Boolean).map(escape).join(' · ') || '<em>No attribution</em>'}</span></span></a></li>`).join('');
  $('#collections-count').textContent = plural(named_, 'collection');
  $('#collections').innerHTML = s.collections.map(c => `<a class="facet-card" href="${library('collection', c.key)}"><div class="facet-top"><h3>${named(c.key, 'No collection')}</h3><span class="facet-count">${c.count}</span></div><p class="facet-mix">${mix(c.types, typeName)}</p><p class="facet-mix">${mix(c.publishers, null, 'Unknown')}</p><ul>${c.items.slice(0, 3).map(item => `<li>${escape(titleOf(item))}</li>`).join('')}</ul><p class="facet-date">Updated ${date(c.latest)}</p></a>`).join('');
  $('#publishers-count').textContent = plural(people, 'publisher');
  $('#publishers').innerHTML = s.publishers.map(p => `<li><a href="${library('author', p.key)}"><span class="facet-name">${named(p.key, 'Unknown publisher')}</span><span class="facet-count">${p.count}</span><span class="facet-mix">${mix(p.collections, null, 'No collection')}</span><span class="facet-date">Last ${date(p.latest)}</span></a></li>`).join('');
  const most = Math.max(1, ...s.types.map(t => t.count));
  // Widths are set through the DOM because the page CSP forbids inline style attributes.
  $('#types').innerHTML = s.types.map(t => `<li><a href="${library('type', t.key)}"><span class="facet-name">${escape(typeName(t.key))}</span><span class="facet-count">${t.count}</span><span class="bar" aria-hidden="true"><span data-share="${Math.round(t.count / most * 100)}"></span></span></a></li>`).join('');
  for (const bar of document.querySelectorAll('[data-share]')) bar.style.width = `${bar.dataset.share}%`;
}
async function load() {
  $('#reload').disabled = true;
  try {
    const response = await fetch('/api/artifacts');
    if (!response.ok) throw Error('Could not load the workspace. Check your connection or authentication, then refresh.');
    render((await response.json()).artifacts);
  } catch (error) { $('#summary').textContent = error.message; }
  finally { $('#reload').disabled = false; }
}
sessionStorage.setItem('tshare-return', '/');
$('#reload').onclick = load;
load();
