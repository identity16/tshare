import { summarize, typeLabels } from './home-data.js';
import { contentURL } from './viewer.js';
import { preview, mountWall, escape } from './wall.js';
import { renderShell } from './shell.js';
const $ = selector => document.querySelector(selector);
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const date = value => new Date(value).toLocaleDateString('en', { month:'short', day:'numeric' });
const library = (key, value) => `/library?${new URLSearchParams({ [key]: value })}`;
const itemLink = item => `/library/${encodeURIComponent(item.name)}`;
// Many agents publish without --title, leaving a bare file name; the artifact name says more.
const titleOf = item => /^[\w.-]+\.(html?|png|jpe?g|webp|gif|svg|md|pdf|mp4|mov)$/i.test(item.title) ? item.name : item.title;
const typeName = key => typeLabels[key] || 'Files';
const named = (key, fallback) => key ? escape(key) : `<em>${fallback}</em>`;
// Short "HTML 12, Images 3" breakdowns as separate items; the rest folds into "+N".
const mix = (pairs, label, fallback, limit = 3) => `<span class="mix">${pairs.slice(0, limit).map(([key, count]) => `<span>${label ? escape(label(key)) : named(key, fallback)} <b>${count}</b></span>`).join('')}${pairs.length > limit ? `<span>+${pairs.length - limit}</span>` : ''}</span>`;
const tile = item => `<article class="tile"><a href="${itemLink(item)}">${preview(item)}<span class="tile-text"><h3>${escape(titleOf(item))}</h3><span class="tile-by">${item.publisher || item.collection ? `${item.publisher ? `<span>${escape(item.publisher)}</span>` : ''}${item.collection ? `<span class="tile-collection">${escape(item.collection)}</span>` : ''}` : '<em>No attribution</em>'}</span><span class="tile-meta"><time datetime="${escape(item.created_at)}">${date(item.created_at)}</time></span></span></a></article>`;
// Up to three of a collection's latest previews, fanned like a stack of prints.
const covers = items => items.filter(item => (item.kind === 'html' && item.thumbRatio) || item.kind === 'image').slice(0, 3).map(item => `<img loading="lazy" alt="" src="${item.kind === 'image' ? escape(contentURL(item)) : `/thumb/${encodeURIComponent(item.revision_id)}.webp`}">`).join('');

// Links into the old single-page library (/#item=…, /?type=…) now belong to /library.
// /library forwards #item= on to the artifact page.
if (/(^|[#&])item=/.test(location.hash)) location.replace(`/library${location.hash}`);

function render(items) {
  renderShell(items);
  const s = summarize(items);
  const named_ = s.collections.filter(c => c.key).length, people = s.publishers.filter(p => p.key).length;
  $('#summary').textContent = s.total ? `${plural(s.total, 'artifact')} in ${plural(named_, 'collection')} from ${plural(people, 'publisher')}, last published ${date(s.latest)}.` : 'Nothing published yet.';
  $('#empty').hidden = s.total > 0; $('#sections').hidden = s.total === 0;
  $('#recent').innerHTML = s.recent.map(tile).join('');
  mountWall($('#recent'));
  $('#collections-count').textContent = plural(named_, 'collection');
  $('#collections').innerHTML = s.collections.map(c => `<a class="collection" href="${library('collection', c.key)}"><span class="collection-stack" aria-hidden="true">${covers(c.items)}</span><span class="collection-top"><h3>${named(c.key, 'No collection')}</h3><span class="facet-count">${c.count}</span></span>${mix(c.types, typeName)}${mix(c.publishers, null, 'Unknown')}<ul>${c.items.slice(0, 3).map(item => `<li>${escape(titleOf(item))}</li>`).join('')}</ul><span class="collection-date">Updated ${date(c.latest)}</span></a>`).join('');
  $('#publishers-count').textContent = plural(people, 'publisher');
  $('#publishers').innerHTML = s.publishers.map(p => `<li><a href="${library('author', p.key)}"><span class="facet-name">${named(p.key, 'Unknown publisher')}</span><span class="facet-count">${p.count}</span>${mix(p.collections, null, 'No collection')}<span class="facet-date">Last ${date(p.latest)}</span></a></li>`).join('');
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
