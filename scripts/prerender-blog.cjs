'use strict';
// Builds static blog pages into the staged .site directory from the articles
// committed in blog-content/*.json. Needs no API or key.
// Run after scripts/stage_site.py and before scripts/build_seo.py, which adds the
// shared site entities and writes sitemap.xml.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, '.site');
const CONTENT = path.join(ROOT, 'blog-content');
const ORIGIN = 'https://dbak91.co.uk';
const PERSON = { '@id': `${ORIGIN}/#developer` };
const ORG = { '@id': `${ORIGIN}/#organization` };

const esc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const date = value => { const d = new Date(value); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };
const isoDay = value => { const d = new Date(value); return isNaN(d) ? '' : d.toISOString().slice(0, 10); };

function loadArticles() {
  if (!fs.existsSync(CONTENT)) return [];
  return fs.readdirSync(CONTENT).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(CONTENT, f), 'utf8')))
    .filter(a => /^[a-z0-9-]+$/i.test(a.slug || ''))
    .sort((x, y) => String(y.publishedAt).localeCompare(String(x.publishedAt)));
}

// Blog index cards. "pinned": true in an article's blog-content JSON keeps it first,
// in its own Pinned group above the latest articles (newest first).
const PIN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M16 9V4h1a1 1 0 0 0 0-2H7a1 1 0 0 0 0 2h1v5a3 3 0 0 1-3 3v2h5.97v7l1 1 1-1v-7H19v-2a3 3 0 0 1-3-3z"/></svg>';

function cardCopy(article) {
  const link = `blog/${article.slug}.html`;
  return `<span class="eyebrow"><time datetime="${isoDay(article.publishedAt)}">${esc(date(article.publishedAt))}</time></span><h3><a href="${link}">${esc(article.title)}</a></h3><p>${esc(article.excerpt || article.metaDescription || '')}</p><a class="text-link" href="${link}">Read the article: ${esc(article.title)}</a>`;
}

function pinnedCard(article) {
  const hero = article.hero && fs.existsSync(path.join(ROOT, article.hero)) ? article.hero : '';
  const webp = hero.replace(/\.(png|jpe?g)$/i, '.webp');
  const source = webp !== hero && fs.existsSync(path.join(ROOT, webp)) ? `<source srcset="${esc(webp)}" type="image/webp">` : '';
  const picture = hero ? `<picture class="pinned-media">${source}<img src="${esc(hero)}" alt="${esc(article.heroAlt || '')}" decoding="async"></picture>` : '';
  return `<article class="card pinned-card"><div class="pinned-copy">${cardCopy(article)}</div>${picture}</article>`;
}

function articleList(articles) {
  const pinned = articles.filter(a => a.pinned === true);
  const latest = articles.filter(a => a.pinned !== true);
  return [
    pinned.length && `<section class="blog-group" aria-labelledby="pinned-title"><h2 class="blog-group-title is-pinned" id="pinned-title">${PIN_ICON}Pinned</h2>\n${pinned.map(pinnedCard).join('\n')}</section>`,
    latest.length && `<section class="blog-group" aria-labelledby="latest-title"><h2 class="blog-group-title" id="latest-title">Latest articles</h2><div class="cards" id="blog-list">\n${latest.map(a => `<article class="card">${cardCopy(a)}</article>`).join('\n')}</div></section>`
  ].filter(Boolean).join('\n');
}

function jsonLd(value) {
  if (!value || typeof value !== 'object' || !/schema\.org/.test(String(value['@context']))) return '';
  const text = JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return `<script type="application/ld+json">${text}</script>\n`;
}

// Re-point root-relative site paths so a page in blog/ can reuse blog.html's chrome.
function nested(html) {
  return html.replace(/(href|src)="(?!https?:|mailto:|#|\/|data:)([^"]*)"/g, '$1="../$2"');
}

// Links to our own pages pass normal link signals; keep nofollow only on external links.
function followInternal(html) {
  return html.replace(/<a\b[^>]*>/g, tag => {
    const href = (tag.match(/href="([^"]*)"/) || [])[1] || '';
    if (!/^(https:\/\/(www\.)?dbak91\.co\.uk(\/|$)|\.\.?\/|\/(?!\/)|[a-z0-9-]+\.html)/i.test(href)) return tag;
    return tag.replace(/\srel="([^"]*)"/, (_, rel) => {
      const kept = rel.split(/\s+/).filter(r => r && r !== 'nofollow' && r !== 'noopener' && r !== 'noreferrer');
      return kept.length ? ` rel="${kept.join(' ')}"` : '';
    });
  });
}

function setMeta(page, attr, name, value) {
  const pattern = new RegExp(`(<meta ${attr}="${name.replace(/[:.]/g, '\\$&')}" content=")[^"]*"`);
  if (pattern.test(page)) return page.replace(pattern, `$1${esc(value)}"`);
  return page.replace('</head>', () => `<meta ${attr}="${name}" content="${esc(value)}">\n</head>`);
}

function blogPosting(article, url, hero) {
  const published = isoDay(article.publishedAt);
  const modified = isoDay(article.updatedAt || article.publishedAt);
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${url}#article`,
    headline: article.title,
    description: article.metaDescription || article.excerpt || '',
    ...(hero ? { image: hero } : {}),
    datePublished: published,
    dateModified: modified,
    inLanguage: 'en-GB',
    mainEntityOfPage: { '@id': `${url}#webpage` },
    author: PERSON,
    publisher: ORG
  };
}

