const { app } = require('@azure/functions');
const { TableClient, TableServiceClient } = require('@azure/data-tables');
const { createHmac, randomBytes, randomInt } = require('node:crypto');
const { isIP } = require('node:net');

// Anonymous Learn2Sign usage totals. Only event names and counts are kept. The address and browser type are used
// once, to make a code with that day's random secret; the secret and the codes are deleted the next day.
const MAX_BODY_BYTES = 300;
const WINDOW_MS = 60 * 60 * 1000;
const EVENTS_PER_WINDOW = 300;
const SHARDS = 8;
const TOTAL_CACHE_MS = 60 * 1000;
const COUNTS_TABLE = 'learn2signusage';
const VISITORS_PREFIX = 'learn2signvisitors';
const allowedOrigins = new Set(['https://dbak91.co.uk', 'https://www.dbak91.co.uk']);
const kinds = ['beginner', 'intermediate', 'refresher', 'quiz', 'flashcards'];
const events = new Set([
  'visit', 'dictionary', 'phrase', 'gate-shown', 'ads-allowed', 'ads-declined', 'ads-blocked',
  ...kinds.map(kind => `start-${kind}`), ...kinds.map(kind => `finish-${kind}`)
]);
const sources = new Set(['reddit', 'facebook']);
const automated = /bot|crawl|spider|headless|lighthouse|preview|scrap/i;
const requestWindows = new Map();
const tables = new Map();
const queues = new Map();
const totals = { visits: 0, sessions: 0, readAt: 0 };

function reply(status, body) {
  return {
    status,
    ...(body ? { jsonBody: body } : {}),
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  };
}

function clientAddress(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  // App Service appends the connecting address; client-supplied prefixes are not trusted.
  const address = forwarded ? forwarded.split(',').pop().trim() : '';
  if (isIP(address)) return address;
  const ipv4 = address.match(/^([\d.]+):\d+$/);
  if (ipv4 && isIP(ipv4[1]) === 4) return ipv4[1];
  const ipv6 = address.match(/^\[([^\]]+)\]:\d+$/);
  return ipv6 && isIP(ipv6[1]) === 6 ? ipv6[1] : 'unknown';
}

function hasCapacity(address) {
  const now = Date.now();
  for (const [key, times] of requestWindows) {
    if (times.every(time => now - time >= WINDOW_MS)) requestWindows.delete(key);
  }
  if (!requestWindows.has(address) && requestWindows.size >= 10000) return false;
  const active = (requestWindows.get(address) || []).filter(time => now - time < WINDOW_MS);
  if (active.length >= EVENTS_PER_WINDOW) return false;
  active.push(now);
  requestWindows.set(address, active);
  return true;
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    reader.releaseLock();
  }
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function visitorsTable(day) {
  return VISITORS_PREFIX + day.replace(/-/g, '');
}

// Creates a table on first use in each process. A failure is forgotten, so the next request tries again.
function openTable(name) {
  if (!tables.has(name)) {
    const client = TableClient.fromConnectionString(process.env.AzureWebJobsStorage, name);
    const ready = client.createTable().then(() => client);
    ready.catch(() => tables.delete(name));
    tables.set(name, ready);
  }
  return tables.get(name);
}

// One update at a time per counter in this process; other instances are handled by the retries in addOne.
function increment(partitionKey, event) {
  const key = `${partitionKey}/${event}`;
  const update = (queues.get(key) || Promise.resolve()).then(() => addOne(partitionKey, event));
  const settled = update.catch(() => {}).then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  queues.set(key, settled);
  return update;
}

// Counts are spread over a few rows so instances rarely update the same one.
async function addOne(partitionKey, event) {
  const table = await openTable(COUNTS_TABLE);
  for (let attempt = 0; attempt < 6; attempt++) {
    const rowKey = `${event}~${randomInt(SHARDS)}`;
    try {
      const current = await table.getEntity(partitionKey, rowKey).catch(error => {
        if (error.statusCode === 404) return null;
        throw error;
      });
      if (current) await table.updateEntity({ partitionKey, rowKey, count: Number(current.count) + 1 }, 'Replace', { etag: current.etag });
      else await table.createEntity({ partitionKey, rowKey, count: 1 });
      return;
    } catch (error) {
      // Another request changed the row first.
      if (error.statusCode !== 409 && error.statusCode !== 412) throw error;
      await new Promise(resolve => setTimeout(resolve, randomInt(20, 60) * (attempt + 1)));
    }
  }
  throw new Error('The counter row stayed busy.');
}

