const { app } = require('@azure/functions');
const { EmailClient } = require('@azure/communication-email');
const { ManagedIdentityCredential } = require('@azure/identity');
const { isIP } = require('node:net');
const { timingSafeEqual } = require('node:crypto');

// Client emails sent from the TradePulseETA Android app, through the same ACS resource as the contact form.
const MAX_BODY_BYTES = 16000;
const MAX_RECIPIENTS = 25;
const WINDOW_MS = 60 * 60 * 1000;
const SENDS_PER_WINDOW = 20;
const RECIPIENTS_PER_DAY = Number(process.env.CLIENT_MESSAGE_DAILY_RECIPIENTS || 200);
const requestWindows = new Map();
const daily = { day: '', recipients: 0 };

function json(status, body) {
  return {
    status,
    jsonBody: body,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  };
}

function clientAddress(request) {
  const forwarded = request.headers.get('x-forwarded-for');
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
  if (active.length >= SENDS_PER_WINDOW) return false;
  active.push(now);
  requestWindows.set(address, active);
  return true;
}

function takeDailyAllowance(count) {
  const today = new Date().toISOString().slice(0, 10);
  if (daily.day !== today) Object.assign(daily, { day: today, recipients: 0 });
  if (daily.recipients + count > RECIPIENTS_PER_DAY) return false;
  daily.recipients += count;
  return true;
}

function validAppKey(supplied) {
  const expected = process.env.CLIENT_MESSAGE_APP_KEY || '';
  if (expected.length < 32 || typeof supplied !== 'string') return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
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

function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && !/[\r\n]/.test(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validConfiguration(endpoint, sender) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443') &&
      url.hostname.endsWith('.communication.azure.com') &&
      /^DoNotReply@[^@]+\.azurecomm\.net$/i.test(sender);
  } catch {
    return false;
  }
}

app.http('client-message', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'client-message',
  handler: async (request, context) => {
    if (process.env.CLIENT_MESSAGE_ENABLED !== 'true') {
      return json(503, { error: 'Sending from the app is turned off. Use your email app instead.' });
    }
    if (!validAppKey(request.headers.get('x-app-key'))) {
      return json(401, { error: 'This app build is not allowed to send email.' });
    }
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json(415, { error: 'Send the request as application/json.' });
    }
    if (!hasCapacity(clientAddress(request))) {
      return json(429, { error: 'Too many emails sent in the last hour. Try again later or use your email app.' });
    }

    let input;
    try {
      const contentLength = Number(request.headers.get('content-length'));
      if (contentLength > MAX_BODY_BYTES) return json(413, { error: 'The message is too large.' });
      const body = await readBody(request);
      if (body === null) return json(413, { error: 'The message is too large.' });
      input = JSON.parse(body);
    } catch {
      return json(400, { error: 'The message must be valid JSON.' });
    }

    const recipients = Array.isArray(input?.to)
      ? [...new Set(input.to.filter(value => typeof value === 'string').map(value => value.trim().toLowerCase()))]
      : [];
    const subject = typeof input?.subject === 'string' ? input.subject.trim() : '';
    const message = typeof input?.message === 'string' ? input.message.trim() : '';
    const replyTo = typeof input?.replyTo === 'string' ? input.replyTo.trim() : '';
    const senderName = typeof input?.senderName === 'string' ? input.senderName.trim() : '';

    if (recipients.length === 0 || recipients.length > MAX_RECIPIENTS || !recipients.every(validEmail) ||
        !subject || subject.length > 150 || /[\r\n]/.test(subject) ||
        !message || message.length > 5000 || !validEmail(replyTo) ||
        senderName.length > 80 || /[\r\n]/.test(senderName)) {
      return json(400, { error: 'Check the recipients, your reply email, subject and message, then try again.' });
    }
    if (!takeDailyAllowance(recipients.length)) {
      return json(429, { error: 'The daily sending limit has been reached. Use your email app for now.' });
    }

    const endpoint = process.env.ACS_EMAIL_ENDPOINT || '';
    const sender = process.env.CONTACT_SENDER || '';
    if (!validConfiguration(endpoint, sender)) {
      context.error('The client message email settings are incomplete or invalid.');
      return json(503, { error: 'Sending from the app is unavailable just now. Use your email app instead.' });
    }

    const footer = `\r\n\r\n--\r\nSent with TradePulseETA on behalf of ${senderName || replyTo}. Reply to this email to contact them.`;
    // A single recipient goes in To; several go in BCC so clients never see one another's address.
    const addressed = recipients.map(address => ({ address }));
    try {
      const abortSignal = AbortSignal.timeout(30000);
      const client = new EmailClient(endpoint, new ManagedIdentityCredential());
      const poller = await client.beginSend({
        senderAddress: sender,
        replyTo: [{ address: replyTo, displayName: senderName || replyTo }],
        recipients: addressed.length === 1 ? { to: addressed } : { bcc: addressed },
        content: { subject, plainText: message.replace(/\r?\n/g, '\r\n') + footer },
        disableUserEngagementTracking: true
      }, { abortSignal, updateIntervalInMs: 1000 });
      const result = await poller.pollUntilDone({ abortSignal });
      if (result?.status !== 'Succeeded') throw new Error('Email send did not succeed');
    } catch {
      daily.recipients -= recipients.length;
      context.error('A client message could not be sent.');
      return json(502, { error: 'The email could not be sent just now. Try again or use your email app.' });
    }

    return json(200, { message: `Sent to ${recipients.length} client${recipients.length === 1 ? '' : 's'}.` });
  }
});
