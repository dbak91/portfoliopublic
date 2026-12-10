'use strict';
// Writes one short blog post with the Azure OpenAI deployment the AI Playground Function
// app already uses (gpt-4.1-mini) and saves it to blog-content/<slug>.json, where
// scripts/prerender-blog.cjs publishes it. .github/workflows/weekly-blog.yml runs this every\n// day at 09:00 UK time, then commits the post and redeploys the site.
//
//   node scripts/weekly-blog-post.cjs                    write this week's post
//   node scripts/weekly-blog-post.cjs --check-schedule   print due=true|false for the workflow
//   node scripts/weekly-blog-post.cjs --dry-run FILE     write the post to FILE instead
//
// Needs AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_DEPLOYMENT and AZURE_OPENAI_API_KEY. The voice
// and rules live in scripts/weekly-blog/prompt.md and the topic queue in
// scripts/weekly-blog/topics.json: edit those, not this file.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CONTENT = path.join(ROOT, 'blog-content');
const DIR = path.join(__dirname, 'weekly-blog');
const ZONE = 'Europe/London';
const POST_HOUR = 9;
const ATTEMPTS = 4;

const ALLOWED_TAGS = new Set(['p', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'a', 'blockquote', 'code']);
// The worst AI tells; prompt.md asks the model to avoid a longer list. Em dashes are
// rewritten as commas by tidy() rather than rejected, because the model can't kick the habit.
const BANNED = ['delve', 'digital landscape', 'seamless', 'leverage', 'elevate your', 'unlock', 'game-changer',
  "in today's", 'in today’s', 'furthermore', 'moreover', 'in conclusion', 'comprehensive guide', 'empower',
  'dive into', 'harness', 'cutting-edge', 'look no further', 'tl;dr', 'table of contents', 'our team',
  'our clients', 'our experts', 'in summary', 'to sum up', 'wrapping up', 'final thoughts', 'key takeaways',
  'happy to help'];
const SUMMARY_HEADING = /<h2>\s*(wrapping up|in summary|summary|conclusion|final thoughts|key takeaways|the bottom line)/i;
const PRICE = /£\s?\d+(?:,\d{3})*(?:\.\d{2})?/g;
const AMERICAN = /\b(color|colors|colored|optimize[ds]?|optimizing|customize[ds]?|organize[ds]?|organization|favorite|analyze[ds]?|center)\b/i;

function london(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(p => [p.type, p.value]));
  return { weekday: parts.weekday, day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

function loadArticles() {
  return fs.readdirSync(CONTENT).filter(f => f.endsWith('.json'))
    .map(f => JSON.parse(fs.readFileSync(path.join(CONTENT, f), 'utf8')));
}

// GitHub cron runs in UTC, so the workflow fires at 08:00 and 09:00 UTC every day and this
// lets through only the run that lands at 09:00 or later London time, once per day.
function isDue(articles) {
  const now = london();
  const postedToday = articles.some(a => a.generated && london(new Date(a.publishedAt)).day === now.day);
  return now.hour >= POST_HOUR && !postedToday;
}

function decode(text) {
  return text.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&pound;/g, '£');
}

