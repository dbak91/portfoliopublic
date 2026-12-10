const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const project = path.join(root, 'projects', 'Learn2Sign');

function adsApi() {
  const window = { Promise, setInterval, clearInterval };
  vm.runInNewContext(fs.readFileSync(path.join(project, 'ad-config.js'), 'utf8'), { window, Object });
  vm.runInNewContext(fs.readFileSync(path.join(project, 'ads.js'), 'utf8'), { window, Promise, Math, Number });
  return { api: window.Learn2SignAds, config: window.Learn2SignAdConfig };
}

const KEY = '0123456789abcdef0123456789abcdef';

test('the third incorrect answer schedules a break and resets both counters', () => {
  const counter = adsApi().api.createBreakCounter();
  assert.deepEqual([counter.record(false), counter.record(false)], ['', '']);
  assert.equal(counter.record(false), 'incorrectAnswers');
  assert.equal(counter.record(true), '');
});

test('the sixth correct answer schedules a break', () => {
  const counter = adsApi().api.createBreakCounter();
  for (let answer = 1; answer < 6; answer += 1) assert.equal(counter.record(true), '');
  assert.equal(counter.record(true), 'correctAnswers');
});

test('the first threshold wins for mixed results', () => {
  const counter = adsApi().api.createBreakCounter();
  for (let answer = 0; answer < 5; answer += 1) counter.record(true);
  for (let answer = 0; answer < 2; answer += 1) counter.record(false);
  assert.equal(counter.record(false), 'incorrectAnswers');
});

test('no ad break is offered before adverts are allowed', () => {
  assert.equal(adsApi().api.breakReady(), false);
});

test('practice games wait for adverts to be allowed', () => {
  assert.equal(adsApi().api.practiceState(), 'consent');
});

test('practice games stay closed when the ad settings are blocked', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(project, 'ads.js'), 'utf8'), { window, Promise, Math, Number });
  assert.equal(window.Learn2SignAds.practiceState(), 'blocked');
});

test('Adsterra units must point at https invoke.js for their own key', () => {
  const { cleanUnit } = adsApi().api.adsterra;
  assert.equal(cleanUnit({ key: KEY, src: `https://bauval.org/22/${KEY}` }).src, `https://bauval.org/22/${KEY}`);
  assert.equal(cleanUnit({ key: KEY, src: `//pl123.Example-CDN.com/${KEY}/invoke.js` }).src, `//pl123.example-cdn.com/${KEY}/invoke.js`);
  assert.equal(cleanUnit({ key: KEY, src: `https://bauval.org/22/${KEY}/extra.js` }), null);
  assert.equal(cleanUnit({ key: KEY, src: `https://bauval.org/22/${KEY}?x=1` }), null);
  assert.equal(cleanUnit({ key: KEY, src: `https://pl123.example-cdn.com/${KEY}/invoke.js` }).src, `https://pl123.example-cdn.com/${KEY}/invoke.js`);
  assert.equal(cleanUnit({ key: KEY, src: ` https://www.example-format.com/${KEY}/invoke.js ` }).key, KEY);
  assert.equal(cleanUnit({ key: KEY, src: `http://www.example-format.com/${KEY}/invoke.js` }), null);
  assert.equal(cleanUnit({ key: KEY, src: `//www.example-format.com/ffffffffffffffffffffffffffffffff/invoke.js` }), null);
  assert.equal(cleanUnit({ key: KEY, src: `//www.example-format.com/${KEY}/other.js` }), null);
  assert.equal(cleanUnit({ key: 'short', src: '//www.example-format.com/short/invoke.js' }), null);
  assert.equal(cleanUnit({ key: '', src: '' }), null);
});

test('the largest banner that fits the space is chosen', () => {
  const { pickBanner } = adsApi().api.adsterra;
  const units = [[728, 90], [468, 60], [320, 50], [300, 250]].map(([width, height]) => ({ width, height }));
  assert.equal(pickBanner(units, 1000, 90).width, 728);
  assert.equal(pickBanner(units, 700, 90).width, 468);
  assert.equal(pickBanner(units, 343, 90).width, 320);
  assert.equal(pickBanner(units, 343, 250).width, 300);
  assert.equal(pickBanner(units, 300, 90), null);
});

test('every Adsterra unit pasted into ad-config.js is usable', () => {
  const { api, config } = adsApi();
  const units = [config.adsterra.nativeBanner, ...config.adsterra.banners];
  for (const unit of units.filter(unit => unit.key || unit.src)) {
    assert.ok(api.adsterra.cleanUnit(unit), `Check the key and invoke.js address for ${JSON.stringify(unit)}`);
  }
  for (const banner of config.adsterra.banners.filter(unit => unit.key)) {
    assert.ok([[728, 90], [468, 60], [320, 50], [300, 250], [160, 300], [160, 600]].some(([w, h]) => w === banner.width && h === banner.height), `${banner.width}x${banner.height} is not an Adsterra banner size`);
  }
});

test('only Learn2Sign may relax the Content Security Policy for ad scripts', () => {
  const hosting = JSON.parse(fs.readFileSync(path.join(root, 'staticwebapp.config.json'), 'utf8'));
  const globalPolicy = hosting.globalHeaders['Content-Security-Policy'];
  assert.match(globalPolicy, /script-src 'self' 'unsafe-inline';/);
  assert.match(globalPolicy, /frame-src 'none'/);
  const relaxed = hosting.routes.filter(route => route.headers && route.headers['Content-Security-Policy']);
  assert.deepEqual(relaxed.map(route => route.route), ['/projects/Learn2Sign/*']);
  assert.match(relaxed[0].headers['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.match(relaxed[0].headers['Content-Security-Policy'], /object-src 'none'/);
});

test('no other public page references the ad code', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public-site.json'), 'utf8'));
  const pages = manifest.files.filter(name => name.endsWith('.html')).map(name => path.join(root, name));
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith('.')) return [];
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : /\.(html|js)$/.test(entry.name) ? [full] : [];
  });
  manifest.directories.forEach(dir => pages.push(...walk(path.join(root, dir))));
  const outside = pages.filter(file => !file.startsWith(project + path.sep));
  assert.ok(outside.length > 10);
  for (const file of outside) {
    const content = fs.readFileSync(file, 'utf8');
    const adCode = /Learn2SignAds|ad-config\.js|atOptions|\/invoke\.js|adsbygoogle|<script[^>]*(adsterra|highperformanceformat|profitable)/i;
    assert.ok(!adCode.test(content), `Ad code found in ${path.relative(root, file)}`);
  }
});
