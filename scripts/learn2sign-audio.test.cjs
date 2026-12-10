const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function app() {
  const spoken = [];
  function video() {
    const listeners = {};
    return {
      currentTime: 0, duration: 5, paused: true, loop: true, isConnected: true,
      getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: 100 }; },
      pause() { this.paused = true; this.dispatch('pause'); },
      addEventListener(name, callback) { listeners[name] = callback; },
      dispatch(name) { if (listeners[name]) listeners[name](); },
      play() { this.paused = false; this.dispatch('play'); return Promise.resolve(); }
    };
  }
  const card = {
    getBoundingClientRect() { return { top: 0, bottom: 100 }; }
  };
  // What elementFromPoint finds: the sign itself, or an advert over it.
  const cover = { on: false };
  function container() {
    return {
      set innerHTML(html) { this.html = html; this.video = html.includes('<video') ? video() : null; },
      querySelector(selector) {
        if (selector !== '.l2s-practice-card') return this.video;
        return this.html && this.html.includes('l2s-practice-card') ? card : null;
      },
      focus() {},
      scrollIntoView() {}
    };
  }
  const view = container();
  const dialogContent = container();
  const player = container();
  const document = {
    getElementById(id) {
      return { 'app-view': view, 'sign-dialog': { showModal() {} }, 'sign-dialog-content': dialogContent, 'phrase-player': player }[id] || {};
    },
    querySelectorAll() { return []; },
    querySelector() { return { offsetHeight: 0 }; },
    elementFromPoint() { return cover.on ? {} : view.video; }
  };
  const window = {
    speechSynthesis: {
      cancel() {},
      speak(utterance) { spoken.push(utterance.text); }
    },
    SpeechSynthesisUtterance: function (text) { this.text = text; },
    Learn2SignAds: {
      createBreakCounter() { return { record() { return ''; } }; },
      practiceState() { return 'ready'; },
      show() {}
    },
    scrollTo() {},
    scrollBy() {},
    getComputedStyle() { return { position: 'static' }; },
    requestAnimationFrame(callback) { callback(); },
    clearTimeout() {},
    setTimeout() { return 1; }
  };
  const source = fs.readFileSync(path.join(__dirname, '../projects/Learn2Sign/learn2sign.js'), 'utf8');
  const exposed = source.replace('  init();', `  window.testApi = {
    buildCatalogue, startPractice, handleViewClick, openSign, playSequence, queueVideoSync, screen, plans, entryById
  };`);
  assert.notEqual(exposed, source);
  vm.runInNewContext(exposed, { window, document, console, location: { hash: '#/dictionary' } });
  const api = window.testApi;
  api.buildCatalogue(
    ['hello', 'goodbye', 'please', 'thanks'].map(word => ({
      Gloss: word, Media: `${word}.mp4`, Poster: `${word}.webp`, Source: 'source', Licence: 'licence'
    })),
    { numbers: [], letters: [{ Gloss: 'A', Media: 'a.webp', Source: 'source', Licence: 'licence' }] }
  );
  return { api, view, dialogContent, spoken, cover };
}

function click(selector, dataset = {}) {
  return { target: { closest(value) { return value === selector ? { dataset } : null; } } };
}

test('every learning plan is a multiple-choice quiz with nothing to reveal or self-rate', async () => {
  const { api, view } = app();
  for (const Mode of ['ordered', 'adaptive']) {
    api.plans.push({ Name: Mode, Mode, Words: ['hello', 'goodbye'] });
    await api.handleViewClick(click('[data-start-plan]', { startPlan: Mode }));
    assert.equal(api.screen.practice.mode, 'quiz');
    assert.equal((view.html.match(/data-quiz-answer/g) || []).length, 4);
    assert.doesNotMatch(view.html, /data-reveal|data-rate/);
  }
});

