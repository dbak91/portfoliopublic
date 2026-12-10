(function () {
  'use strict';

  var DATA = {
    signs: 'data/signs.json',
    basics: 'data/basics.json',
    categories: 'data/categories.json',
    plans: 'data/learning-plans.json'
  };
  var STORAGE_KEY = 'learn2signProgress';
  var PAGE_SIZE = 48;
  var DUE_DAYS = [0, 1, 3, 7, 14, 30];

  var view = document.getElementById('app-view');
  var status = document.getElementById('app-status');
  var dialog = document.getElementById('sign-dialog');
  var dialogContent = document.getElementById('sign-dialog-content');
  var wordEntries = [];
  var allEntries = [];
  var categories = [];
  var plans = [];
  var entryById = new Map();
  var wordByName = new Map();
  var letterByName = new Map();
  var numberByName = new Map();
  var maxPhraseWords = 1;
  var phraseTimer = 0;
  var practiceSessions = 0;
  // The question's video. It plays only while it can be seen, so an advert never hides a sign that is playing.
  var practiceVideo = null;
  var videoHeld = false;
  var videoPausedByUser = false;
  var syncQueued = false;
  var lastWidth = window.innerWidth;
  // "Slow" stays on from one sign to the next until it is turned off.
  var slowSigns = false;
  var SLOW_RATE = 0.5;
  // Kept across rounds, so short rounds still add up to a break.
  var breakCounter = window.Learn2SignAds ? window.Learn2SignAds.createBreakCounter() : { record: function () { return ''; } };
  var progress = loadProgress();
  var usageTotals = '';
  var screen = {
    category: 'All signs',
    query: '',
    visible: PAGE_SIZE,
    selectedPlan: '',
    practice: null,
    phrase: '',
    sequence: []
  };

  function normalise(value) {
    return String(value || '').normalize('NFKD').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"]/g, function (character) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character];
    });
  }

  function fileName(path) {
    return String(path || '').split('/').pop();
  }

  function slug(value) {
    return normalise(value).replace(/ /g, '_');
  }

  function localDate(date) {
    var value = date || new Date();
    var year = value.getFullYear();
    var month = String(value.getMonth() + 1).padStart(2, '0');
    var day = String(value.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  }

  function emptyProgress() {
    return { version: 1, records: {}, favourites: [], activityDates: [], recent: [], answers: 0 };
  }

  function loadProgress() {
    try {
      var raw = window.DbakPrivacy && window.DbakPrivacy.getItem(STORAGE_KEY);
      if (!raw) return emptyProgress();
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== 1 || typeof parsed.records !== 'object') return emptyProgress();
      parsed.favourites = Array.isArray(parsed.favourites) ? parsed.favourites : [];
      parsed.activityDates = Array.isArray(parsed.activityDates) ? parsed.activityDates : [];
      parsed.recent = Array.isArray(parsed.recent) ? parsed.recent : [];
      parsed.answers = Number(parsed.answers) || 0;
      return parsed;
    } catch (error) {
      return emptyProgress();
    }
  }

  function saveProgress() {
    if (window.DbakPrivacy) window.DbakPrivacy.setItem(STORAGE_KEY, JSON.stringify(progress));
    updateHeader();
  }

  function hasStoragePermission() {
    return Boolean(window.DbakPrivacy && window.DbakPrivacy.isRememberingAllowed());
  }

  async function init() {
    bindEvents();
    try {
      var responses = await Promise.all([fetch(DATA.signs), fetch(DATA.basics), fetch(DATA.categories), fetch(DATA.plans)]);
      if (responses.some(function (response) { return !response.ok; })) throw new Error('One or more data files could not be loaded.');
      var data = await Promise.all(responses.map(function (response) { return response.json(); }));
      buildCatalogue(data[0], data[1]);
      categories = data[2];
      plans = data[3];
      status.hidden = true;
      document.querySelectorAll('[data-sign-count]').forEach(function (node) {
        node.textContent = wordEntries.length.toLocaleString('en-GB');
      });
      updateHeader();
      if (!location.hash) location.replace('#/learn');
      renderRoute();
      countUse('visit', true);
      showUsageTotals();
    } catch (error) {
      status.hidden = true;
      view.innerHTML = '<div class="l2s-error"><h2>Sign library unavailable</h2><p>' + escapeHtml(error.message) + '</p><p>Reload the page or contact <a href="mailto:hello@dbak91.co.uk">hello@dbak91.co.uk</a> if it continues.</p></div>';
    }
  }

  function buildCatalogue(signs, basics) {
    wordEntries = signs.map(function (sign) {
      var media = fileName(sign.Media);
      var entry = {
        id: 'word:' + media.replace(/\.mp4$/i, ''),
        word: sign.Gloss,
        key: normalise(sign.Gloss),
        kind: 'word',
        video: 'media/words/' + media,
        poster: 'media/words/' + fileName(sign.Poster),
        source: sign.Source,
        sourceUrl: sign.SourceUrl,
        licence: sign.Licence,
        aliases: (sign.Aliases || []).map(normalise)
      };
      entryById.set(entry.id, entry);
      if (!wordByName.has(entry.key)) wordByName.set(entry.key, entry);
      entry.aliases.forEach(function (alias) {
        if (!wordByName.has(alias)) wordByName.set(alias, entry);
      });
      maxPhraseWords = Math.max(maxPhraseWords, entry.key.split(' ').length);
      return entry;
    });

    var numbers = basics.numbers.map(function (sign) {
      var number = sign.Gloss;
      var entry = {
        id: 'number:' + number,
        word: String(number),
        key: String(number),
        kind: 'number',
        video: 'media/numbers/' + fileName(sign.Media),
        poster: 'media/numbers/' + fileName(sign.Poster),
        source: sign.Source,
        sourceUrl: sign.SourceUrl,
        licence: sign.Licence
      };
      entryById.set(entry.id, entry);
      numberByName.set(entry.key, entry);
      return entry;
    });

    var letters = basics.letters.map(function (sign) {
      var letter = normalise(sign.Gloss);
      var entry = {
        id: 'letter:' + letter,
        word: letter.toUpperCase(),
        key: letter,
        kind: 'letter',
        video: '',
        poster: 'media/letters/' + fileName(sign.Media),
        source: sign.Source,
        sourceUrl: sign.SourceUrl || '#/credits',
        licence: sign.Licence
      };
      entryById.set(entry.id, entry);
      letterByName.set(entry.key, entry);
      return entry;
    });
    allEntries = wordEntries.concat(numbers, letters);
  }

  function bindEvents() {
    window.addEventListener('hashchange', renderRoute);
    view.addEventListener('click', handleViewClick);
    view.addEventListener('input', handleViewInput);
    if (window.Learn2SignAds) window.Learn2SignAds.onChange(handleAdChange);
    dialog.addEventListener('click', function (event) {
      if (handleSignTool(event, dialogContent)) return;
      if (event.target === dialog || event.target.closest('[data-close-dialog]')) dialog.close();
      var favourite = event.target.closest('[data-favourite]');
      if (favourite) toggleFavourite(favourite.dataset.favourite, favourite);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') window.clearTimeout(phraseTimer);
    });
    window.addEventListener('scroll', queueVideoSync, { passive: true });
    window.addEventListener('resize', function () {
      var rotated = window.innerWidth !== lastWidth;
      lastWidth = window.innerWidth;
      // Turning a phone moves everything, so find the sign again for someone who was watching it.
      if (rotated && practiceVideo && practiceVideo.isConnected && !practiceVideo.paused) framePracticeRound();
      queueVideoSync();
    });
    document.addEventListener('visibilitychange', queueVideoSync);
    // Adverts load, resize and collapse without any scrolling.
    if (window.ResizeObserver) {
      var layout = new window.ResizeObserver(queueVideoSync);
      ['l2s-ad-rail', 'app-view'].forEach(function (id) { layout.observe(document.getElementById(id)); });
    }
  }

  function routeName() {
    var route = location.hash.replace(/^#\/?/, '').split('?')[0].split('/')[0];
    return ['learn', 'dictionary', 'practice', 'progress', 'credits'].indexOf(route) >= 0 ? route : 'learn';
  }

  function renderRoute() {
    window.clearTimeout(phraseTimer);
    var route = routeName();
    document.querySelectorAll('[data-route]').forEach(function (link) {
      if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (!wordEntries.length) return;
    if (route === 'learn') renderLearn();
    if (route === 'dictionary') renderDictionary();
    if (route === 'practice') renderPracticeHome();
    if (route === 'progress') renderProgress();
    if (route === 'credits') renderCredits();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function updateHeader() {
    document.querySelectorAll('[data-streak]').forEach(function (node) { node.textContent = currentStreak(); });
  }

  function currentStreak() {
    var dates = new Set(progress.activityDates);
    if (!dates.size) return 0;
    var cursor = new Date();
    if (!dates.has(localDate(cursor))) cursor.setDate(cursor.getDate() - 1);
    var count = 0;
    while (dates.has(localDate(cursor))) {
      count += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }

  function recordFor(entry) {
    return progress.records[entry.id] || null;
  }

  function isLearned(entry) {
    var record = recordFor(entry);
    return Boolean(record && record.correctStreak >= 3);
  }

  function dueEntries(pool) {
    var now = Date.now();
    return pool.filter(function (entry) {
      var record = recordFor(entry);
      return record && record.due && Date.parse(record.due) <= now;
    });
  }

  function dailySign() {
    var date = localDate();
    var hash = 0;
    for (var index = 0; index < date.length; index += 1) hash = ((hash << 5) - hash + date.charCodeAt(index)) | 0;
    return wordEntries[Math.abs(hash) % wordEntries.length];
  }

  function renderLearn() {
    if (screen.selectedPlan) {
      renderPlanDetail(screen.selectedPlan);
      return;
    }
    hideAds();
    var daily = dailySign();
    var learned = wordEntries.filter(isLearned).length;
    var due = dueEntries(wordEntries).length;
    view.innerHTML =
      '<header class="l2s-page-head"><div><span class="l2s-eyebrow">Learn at your pace</span><h2>Make signs stick.</h2><p>Browse every sign without a gate, then use an ordered level when you want structure. Ten signs at a time keeps each session manageable.</p></div><span class="l2s-count-pill" data-usage-totals>' + (usageTotals || 'Ad-supported practice') + '</span></header>' +
      '<div class="l2s-hero-grid">' +
        '<article class="l2s-daily"><div class="l2s-daily-copy"><span class="l2s-eyebrow">Today\'s sign</span><h2>' + escapeHtml(daily.word) + '</h2><p>Watch the movement, copy it, then return later and try it from memory.</p><button class="l2s-btn l2s-btn--lime" type="button" data-open-sign="' + daily.id + '">Watch sign <span aria-hidden="true">▶</span></button></div><div class="l2s-daily-image"><img src="' + daily.poster + '" alt="Preview of the BSL sign for ' + escapeHtml(daily.word) + '" width="426" height="240"></div></article>' +
        '<div class="l2s-quick-stats"><article class="l2s-stat"><strong>' + learned + '</strong><span>signs learned</span></article><article class="l2s-stat"><strong>' + due + '</strong><span>due to practise</span></article><article class="l2s-stat"><strong>' + currentStreak() + '</strong><span>day streak</span></article><article class="l2s-stat"><strong>' + progress.favourites.length + '</strong><span>favourites</span></article></div>' +
      '</div>' +
      '<section class="l2s-section"><div class="l2s-section-head"><div><span class="l2s-eyebrow">Choose a route</span><h2>Three useful levels, no artificial lock.</h2><p>Beginner and Intermediate follow a set order. Refresher adapts to signs you miss or have due.</p></div></div><div class="l2s-plan-grid">' + plans.map(planCard).join('') + '</div></section>' +
      '<section class="l2s-section"><div class="l2s-section-head"><div><span class="l2s-eyebrow">Or explore</span><h2>Need one sign now?</h2><p>The complete dictionary is always directly searchable.</p></div><a class="l2s-btn" href="#/dictionary">Open dictionary</a></div></section>';
  }

  function planCard(plan) {
    var entries = planEntries(plan);
    var learned = entries.filter(isLearned).length;
    var percent = entries.length ? Math.round(learned / entries.length * 100) : 0;
    return '<article class="l2s-plan-card"><span class="l2s-plan-icon" aria-hidden="true">' + escapeHtml(plan.Icon) + '</span><h3>' + escapeHtml(plan.Name) + '</h3><p>' + escapeHtml(plan.Description) + '</p><div class="l2s-progress" aria-label="' + percent + '% complete"><span style="--progress:' + percent + '%"></span></div><div class="l2s-plan-meta"><span>' + learned + '/' + entries.length.toLocaleString('en-GB') + ' learned</span><span>' + (plan.Mode === 'ordered' ? 'Ordered' : 'Adaptive') + '</span></div><button class="l2s-btn l2s-btn--ghost" type="button" data-plan-open="' + escapeHtml(plan.Name) + '">Open ' + escapeHtml(plan.Name) + '</button></article>';
  }

  function planEntries(plan) {
    return plan.Words.map(function (word) { return wordByName.get(normalise(word)); }).filter(Boolean);
  }

  function planByName(name) {
    return plans.find(function (plan) { return plan.Name === name; });
  }

  function nextPlanEntries(plan, count) {
    var entries = planEntries(plan);
    if (plan.Mode === 'ordered') {
      var unseen = entries.filter(function (entry) { return !isLearned(entry); });
      return (unseen.length ? unseen : entries).slice(0, count);
    }
    return pickForPractice(entries, count);
  }

  function renderPlanDetail(name) {
    var plan = planByName(name) || plans[0];
    screen.selectedPlan = plan.Name;
    var entries = planEntries(plan);
    var next = nextPlanEntries(plan, 10);
    var learned = entries.filter(isLearned).length;
    var percent = entries.length ? Math.round(learned / entries.length * 100) : 0;
    view.innerHTML =
      '<header class="l2s-page-head"><div><button class="l2s-btn l2s-btn--ghost" type="button" data-plan-back>← All levels</button><span class="l2s-eyebrow">' + (plan.Mode === 'ordered' ? 'Ordered learning plan' : 'Adaptive refresher') + '</span><h2>' + escapeHtml(plan.Icon + ' ' + plan.Name) + '</h2><p>' + escapeHtml(plan.Description) + '</p></div><span class="l2s-count-pill">' + percent + '% complete</span></header>' +
      '<div class="l2s-plan-detail"><section><div class="l2s-section-head"><div><h2>Your next ten</h2><p>' + (plan.Mode === 'ordered' ? 'The next unlearned signs in the curated order.' : 'Due and troublesome signs are placed first.') + '</p></div></div><ol class="l2s-next-list">' + next.map(function (entry) { return '<li><strong>' + escapeHtml(entry.word) + '</strong><button class="l2s-btn l2s-btn--ghost" type="button" data-open-sign="' + entry.id + '">Preview</button></li>'; }).join('') + '</ol></section>' +
      '<aside class="l2s-side-panel"><h3>' + learned + ' of ' + entries.length.toLocaleString('en-GB') + '</h3><p>Choose the right word for each sign from four answers. Get a sign right three times to count it as learned. Missed signs return sooner. Quizzes need adverts switched on.</p><button class="l2s-btn l2s-btn--lime" type="button" data-start-plan="' + escapeHtml(plan.Name) + '">Start quiz</button></aside></div>';
    hideAds();
  }

  function renderDictionary() {
    screen.visible = PAGE_SIZE;
    view.innerHTML =
      '<header class="l2s-page-head"><div><span class="l2s-eyebrow">Free BSL dictionary</span><h2>Find a sign.</h2><p>Search ' + wordEntries.length.toLocaleString('en-GB') + ' video signs, fingerspelling A–Z and numbers 1–19. No account or learning-plan purchase is required.</p></div></header>' +
      '<label class="l2s-search-wrap"><span class="l2s-eyebrow">Search by English word</span><input id="sign-search" class="l2s-search" type="search" autocomplete="off" placeholder="Try hello, family or train…" value="' + escapeHtml(screen.query) + '"></label>' +
      '<div class="l2s-category-strip" aria-label="Sign topics">' + categoryButtons() + '</div>' +
      '<section class="l2s-section" aria-labelledby="dictionary-results-title"><div class="l2s-section-head"><div><h2 id="dictionary-results-title">' + escapeHtml(screen.category) + '</h2><p id="dictionary-summary"></p></div></div><div id="dictionary-results"></div></section>' +
      '<section class="l2s-section l2s-phrase-box"><span class="l2s-eyebrow">Sentence to signs</span><h2>Build a phrase.</h2><p>Enter a short phrase. Known words use video signs; anything missing is fingerspelled.</p><div class="l2s-actions"><button class="l2s-btn" type="button" data-open-phrase>Open phrase builder</button></div></section>';
    updateDictionaryResults();
    showAds('lookup', 'dictionary');
  }

  function categoryButtons() {
    var items = [{ Name: 'All signs', Icon: '✦' }].concat(categories);
    return items.map(function (category) {
      var active = category.Name === screen.category;
      return '<button class="l2s-chip" type="button" aria-pressed="' + active + '" data-category="' + escapeHtml(category.Name) + '">' + escapeHtml(category.Icon) + ' ' + escapeHtml(category.Name) + '</button>';
    }).join('');
  }

  function entriesForCategory(name) {
    if (name === 'All signs') return allEntries;
    var category = categories.find(function (candidate) { return candidate.Name === name; });
    if (!category) return allEntries;
    return category.Words.map(function (word) {
      var key = normalise(word);
      if (name === 'Alphabet') return letterByName.get(key);
      if (name === 'Numbers') return numberByName.get(key);
      return wordByName.get(key) || numberByName.get(key) || letterByName.get(key);
    }).filter(Boolean);
  }

  function filteredEntries() {
    var query = normalise(screen.query);
    var entries = entriesForCategory(screen.category);
    if (!query) return entries;
    return entries.filter(function (entry) {
      if (entry.kind === 'letter' && query.length > 1) return false;
      return entry.key === query || entry.key.startsWith(query) || entry.key.indexOf(' ' + query) >= 0 || (entry.aliases || []).some(function (alias) { return alias === query || alias.startsWith(query); });
    }).sort(function (left, right) {
      var leftExact = left.key === query ? 0 : 1;
      var rightExact = right.key === query ? 0 : 1;
      return leftExact - rightExact || left.word.localeCompare(right.word);
    });
  }

  function updateDictionaryResults() {
    var container = document.getElementById('dictionary-results');
    if (!container) return;
    var entries = filteredEntries();
    var visible = entries.slice(0, screen.visible);
    var summary = document.getElementById('dictionary-summary');
    summary.textContent = entries.length.toLocaleString('en-GB') + (entries.length === 1 ? ' result' : ' results');
    if (!entries.length) {
      container.innerHTML = '<div class="l2s-empty"><h3>No direct sign found</h3><p>Try a shorter word, another topic, or use the phrase builder to fingerspell it.</p><button class="l2s-btn l2s-btn--ghost" type="button" data-open-phrase>Fingerspell a phrase</button></div>';
      return;
    }
    container.innerHTML = '<div class="l2s-sign-grid">' + visible.map(signCard).join('') + '</div>' + (visible.length < entries.length ? '<div class="l2s-load-more"><button class="l2s-btn l2s-btn--ghost" type="button" data-load-more>Show ' + Math.min(PAGE_SIZE, entries.length - visible.length) + ' more</button></div>' : '');
  }

  function signCard(entry) {
    return '<button class="l2s-sign-card" type="button" aria-label="Open ' + escapeHtml(entry.word) + ' ' + (entry.kind === 'letter' ? 'fingerspelling' : 'sign') + '" data-open-sign="' + entry.id + '" data-kind="' + entry.kind + '"><span class="l2s-sign-card-media"><img src="' + entry.poster + '" alt="" width="240" height="135" loading="lazy" decoding="async"></span><span class="l2s-sign-card-copy"><strong>' + escapeHtml(entry.word) + '</strong><span>' + (entry.kind === 'letter' ? 'letter' : entry.kind === 'number' ? 'number' : 'video') + '</span></span></button>';
  }

  function renderPracticeHome() {
    screen.practice = null;
    view.innerHTML =
      '<header class="l2s-page-head"><div><span class="l2s-eyebrow">Ad-supported learning games</span><h2>Test your recall.</h2><p>Practise the signs you have due, the ones you missed, or a fresh selection. Your answers tune what appears next. Flashcards and quizzes need adverts switched on; the phrase builder and dictionary do not.</p></div><span class="l2s-count-pill">' + dueEntries(wordEntries).length + ' due now</span></header>' +
      '<div class="l2s-mode-grid">' +
        '<button class="l2s-mode-card" type="button" data-practice-mode="flashcards"><span aria-hidden="true">▣</span><h3>Flashcards</h3><p>Watch the sign, recall the word, then rate yourself honestly.</p><small>10 signs · self-rated</small></button>' +
        '<button class="l2s-mode-card" type="button" data-practice-mode="quiz"><span aria-hidden="true">✓</span><h3>Quick quiz</h3><p>Choose the correct word from four answers and get immediate feedback.</p><small>10 signs · scored</small></button>' +
        '<button class="l2s-mode-card" type="button" data-practice-mode="phrase"><span aria-hidden="true">→</span><h3>Phrase builder</h3><p>Turn a short English phrase into a sequence of signs and fingerspelling.</p><small>Free form · visual sequence</small></button>' +
      '</div>';
    showAds('practice', 'home');
  }

  function pickForPractice(pool, count) {
    var now = Date.now();
    return pool.slice().sort(function (left, right) {
      var a = recordFor(left);
      var b = recordFor(right);
      function rank(record) {
        if (record && record.lastCorrect === false) return 0;
        if (record && record.due && Date.parse(record.due) <= now) return 1;
        if (!record) return 2;
        return 3;
      }
      return rank(a) - rank(b) || ((a && a.due ? Date.parse(a.due) : Infinity) - (b && b.due ? Date.parse(b.due) : Infinity)) || Math.random() - .5;
    }).slice(0, count);
  }

  function startPractice(mode, pool, label) {
    if (mode === 'phrase') {
      renderPhraseBuilder();
      return;
    }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    var selected = (pool && pool.length ? pool : pickForPractice(wordEntries, 10)).slice(0, 10);
    practiceSessions += 1;
    screen.practice = {
      id: practiceSessions, mode: mode, pool: selected, index: 0, revealed: false, answered: false, correct: null,
      score: 0, label: label || 'Mixed practice', options: [], breakDue: false,
      kind: label ? slug(label) : mode, counted: false, finished: false
    };
    if (mode === 'quiz') prepareQuizOptions();
    renderPracticeRound();
  }

  function currentPracticeEntry() {
    return screen.practice && screen.practice.pool[screen.practice.index];
  }

  function speakSignWord(word) {
    if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') return;
    window.speechSynthesis.cancel();
    var utterance = new window.SpeechSynthesisUtterance(word);
    utterance.lang = 'en-GB';
    if (slowSigns) utterance.rate = 0.7;
    window.speechSynthesis.speak(utterance);
  }

  function addSignSpeech(video, word) {
    var started = false;
    var skipNextPlay = false;
    var lastTime = 0;
    video.addEventListener('timeupdate', function () {
      if (!video.seeking && video.currentTime > 0.25) lastTime = video.currentTime;
    });
    video.addEventListener('play', function () {
      if (skipNextPlay) {
        skipNextPlay = false;
        started = true;
        return;
      }
      if (!started && video.currentTime <= 0.25) speakSignWord(word);
      started = true;
    });
    video.addEventListener('seeked', function () {
      if (!started || video.currentTime > 0.25 || lastTime <= 0.25) return;
      if (video.loop && isFinite(video.duration) && video.duration - lastTime <= 0.5) return;
      speakSignWord(word);
      skipNextPlay = video.paused;
      lastTime = 0;
    });
  }

  // Slow and Replay audio, shown under a sign. Replay audio is left out while the word is still a question.
  function signTools(entry, withAudio) {
    var buttons = '';
    if (entry.video) buttons += '<button class="l2s-btn l2s-btn--ghost l2s-sign-tool' + (slowSigns ? ' is-on' : '') + '" type="button" data-sign-slow aria-pressed="' + slowSigns + '"><span aria-hidden="true">🐢</span> Slow</button>';
    if (withAudio) buttons += '<button class="l2s-btn l2s-btn--ghost l2s-sign-tool" type="button" data-sign-audio="' + escapeHtml(entry.word) + '"><span aria-hidden="true">🔊</span> Replay audio</button>';
    return buttons ? '<div class="l2s-sign-tools">' + buttons + '</div>' : '';
  }

  function applySignSpeed(root) {
    var video = root.querySelector('video');
    if (!video) return;
    video.defaultPlaybackRate = slowSigns ? SLOW_RATE : 1;
    video.playbackRate = video.defaultPlaybackRate;
  }

  function handleSignTool(event, root) {
    var slow = event.target.closest('[data-sign-slow]');
    if (slow) {
      slowSigns = !slowSigns;
      slow.setAttribute('aria-pressed', String(slowSigns));
      slow.classList.toggle('is-on', slowSigns);
      applySignSpeed(root);
      return true;
    }
    var audio = event.target.closest('[data-sign-audio]');
    if (audio) {
      speakSignWord(audio.dataset.signAudio);
      return true;
    }
    return false;
  }

  function practiceMedia(entry, isQuiz) {
    if (entry.video) return '<video src="' + entry.video + '" poster="' + entry.poster + '" preload="auto" muted loop playsinline' + (isQuiz ? '' : ' controls') + ' aria-label="BSL sign video"></video>';
    return '<img src="' + entry.poster + '" alt="BSL fingerspelling letter ' + escapeHtml(entry.word) + '" width="480" height="270">';
  }

  function renderPracticeRound() {
    var session = screen.practice;
    var entry = currentPracticeEntry();
    if (!session || !entry) {
      renderPracticeComplete();
      return;
    }
    var adState = practiceAdState();
    if (adState !== 'ready') {
      renderAdGate(adState);
      return;
    }
    if (!session.counted) {
      session.counted = true;
      countUse('start-' + session.kind);
    }
    var isQuiz = session.mode === 'quiz';
    view.innerHTML =
      '<div class="l2s-practice-stage"><div class="l2s-practice-toolbar"><button class="l2s-btn l2s-btn--ghost" type="button" data-practice-exit>← Practice menu</button><p>' + escapeHtml(session.label) + ' · ' + (session.index + 1) + '/' + session.pool.length + '</p></div>' +
      '<article class="l2s-practice-card"><div class="l2s-practice-media">' + practiceMedia(entry, isQuiz) + '</div>' + signTools(entry, isQuiz ? session.answered : session.revealed) + '<div class="l2s-practice-copy"><span class="l2s-eyebrow">What does this sign mean?</span>' + (isQuiz ? quizControls(entry) : flashcardControls(entry)) + '</div></article></div>';
    applySignSpeed(view);
    showAds('practice', 'session-' + session.id);
    // Answering redraws the same question, so the page stays where it is.
    if (session.framed !== session.index) {
      session.framed = session.index;
      framePracticeRound();
    }
    watchPracticeVideo(view.querySelector('.l2s-practice-media video'));
  }

  // The part of the window not covered by the header, the sticky advert or the phone menu.
  function clearArea() {
    var rail = document.getElementById('l2s-ad-rail');
    var menu = document.querySelector('.l2s-sidebar');
    var top = document.querySelector('.l2s-topbar').offsetHeight;
    if (!rail.hidden && window.getComputedStyle(rail).position === 'sticky') top += rail.offsetHeight;
    var bottom = window.innerHeight;
    if (window.getComputedStyle(menu).position === 'fixed') bottom -= menu.offsetHeight;
    return { top: top + 8, bottom: bottom - 8 };
  }

  // Shows the whole sign, then as much of the question below it as fits.
  function framePracticeRound() {
    var card = view.querySelector('.l2s-practice-card');
    if (!card) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    var area = clearArea();
    var box = card.getBoundingClientRect();
    var distance = Math.min(box.top - area.top, box.bottom - area.bottom);
    if (distance > 0) window.scrollBy({ top: distance, behavior: 'instant' });
  }

  function watchPracticeVideo(video) {
    practiceVideo = video;
    videoHeld = false;
    videoPausedByUser = false;
    if (!video) return;
    video.addEventListener('pause', function () {
      // Browsers may also pause a video when its tab is hidden, for example after an advert opens a new one.
      if (video === practiceVideo && video.controls && video.paused && !videoHeld && !document.hidden) videoPausedByUser = true;
    });
    video.addEventListener('play', function () {
      if (video === practiceVideo) videoPausedByUser = false;
    });
    // Catches anything that appears over the sign without a scroll or a resize.
    video.addEventListener('timeupdate', queueVideoSync);
    syncPracticeVideo();
  }

  // How much of the video is on screen with nothing over it. Any overlay counts, including one an advert adds.
  function visibleShare(video) {
    var box = video.getBoundingClientRect();
    var points = [.05, .15, .25, .35, .45, .55, .65, .75, .85, .95];
    return points.filter(function (point) {
      return document.elementFromPoint(box.left + box.width / 2, box.top + box.height * point) === video;
    }).length / points.length;
  }

  function queueVideoSync() {
    if (syncQueued || !practiceVideo) return;
    syncQueued = true;
    window.requestAnimationFrame(function () {
      syncQueued = false;
      syncPracticeVideo();
    });
  }

  function syncPracticeVideo() {
    var video = practiceVideo;
    if (!video) return;
    if (!video.isConnected) { practiceVideo = null; return; }
    if (document.hidden || document.fullscreenElement) return;
    var seen = visibleShare(video);
    if (seen < .7 && !video.paused) {
      videoHeld = true;
      video.pause();
    } else if (seen >= .8 && video.paused && !videoPausedByUser) {
      videoHeld = false;
      video.play().catch(function (error) {
        // Some phones refuse to start any video, for example in low power mode.
        if (error && error.name === 'NotAllowedError') video.controls = true;
      });
    }
  }

  function flashcardControls(entry) {
    var session = screen.practice;
    if (!session.revealed) return '<div class="l2s-reveal"><button class="l2s-btn" type="button" data-reveal>Reveal the word</button></div>';
    if (!session.answered) return '<h2>' + escapeHtml(entry.word) + '</h2><p>Did you recall it before revealing the answer?</p><div class="l2s-actions" style="justify-content:center"><button class="l2s-btn l2s-btn--lime" type="button" data-rate="correct">I knew it</button><button class="l2s-btn l2s-btn--ghost" type="button" data-rate="wrong">Not yet</button></div>';
    return '<h2>' + escapeHtml(entry.word) + '</h2><p>' + (session.correct ? 'Good recall — this sign will return after a longer gap.' : 'No problem — this sign will return sooner.') + '</p><button class="l2s-btn" type="button" data-practice-next>Next sign →</button>';
  }

  function prepareQuizOptions() {
    var entry = currentPracticeEntry();
    var distractors = wordEntries.filter(function (candidate) { return candidate.id !== entry.id; }).sort(function () { return Math.random() - .5; }).slice(0, 3);
    screen.practice.options = distractors.concat(entry).sort(function () { return Math.random() - .5; });
  }

  function quizControls(entry) {
    var session = screen.practice;
    var answers = '<div class="l2s-answer-grid">' + session.options.map(function (option) {
      var resultClass = '';
      if (session.answered && option.id === entry.id) resultClass = ' is-correct';
      if (session.answered && option.id === session.selected && option.id !== entry.id) resultClass = ' is-wrong';
      return '<button class="l2s-answer' + resultClass + '" type="button" data-quiz-answer="' + option.id + '"' + (session.answered ? ' disabled' : '') + '>' + escapeHtml(option.word) + '</button>';
    }).join('') + '</div>';
    if (!session.answered) return answers;
    return '<h2>' + (session.correct ? 'Correct' : 'It was ' + escapeHtml(entry.word)) + '</h2>' + answers + '<div class="l2s-actions" style="justify-content:center"><button class="l2s-btn" type="button" data-practice-next>Next sign →</button></div>';
  }

  function nextPracticeRound() {
    var session = screen.practice;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    session.index += 1;
    session.revealed = false;
    session.answered = false;
    session.correct = null;
    session.selected = '';
    if (session.index >= session.pool.length) renderPracticeComplete();
    else {
      if (session.mode === 'quiz') prepareQuizOptions();
      renderPracticeRound();
    }
  }

  // A screen of its own between questions, never an overlay. Continue works straight away.
  function renderPracticeBreak() {
    var session = screen.practice;
    var last = session.index + 1 >= session.pool.length;
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    session.breakDue = false;
    view.innerHTML = '<div class="l2s-practice-stage l2s-break"><span class="l2s-eyebrow">Ad break</span><h2>' + (last ? 'Your score is ready.' : 'Your next sign is ready.') + '</h2><p>Adverts keep every sign free to watch.</p><button class="l2s-btn l2s-btn--lime" type="button" data-practice-continue>' + (last ? 'See your score' : 'Continue to sign ' + (session.index + 2)) + ' →</button></div>';
    showAds('practiceBreak', 'break-' + session.id + '-' + session.index);
    window.scrollTo({ top: 0, behavior: 'instant' });
    view.focus({ preventScroll: true });
  }

  function practiceAdState() {
    return window.Learn2SignAds ? window.Learn2SignAds.practiceState() : 'blocked';
  }

  // Stands in for the question until adverts are allowed and can load. The session is kept, so play resumes where it stopped.
  function renderAdGate(reason) {
    hideAds();
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    var blocked = reason === 'blocked';
    countUse(blocked ? 'ads-blocked' : 'gate-shown', true);
    view.innerHTML = '<div class="l2s-practice-stage l2s-break l2s-ad-gate"><span class="l2s-eyebrow">Adverts needed</span><h2>' + (blocked ? 'Adverts could not load.' : 'Allow adverts to play.') + '</h2>' +
      (blocked
        ? '<p>Practice games are paid for by adverts. If you use an ad blocker, turn it off for this site, or check your connection, then try again.</p>'
        : '<p>Practice games are paid for by adverts from our ad partner, Adsterra, shown around the game and in ad breaks between some questions. Adsterra may use cookies or similar technology to show, limit and measure ads. Allowing also lets this browser remember your choices for up to 180 days. Every sign in the dictionary stays free to watch without them.</p>') +
      '<div class="l2s-ad-consent-actions">' +
        (blocked
          ? '<button class="l2s-btn l2s-btn--lime" type="button" data-gate-retry>Try again</button><button class="l2s-btn l2s-btn--ghost" type="button" data-practice-exit>Practice menu</button>'
          : '<button class="l2s-btn l2s-btn--lime" type="button" data-ad-consent="granted">Allow adverts</button><button class="l2s-btn l2s-btn--ghost" type="button" data-ad-consent="denied" data-practice-exit>No thanks</button>') +
        '<a href="#/dictionary">Open the free dictionary</a><a href="../../privacy.html#learn2sign-adverts">How adverts use data</a></div></div>';
    window.scrollTo({ top: 0, behavior: 'instant' });
    view.focus({ preventScroll: true });
  }

  function handleAdChange(choice) {
    if (choice === 'granted') countUse('ads-allowed', true);
    if (choice === 'denied') countUse('ads-declined', true);
    if (!screen.practice || !view.querySelector('.l2s-practice-card, .l2s-break')) return;
    var state = practiceAdState();
    var gated = Boolean(view.querySelector('.l2s-ad-gate'));
    if (state !== 'ready' && !gated) renderAdGate(state);
    if (state === 'ready' && gated) resumePractice();
  }

  function resumePractice() {
    if (screen.practice) screen.practice.framed = -1;
    renderPracticeRound();
    if (!view.querySelector('.l2s-ad-gate')) view.focus({ preventScroll: true });
  }

  function renderPracticeComplete() {
    var session = screen.practice;
    var score = session ? session.score : 0;
    var total = session ? session.pool.length : 0;
    if (session && !session.finished) {
      session.finished = true;
      countUse('finish-' + session.kind);
    }
    view.innerHTML = '<div class="l2s-practice-stage"><header class="l2s-page-head"><div><span class="l2s-eyebrow">Session complete</span><h2>' + score + ' of ' + total + '</h2><p>Every answer has adjusted its next review date. Short sessions repeated over time beat one long cram.</p><div class="l2s-actions"><button class="l2s-btn" type="button" data-practice-again>Practise another ten</button><a class="l2s-btn l2s-btn--ghost" href="#/progress">See progress</a></div></div></header></div>';
    showAds('practiceComplete', 'complete-' + (session ? session.id : 0));
  }

  function markAnswer(entry, correct) {
    var record = progress.records[entry.id] || { box: 0, correctStreak: 0, attempts: 0 };
    record.attempts += 1;
    record.lastCorrect = correct;
    if (correct) {
      record.box = Math.min(5, record.box + 1);
      record.correctStreak += 1;
    } else {
      record.box = 0;
      record.correctStreak = 0;
    }
    var due = new Date();
    due.setDate(due.getDate() + (correct ? DUE_DAYS[record.box] : 0));
    record.due = due.toISOString();
    record.lastSeen = new Date().toISOString();
    progress.records[entry.id] = record;
    progress.answers += 1;
    if (progress.activityDates.indexOf(localDate()) < 0) progress.activityDates.push(localDate());
    progress.recent = [entry.id].concat(progress.recent.filter(function (id) { return id !== entry.id; })).slice(0, 24);
    saveProgress();
  }

  function renderPhraseBuilder() {
    hideAds();
    view.innerHTML =
      '<header class="l2s-page-head"><div><span class="l2s-eyebrow">Sentence to signs</span><h2>Build a phrase.</h2><p>Learn2Sign matches the longest phrases first. Words without a direct clip are broken into BSL fingerspelling letters.</p></div></header>' +
      '<section class="l2s-phrase-box"><label for="phrase-input"><strong>English phrase</strong></label><textarea id="phrase-input" class="l2s-phrase-input" maxlength="180" placeholder="Try: hello, how are you?">' + escapeHtml(screen.phrase) + '</textarea><div class="l2s-actions"><button class="l2s-btn" type="button" data-build-phrase>Build sequence</button>' + (screen.sequence.length ? '<button class="l2s-btn l2s-btn--lime" type="button" data-play-phrase>Play sequence ▶</button>' : '') + '</div><div id="phrase-player" class="l2s-practice-media" hidden></div><div id="phrase-sequence" class="l2s-sequence">' + screen.sequence.map(sequenceItem).join('') + '</div></section>';
  }

  function buildPhrase(text) {
    var words = normalise(text).split(' ').filter(Boolean);
    var result = [];
    var index = 0;
    while (index < words.length) {
      var found = null;
      var used = 0;
      for (var length = Math.min(maxPhraseWords, words.length - index); length > 0; length -= 1) {
        var phrase = words.slice(index, index + length).join(' ');
        found = wordByName.get(phrase) || numberByName.get(phrase);
        if (found) { used = length; break; }
      }
      if (found) {
        result.push(found);
        index += used;
      } else {
        words[index].split('').forEach(function (letter) {
          var entry = letterByName.get(letter);
          if (entry) result.push(entry);
        });
        index += 1;
      }
    }
    return result.slice(0, 80);
  }

  function sequenceItem(entry, index) {
    return '<button class="l2s-sequence-item" type="button" data-sequence-index="' + index + '"><img src="' + entry.poster + '" alt="" width="240" height="135" loading="lazy"><strong>' + escapeHtml(entry.word) + '</strong></button>';
  }

  function playSequence(index) {
    window.clearTimeout(phraseTimer);
    var entry = screen.sequence[index];
    var player = document.getElementById('phrase-player');
    if (!entry || !player) return;
    player.hidden = false;
    document.querySelectorAll('[data-sequence-index]').forEach(function (item) { item.classList.toggle('is-active', Number(item.dataset.sequenceIndex) === index); });
    if (entry.video) {
      player.innerHTML = '<video src="' + entry.video + '" poster="' + entry.poster + '" autoplay muted playsinline aria-label="' + escapeHtml(entry.word) + '"></video>';
      var video = player.querySelector('video');
      addSignSpeech(video, entry.word);
      video.addEventListener('ended', function () { playSequence(index + 1); }, { once: true });
      video.play().catch(function () {});
    } else {
      player.innerHTML = '<img src="' + entry.poster + '" alt="BSL fingerspelling letter ' + escapeHtml(entry.word) + '" width="480" height="270">';
      speakSignWord(entry.word);
      phraseTimer = window.setTimeout(function () { playSequence(index + 1); }, 900);
    }
    player.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function renderProgress() {
    hideAds();
    var records = Object.keys(progress.records).map(function (id) { return progress.records[id]; });
    var learned = wordEntries.filter(isLearned).length;
    var due = dueEntries(wordEntries).length;
    var correct = records.reduce(function (sum, record) { return sum + Math.max(0, record.attempts - (record.lastCorrect === false ? 1 : 0)); }, 0);
    var recentEntries = progress.recent.map(function (id) { return entryById.get(id); }).filter(Boolean);
    var favouriteEntries = progress.favourites.map(function (id) { return entryById.get(id); }).filter(Boolean);
    var boxCounts = [0, 1, 2, 3, 4].map(function (box) { return records.filter(function (record) { return Math.min(4, record.box || 0) === box; }).length; });
    view.innerHTML =
      '<header class="l2s-page-head"><div><span class="l2s-eyebrow">Your browser, your progress</span><h2>Progress.</h2><p>Practice history stays in this browser only. Your answers, favourites and streak are never uploaded.</p></div></header>' +
      '<div class="l2s-progress-grid"><article class="l2s-progress-stat"><strong>' + learned + '</strong><span>signs learned</span></article><article class="l2s-progress-stat"><strong>' + due + '</strong><span>reviews due</span></article><article class="l2s-progress-stat"><strong>' + currentStreak() + '</strong><span>day streak</span></article><article class="l2s-progress-stat"><strong>' + progress.answers + '</strong><span>answers recorded</span></article></div>' +
      '<section class="l2s-section"><div class="l2s-section-head"><div><h2>Memory boxes</h2><p>Correct answers move a sign right; a miss returns it to box zero.</p></div></div><div class="l2s-boxes">' + boxCounts.map(function (count, index) { return '<div class="l2s-box"><strong>' + count + '</strong><span>Box ' + index + '</span></div>'; }).join('') + '</div></section>' +
      '<section class="l2s-section"><div class="l2s-section-head"><div><h2>Favourites</h2><p>Keep important signs close at hand.</p></div></div>' + (favouriteEntries.length ? '<div class="l2s-sign-grid">' + favouriteEntries.slice(0, 12).map(signCard).join('') + '</div>' : '<div class="l2s-empty"><p>No favourites yet. Open any sign and choose “Add to favourites”.</p><a class="l2s-btn l2s-btn--ghost" href="#/dictionary">Browse signs</a></div>') + '</section>' +
      (recentEntries.length ? '<section class="l2s-section"><div class="l2s-section-head"><div><h2>Recently practised</h2></div></div><div class="l2s-sign-grid">' + recentEntries.slice(0, 8).map(signCard).join('') + '</div></section>' : '') +
      '<section class="l2s-section"><div class="l2s-storage-note"><strong>' + (hasStoragePermission() ? 'Remembering is on.' : 'Session-only progress.') + '</strong> ' + (hasStoragePermission() ? 'Progress can remain in this browser for the current 180-day storage-permission period.' : 'Allow remembering in the site storage choices if you want progress to survive a reload.') + ' <a href="../../cookies.html#settings">Change storage choice</a>.</div><div class="l2s-actions"><button class="l2s-btn l2s-btn--danger" type="button" data-clear-progress>Clear Learn2Sign progress</button></div></section>';
  }

  function renderCredits() {
    hideAds();
    view.innerHTML = '<div class="l2s-credits"><header class="l2s-page-head"><div><span class="l2s-eyebrow">Sources and licences</span><h2>Credits.</h2><p>Learn2Sign keeps source and licence information attached to each item. Open any sign to see its individual source link.</p></div></header><section><h2>Cleared web collection</h2><p>This browser edition is generated only from sources whose manifest licence permits reuse and whose clearance field has no outstanding review: individually licensed Sign Monkey clips, The BSL Parlour CC0 collection, the BSL/DGS iconicity database, the BSL priming study signs, and short signs and phrases trimmed from individually checked CC BY recordings by The Scottish Parliament, Amin &amp; Yasmin, TetraLogical, CS_ERO, Bowel Cancer UK, University of Edinburgh Open.Ed, NHS Near Me, The BSL Parlour, Coventry City Council, Fife Centre for Equalities, Blank Canvas Voyage and Ada C Shorts (trimmed and re-encoded; open a sign for its original video). Candidate and pending-clearance sources are excluded from this website.</p><p>A deployment check validates every licence, source and local media file before release. The Android project may retain additional candidate sources for review, but they are not copied here.</p><h2>Alphabet and numbers</h2><p>Alphabet artwork and number videos retain their per-item Wikimedia source and Creative Commons attribution. Open an item to see its exact licence.</p><h2>Learning status</h2><p>Beginner, Intermediate and Refresher are product labels for ordering practice. They are not Signature, iBSL or another accredited BSL qualification.</p><div class="l2s-actions"><a class="l2s-btn" href="#/dictionary">Browse dictionary</a><a class="l2s-btn l2s-btn--ghost" href="mailto:hello@dbak91.co.uk">Report a sign concern</a></div></section></div>';
  }

  function openSign(id) {
    var entry = entryById.get(id);
    if (!entry) return;
    if (routeName() === 'dictionary') countUse('dictionary', true);
    progress.recent = [entry.id].concat(progress.recent.filter(function (item) { return item !== entry.id; })).slice(0, 24);
    saveProgress();
    var favourite = progress.favourites.indexOf(entry.id) >= 0;
    var media = entry.video ? '<video src="' + entry.video + '" poster="' + entry.poster + '" autoplay muted loop playsinline controls aria-label="BSL sign for ' + escapeHtml(entry.word) + '"></video>' : '<img src="' + entry.poster + '" alt="BSL fingerspelling letter ' + escapeHtml(entry.word) + '" width="640" height="360">';
    var sourceLink = entry.sourceUrl && !entry.sourceUrl.startsWith('#') ? '<a href="' + escapeHtml(entry.sourceUrl) + '" target="_blank" rel="noopener">View source ↗</a>' : '<a href="#/credits" data-close-dialog>Read credits</a>';
    dialogContent.innerHTML = '<div class="l2s-dialog-media">' + media + '</div>' + signTools(entry, true) + '<div class="l2s-dialog-copy"><span class="l2s-eyebrow">' + (entry.kind === 'word' ? 'British Sign Language' : entry.kind === 'letter' ? 'Fingerspelling' : 'Number') + '</span><h2 id="sign-dialog-title">' + escapeHtml(entry.word) + '</h2><div class="l2s-actions"><button class="l2s-btn ' + (favourite ? 'l2s-btn--lime' : 'l2s-btn--ghost') + '" type="button" data-favourite="' + entry.id + '">' + (favourite ? '★ Favourited' : '☆ Add to favourites') + '</button></div><p class="l2s-credit">Source: ' + escapeHtml(entry.source) + '. Licence: ' + escapeHtml(entry.licence) + '. ' + sourceLink + '</p></div>';
    applySignSpeed(dialogContent);
    var video = dialogContent.querySelector('video');
    if (video) addSignSpeech(video, entry.word);
    else speakSignWord(entry.word);
    dialog.showModal();
  }

  function toggleFavourite(id, button) {
    var index = progress.favourites.indexOf(id);
    if (index >= 0) progress.favourites.splice(index, 1);
    else progress.favourites.unshift(id);
    saveProgress();
    var active = progress.favourites.indexOf(id) >= 0;
    button.textContent = active ? '★ Favourited' : '☆ Add to favourites';
    button.classList.toggle('l2s-btn--lime', active);
    button.classList.toggle('l2s-btn--ghost', !active);
  }

  function handleViewInput(event) {
    if (event.target.id === 'sign-search') {
      screen.query = event.target.value;
      screen.visible = PAGE_SIZE;
      updateDictionaryResults();
    }
    if (event.target.id === 'phrase-input') screen.phrase = event.target.value;
  }

  async function handleViewClick(event) {
    if (handleSignTool(event, view)) return;
    var open = event.target.closest('[data-open-sign]');
    if (open) { openSign(open.dataset.openSign); return; }

    var category = event.target.closest('[data-category]');
    if (category) {
      screen.category = category.dataset.category;
      screen.visible = PAGE_SIZE;
      document.querySelectorAll('[data-category]').forEach(function (button) { button.setAttribute('aria-pressed', String(button === category)); });
      var heading = document.getElementById('dictionary-results-title');
      if (heading) heading.textContent = screen.category;
      updateDictionaryResults();
      return;
    }

    if (event.target.closest('[data-load-more]')) {
      screen.visible += PAGE_SIZE;
      updateDictionaryResults();
      return;
    }
    if (event.target.closest('[data-open-phrase]')) { renderPhraseBuilder(); return; }

    var planOpen = event.target.closest('[data-plan-open]');
    if (planOpen) {
      screen.selectedPlan = planOpen.dataset.planOpen;
      renderPlanDetail(screen.selectedPlan);
      return;
    }
    if (event.target.closest('[data-plan-back]')) { screen.selectedPlan = ''; renderLearn(); return; }
    var startPlan = event.target.closest('[data-start-plan]');
    if (startPlan) {
      var plan = planByName(startPlan.dataset.startPlan);
      // Shuffled, because the level page lists these words in order.
      var planPool = nextPlanEntries(plan, 10).sort(function () { return Math.random() - .5; });
      startPractice('quiz', planPool, plan.Name);
      return;
    }

    var mode = event.target.closest('[data-practice-mode]');
    if (mode) {
      if (mode.dataset.practiceMode !== 'phrase') await showAd('practiceStart', mode.dataset.practiceMode);
      startPractice(mode.dataset.practiceMode);
      return;
    }
    if (event.target.closest('[data-practice-exit]')) { renderPracticeHome(); return; }
    if (event.target.closest('[data-gate-retry]')) {
      // With the ad code itself blocked, only a reload can fetch it again.
      if (!window.Learn2SignAds || !window.Learn2SignAdConfig) location.reload();
      else resumePractice();
      return;
    }
    if (event.target.closest('[data-reveal]')) {
      screen.practice.revealed = true;
      renderPracticeRound();
      speakSignWord(currentPracticeEntry().word);
      return;
    }
    var rate = event.target.closest('[data-rate]');
    if (rate) {
      var correct = rate.dataset.rate === 'correct';
      markAnswer(currentPracticeEntry(), correct);
      screen.practice.correct = correct;
      screen.practice.answered = true;
      if (correct) screen.practice.score += 1;
      screen.practice.breakDue = Boolean(breakCounter.record(correct));
      renderPracticeRound();
      return;
    }
    var quizAnswer = event.target.closest('[data-quiz-answer]');
    if (quizAnswer && !screen.practice.answered) {
      var quizCorrect = quizAnswer.dataset.quizAnswer === currentPracticeEntry().id;
      markAnswer(currentPracticeEntry(), quizCorrect);
      screen.practice.selected = quizAnswer.dataset.quizAnswer;
      screen.practice.correct = quizCorrect;
      screen.practice.answered = true;
      if (quizCorrect) screen.practice.score += 1;
      screen.practice.breakDue = Boolean(breakCounter.record(quizCorrect));
      renderPracticeRound();
      speakSignWord(currentPracticeEntry().word);
      return;
    }
    if (event.target.closest('[data-practice-next]')) {
      if (screen.practice.breakDue && window.Learn2SignAds.breakReady()) renderPracticeBreak();
      else nextPracticeRound();
      return;
    }
    if (event.target.closest('[data-practice-continue]')) {
      nextPracticeRound();
      if (!currentPracticeEntry()) window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (event.target.closest('[data-practice-again]')) {
      var nextMode = screen.practice ? screen.practice.mode : 'flashcards';
      await showAd('practiceStart', 'Another ' + nextMode + ' round');
      startPractice(nextMode);
      return;
    }

    if (event.target.closest('[data-build-phrase]')) {
      countUse('phrase', true);
      screen.sequence = buildPhrase(screen.phrase);
      renderPhraseBuilder();
      return;
    }
    if (event.target.closest('[data-play-phrase]')) { playSequence(0); return; }
    var sequence = event.target.closest('[data-sequence-index]');
    if (sequence) { playSequence(Number(sequence.dataset.sequenceIndex)); return; }

    if (event.target.closest('[data-clear-progress]')) {
      if (window.confirm('Clear all Learn2Sign favourites and practice progress from this browser?')) {
        progress = emptyProgress();
        saveProgress();
        renderProgress();
      }
    }
  }

  // Ads live in #l2s-ad-rail and #l2s-ad-inline, outside #app-view, so re-rendering a practice card never reloads them.
  function showAds(slot, refreshKey) {
    if (window.Learn2SignAds) window.Learn2SignAds.show(slot, refreshKey);
  }

  function hideAds() {
    if (window.Learn2SignAds) window.Learn2SignAds.hide();
  }

  // Event names only; see README.md ("Usage counts"). The app works the same when usage.js is missing.
  function countUse(event, once) {
    if (window.Learn2SignUsage) window.Learn2SignUsage[once ? 'countOnce' : 'count'](event);
  }

  function showUsageTotals() {
    if (!window.Learn2SignUsage) return;
    window.Learn2SignUsage.totals().then(function (text) {
      if (!text) return;
      usageTotals = text;
      document.querySelectorAll('[data-usage-totals]').forEach(function (node) { node.textContent = usageTotals; });
    });
  }

  function showAd(placement, context) {
    if (!window.Learn2SignAds) return Promise.resolve();
    return window.Learn2SignAds.showInterstitial({ placement: placement, context: context || '' });
  }

  init();
})();