// Visible text of a site page's <main>, used as the only allowed source of facts.
function pageText(file) {
  const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const main = (html.match(/<main\b[\s\S]*<\/main>/i) || [html])[0];
  return decode(main.replace(/<(script|style|svg|noscript|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|li|h[1-6]|tr|div|section|summary|dd|dt)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

function allowedLinks(articles) {
  const links = new Map([
    ['/', 'home page'], ['/#projects', 'my published projects'], ['/#contact', 'contact form on the home page'],
    ['/services.html', 'services page'], ['/services.html#pricing', 'website packages and prices'],
    ['/services.html#android-apps', 'custom Android apps from £300'], ['/services.html#advice', 'free and paid tech advice'],
    ['/services.html#skills-limits', 'what I’m good at and still learning'], ['/services.html#hosting', 'hosting and domains'],
    ['/services.html#payments', 'booking systems and hosted payment portals'], ['/services.html#online-stores', 'online shops (training only)'],
    ['/services.html#process', 'how a project works'], ['/services.html#contact', 'enquiry form'],
    ['/terms.html#cancellation', 'service information and cancellation rights'], ['/accessibility.html', 'accessibility statement'],
    ['/privacy.html', 'privacy notice'], ['/blog.html', 'blog index'],
    ['/projects/custom-soundboard-lite.html#app', 'try the James Sounds board in a browser']
  ]);
  for (const file of fs.readdirSync(path.join(ROOT, 'projects')).filter(f => f.endsWith('.html'))) {
    links.set(`/projects/${file}`, `project page: ${file.replace(/\.html$/, '')}`);
  }
  for (const a of articles) links.set(`/blog/${a.slug}.html`, `blog post: ${a.title}`);
  return links;
}

function pickTopic(articles) {
  const topics = JSON.parse(fs.readFileSync(path.join(DIR, 'topics.json'), 'utf8'));
  const used = new Set(articles.map(a => a.generated && a.generated.topic).filter(Boolean));
  return topics.find(t => !used.has(t.id)) || {
    id: `open-${london().day}`,
    idea: 'Choose a new, practical topic yourself, tied to my website packages, custom Android apps, free tech advice or one of my published projects. Don’t repeat the angle of any existing post.',
    link: '/services.html',
    sources: []
  };
}

// One hand-written post, rotated weekly, shows the model the voice to match.
function styleSample(articles) {
  const written = articles.filter(a => !a.generated && !a.pinned).sort((x, y) => x.slug.localeCompare(y.slug));
  if (!written.length) return '';
  const week = Math.floor(Date.now() / (7 * 24 * 60 * 60 * 1000));
  const sample = written[week % written.length];
  return decode(sample.contentHtml.replace(/<img[^>]*>/g, '').replace(/<h2>/g, '\n## ').replace(/<h3>/g, '\n### ')
    .replace(/<li>/g, '\n- ').replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '')).replace(/\n{2,}/g, '\n').trim();
}

// House style: commas instead of em dashes, and curly apostrophes as used across the site.
function tidy(text) {
  return text.replace(/\s*—\s*|\s+–\s+/g, ', ').replace(/,\s*,/g, ',').replace(/,\s*([.!?:;)])(?=\s|$)/g, '$1')
    .replace(/(\w)'(\w)/g, '$1’$2').replace(/(\w)s' /g, '$1s’ ');
}

function tidyPost(post) {
  const out = { ...post };
  for (const key of ['title', 'metaDescription', 'excerpt']) if (typeof out[key] === 'string') out[key] = tidy(out[key].trim());
  if (typeof out.contentHtml === 'string') out.contentHtml = out.contentHtml.trim().replace(/>([^<]+)</g, (_, text) => `>${tidy(text)}<`);
  return out;
}

function sourceMaterial(topic) {
  const files = ['services.html', ...topic.sources.filter(s => s !== 'services.html')];
  return files.map(file => `=== ${file} ===\n${pageText(file)}`).join('\n');
}

function buildRequest(topic, articles, links) {
  const today = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const sample = styleSample(articles);
  return [
    `Today is ${today}. Write this week's post.`,
    `Topic: ${topic.idea}`,
    topic.link ? `Link to ${topic.link} at least once.` : '',
    'Site paths you may link to (use them exactly as written):',
    ...[...links].map(([href, label]) => `- ${href} (${label})`),
    'Existing posts. Don’t repeat their titles or angles:',
    ...articles.map(a => `- ${a.title}`),
    sample ? `An existing post of mine, as an example of my voice. Match the tone and rhythm only; don’t reuse its content, facts or structure:\n"""\n${sample}\n"""` : '',
    'Source material. Apart from the facts in your instructions, this is the only place you may take facts about my services, prices and projects from:',
    sourceMaterial(topic)
  ].filter(Boolean).join('\n');
}

const CHECK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['claims'],
  properties: {
    claims: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['quote', 'verdict', 'reason'],
        properties: {
          quote: { type: 'string' },
          verdict: { type: 'string', enum: ['supported', 'unsupported', 'contradicts'] },
          reason: { type: 'string' }
        }
      }
    }
  }
};