async function main() {
  if (!fs.existsSync(path.join(SITE, 'blog.html'))) throw new Error('Run scripts/stage_site.py first.');
  const articles = loadArticles();
  const template = fs.readFileSync(path.join(SITE, 'blog.html'), 'utf8');
  const outDir = path.join(SITE, 'blog');
  fs.mkdirSync(outDir, { recursive: true });
  for (const [index, full] of articles.entries()) {
    const body = followInternal(full.contentHtml.replace(/src="images\//g, 'src="../images/'));
    const url = `${ORIGIN}/blog/${full.slug}.html`;
    const description = full.metaDescription || full.excerpt || '';
    const hero = full.hero ? `${ORIGIN}/${full.hero}` : '';
    const title = `${full.title} | Dbak91`;
    const imageAlt = full.heroAlt || full.title;
    let page = nested(template)
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/(<link rel="canonical" href=")[^"]*"/, `$1${url}"`)
      .replace(/<meta property="og:type" content="website">/, '<meta property="og:type" content="article">');
    page = setMeta(page, 'name', 'description', description);
    page = setMeta(page, 'property', 'og:title', title);
    page = setMeta(page, 'property', 'og:description', description);
    page = setMeta(page, 'property', 'og:url', url);
    page = setMeta(page, 'name', 'twitter:title', title);
    page = setMeta(page, 'name', 'twitter:description', description);
    // A post's own share image (scripts/build_social_previews.mjs) wins over its hero.
    const social = `images/social/blog-${full.slug}.jpg`;
    const hasSocial = fs.existsSync(path.join(ROOT, social));
    if (hasSocial || hero) {
      const shareImage = hasSocial ? `${ORIGIN}/${social}` : hero;
      const shareAlt = hasSocial ? `Dbak91 preview of the article: ${full.title}` : imageAlt;
      page = setMeta(page, 'property', 'og:image', shareImage);
      page = setMeta(page, 'name', 'twitter:image', shareImage);
      page = setMeta(page, 'property', 'og:image:alt', shareAlt);
      page = setMeta(page, 'name', 'twitter:image:alt', shareAlt);
      if (!hasSocial) page = page.replace(/<meta property="og:image:(width|height)" content="[^"]*">\r?\n?/g, '');
    }
    page = setMeta(page, 'property', 'article:published_time', isoDay(full.publishedAt));
    if (full.updatedAt) page = setMeta(page, 'property', 'article:modified_time', isoDay(full.updatedAt));
    const updated = full.updatedAt && isoDay(full.updatedAt) !== isoDay(full.publishedAt)
      ? ` · Updated <time datetime="${isoDay(full.updatedAt)}">${esc(date(full.updatedAt))}</time>` : '';
    const others = articles.filter((_, i) => i !== index).slice(0, 3)
      .map(a => `<li><a href="${a.slug}.html">${esc(a.title)}</a></li>`).join('');
    const main = `<main id="main"><div class="wrap legal-copy">
<p class="crumbs"><a href="/">Home</a> / <a href="../blog.html">Blog</a></p>
<article><span class="eyebrow">By <a href="../cv.html">David Baker</a> · <time datetime="${isoDay(full.publishedAt)}">${esc(date(full.publishedAt))}</time>${updated}</span>
<h1>${esc(full.title)}</h1>
<div class="blog-body">${body}</div></article>
<aside class="card" aria-labelledby="next-steps-title"><h2 id="next-steps-title">Next steps</h2><ul>
<li><a href="../services.html#pricing">Website packages from £55</a> and <a href="../services.html#android-apps">custom sideloaded Android apps from £300</a></li>
<li><a href="../projects/james-sounds.html">James Sounds, a free communication soundboard for Android</a></li>
${others}</ul></aside>
</div></main>`;
    page = page.replace(/<main id="main">[\s\S]*<\/main>/, () => main)
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/g, '')
      .replace('</head>', () => jsonLd(blogPosting(full, url, hero)) + jsonLd(full.faqJsonLd) + '</head>');
    fs.writeFileSync(path.join(outDir, `${full.slug}.html`), page);
  }
  if (articles.length) {
    const listPath = path.join(SITE, 'blog.html');
    const blog = {
      '@context': 'https://schema.org',
      '@type': 'Blog',
      '@id': `${ORIGIN}/blog.html#blog`,
      name: 'Dbak91 blog',
      url: `${ORIGIN}/blog.html`,
      inLanguage: 'en-GB',
      publisher: ORG,
      blogPost: articles.map(a => ({ '@id': `${ORIGIN}/blog/${a.slug}.html#article` }))
    };
    const posts = articles.map(a => ({
      '@type': 'BlogPosting', '@id': `${ORIGIN}/blog/${a.slug}.html#article`, headline: a.title,
      url: `${ORIGIN}/blog/${a.slug}.html`, datePublished: isoDay(a.publishedAt), author: PERSON
    }));
    const placeholder = /<section aria-label="Articles">[\s\S]*?<\/section>/;
    const source = fs.readFileSync(listPath, 'utf8');
    if (!placeholder.test(source)) throw new Error('blog.html no longer has the Articles placeholder section.');
    const html = source
      .replace(placeholder, () => articleList(articles))
      .replace('</head>', () => jsonLd({ '@context': 'https://schema.org', '@graph': [blog, ...posts] }) + '</head>');
    fs.writeFileSync(listPath, html);
  }
  const pinned = articles.filter(a => a.pinned === true).length;
  console.log(`Pre-rendered ${articles.length} blog article(s)${pinned ? `, ${pinned} pinned` : ''}.`);
}

main().catch(error => { console.error(error.message); process.exit(1); });