async function createOnce(table, entity) {
  try {
    await table.createEntity(entity);
    return true;
  } catch (error) {
    if (error.statusCode === 409) return false;
    throw error;
  }
}

async function firstVisitToday(day, address, browser) {
  if (address === 'unknown') return false;
  const table = await openTable(visitorsTable(day));
  const secret = { partitionKey: 'secret', rowKey: 'secret', value: randomBytes(32).toString('hex') };
  const value = await createOnce(table, secret) ? secret.value : (await table.getEntity('secret', 'secret')).value;
  const code = createHmac('sha256', Buffer.from(value, 'hex')).update(`${address}|${browser}`).digest('hex').slice(0, 32);
  return createOnce(table, { partitionKey: 'visitor', rowKey: code });
}

async function record(event, source, address, browser) {
  const day = today();
  const isStart = event.startsWith('start-');
  const work = [increment(day, event)];
  if (isStart) work.push(increment('total', 'start'));
  if (source && (isStart || event === 'visit')) work.push(increment(day, `${isStart ? 'start' : 'visit'}-from-${source}`));
  if (event === 'visit') {
    work.push(firstVisitToday(day, address, browser).then(first => first ? increment(day, 'visitor') : undefined));
  }
  const failed = (await Promise.allSettled(work)).find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
}

// Visits are summed from the few rows each day has; session starts keep their own running total.
async function publicTotals() {
  if (!totals.readAt || Date.now() - totals.readAt >= TOTAL_CACHE_MS) {
    const table = await openTable(COUNTS_TABLE);
    const filter = "(RowKey ge 'visit~' and RowKey lt 'visit~~') or PartitionKey eq 'total'";
    let visits = 0;
    let sessions = 0;
    for await (const row of table.listEntities({ queryOptions: { filter } })) {
      if (row.rowKey.startsWith('visit~')) visits += Number(row.count) || 0;
      if (row.partitionKey === 'total' && row.rowKey.startsWith('start~')) sessions += Number(row.count) || 0;
    }
    Object.assign(totals, { visits, sessions, readAt: Date.now() });
  }
  return { visits: totals.visits, sessions: totals.sessions };
}

app.http('learn2signUsage', {
  methods: ['GET', 'POST'],
  authLevel: 'anonymous',
  route: 'learn2sign/usage',
  handler: async (request, context) => {
    if (process.env.LEARN2SIGN_USAGE_ENABLED === 'false') return reply(503, { error: 'Usage counts are paused.' });

    if (request.method === 'GET') {
      try {
        const response = reply(200, await publicTotals());
        response.headers['Cache-Control'] = 'public, max-age=300';
        return response;
      } catch {
        context.error('The Learn2Sign totals could not be read.');
        return reply(503, { error: 'Usage counts are unavailable.' });
      }
    }

    if (!allowedOrigins.has(request.headers.get('origin'))) return reply(403, { error: 'Not available from this site.' });
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return reply(415, { error: 'Send the event as application/json.' });
    }
    const address = clientAddress(request);
    if (!hasCapacity(address)) return reply(429, { error: 'Too many events.' });

    let input;
    try {
      const body = await readBody(request);
      if (body === null) return reply(413, { error: 'The event is too large.' });
      input = JSON.parse(body);
    } catch {
      return reply(400, { error: 'The event must be valid JSON.' });
    }
    if (typeof input?.event !== 'string' || !events.has(input.event)) return reply(400, { error: 'Unknown event.' });

    const browser = request.headers.get('user-agent') || '';
    if (!browser || automated.test(browser)) return reply(204);
    try {
      await record(input.event, sources.has(input.source) ? input.source : '', address, browser);
    } catch {
      context.error('A Learn2Sign usage event could not be counted.');
      return reply(503, { error: 'Usage counts are unavailable.' });
    }
    return reply(204);
  }
});

app.timer('learn2signUsageCleanup', {
  schedule: '0 5 0 * * *',
  handler: async () => {
    const keep = visitorsTable(today());
    const service = TableServiceClient.fromConnectionString(process.env.AzureWebJobsStorage);
    for await (const { name } of service.listTables()) {
      if (!/^learn2signvisitors\d{8}$/.test(name) || name === keep) continue;
      await service.deleteTable(name);
      tables.delete(name);
    }
  }
});
