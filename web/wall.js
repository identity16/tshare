import { contentURL, viewerType } from './viewer.js';

// The wall shows each artifact as it looks, at its own height, in reading order.
// Captured revisions carry thumbRatio (height over width): HTML shows the stored thumbnail, images the file itself.
// Anything not captured yet falls back to a live, sandboxed preview of the page at desktop width.
export const typeLabels = { html:'HTML', markdown:'Markdown', image:'Images', video:'Videos', pdf:'PDF', folder:'Folders', file:'Files' };
const glyphs = { markdown:'#', pdf:'PDF', folder:'[ / ]', file:'{ }', video:'▷' };
const desktop = 1280, fallbackRatio = 0.75, glyphRatio = 0.62;
export const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const shortDate = value => new Date(value).toLocaleDateString('en', { month:'short', day:'numeric' });

export function preview(item) {
  const type = viewerType(item), label = `<span class="tile-type">${typeLabels[type] || 'File'}</span>`;
  if (item.kind === 'html' && item.thumbRatio) return `<span class="tile-preview" data-ratio="${item.thumbRatio}">${label}<img loading="lazy" src="/thumb/${encodeURIComponent(item.revision_id)}.webp" alt=""></span>`;
  if (item.kind === 'image') return `<span class="tile-preview is-image" data-ratio="${item.thumbRatio || fallbackRatio}">${label}<img loading="lazy" src="${escape(contentURL(item))}" alt=""></span>`;
  if (item.kind === 'html') return `<span class="tile-preview is-live" data-ratio="${fallbackRatio}">${label}<iframe loading="lazy" src="${escape(contentURL(item))}" sandbox title="" tabindex="-1" aria-hidden="true"></iframe></span>`;
  return `<span class="tile-preview is-glyph" data-ratio="${glyphRatio}">${label}<span class="file-glyph" aria-hidden="true">${glyphs[type] || '{ }'}</span></span>`;
}

// Grid rows are a few pixels tall and each tile spans as many as it needs, so the DOM, the tab order
// and the visual order all stay newest first while the columns pack like a masonry wall.
export function layoutWall(wall) {
  const columns = getComputedStyle(wall).gridTemplateColumns.split(' ').length;
  const first = wall.querySelector('.tile-preview');
  if (!first) return;
  wall.style.setProperty('--live-scale', String(first.clientWidth / desktop));
  const row = parseFloat(getComputedStyle(wall).gridAutoRows), gap = parseFloat(getComputedStyle(wall).rowGap);
  for (const tile of wall.children) tile.style.gridRowEnd = columns > 1 ? `span ${Math.ceil((tile.firstElementChild.getBoundingClientRect().height + gap) / (row + gap))}` : '';
}

export function mountWall(wall) {
  for (const box of wall.querySelectorAll('[data-ratio]')) box.style.aspectRatio = `1 / ${Math.min(Math.max(Number(box.dataset.ratio), 0.4), 1.6)}`;
  layoutWall(wall);
  document.fonts?.ready.then(() => layoutWall(wall));
  if (!wall.observer) { wall.observer = new ResizeObserver(() => layoutWall(wall)); wall.observer.observe(wall); }
}
