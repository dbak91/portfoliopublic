// Renders images/social/*.jpg, one share image per sub-page, from scripts/social-previews.json.
// The frame (bands, edges, ticks, marks) comes from images/social-preview-square.svg, whose comments
// set the rules: 1200x1200, bands at y 0-302 and 873-1199, everything important within y 344-820.
// The homepage keeps images/social-preview-square.png and is never touched here.
//
// Usage: stage the site, serve .site on http://127.0.0.1:8765, then
//   node scripts/build_social_previews.mjs [name ...]
// Needs Chrome, and internet access for the Lato and Cousine fonts.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = process.env.PREVIEW_ORIGIN || 'http://127.0.0.1:8765';
const OUT = path.join(ROOT, 'images', 'social');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const only = new Set(process.argv.slice(2));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const esc = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = page => page.replace(/\/index\.html$/, '').replace(/\.html$/, '').replace(/\//g, '-').toLowerCase();

// Run inside the captured page before its screenshot.
const PREPARE = {
  common: `document.querySelectorAll('.storage-notice, #l2s-ad-rail, #l2s-ad-inline').forEach(e => e.remove());
    const still = document.createElement('style');
    still.textContent = '*{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';
    document.head.append(still);`,
  // Only CC0 clips, so no uncredited CC BY frame is republished inside a share image.
  learn2sign: `const signs = await (await fetch('/projects/Learn2Sign/data/signs.json')).json();
    const free = new Set(signs.filter(s => s.Licence === 'CC0-1.0').map(s => 'word:' + s.Media.split('/').pop().replace('.mp4', '')));
    document.querySelectorAll('#dictionary-results [data-open-sign]').forEach(card => { if (!free.has(card.dataset.openSign)) card.remove(); });
    document.querySelectorAll('img').forEach(img => { img.loading = 'eager'; });
    if (!location.search) window.scrollTo(0, 205);`,
  photos: `document.querySelectorAll('img').forEach(img => { img.loading = 'eager'; });
    const photo = document.querySelector('main img');
    if (photo) window.scrollTo(0, photo.getBoundingClientRect().top + scrollY - 70);`,
  soundboard: `const board = document.querySelector('#sb-app');
    if (board) window.scrollTo(0, board.getBoundingClientRect().top + scrollY - 70);`,
  article: `const heading = document.querySelector('h1');
    if (heading) window.scrollTo(0, Math.max(0, heading.getBoundingClientRect().top + scrollY - 110));`
};

const SETTLE = `await document.fonts.ready;
  await Promise.race([
    Promise.all([...document.images].filter(i => !i.complete).map(i => new Promise(r => { i.onload = i.onerror = r; }))),
    new Promise(r => setTimeout(r, 4000))]);
  await new Promise(r => setTimeout(r, 400));`;

async function connect() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'social-'));
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--hide-scrollbars', '--no-first-run', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i += 1) {
    await sleep(250);
    try {
      target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(t => t.type === 'page');
    } catch { /* not listening yet */ }
  }
  if (!target) throw new Error('Chrome did not start.');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(resolve => { socket.onopen = resolve; });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (!message.id) return;
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    id += 1;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  await send('Page.enable');
  await send('Emulation.setEmulatedMedia', { features: [
    { name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  return { send, close: () => { socket.close(); chrome.kill(); } };
}

async function run(send, body) {
  const result = await send('Runtime.evaluate', { expression: `(async () => {${body}})()`, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || 'page script failed');
  return result.result.value;
}

const setSize = (send, width, height, scale = 1) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });

async function capturePage(send, shot) {
  await setSize(send, 1000, 776, 1.25);
  await send('Page.navigate', { url: 'about:blank' });
  await sleep(150);
  await send('Page.navigate', { url: `${SITE}/${shot.url}` });
  await sleep(2500);
  await run(send, PREPARE.common + (PREPARE[shot.prepare] || '') + SETTLE);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  return `data:image/png;base64,${data}`;
}

const dataUrl = file =>
  `data:image/${file.endsWith('.png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(path.join(ROOT, file)).toString('base64')}`;

function artwork(frame, entry, images) {
  const page = Boolean(entry.shot.url);
  const wide = page || entry.shot.fit === 'wide';
  const left = wide ? 588 : 748;
  const columnEnd = wide ? 524 : 684;
  const lines = entry.lines.map((line, i) => `<div${i === entry.lines.length - 1 ? ' class="accent"' : ''}>${esc(line)}</div>`).join('');
  const shots = images.map(src => `<img src="${src}" alt="">`).join('');
  return `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cousine:wght@400;700&family=Lato:wght@400;700&display=block">
<style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:1200px;position:relative;overflow:hidden;font-family:Lato,sans-serif}
svg{position:absolute;inset:0}
.mono{font-family:Cousine,monospace}
.eyebrow{position:absolute;left:68px;top:346px;font-size:17px;letter-spacing:2.6px;color:#536157;line-height:21px;white-space:nowrap}
.eyebrow::before{content:"";display:inline-block;width:11px;height:11px;margin-right:13px;background:#2d623a}
#title{position:absolute;left:62px;top:384px;width:${columnEnd - 62}px;font-weight:700;color:#18221b;white-space:nowrap}
#title div{width:max-content}
.accent{color:#2d623a}
#lead{position:absolute;left:66px;width:${columnEnd - 66}px;bottom:448px;font-size:26px;line-height:34px;color:#536157}
.rule{position:absolute;left:66px;top:763px;width:${columnEnd - 66}px;height:1px;background:#bfcbbb}
.url{position:absolute;left:66px;top:784px;font-size:25px;line-height:32px;font-weight:700;letter-spacing:-.4px;color:#18221b}
.url span{color:#2d623a;margin-right:20px}
.meta{position:absolute;right:${1200 - columnEnd}px;top:792px;font-size:14px;line-height:18px;letter-spacing:2.2px;margin-right:-2.2px;color:#536157}
.divider{position:absolute;left:${left - 32}px;top:344px;height:476px;border-left:1px dashed #bfcbbb}
.panel{position:absolute;left:${left}px;top:344px;width:${1136 - left}px;height:476px;background:#16231d;border-top:6px solid #c2ee73;overflow:hidden}
.grid{position:absolute;inset:0;background-image:linear-gradient(#1f3027 1px,transparent 1px),linear-gradient(90deg,#1f3027 1px,transparent 1px);background-size:22px 22px}
.label{position:absolute;left:28px;right:28px;top:20px;font-size:14px;letter-spacing:2.2px;line-height:18px;color:#bdd0b8;white-space:nowrap}
.label::before{content:"";display:inline-block;width:9px;height:9px;margin-right:11px;background:#c2ee73}
.shots{position:absolute;left:0;right:0;top:50px;bottom:0;display:flex;align-items:center;justify-content:center;gap:16px;border-top:1px solid #405044}
.page .shots{border:2px solid #16231d;border-top:1px solid #405044}
.page .shots img{width:100%;height:100%;object-fit:cover;object-position:top center}
.app .shots{padding:14px 24px}
.app .shots img{display:block;min-width:0;max-width:100%;max-height:100%;border:2px solid #c2ee73;border-radius:12px}
</style><body>${frame}
<div class="eyebrow mono">DBAK91 / ${esc(entry.tag)}</div>
<div id="title">${lines}</div><div id="lead">${esc(entry.lead)}</div><div class="rule"></div>
<div class="url mono"><span>→</span>dbak91.co.uk</div><div class="meta mono">${esc(entry.meta)}</div><div class="divider"></div>
<div class="panel ${page ? 'page' : 'app'}"><div class="grid"></div><div class="label mono">${esc(entry.tag)}</div><div class="shots">${shots}</div></div>`;
}

// Largest title (up to the homepage's 92px) that fits its column above the lead.
const FIT = `await document.fonts.load('700 40px Lato'); await document.fonts.load('400 17px Cousine');
  const title = document.getElementById('title'), lead = document.getElementById('lead');
  const room = lead.offsetTop - 16 - title.offsetTop;
  let px = 92;
  for (; px > 30; px -= 1) {
    title.style.fontSize = px + 'px'; title.style.lineHeight = (px * .957) + 'px'; title.style.letterSpacing = (px * -.0424) + 'px';
    const widest = Math.max(...[...title.children].map(d => d.offsetWidth));
    if (widest <= title.clientWidth && title.offsetHeight <= room) break;
  }
  title.style.top = (title.offsetTop + Math.max(0, (room - title.offsetHeight) / 2)) + 'px';
  const label = document.querySelector('.label');
  return { px, lato: document.fonts.check('700 40px Lato'), cousine: document.fonts.check('400 17px Cousine'),
    leadLines: lead.offsetHeight / 34, labelFits: label.scrollWidth <= label.clientWidth };`;

const svg = fs.readFileSync(path.join(ROOT, 'images', 'social-preview-square.svg'), 'utf8');
const frame = `${svg.slice(svg.indexOf('<svg'), svg.indexOf('<!-- Copy column -->'))}</svg>`;
const entries = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'social-previews.json'), 'utf8'));
fs.mkdirSync(OUT, { recursive: true });
const browser = await connect();
try {
  for (const entry of entries) {
    const name = nameOf(entry.page);
    if (only.size && !only.has(name)) continue;
    const images = entry.shot.url ? [await capturePage(browser.send, entry.shot)] : entry.shot.images.map(dataUrl);
    await setSize(browser.send, 1200, 1200);
    const file = path.join(os.tmpdir(), `social-${name}.html`);
    fs.writeFileSync(file, artwork(frame, entry, images));
    await browser.send('Page.navigate', { url: `file:///${file.replace(/\\/g, '/')}` });
    await sleep(800);
    const fit = await run(browser.send, SETTLE + FIT);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'jpeg', quality: 88 });
    fs.writeFileSync(path.join(OUT, `${name}.jpg`), Buffer.from(data, 'base64'));
    fs.rmSync(file);
    console.log(name, `${Math.round(data.length * 0.75 / 1024)} KB`, JSON.stringify(fit));
  }
} finally {
  browser.close();
}
