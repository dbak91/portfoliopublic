const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const fault = statusCode => Object.assign(new Error(`storage ${statusCode}`), { statusCode });

function usage({ env = {}, offline = false, raceOnce = false } = {}) {
  const store = new Map();
  const handlers = {};
  let now = Date.parse('2026-11-22T12:00:00Z');
  let version = 0;
  let race = raceOnce;
  class TableClient {
    static fromConnectionString(connection, name) { return Object.assign(new TableClient(), { name }); }
    async createTable() {
      if (offline) throw fault(500);
      if (!store.has(this.name)) store.set(this.name, new Map());
    }
    get rows() { return store.get(this.name); }
    async getEntity(partitionKey, rowKey) {
      const row = this.rows.get(`${partitionKey}/${rowKey}`);
      if (!row) throw fault(404);
      return { ...row };
    }
    async createEntity(entity) {
      const key = `${entity.partitionKey}/${entity.rowKey}`;
      if (this.rows.has(key)) throw fault(409);
      this.rows.set(key, { ...entity, etag: String(++version) });
    }
    async updateEntity(entity, mode, { etag }) {
      const key = `${entity.partitionKey}/${entity.rowKey}`;
      if (race) { race = false; throw fault(412); }
      if (this.rows.get(key).etag !== etag) throw fault(412);
      this.rows.set(key, { ...entity, etag: String(++version) });
    }
    async *listEntities() {
      for (const row of this.rows.values()) if (row.partitionKey === 'total' || /^visit~\d$/.test(row.rowKey)) yield row;
    }
  }
  class TableServiceClient {
    static fromConnectionString() { return new TableServiceClient(); }
    async *listTables() { for (const name of [...store.keys()]) yield { name }; }
    async deleteTable(name) { store.delete(name); }
  }
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  vm.runInNewContext(fs.readFileSync(path.join(root, 'api/src/functions/learn2signUsage.js'), 'utf8'), {
    require: name => {
      if (name === '@azure/functions') {
        return { app: { http: (id, config) => { handlers.http = config.handler; }, timer: (id, config) => { handlers.timer = config.handler; } } };
      }
      if (name === '@azure/data-tables') return { TableClient, TableServiceClient };
      return require(name);
    },
    process: { env: { AzureWebJobsStorage: 'test-only', ...env } }, Buffer, Date: FakeDate, setTimeout
  });
  const errors = [];
  return {
    store, errors, handlers,
    advance(ms) { now += ms; },
    send(body, headers = {}) {
      return handlers.http(new Request('https://example.test/api/learn2sign/usage', {
        method: 'POST',
        headers: {
          origin: 'https://dbak91.co.uk', 'content-type': 'application/json', 'user-agent': 'Firefox',
          'x-forwarded-for': '203.0.113.1:1000', ...headers
        },
        body: typeof body === 'string' ? body : JSON.stringify(body)
      }), { error: text => errors.push(text) });
    },
    read() { return handlers.http(new Request('https://example.test/api/learn2sign/usage'), { error: text => errors.push(text) }); },
    count(event, partition = '2026-11-22') {
      const rows = store.get('learn2signusage');
      return [...(rows ? rows.values() : [])]
        .filter(row => row.partitionKey === partition && row.rowKey.split('~')[0] === event)
        .reduce((sum, row) => sum + row.count, 0);
    }
  };
}

test('each load counts as a visit but the same person counts once a day', async () => {
  const api = usage();
  for (let i = 0; i < 3; i++) assert.equal((await api.send({ event: 'visit' }, { 'x-forwarded-for': `203.0.113.1:${1000 + i}` })).status, 204);
  await api.send({ event: 'visit' }, { 'x-forwarded-for': '203.0.113.2:1000' });
  assert.equal(api.count('visit'), 4);
  assert.equal(api.count('visitor'), 2);
  api.advance(24 * 60 * 60 * 1000);
  await api.send({ event: 'visit' });
  assert.equal(api.count('visitor', '2026-11-23'), 1);
});

test('no address or browser is stored, and the same person gets an unrelated code next day', async () => {
  const api = usage();
  await api.send({ event: 'visit' });
  api.advance(24 * 60 * 60 * 1000);
  await api.send({ event: 'visit' });
  const stored = JSON.stringify([...api.store].map(([name, rows]) => [name, [...rows]]));
  assert.doesNotMatch(stored, /203\.0\.113|Firefox/);
  const codes = ['20261122', '20261123'].map(day => [...api.store.get(`learn2signvisitors${day}`).values()].find(row => row.partitionKey === 'visitor').rowKey);
  assert.match(codes[0], /^[0-9a-f]{32}$/);
  assert.notEqual(codes[0], codes[1]);
});

test('the nightly timer deletes earlier codes and secrets and keeps the totals', async () => {
  const api = usage();
  await api.send({ event: 'visit' });
  api.advance(24 * 60 * 60 * 1000);
  await api.send({ event: 'visit' });
  await api.handlers.timer();
  assert.deepEqual([...api.store.keys()].sort(), ['learn2signusage', 'learn2signvisitors20261123']);
  assert.equal(api.count('visit'), 1);
});

test('session starts feed the public total and Reddit is counted separately', async () => {
  const api = usage();
  await api.send({ event: 'visit', source: 'reddit' });
  await api.send({ event: 'start-beginner', source: 'reddit' });
  await api.send({ event: 'start-quiz', source: 'elsewhere' });
  await api.send({ event: 'finish-quiz' });
  assert.equal(api.count('visit-from-reddit'), 1);
  assert.equal(api.count('start-from-reddit'), 1);
  assert.equal(api.count('start-from-elsewhere'), 0);
  const response = await api.read();
  assert.deepEqual({ ...response.jsonBody }, { visits: 1, sessions: 2 });
});

