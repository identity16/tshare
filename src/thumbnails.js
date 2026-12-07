// Captures each current revision once so the library can lay previews out at their own height.
// A sandboxed iframe cannot be measured from the library page, so the web library asks a headless
// Chrome instead, over the DevTools protocol with Node's built-in WebSocket: no npm dependency.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const chromes = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
export const findChrome = () => [process.env.TSHARE_CHROME, ...chromes].find(file => file && fs.existsSync(file)) || null;

// Page width the capture lays out at, the tallest and shortest crops kept, and the stored image scale.
const width = 1280, tallest = 1.3, shortest = 0.5, scale = 0.5;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Chrome's helper processes can still be writing into the profile after the main process exits,
// so a synchronous delete races them (ENOTEMPTY) and, thrown from an exit handler, would crash the server.
export function removeProfile(profile) {
  return new Promise(resolve => fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }, () => resolve()));
}

async function launch(chrome) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tshare-chrome-'));
  const child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', '--hide-scrollbars', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  child.once('exit', () => removeProfile(profile));
  try {
    const endpoint = await new Promise((resolve, reject) => {
      let output = '';
      // A cold first launch on a fresh machine has taken over 15 s (CI), so allow it a generous minute.
      const timer = setTimeout(() => reject(new Error('Chrome did not start within 60 s.')), 60000);
      child.stderr.on('data', chunk => { output += chunk; const match = /DevTools listening on (ws:\/\/\S+)/.exec(output); if (match) { clearTimeout(timer); resolve(match[1]); } });
      child.once('error', error => { clearTimeout(timer); reject(error); });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Chrome exited before DevTools was ready.')); });
    });
    const socket = new WebSocket(endpoint);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('Could not connect to DevTools.')); });
    let next = 0; const pending = new Map(), events = new Set();
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      const waiting = pending.get(message.id);
      if (waiting) { pending.delete(message.id); message.error ? waiting.reject(new Error(message.error.message)) : waiting.resolve(message.result); }
      else for (const listener of events) listener(message);
    };
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++next; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, sessionId })); });
    const close = () => { try { socket.close(); } catch { /* Chrome is being stopped anyway. */ } child.kill(); };
    return { send, events, close };
  } catch (error) { child.kill(); throw error; }
}

function loadEvent(browser, sessionId, timeout) {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); browser.events.delete(listener); resolve(); };
    const listener = message => { if (message.sessionId === sessionId && message.method === 'Page.loadEventFired') done(); };
    // A page that never finishes loading is captured as it stands.
    const timer = setTimeout(done, timeout);
    browser.events.add(listener);
  });
}

async function capture(browser, url, kind, headers) {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  try {
    await send('Page.enable');
    if (headers) { await send('Network.enable'); await send('Network.setExtraHTTPHeaders', { headers }); }
    // The viewport is the shortest crop, so a page shorter than that is never stretched by it.
    await send('Emulation.setDeviceMetricsOverride', { width, height: width * shortest, deviceScaleFactor: 1, mobile: false });
    const loaded = loadEvent(browser, sessionId, 15000);
    await send('Page.navigate', { url });
    await loaded; await sleep(600);
    const evaluate = async expression => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    if (kind === 'image') {
      const ratio = await evaluate('(() => { const image = document.images[0]; if (image?.naturalWidth) return image.naturalHeight / image.naturalWidth; const box = document.documentElement.getBoundingClientRect(); return box.width ? box.height / box.width : 0; })()');
      if (!(ratio > 0)) throw new Error('The image has no size.');
      return { ratio };
    }
    const content = await evaluate('Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0)');
    const height = Math.round(Math.min(Math.max(content || 0, width * shortest), width * tallest));
    const shot = await send('Page.captureScreenshot', { format: 'webp', quality: 72, captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale } });
    return { ratio: height / width, image: Buffer.from(shot.data, 'base64') };
  } finally { await browser.send('Target.closeTarget', { targetId }).catch(() => {}); }
}

// Captures whatever is missing, now and every `interval`; kick() asks for a run sooner.
// Without Chrome nothing is captured and the library keeps its live previews.
export function createThumbnails(store, { origin, password = '', interval = 60000, log = () => {} } = {}) {
  const chrome = findChrome();
  const headers = password ? { Authorization: `Basic ${Buffer.from(`tshare:${password}`).toString('base64')}` } : undefined;
  const failed = new Set();
  let running = null, timer = null, stopped = false;
  async function run() {
    const todo = store.thumbnailTodo().filter(item => !failed.has(item.revision_id));
    if (!todo.length) return;
    const browser = await launch(chrome);
    try {
      for (const item of todo) {
        if (stopped) break;
        const url = `${origin}/revision/${encodeURIComponent(item.name)}/${item.revision_id}/${item.kind === 'html' ? '' : item.entry.split('/').map(encodeURIComponent).join('/')}`;
        try { const { ratio, image } = await capture(browser, url, item.kind, headers); store.setThumbnail(item.revision_id, ratio, image); }
        // A failure is retried after the next restart, not on every run.
        catch (error) { failed.add(item.revision_id); log(`tshare: no preview for ${item.name}: ${error.message}`); }
      }
    } finally { browser.close(); }
  }
  const kick = () => {
    if (!chrome || stopped) return Promise.resolve();
    running ||= run().catch(error => log(`tshare: previews paused: ${error.message}`)).finally(() => { running = null; });
    return running;
  };
  return {
    chrome,
    kick,
    start() { if (!chrome) { log('tshare: no Chrome found, so the library shows live previews. Set TSHARE_CHROME to capture thumbnails.'); return; } timer = setInterval(kick, interval); timer.unref(); kick(); },
    async stop() { stopped = true; clearInterval(timer); await running; },
  };
}