test('a practice sign pauses while something covers it and carries on when it is back in view', async () => {
  const { api, view, cover } = app();
  cover.on = true;
  api.startPractice('flashcards', ['hello', 'goodbye'].map(word => api.entryById.get('word:' + word)));
  const sign = view.video;
  assert.doesNotMatch(view.html, /autoplay/);
  assert.equal(sign.paused, true);
  cover.on = false;
  api.queueVideoSync();
  assert.equal(sign.paused, false);
  cover.on = true;
  sign.dispatch('timeupdate');
  assert.equal(sign.paused, true);
  cover.on = false;
  api.queueVideoSync();
  assert.equal(sign.paused, false);
  sign.controls = true;
  sign.pause();
  api.queueVideoSync();
  assert.equal(sign.paused, true, 'a sign the user paused stays paused');
});

test('flashcards and quizzes speak only after the answer is revealed', async () => {
  const { api, view, spoken } = app();
  api.startPractice('flashcards', ['hello', 'goodbye'].map(word => api.entryById.get('word:' + word)));
  view.video.dispatch('play');
  assert.deepEqual(spoken, []);
  await api.handleViewClick(click('[data-reveal]'));
  assert.deepEqual(spoken, ['hello']);
  view.video.dispatch('play');
  await api.handleViewClick(click('[data-rate]', { rate: 'correct' }));
  await api.handleViewClick(click('[data-practice-next]'));
  view.video.dispatch('play');
  assert.deepEqual(spoken, ['hello']);

  api.startPractice('quiz');
  view.video.dispatch('play');
  const answer = api.screen.practice.options.find(option => option.id !== api.screen.practice.pool[0].id).id;
  const quizWord = api.screen.practice.pool[0].word;
  assert.deepEqual(spoken, ['hello']);
  await api.handleViewClick(click('[data-quiz-answer]', { quizAnswer: answer }));
  assert.deepEqual(spoken, ['hello', quizWord]);
  view.video.dispatch('play');
  await api.handleViewClick(click('[data-practice-next]'));
  view.video.dispatch('play');
  assert.deepEqual(spoken, ['hello', quizWord]);
});

test('ordinary sign viewing and phrase playback speak videos and letters', () => {
  const { api, dialogContent, spoken } = app();
  api.openSign('word:hello');
  dialogContent.video.dispatch('play');
  api.openSign('letter:a');
  api.screen.sequence = [
    { word: 'hello', video: 'hello.mp4', poster: 'hello.webp' },
    { word: 'A', video: '', poster: 'a.webp' }
  ];
  api.playSequence(0);
  api.playSequence(1);
  assert.deepEqual(spoken, ['hello', 'A', 'hello', 'A']);
});

test('Replay audio waits for the answer, and Slow halves the speed until it is turned off', async () => {
  const { api, view, dialogContent, spoken } = app();
  const slowButton = { dataset: {}, pressed: '', on: false, setAttribute(name, value) { this.pressed = value; }, classList: { toggle(name, on) { slowButton.on = on; } } };
  const pressSlow = { target: { closest(value) { return value === '[data-sign-slow]' ? slowButton : null; } } };

  api.startPractice('flashcards', ['hello', 'goodbye'].map(word => api.entryById.get('word:' + word)));
  assert.match(view.html, /data-sign-slow/);
  assert.doesNotMatch(view.html, /data-sign-audio/);
  await api.handleViewClick(pressSlow);
  assert.equal(view.video.playbackRate, 0.5);
  assert.equal(slowButton.pressed, 'true');
  await api.handleViewClick(click('[data-reveal]'));
  assert.match(view.html, /data-sign-audio="hello"/);
  assert.equal(view.video.playbackRate, 0.5, 'a redrawn sign stays slow');
  await api.handleViewClick(click('[data-sign-audio]', { signAudio: 'hello' }));
  assert.deepEqual(spoken, ['hello', 'hello']);
  await api.handleViewClick(pressSlow);
  assert.equal(view.video.playbackRate, 1);

  api.openSign('word:goodbye');
  assert.match(dialogContent.html, /data-sign-slow/);
  assert.match(dialogContent.html, /data-sign-audio="goodbye"/);
  api.openSign('letter:a');
  assert.doesNotMatch(dialogContent.html, /data-sign-slow/, 'a still letter has nothing to slow down');
  assert.match(dialogContent.html, /data-sign-audio="A"/);
});