test('a busy counter row is retried rather than losing the event', async () => {
  const api = usage({ raceOnce: true });
  for (let i = 0; i < 30; i++) assert.equal((await api.send({ event: 'dictionary' })).status, 204);
  assert.equal(api.count('dictionary'), 30);
});

test('visitors arriving together are all counted', async () => {
  const api = usage();
  await Promise.all(Array.from({ length: 60 }, (_, i) => api.send({ event: 'visit' }, { 'x-forwarded-for': `203.0.113.${i % 20}:1` })));
  assert.equal(api.count('visit'), 60);
  assert.equal(api.count('visitor'), 20);
});

test('unknown events, other sites, other formats, large bodies and bots are not counted', async () => {
  const api = usage();
  for (const body of [null, {}, { event: 'visitor' }, { event: 'start-anything' }, { event: ['visit'] }, '{']) assert.equal((await api.send(body)).status, 400);
  for (const origin of ['https://attacker.example', 'https://dbak91.co.uk.attacker.example', 'null', 'http://127.0.0.1:8765']) assert.equal((await api.send({ event: 'visit' }, { origin })).status, 403);
  assert.equal((await api.send({ event: 'visit' }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await api.send({ event: 'visit', extra: 'x'.repeat(300) })).status, 413);
  assert.equal((await api.send({ event: 'visit' }, { 'user-agent': 'Googlebot/2.1' })).status, 204);
  assert.equal(api.store.size, 0);
});

test('one address cannot inflate the counts without limit', async () => {
  const api = usage();
  let refused = 0;
  for (let i = 0; i < 301; i++) if ((await api.send({ event: 'visit' }, { 'x-forwarded-for': `198.51.100.${i % 200}, 203.0.113.9:${2000 + i}` })).status === 429) refused++;
  assert.equal(refused, 1);
});

test('storage failures stay generic and the pause setting stops counting', async () => {
  const broken = usage({ offline: true });
  assert.equal((await broken.send({ event: 'visit' })).status, 503);
  assert.equal((await broken.read()).status, 503);
  assert.doesNotMatch(broken.errors.join(' '), /203\.0\.113|storage 500/);
  const paused = usage({ env: { LEARN2SIGN_USAGE_ENABLED: 'false' } });
  assert.equal((await paused.send({ event: 'visit' })).status, 503);
  assert.equal(paused.store.size, 0);
});

function page(hostname, { search = '', referrer = '', navigator = {}, totals = { visits: 1234, sessions: 1 } } = {}) {
  const calls = [];
  const window = {
    location: { hostname, search },
    fetch(url, options) { calls.push(options); return Promise.resolve({ ok: true, json: () => Promise.resolve(totals) }); }
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'projects/Learn2Sign/usage.js'), 'utf8'), { window, document: { referrer }, navigator, Promise });
  return { api: window.Learn2SignUsage, calls };
}

test('the page counts only on the live site and respects browser privacy signals', async () => {
  const live = page('dbak91.co.uk');
  live.api.countOnce('visit');
  live.api.countOnce('visit');
  assert.equal(live.calls.length, 1);
  assert.equal(live.calls[0].body, '{"event":"visit"}');
  assert.equal(live.calls[0].credentials, 'omit');
  assert.equal(await live.api.totals(), '1,234 visits · 1 practice session');
  assert.equal(await page('dbak91.co.uk', { totals: { sessions: 2 } }).api.totals(), '2 practice sessions');
  assert.equal(await page('dbak91.co.uk', { totals: {} }).api.totals(), '');
  assert.equal(await page('127.0.0.1').api.totals(), '');
  for (const quiet of [page('127.0.0.1'), page('dbak91.co.uk.example'), page('dbak91.co.uk', { navigator: { globalPrivacyControl: true } }), page('dbak91.co.uk', { navigator: { doNotTrack: '1' } })]) {
    quiet.api.count('visit');
    assert.equal(quiet.calls.length, 0);
  }
});

test('Reddit is recognised by tagged link or referrer only', () => {
  const source = options => { const p = page('dbak91.co.uk', options); p.api.count('visit'); return JSON.parse(p.calls[0].body).source; };
  assert.equal(source({ search: '?from=reddit' }), 'reddit');
  assert.equal(source({ referrer: 'https://www.reddit.com/' }), 'reddit');
  assert.equal(source({ referrer: 'https://out.reddit.com/x' }), 'reddit');
  assert.equal(source({ referrer: 'https://notreddit.com/' }), undefined);
  assert.equal(source({ search: '?from=anything' }), undefined);
});

test('every event the app sends is one the Function accepts', () => {
  const server = fs.readFileSync(path.join(root, 'api/src/functions/learn2signUsage.js'), 'utf8');
  const client = fs.readFileSync(path.join(root, 'projects/Learn2Sign/learn2sign.js'), 'utf8');
  const sent = [...client.matchAll(/countUse\(([^)]*)\)/g)].flatMap(call => [...call[1].matchAll(/'([a-z-]+[a-z])'/g)].map(match => match[1]));
  assert.ok(sent.length >= 7);
  for (const event of sent) assert.ok(server.includes(`'${event}'`), event);
  const plans = JSON.parse(fs.readFileSync(path.join(root, 'projects/Learn2Sign/data/learning-plans.json'), 'utf8'));
  for (const plan of plans) assert.ok(server.includes(`'${plan.Name.toLowerCase()}'`), plan.Name);
});
