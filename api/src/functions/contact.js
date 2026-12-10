const { app } = require('@azure/functions');
const { EmailClient } = require('@azure/communication-email');
const { ManagedIdentityCredential } = require('@azure/identity');
const { isIP } = require('node:net');

const MAX_BODY_BYTES = 8000;
const WINDOW_MS = 60 * 60 * 1000;
const REQUESTS_PER_WINDOW = 5;
const requestWindows = new Map();
const services = new Set(['Websites', 'Android apps', 'Free or paid general advice']);
const websitePlans = new Set(['Starter Website', 'Business Website', 'Premium Website', 'Not sure yet']);
const allowedOrigins = new Set((process.env.CONTACT_ALLOWED_ORIGINS || 'https://dbak91.co.uk,https://www.dbak91.co.uk,https://delightful-mushroom-0604f1010.6.azurestaticapps.net').split(',').map(origin => origin.trim()).filter(Boolean));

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
  if (active.length >= REQUESTS_PER_WINDOW) return false;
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

function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && !/[\r\n]/.test(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validConfiguration(endpoint, sender, recipient) {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443') &&
      url.hostname.endsWith('.communication.azure.com') &&
      /^DoNotReply@[^@]+\.azurecomm\.net$/i.test(sender) &&
      recipient.toLowerCase() === 'hello@dbak91.co.uk';
  } catch {
    return false;
  }
}

app.http('contact', {
  methods: ['POST'],
  authLevel: 'anonymous',
  route: 'contact',
  handler: async (request, context) => {
    if (process.env.CONTACT_ENABLED !== 'true') {
      return json(503, { error: 'The contact form is temporarily unavailable. Please email hello@dbak91.co.uk.' });
    }
    if (!allowedOrigins.has(request.headers.get('origin'))) {
      return json(403, { error: 'This form is available from the Dbak91 website only.' });
    }
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json(415, { error: 'Send the request as application/json.' });
    }
    if (!hasCapacity(clientAddress(request))) {
      return json(429, { error: 'Too many enquiries have been submitted. Please try again later or email hello@dbak91.co.uk.' });
    }

    let input;
    try {
      const contentLength = Number(request.headers.get('content-length'));
      if (contentLength > MAX_BODY_BYTES) return json(413, { error: 'The enquiry is too large.' });
      const body = await readBody(request);
      if (body === null) return json(413, { error: 'The enquiry is too large.' });
      input = JSON.parse(body);
    } catch {
      return json(400, { error: 'The enquiry must be valid JSON.' });
    }

    const service = typeof input?.service === 'string' ? input.service.trim() : '';
    const plan = typeof input?.plan === 'string' ? input.plan.trim() : '';
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    const email = typeof input?.email === 'string' ? input.email.trim() : '';
    const message = typeof input?.message === 'string' ? input.message.trim() : '';
    const website = typeof input?.website === 'string' ? input.website.trim() : '';

    if (website) return json(200, { message: 'Thanks — your enquiry has been sent.' });
    if (!services.has(service) || (service === 'Websites' ? !websitePlans.has(plan) : Boolean(plan)) ||
        name.length > 120 || /[\r\n]/.test(name) || !validEmail(email) ||
        !message || message.length > 3000) {
      return json(400, { error: 'Check the form fields and try again.' });
    }

    const endpoint = process.env.ACS_EMAIL_ENDPOINT || '';
    const sender = process.env.CONTACT_SENDER || '';
    const recipient = process.env.CONTACT_RECIPIENT || '';
    if (!validConfiguration(endpoint, sender, recipient)) {
      context.error('The contact email settings are incomplete or invalid.');
      return json(503, { error: 'The contact form is temporarily unavailable. Please email hello@dbak91.co.uk.' });
    }

    const plainText = [
      'New website enquiry',
      '',
      `Service: ${service}`,
      ...(service === 'Websites' ? [`Website plan: ${plan}`] : []),
      `Name: ${name || 'Not provided'}`,
      `Email: ${email}`,
      '',
      'Project details:',
      message
    ].join('\r\n');

    try {
      const abortSignal = AbortSignal.timeout(30000);
      const client = new EmailClient(endpoint, new ManagedIdentityCredential());
      const poller = await client.beginSend({
        senderAddress: sender,
        replyTo: [{ address: email, displayName: name || email }],
        recipients: { to: [{ address: recipient, displayName: 'Dbak91 enquiries' }] },
        content: { subject: `Dbak91 website enquiry: ${service}`, plainText },
        disableUserEngagementTracking: true
      }, { abortSignal, updateIntervalInMs: 1000 });
      const result = await poller.pollUntilDone({ abortSignal });
      if (result?.status !== 'Succeeded') throw new Error('Email send did not succeed');
    } catch {
      context.error('The contact email could not be sent.');
      return json(502, { error: 'Your enquiry could not be sent just now. Please try again or email hello@dbak91.co.uk.' });
    }

    return json(200, { message: 'Thanks — your enquiry has been sent.' });
  }
});