// Second pass: the model checks each claim the draft makes about me against the facts and sources.
async function factCheck(post, facts, sources) {
  const instructions = 'You check blog posts for David Baker (Dbak91) before they are published. Go through every statement the post makes about David, '
    + 'his services, prices, packages, policies, experience or projects, and compare it with the facts and source material. Mark it "unsupported" if they '
    + 'do not back it up: a price for something they do not price, a service, plan or package they do not mention (for example "support packages" or '
    + '"maintenance plans"), experience David is not said to have, or a condition such as "if available", "by agreement", "may" or "from" turned into a '
    + 'promise. Any statement about what David’s clients or customers do, prefer, ask or say is "unsupported", and so is a price range stretched beyond '
    + 'what the source says (for example "up to £180 or more" for a package that is "from £180"). Mark it "contradicts" if it conflicts with them. '
    + 'Otherwise mark it "supported". Ignore general advice that is not about David or his services, and ignore style.';
  const body = decode(post.contentHtml.replace(/<\/(p|li|h2|h3)>/g, '\n').replace(/<[^>]+>/g, ' '));
  const input = [{ role: 'user', content: `FACTS:\n${facts}\n\nSOURCE MATERIAL:\n${sources}\n\nPOST:\n${post.title}\n${post.excerpt}\n${body}` }];
  const { text } = await callModel(instructions, input, CHECK_SCHEMA, 'fact_check', 0);
  return JSON.parse(text).claims.filter(c => c.verdict !== 'supported').map(c => `"${c.quote}" is ${c.verdict}: ${c.reason}`);
}

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'slug', 'metaDescription', 'excerpt', 'contentHtml'],
  properties: {
    title: { type: 'string' }, slug: { type: 'string' }, metaDescription: { type: 'string' },
    excerpt: { type: 'string' }, contentHtml: { type: 'string' }
  }
};

async function callModel(instructions, input, schema = SCHEMA, name = 'blog_post', temperature = 0.7) {
  const { AZURE_OPENAI_ENDPOINT: endpoint, AZURE_OPENAI_DEPLOYMENT: deployment, AZURE_OPENAI_API_KEY: key } = process.env;
  if (!endpoint || !deployment || !key) throw new Error('Set AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_DEPLOYMENT and AZURE_OPENAI_API_KEY.');
  const url = new URL('/openai/v1/responses', endpoint);
  if (url.protocol !== 'https:' || !['.openai.azure.com', '.services.ai.azure.com', '.cognitiveservices.azure.com'].some(s => url.hostname.endsWith(s))) {
    throw new Error('AZURE_OPENAI_ENDPOINT is not an Azure OpenAI endpoint.');
  }
  const response = await fetch(url.href, {
    method: 'POST',
    redirect: 'error',
    headers: { 'api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: deployment, store: false, max_output_tokens: 3000, temperature, instructions, input,
      text: { format: { type: 'json_schema', name, strict: true, schema } }
    }),
    signal: AbortSignal.timeout(120000)
  });
  if (!response.ok) throw new Error(`The model request failed with HTTP ${response.status}.`);
  const data = await response.json();
  if (data.status && data.status !== 'completed') throw new Error(`The model response was ${data.status}.`);
  const text = (data.output || []).flatMap(item => item.content || []).filter(c => c.type === 'output_text').map(c => c.text).join('');
  return { text, model: data.model || deployment };
}

function validate(post, articles, links, allowedPrices) {
  const errors = [];
  const { title = '', slug = '', metaDescription = '', excerpt = '', contentHtml = '' } = post;
  if (title.length < 30 || title.length > 56) errors.push(`title is ${title.length} characters; it must be 30 to 56`);
  if (/\|/.test(title)) errors.push('title must not contain "|"');
  if (articles.some(a => a.title.toLowerCase() === title.toLowerCase())) errors.push('title repeats an existing post');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 60) errors.push('slug must be lowercase words joined by hyphens, under 60 characters');
  if (articles.some(a => a.slug === slug)) errors.push('slug is already used by another post');
  if (metaDescription.length < 120 || metaDescription.length > 155) errors.push(`metaDescription is ${metaDescription.length} characters; it must be 120 to 155`);
  if (excerpt.length < 60 || excerpt.length > 200) errors.push(`excerpt is ${excerpt.length} characters; it must be 60 to 200`);
  if (!contentHtml.trim().startsWith('<p>')) errors.push('contentHtml must start with <p>');
  for (const match of contentHtml.matchAll(/<\/?([a-zA-Z0-9]+)([^>]*)>/g)) {
    const tag = match[1].toLowerCase();
    const attrs = match[2].trim();
    if (!ALLOWED_TAGS.has(tag)) errors.push(`<${tag}> is not allowed`);
    else if (!match[0].startsWith('</') && attrs && !(tag === 'a' && /^href="[^"<>\s]+"$/.test(attrs))) errors.push(`attributes are not allowed on <${tag}>: ${attrs}`);
  }
  if (/<(?![a-zA-Z/])/.test(contentHtml)) errors.push('write a literal < as &lt;');
  for (const [, href, label] of contentHtml.matchAll(/<a href="([^"]*)">([\s\S]*?)<\/a>/g)) {
    const github = /^https:\/\/github\.com\/dbak91\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._\/-]*)?$/.test(href);
    if (!links.has(href) && !github) errors.push(`link ${href} is not one of the allowed site paths`);
    if (/^\s*(\/|https?:|www\.)/i.test(label.replace(/<[^>]+>/g, ''))) errors.push(`the link to ${href} shows the address; use descriptive link text`);
  }
  const h2s = (contentHtml.match(/<h2>/g) || []).length;
  if (h2s < 2 || h2s > 4) errors.push(`use two to four <h2> sections, not ${h2s}`);
  if (SUMMARY_HEADING.test(contentHtml)) errors.push('drop the summary section at the end');
  const opening = ((contentHtml.match(/<p>([\s\S]*?)<\/p>/) || [])[1] || '').replace(/<[^>]+>/g, '');
  if (/^[^.!]*\?/.test(opening)) errors.push('open with the answer, not a question');
  const text = contentHtml.replace(/<[^>]+>/g, ' ');
  const words = text.split(/\s+/).filter(Boolean).length;
  if (words < 400 || words > 750) errors.push(`the post is ${words} words; it must be 450 to 650`);
  const all = `${title}\n${metaDescription}\n${excerpt}\n${text}`;
  for (const phrase of BANNED) if (all.toLowerCase().includes(phrase)) errors.push(`remove "${phrase}"`);
  const american = all.match(AMERICAN);
  if (american) errors.push(`use British spelling instead of "${american[0]}"`);
  for (const price of new Set(all.match(PRICE) || [])) {
    if (!allowedPrices.has(price.replace(/\s/g, ''))) errors.push(`${price} is not a price on the services page`);
  }
  return errors;
}

