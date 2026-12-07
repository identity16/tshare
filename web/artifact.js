import {initReader,prepareReader,resetReader,closeReaderLayer} from './reader.js';
import { openReview, clearReview } from './review.js';
import {contentURL, mountViewer} from './viewer.js';
const $ = selector => document.querySelector(selector);
// /library/<name>; the hash still carries revision and moment (#revision=…&t=…).
const name = decodeURIComponent(location.pathname.slice('/library/'.length));
let item = null, selected = null, loadSequence = 0, toastTimer, disposeViewer = () => {};

async function open() {
  prepareReader(false); disposeViewer(); const sequence = ++loadSequence; clearReview(); const body = $('#viewer-body'); body.replaceChildren();
  $('#viewer-title').textContent = item.title; document.title = `${item.title} | tshare`; $('#viewer-description').textContent = item.description || item.name; $('#viewer-status').textContent = 'Loading revision…';
  let view;
  try { view = await openReview(item, () => sequence === loadSequence); if (!view) return; selected = view; }
  catch (error) { if (sequence === loadSequence) $('#viewer-status').textContent = error.message; return; }
  $('#viewer-title').textContent = view.title; $('#viewer-description').textContent = view.description || view.name; $('#viewer-status').textContent = ''; $('#original').href = contentURL(view); $('#download').href = contentURL(view) + '?download';
  disposeViewer = mountViewer(view, { body, tools: $('#viewer-tools'), copy: copyText, isCurrent: () => sequence === loadSequence, status: message => { $('#viewer-status').textContent = message; } });
}
async function load() {
  $('#viewer-status').textContent = 'Loading…';
  try {
    const response = await fetch('/api/artifacts');
    if (!response.ok) throw Error('Could not load this artifact. Check your connection or authentication, then refresh.');
    item = (await response.json()).artifacts.find(i => i.name === name);
    if (!item) { $('#viewer-title').textContent = 'Not found'; $('#viewer-status').textContent = 'This artifact is no longer available.'; return; }
    await open();
  } catch (error) { $('#viewer-status').textContent = error.message; }
}
async function copyText(text, message = 'Link copied.') { try { await navigator.clipboard.writeText(text); notify(message); } catch { $('#viewer-status').textContent = 'Clipboard unavailable. Copy the text or URL directly.'; } }
function notify(text) { clearTimeout(toastTimer); $('#toast').textContent = text; $('#toast').classList.add('visible'); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3000); }
// Back returns to the home or filtered library this tab came from. The UI sends no referrer, so the list pages record themselves.
const returnTo = sessionStorage.getItem('tshare-return') || '/library';
$('#back').href = returnTo; $('.reader-crumb').href = returnTo;
$('.reader-crumb').firstChild.textContent = returnTo === '/' ? 'Home ' : 'Library ';
$('#back').setAttribute('aria-label', returnTo === '/' ? 'Back to home' : 'Back to library');
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeReaderLayer(); });
$('#copy').onclick = () => copyText(location.href); $('#copy-secondary').onclick = () => copyText(location.href);
$('#remove').onclick = async () => {
  if (!selected || !confirm(`Delete “${selected.title}” from this library? All versions and feedback will be deleted. This cannot be undone.`)) return;
  $('#remove').disabled = true;
  try {
    const response = await fetch(`/api/artifacts/${encodeURIComponent(selected.name)}`, { method: 'DELETE', headers: { 'X-Tshare-Request': 'manage' } });
    if (!response.ok) { const data = await response.json(); throw Error(data.error || 'Could not delete the artifact.'); }
    location.replace('/library');
  } catch (error) { $('#viewer-status').textContent = error.message; } finally { $('#remove').disabled = false; }
};
// Version links and video moments change only the hash.
window.addEventListener('hashchange', () => {
  // Moment links name their artifact (#item=…); one that points elsewhere opens that artifact's page.
  const hash = new URLSearchParams(location.hash.slice(1)), other = hash.get('item');
  if (other && other !== name) { hash.delete('item'); location.assign(`/library/${encodeURIComponent(other)}${hash.size ? '#'+hash : ''}`); return; }
  if (item) open();
});
initReader(); resetReader(); load();
