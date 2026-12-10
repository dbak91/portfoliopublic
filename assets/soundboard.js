/* Custom Soundboard Lite, web version.
   Mirrors MainPage.cs in the Android app: the same three starter pages, tiles, colours, sounds and
   password-protected edit mode. Edits live in memory only and are lost on reload. */
(function () {
  'use strict';

  var root = document.getElementById('sb-app');
  if (!root) return;
  var base = root.dataset.base || '';

  var MENU_PASSWORD = '123';
  var TILES_PER_PAGE = 10;
  var BUILT_IN_PAGES = 3;
  var MAX_EXTRA_PAGES = 5;
  var COLORS = { edit: '#FFB300', add: '#1565C0', remove: '#C62828', close: '#EEEEEE' };
  var TILE_COLORS = ['#FFF9C4', '#FFE0B2', '#FFCCBC', '#F8BBD0', '#E1BEE7', '#D1C4E9',
    '#C5CAE9', '#BBDEFB', '#B3E5FC', '#B2EBF2', '#B2DFDB', '#C8E6C9'];
  var CREDITS = 'Mulberry Symbols by Steve Lee are licensed under the Creative Commons Attribution-ShareAlike 4.0 License (mulberrysymbols.org).\n\n' +
    'Emoji designed by OpenMoji, the open-source emoji and icon project. License: CC BY-SA 4.0 (openmoji.org).';

  // ---- Starter tiles (same as PageOneTiles / PageTwoTiles / PageThreeTiles) ----
  function tile(emoji, label, color, sound, image) {
    return {
      emoji: emoji || null, label: label || null, color: color || null,
      image: image ? { t: 'asset', v: image } : null,
      sound: sound ? { t: 'file', v: sound } : null
    };
  }
  function emptyTile() { return tile(); }
  function pad(tiles) {
    while (tiles.length < TILES_PER_PAGE) tiles.push(emptyTile());
    return tiles.slice(0, TILES_PER_PAGE);
  }

  function starterPages() {
    return [
      pad([
        tile('', 'I want', '#FFF59D', 'i_want.wav', 'mb_want'),
        tile('', 'Drink', '#90CAF9', 'drink.wav', 'icon_drink'),
        tile('', 'Food', '#FFE082', 'food.wav', 'mb_dinner'),
        tile('', 'Toilet', '#F06292', 'toilet.wav', 'mb_toilet'),
        tile('', 'Bedroom', '#9FA8DA', 'bedroom.wav', 'icon_bedroom'),
        tile('👇', 'Stay here', '#C5CAE9', 'stay_here.wav'),
        tile('', 'Help', '#E1BEE7', 'help.wav', 'icon_help'),
        tile('', 'Music', '#D1C4E9', 'music.wav', 'icon_music'),
        tile('➕', 'More', '#81C784', 'more.wav'),
        tile('🤫', 'Quiet', '#CE93D8', 'quiet.wav')
      ]),
      pad([
        tile('', 'Cake', '#FFE0B2', 'cake.wav', 'icon_cake'),
        tile('', 'Happy', '#F8BBD0', 'happy.wav', 'icon_girl'),
        tile('', 'Sad', '#B2DFDB', 'sad.wav', 'icon_sad'),
        tile('', 'Yes', '#4FC3F7', 'yes.wav', 'icon_yes'),
        tile('', 'No', '#E57373', 'no.wav', 'icon_no'),
        tile('', 'Shower', '#B3E5FC', 'shower.wav', 'icon_shower'),
        tile('', 'Stairs', '#B0BEC5', 'stairs.wav', 'icon_stairs'),
        tile('', 'Pizza', '#FF8A65', 'pizza.wav', 'icon_pizza'),
        tile('', 'Outside', '#C5E1A5', 'outside.wav', 'icon_outside'),
        tile('', 'Home', '#FFCCBC', 'home.wav', 'icon_home')
      ]),
      pad([
        tile('🚶', 'Walk', '#C8E6C9', 'walk.wav'),
        tile('💃', 'Dance', '#F8BBD0', 'dance.wav'),
        tile('🌭', 'Sausages', '#FFF9C4', 'sausages.wav'),
        tile('🍛', 'Curry', '#FFE0B2', 'curry.wav'),
        tile('📀', 'DVD', '#C5CAE9', 'dvd.wav'),
        tile('', 'Crisps', '#FFF59D', 'crisps.wav', 'icon_crisps'),
        tile('', 'James', '#FFE082', 'james_the_star.wav', 'photo:james')
      ])
    ];
  }

  // ---- State ----
  var live = starterPages();      // pages as the board shows them
  var draft = null;               // working copy while editing
  var current = 0;                // page being viewed
  var uploads = {};               // id -> decoded AudioBuffer for uploaded sounds
  var uploadCount = 0;
  var symbols = null;             // loaded on first use of the picker

  function pages() { return draft || live; }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function emptyPage() { return pad([]); }

  // ---- DOM helpers ----
  function el(tag, props, children) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (key) {
      if (key === 'text') node.textContent = props[key];
      else if (key === 'class') node.className = props[key];
      else if (key === 'on') Object.keys(props.on).forEach(function (type) { node.addEventListener(type, props.on[type]); });
      else if (key === 'style') node.style.cssText = props[key];
      else node.setAttribute(key, props[key]);
    });
    (children || []).forEach(function (child) { if (child) node.appendChild(child); });
    return node;
  }
  function imageUrl(image) {
    if (!image) return null;
    if (image.t === 'data') return image.v;
    if (image.v.indexOf('photo:') === 0) return base + 'tiles/' + image.v.slice(6) + '.webp';
    return image.v.indexOf('icon_') === 0 ? base + 'icons/' + image.v + '.svg' : base + 'symbols/' + image.v + '.webp';
  }

  // ---- Sound ----
  var audioCache = {};
  var playing = null;
  var audioContext = null;

  function stopSound() {
    if (playing) { try { playing(); } catch (e) {} playing = null; }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
  }
  function pickVoice(name) {
    if (!window.speechSynthesis) return null;
    var voices = window.speechSynthesis.getVoices();
    for (var i = 0; i < voices.length; i++) if (voices[i].name === name) return voices[i];
    return null;
  }
  function speak(text, voiceName) {
    if (!window.speechSynthesis || !text) return;
    window.speechSynthesis.cancel();
    var utterance = new SpeechSynthesisUtterance(text);
    var voice = pickVoice(voiceName);
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang; } else utterance.lang = 'en-GB';
    window.speechSynthesis.speak(utterance);
    playing = function () { window.speechSynthesis.cancel(); };
  }
  function playSound(sound) {
    if (!sound) return;
    stopSound();
    if (sound.t === 'file') {
      var audio = audioCache[sound.v] || (audioCache[sound.v] = new Audio(base + 'sounds/' + sound.v));
      audio.currentTime = 0;
      var promise = audio.play();
      if (promise && promise.catch) promise.catch(function () {});
      playing = function () { audio.pause(); };
    } else if (sound.t === 'speech') {
      speak(sound.text, sound.voice);
    } else if (sound.t === 'upload' && uploads[sound.id]) {
      var Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      audioContext = audioContext || new Context();
      if (audioContext.state === 'suspended') audioContext.resume();
      var source = audioContext.createBufferSource();
      source.buffer = uploads[sound.id];
      source.connect(audioContext.destination);
      source.start();
      playing = function () { source.stop(); };
    }
  }

  // ---- Dialogs (native <dialog>, the web version of the app's big-button menus) ----
  function openDialog(build, options) {
    options = options || {};
    return new Promise(function (resolve) {
      var dialog = el('dialog', { class: 'sb-overlay' });
      var result = null;
      var finished = false;
      // Resolve straight away rather than waiting for the 'close' event, which can arrive late.
      var finish = function () {
        if (finished) return;
        finished = true;
        if (dialog.parentNode) dialog.parentNode.removeChild(dialog);
        resolve(result);
      };
      var done = function (value) {
        result = value === undefined ? null : value;
        if (dialog.open) dialog.close();
        finish();
      };
      var card = options.picker ? el('div', { class: 'sb-picker' }) : el('div', { class: 'sb-card' });
      dialog.appendChild(card);
      build(card, done, dialog);
      dialog.addEventListener('click', function (event) {
        if (options.dismissOnBackdrop && event.target === dialog) done(null);
      });
      dialog.addEventListener('close', finish);
      root.appendChild(dialog);
      dialog.showModal();
      var focus = card.querySelector('[data-autofocus]');
      if (focus) focus.focus();
    });
  }
  function button(text, color, onClick, extra) {
    var node = el('button', { type: 'button', class: 'sb-btn' + (color ? ' ' + color : ''), text: text });
    if (extra && extra.disabled) node.disabled = true;
    node.addEventListener('click', onClick);
    return node;
  }
  function choose(title, back, choices) {
    return openDialog(function (card, done) {
      if (title) card.appendChild(el('h2', { text: title }));
      choices.forEach(function (choice) {
        card.appendChild(button(choice.text, choice.color || 'blue', function () { done(choice.text); }));
      });
      card.appendChild(button(back, '', function () { done(null); }));
    });
  }
  function message(title, text) {
    return openDialog(function (card, done) {
      card.appendChild(el('h2', { text: title }));
      card.appendChild(el('p', { text: text }));
      var ok = button('OK', 'green', function () { done(true); });
      ok.setAttribute('data-autofocus', '');
      card.appendChild(ok);
    });
  }
  function confirmDialog(title, text, okText, cancelText) {
    return openDialog(function (card, done) {
      card.appendChild(el('h2', { text: title }));
      card.appendChild(el('p', { text: text }));
      var row = el('div', { class: 'row' });
      row.appendChild(button(cancelText, '', function () { done(false); }));
      var ok = button(okText, 'green', function () { done(true); });
      ok.setAttribute('data-autofocus', '');
      row.appendChild(ok);
      card.appendChild(row);
    }).then(function (answer) { return answer === true; });
  }
  function promptDialog(title, text, initial) {
    return openDialog(function (card, done) {
      card.appendChild(el('h2', { text: title }));
      card.appendChild(el('p', { text: text }));
      var input = el('input', { type: 'text', 'data-autofocus': '', maxlength: '60' });
      input.value = initial || '';
      input.addEventListener('keydown', function (event) { if (event.key === 'Enter') done(input.value); });
      card.appendChild(input);
      var row = el('div', { class: 'row' });
      row.appendChild(button('Cancel', '', function () { done(null); }));
      row.appendChild(button('Save', 'green', function () { done(input.value); }));
      card.appendChild(row);
    });
  }

  // ---- Password and menu ----
  function openPasswordPrompt() {
    openDialog(function (card, done) {
      card.appendChild(el('h2', { text: 'Enter password to open the menu' }));
      var input = el('input', { type: 'password', inputmode: 'numeric', placeholder: 'Enter 123', autocomplete: 'off', 'aria-label': 'Password', 'data-autofocus': '' });
      var error = el('p', { class: 'err', role: 'alert' });
      var check = function () {
        if (input.value === MENU_PASSWORD) { done(true); return; }
        input.value = '';
        error.textContent = 'Wrong password. Try again.';
      };
      input.addEventListener('keydown', function (event) { if (event.key === 'Enter') check(); });
      card.appendChild(input);
      card.appendChild(button('OK', 'green', check));
      card.appendChild(error);
      card.appendChild(el('p', { text: 'Demo password: 123', style: 'text-align:center;font-size:.9rem;color:#546E7A' }));
    }, { dismissOnBackdrop: true }).then(function (ok) { if (ok) openMenu(); });
  }

  function openMenu() {
    var extraCount = live.length - BUILT_IN_PAGES;
    var choices = [
      { text: 'Edit mode', color: 'amber' },
      { text: 'Add page', color: 'blue' }
    ];
    for (var i = 0; i < extraCount; i++) choices.push({ text: 'Remove page ' + (BUILT_IN_PAGES + 1 + i), color: 'red' });
    choices.push({ text: 'Credits', color: '' });
    choose('', 'Close', choices).then(function (picked) {
      if (picked === 'Edit mode') startEdit();
      else if (picked === 'Add page') addPage();
      else if (picked === 'Credits') message('Credits', CREDITS);
      else if (picked && picked.indexOf('Remove page ') === 0) removePage(parseInt(picked.slice(12), 10) - 1);
    });
  }

  function addPage() {
    if (live.length - BUILT_IN_PAGES >= MAX_EXTRA_PAGES) {
      message('Add page', 'There can be at most ' + MAX_EXTRA_PAGES + ' extra pages.');
      return;
    }
    live.push(emptyPage());
    current = live.length - 1;
    startEdit();
  }
  function removePage(index) {
    confirmDialog('Remove page', 'Remove page ' + (index + 1) + ' and everything on it?', 'Remove', 'Keep').then(function (yes) {
      if (!yes) return;
      live.splice(index, 1);
      if (current >= live.length) current = 0;
      render();
    });
  }

  // ---- Edit mode ----
  function startEdit() {
    draft = clone(live);
    root.classList.add('is-editing');
    render();
  }
  function endEdit() {
    draft = null;
    root.classList.remove('is-editing');
    if (current >= live.length) current = 0;
    render();
  }
  function confirmEdit() {
    confirmDialog('Confirm changes', 'Make these changes live on the board?', 'Confirm', 'Keep editing').then(function (yes) {
      if (!yes) return;
      live = draft;
      endEdit();
    });
  }
  function cancelEdit() {
    confirmDialog('Discard changes', 'Throw away the changes you made?', 'Discard', 'Keep editing').then(function (yes) {
      if (yes) endEdit();
    });
  }

  function editTile(page, index) {
    var title = 'Page ' + (page + 1) + ', tile ' + (index + 1);
    choose(title, 'Cancel', [
      { text: 'Edit audio' }, { text: 'Edit image' }, { text: 'Edit label' }, { text: 'Clear this tile', color: 'red' }
    ]).then(function (picked) {
      var target = pages()[page][index];
      var step = null;
      if (picked === 'Edit audio') step = editAudio(target, title);
      else if (picked === 'Edit image') step = editImage(target, title);
      else if (picked === 'Edit label') step = editLabel(target);
      else if (picked === 'Clear this tile') {
        target.emoji = target.label = target.image = target.sound = null;
        step = Promise.resolve(true);
      }
      if (step) step.then(function (changed) { if (changed) render(); });
    });
  }

  function editLabel(target) {
    return promptDialog('Edit label', 'What should this tile be called?', target.label || '').then(function (text) {
      if (text === null) return false;
      target.label = text.trim() || null;
      return true;
    });
  }

  function editImage(target, title) {
    return choose(title + ': image', 'Back', [{ text: 'Choose a symbol' }, { text: 'Upload image' }]).then(function (picked) {
      if (picked === 'Choose a symbol') {
        return pickSymbol().then(function (symbol) {
          if (!symbol) return false;
          target.image = { t: 'asset', v: symbol.asset };
          target.emoji = null;
          if (!target.label) target.label = symbol.label;
          return true;
        });
      }
      if (picked === 'Upload image') {
        return pickFile('image/*').then(readImage).then(function (data) {
          if (!data) return false;
          target.image = { t: 'data', v: data };
          target.emoji = null;
          return true;
        });
      }
      return false;
    });
  }

  function editAudio(target, title) {
    return choose(title + ': audio', 'Back', [{ text: 'Text to audio' }, { text: 'Upload own audio' }]).then(function (picked) {
      if (picked === 'Text to audio') return textToAudio(target);
      if (picked === 'Upload own audio') {
        return pickFile('audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a').then(function (file) {
          if (!file) return false;
          if (!/\.(mp3|wav|m4a)$/i.test(file.name)) return message('Unsupported audio', 'Choose an MP3, WAV, or M4A audio file.').then(function () { return false; });
          var Context = window.AudioContext || window.webkitAudioContext;
          audioContext = audioContext || (Context ? new Context() : null);
          if (!audioContext) return message('Sorry', 'This browser cannot play uploaded audio.').then(function () { return false; });
          return file.arrayBuffer().then(function (bytes) { return audioContext.decodeAudioData(bytes); }).then(function (buffer) {
            var id = 'u' + (++uploadCount);
            uploads[id] = buffer;
            target.sound = { t: 'upload', id: id };
            return true;
          }, function () {
            return message('Sorry', 'That audio file could not be read.').then(function () { return false; });
          });
        });
      }
      return false;
    });
  }

  // Type the words, pick a voice and hear them; nothing changes until "Use this sound".
  function textToAudio(target) {
    if (!window.speechSynthesis) {
      return message('No voice', 'This browser has no voice to turn words into sound.').then(function () { return false; });
    }
    return openDialog(function (card, done) {
      card.appendChild(el('h2', { text: 'What should this tile say?' }));
      var input = el('input', { type: 'text', placeholder: 'for example: Help', maxlength: '120', 'aria-label': 'Words to say', 'data-autofocus': '' });
      input.value = (target.sound && target.sound.t === 'speech') ? target.sound.text : (target.label || '');
      card.appendChild(input);
      card.appendChild(el('label', { for: 'sb-voice', text: 'Voice' }));
      var select = el('select', { id: 'sb-voice' });
      card.appendChild(select);
      var fill = function () {
        var voices = window.speechSynthesis.getVoices();
        var keep = select.value;
        select.textContent = '';
        select.appendChild(el('option', { value: '', text: 'Default voice' }));
        voices.slice().sort(function (a, b) {
          return (/^en-GB/i.test(b.lang) ? 1 : 0) - (/^en-GB/i.test(a.lang) ? 1 : 0) || a.name.localeCompare(b.name);
        }).forEach(function (voice) {
          select.appendChild(el('option', { value: voice.name, text: voice.name + ' (' + voice.lang + ')' }));
        });
        if (keep) select.value = keep;
        else if (target.sound && target.sound.t === 'speech' && target.sound.voice) select.value = target.sound.voice;
      };
      fill();
      window.speechSynthesis.addEventListener('voiceschanged', fill);
      card.appendChild(button('Hear it', 'blue', function () { speak(input.value.trim(), select.value); }));
      var row = el('div', { class: 'row' });
      row.appendChild(button('Cancel', '', function () { done(null); }));
      row.appendChild(button('Use this sound', 'green', function () {
        var text = input.value.trim();
        if (!text) { input.focus(); return; }
        done({ text: text, voice: select.value });
      }));
      card.appendChild(row);
    }).then(function (result) {
      stopSound();
      if (!result) return false;
      target.sound = { t: 'speech', text: result.text, voice: result.voice };
      if (!target.label) target.label = result.text;
      return true;
    });
  }

  // ---- File helpers ----
  function pickFile(accept) {
    return new Promise(function (resolve) {
      var input = el('input', { type: 'file', accept: accept, style: 'display:none' });
      input.addEventListener('change', function () { resolve(input.files && input.files[0] || null); input.remove(); });
      input.addEventListener('cancel', function () { resolve(null); input.remove(); });
      root.appendChild(input);
      input.click();
    });
  }
  // Pictures are shrunk to 512px and kept as data: URLs, which the site's security policy allows.
  function readImage(file) {
    if (!file) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var reader = new FileReader();
      reader.onerror = function () { resolve(null); };
      reader.onload = function () {
        var image = new Image();
        image.onerror = function () { message('Sorry', 'That picture could not be read.').then(function () { resolve(null); }); };
        image.onload = function () {
          var scale = Math.min(1, 512 / Math.max(image.width, image.height));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---- Symbol picker (all 2,119 pictures and emoji the app offers) ----
  function loadSymbols() {
    if (symbols) return Promise.resolve(symbols);
    return fetch(base + 'symbols.json').then(function (response) { return response.json(); }).then(function (data) {
      symbols = {
        p: data.p.map(function (s) { return { asset: s[0], label: s[1] }; }),
        e: data.e.map(function (s) { return { asset: s[0], label: s[1] }; })
      };
      return symbols;
    });
  }
  function pickSymbol() {
    return loadSymbols().then(function (all) {
      return openDialog(function (card, done) {
        var pack = 'p';
        var matches = [];
        var shown = 0;
        var PAGE = 150;
        var grid = el('div', { class: 'sb-symbols', role: 'list' });
        var search = el('input', { type: 'search', placeholder: 'Search, for example: drink', 'aria-label': 'Search symbols', 'data-autofocus': '' });
        var picturesBtn = button('Pictures', '', function () { search.value = ''; pack = 'p'; refresh(); });
        var emojiBtn = button('Emoji', '', function () { search.value = ''; pack = 'e'; refresh(); });
        var sentinel = el('div', { class: 'sb-sentinel' });
        var observer = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
          if (entries[0].isIntersecting) more();
        }, { root: grid, rootMargin: '300px' }) : null;

        function more() {
          var end = Math.min(matches.length, shown + PAGE);
          for (; shown < end; shown++) {
            (function (symbol) {
              var cell = el('button', { type: 'button', class: 'sb-sym', role: 'listitem', 'aria-label': symbol.label }, [
                el('img', { src: base + 'symbols/' + symbol.asset + '.webp', alt: '', width: '80', height: '80', loading: 'lazy', decoding: 'async' }),
                el('span', { text: symbol.label })
              ]);
              cell.addEventListener('click', function () { done(symbol); });
              grid.insertBefore(cell, sentinel);
            })(matches[shown]);
          }
          if (shown >= matches.length && observer) observer.unobserve(sentinel);
        }
        function refresh() {
          var term = search.value.trim().toLowerCase();
          matches = term
            ? all.p.concat(all.e).filter(function (s) { return s.label.toLowerCase().indexOf(term) >= 0; })
            : all[pack];
          picturesBtn.classList.toggle('blue', !term && pack === 'p');
          emojiBtn.classList.toggle('blue', !term && pack === 'e');
          grid.textContent = '';
          grid.appendChild(sentinel);
          shown = 0;
          if (!matches.length) grid.insertBefore(el('p', { class: 'sb-empty', text: 'No symbols match that word.' }), sentinel);
          more();
          grid.scrollTop = 0;
          if (observer) { observer.unobserve(sentinel); observer.observe(sentinel); }
        }
        search.addEventListener('input', refresh);

        var header = el('header', {}, [button('Cancel', 'red', function () { done(null); }), picturesBtn, emojiBtn, search]);
        card.appendChild(header);
        card.appendChild(grid);
        refresh();
      }, { picker: true });
    }, function () {
      return message('Sorry', 'The symbols could not be loaded.').then(function () { return null; });
    });
  }

  // ---- Rendering ----
  var tabsEl = root.querySelector('.sb-tabs');
  var boardEl = root.querySelector('.sb-board');
  var menuBtn = root.querySelector('.sb-menu-btn');

  function renderTabs() {
    tabsEl.textContent = '';
    pages().forEach(function (_, index) {
      var tab = el('button', {
        type: 'button', class: 'sb-tab', role: 'tab', text: String(index + 1),
        'aria-selected': index === current ? 'true' : 'false', 'aria-label': (index + 1) + ' page'
      });
      tab.addEventListener('click', function () { current = index; render(); });
      tabsEl.appendChild(tab);
    });
  }

  function renderTile(data, page, index) {
    var editing = !!draft;
    var hasSound = !!data.sound;
    var url = imageUrl(data.image);
    var name = data.label || ('page ' + (page + 1) + ', tile ' + (index + 1));
    var node = el('div', {
      class: 'sb-tile' + (editing ? ' editable' : '') + (!hasSound && !editing ? ' is-empty' : ''),
      role: 'button', tabindex: (editing || hasSound) ? '0' : '-1',
      'aria-label': (editing ? 'Edit ' : 'Play ') + name,
      style: 'background:' + (data.color || TILE_COLORS[index % TILE_COLORS.length])
    });

    if (url) node.appendChild(el('img', { class: 'pic', src: url, alt: '', draggable: 'false' }));
    else if (data.emoji) node.appendChild(el('span', { class: 'emoji', 'aria-hidden': 'true', text: data.emoji }));
    else if (hasSound) node.appendChild(el('span', { class: 'speaker', 'aria-hidden': 'true', text: '🔊' }));
    else if (editing) node.appendChild(el('span', { class: 'plus', 'aria-hidden': 'true', text: '+' }));

    if (editing) {
      node.appendChild(el('img', { class: 'pencil', src: base + 'icons/icon_edit.svg', alt: '' }));
      if (hasSound) {
        var play = el('button', { type: 'button', class: 'play', 'aria-label': 'Play this sound', text: '🔊' });
        play.addEventListener('click', function (event) { event.stopPropagation(); playSound(data.sound); });
        play.addEventListener('keydown', function (event) { event.stopPropagation(); });
        node.appendChild(play);
      }
      // Drag one tile onto another on the same page to swap them.
      node.draggable = true;
      node.addEventListener('dragstart', function (event) {
        event.dataTransfer.setData('text/plain', page + ':' + index);
        event.dataTransfer.effectAllowed = 'move';
      });
      node.addEventListener('dragover', function (event) { event.preventDefault(); node.classList.add('drop-target'); });
      node.addEventListener('dragleave', function () { node.classList.remove('drop-target'); });
      node.addEventListener('drop', function (event) {
        event.preventDefault();
        node.classList.remove('drop-target');
        var parts = (event.dataTransfer.getData('text/plain') || '').split(':');
        var fromPage = parseInt(parts[0], 10), fromIndex = parseInt(parts[1], 10);
        if (parts.length !== 2 || fromPage !== page || fromIndex === index || isNaN(fromIndex)) return;
        var list = draft[page];
        var swap = list[fromIndex]; list[fromIndex] = list[index]; list[index] = swap;
        render();
      });
    }

    var activate = function () {
      if (editing) { editTile(page, index); return; }
      if (!hasSound) return;
      node.classList.add('pressed');
      setTimeout(function () { node.classList.remove('pressed'); }, 90);
      playSound(data.sound);
    };
    node.addEventListener('click', activate);
    node.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); }
    });
    return node;
  }

  function renderBoard() {
    boardEl.textContent = '';
    var page = current;
    pages()[page].forEach(function (data, index) { boardEl.appendChild(renderTile(data, page, index)); });
  }

  function render() {
    if (current >= pages().length) current = 0;
    renderTabs();
    renderBoard();
  }

  // ---- App mode: #app shows only the board, filling the window (the class is first set in the page head) ----
  var APP_HASH = '#app';
  var docEl = document.documentElement;
  var openedHere = false;   // #app was opened from this page, so Close can simply go back
  var returnScroll = 0;
  var openBtn = root.querySelector('.sb-open');
  var closeBtn = root.querySelector('.sb-close');

  function inAppMode() { return docEl.classList.contains('sb-app-mode'); }
  function leaveAppMode(scrollTo) {
    docEl.classList.remove('sb-app-mode');
    stopSound();
    window.scrollTo({ top: scrollTo, left: 0, behavior: 'instant' });  // the site scrolls smoothly by default
    if (openBtn) openBtn.focus({ preventScroll: true });
  }
  window.addEventListener('hashchange', function () {
    var wanted = location.hash === APP_HASH;
    if (wanted === inAppMode()) return;
    if (!wanted) { leaveAppMode(returnScroll); return; }
    openedHere = true;
    returnScroll = window.scrollY;
    docEl.classList.add('sb-app-mode');
    var tab = tabsEl.querySelector('[aria-selected="true"]');
    if (tab) tab.focus({ preventScroll: true });
  });
  if (closeBtn) closeBtn.addEventListener('click', function () {
    if (openedHere) { history.back(); return; }
    // Arrived straight on #app from another page: drop the hash and show this page from the top.
    history.replaceState(history.state, '', location.pathname + location.search);
    leaveAppMode(0);
  });
  if (location.hash === APP_HASH) docEl.classList.add('sb-app-mode');

  menuBtn.addEventListener('click', openPasswordPrompt);
  root.querySelector('[data-action="cancel"]').addEventListener('click', cancelEdit);
  root.querySelector('[data-action="confirm"]').addEventListener('click', confirmEdit);
  render();
})();