async function main() {
  const args = process.argv.slice(2);
  const articles = loadArticles();
  if (args.includes('--check-schedule')) {
    console.log(`due=${isDue(articles)}`);
    return;
  }
  const dryRun = args.includes('--dry-run') ? args[args.indexOf('--dry-run') + 1] : null;
  if (args.includes('--dry-run') && !dryRun) throw new Error('Give --dry-run a file to write to.');

  const links = allowedLinks(articles);
  const allowedPrices = new Set((pageText('services.html').match(PRICE) || []).map(p => p.replace(/\s/g, '')));
  const topic = pickTopic(articles);
  const instructions = fs.readFileSync(path.join(DIR, 'prompt.md'), 'utf8');
  const facts = (instructions.match(/## Facts about me[\s\S]*?(?=\n## )/) || [''])[0];
  const sources = sourceMaterial(topic);
  const input = [{ role: 'user', content: buildRequest(topic, articles, links) }];
  console.log(`Topic: ${topic.id}`);

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const { text, model } = await callModel(instructions, input);
    let post;
    let errors;
    try {
      post = tidyPost(JSON.parse(text));
      errors = validate(post, articles, links, allowedPrices);
    } catch {
      errors = ['the reply was not valid JSON'];
    }
    if (!errors.length) errors = await factCheck(post, facts, sources);
    if (!errors.length) {
      const now = new Date();
      const html = post.contentHtml.replace(/<a href="(https:\/\/[^"]+)">/g, '<a href="$1" rel="noopener noreferrer">');
      const record = {
        id: `weekly-${london(now).day}`,
        slug: post.slug,
        title: post.title,
        excerpt: post.excerpt,
        metaDescription: post.metaDescription,
        publishedAt: now.toISOString(),
        hero: null,
        contentHtml: `${html}\n`,
        faqJsonLd: null,
        generated: { model, topic: topic.id, at: now.toISOString() }
      };
      const out = dryRun ? path.resolve(dryRun) : path.join(CONTENT, `${post.slug}.json`);
      fs.writeFileSync(out, JSON.stringify(record, null, 2) + '\n');
      console.log(`Wrote "${record.title}" to ${path.relative(ROOT, out) || out} (attempt ${attempt}).`);
      return;
    }
    console.log(`Attempt ${attempt} rejected: ${errors.join('; ')}`);
    input.push({ role: 'assistant', content: text || '(empty reply)' });
    input.push({ role: 'user', content: `That post can't be published yet. Fix these problems and return the whole post again as JSON:\n- ${errors.join('\n- ')}` });
  }
  throw new Error(`No publishable post after ${ATTEMPTS} attempts; nothing was written.`);
}

main().catch(error => { console.error(error.message); process.exit(1); });
