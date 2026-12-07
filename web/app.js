import {viewerType} from './viewer.js';
import {preview, mountWall, shortDate} from './wall.js';
import {renderShell} from './shell.js';
const $ = selector => document.querySelector(selector);
const labels = { all:'All',html:'HTML',markdown:'Markdown',image:'Images',video:'Videos',pdf:'PDF',folder:'Folders',file:'Files' };
const params = new URLSearchParams(location.search);
// Publisher and collection filters come from home links. An empty value selects artifacts without one.
const facets = { author:['publisher','Publisher','Unknown publisher'], collection:['collection','Collection','No collection'] };
const scope = Object.fromEntries(Object.keys(facets).filter(key=>params.has(key)).map(key=>[key,params.get(key)]));
const inScope = item => Object.entries(scope).every(([key,value])=>(item[facets[key][0]]??'')===value);
// Links from before artifacts had their own page (/library#item=…) move there.
const legacy = new URLSearchParams(location.hash.slice(1));
if (legacy.has('item')) { const name = legacy.get('item'); legacy.delete('item'); location.replace(`/library/${encodeURIComponent(name)}${legacy.size ? '#'+legacy : ''}`); }
let filter = params.get('type') || 'all', items = [];
if (!(filter in labels)) filter = 'all';
$('#search').value = params.get('q') || '';
$('#sort').value = params.get('sort') === 'name' ? 'name' : 'recent';
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fileSize = bytes => bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
function saveFilters() { const query = new URLSearchParams(); for (const [key,value] of Object.entries(scope)) query.set(key,value); if (filter !== 'all') query.set('type',filter); if ($('#search').value) query.set('q',$('#search').value); if ($('#sort').value !== 'recent') query.set('sort',$('#sort').value); history.replaceState(null,'',`${location.pathname}${query.size ? '?'+query : ''}${location.hash}`); sessionStorage.setItem('tshare-return',location.pathname+location.search); }
function render() {
  const query = $('#search').value.trim().toLocaleLowerCase();
  const visible = items.filter(i=>inScope(i)&&(filter==='all'||viewerType(i)===filter)&&`${i.title} ${i.description} ${i.name} ${i.publisher??''} ${i.collection??''}`.toLocaleLowerCase().includes(query)).sort((a,b)=>$('#sort').value==='name'?a.title.localeCompare(b.title):b.created_at.localeCompare(a.created_at));
  $('#filters').innerHTML = Object.entries(labels).map(([kind,label])=>`<button data-kind="${kind}" aria-pressed="${filter===kind}">${label}</button>`).join('');
  $('#scope').hidden = !Object.keys(scope).length;
  $('#scope').innerHTML = Object.entries(scope).map(([key,value])=>`<button data-scope="${key}" aria-label="Remove ${facets[key][1].toLowerCase()} filter">${facets[key][1]}: <strong>${escape(value||facets[key][2])}</strong> <span aria-hidden="true">×</span></button>`).join('');
  $('#count').textContent = `${visible.length} ${visible.length===1?'artifact':'artifacts'}`;
  $('#grid').innerHTML = visible.map(item=>`<article class="tile"><a href="/library/${encodeURIComponent(item.name)}" aria-label="Open ${escape(item.title)}">${preview(item)}<span class="tile-text"><h2>${escape(item.title)}</h2><span class="tile-sub">${escape(item.description||item.name)}</span>${item.publisher||item.collection?`<span class="tile-by">${item.publisher?`<span>${escape(item.publisher)}</span>`:''}${item.collection?`<span class="tile-collection">${escape(item.collection)}</span>`:''}</span>`:''}<span class="tile-meta"><time datetime="${escape(item.created_at)}">${shortDate(item.created_at)}</time><span>${fileSize(item.bytes)}</span></span></span></a></article>`).join('');
  mountWall($('#grid'));
  $('#empty').hidden = visible.length > 0;
  $('#empty-title').textContent = items.length ? 'No matching artifacts.' : 'Your library starts here.';
  $('#empty-message').textContent = items.length ? 'Try another search or content type.' : 'Share a file from the host to see it here.';
}
async function load() {
  $('#reload').disabled=true; $('#status').hidden=false; $('#status').textContent='Loading your library…';
  try { const response=await fetch('/api/artifacts');if(!response.ok)throw Error('Could not load the library. Check your connection or authentication, then refresh.');const data=await response.json();items=data.artifacts;renderShell(items);render();$('#status').hidden=true; }
  catch(error){$('#status').textContent=error.message;$('#empty').hidden=true;}
  finally{$('#reload').disabled=false;}
}
$('#search').addEventListener('input',()=>{saveFilters();render();});$('#sort').addEventListener('change',()=>{saveFilters();render();});$('#filters').addEventListener('click',event=>{const button=event.target.closest('[data-kind]');if(button){filter=button.dataset.kind;saveFilters();render();}});$('#scope').addEventListener('click',event=>{const button=event.target.closest('[data-scope]');if(button){delete scope[button.dataset.scope];saveFilters();render();}});$('#reload').onclick=load;document.addEventListener('keydown',event=>{if(event.key==='/'&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)){event.preventDefault();$('#search').focus();}});sessionStorage.setItem('tshare-return',location.pathname+location.search);load();
