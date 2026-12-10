(function () {
  'use strict';

  var config = window.Learn2SignAdConfig || {};
  var adsterra = config.adsterra || {};
  var CONSENT_KEY = 'learn2signAdChoice';
  // Choices saved as plain 'granted' were made when the dictionary was promised ad-free, so they are asked again.
  var GRANTED = 'granted-dictionary';
  var SCRIPT_TIMEOUT_MS = 8000;
  var FILL_TIMEOUT_MS = 6000;
  // The Native Banner stacks its four items on narrow screens (about 1200px tall), so only its top is shown.
  var NATIVE_MAX_HEIGHT = 340;
  var minRefreshMs = Math.max(0, Number(adsterra.minSecondsBetweenRefreshes) || 30) * 1000;

  // What each screen may show above (top) and below (inline) its content. A unit is never used twice on one screen.
  var SLOTS = {
    lookup: { top: { prefer: ['banner'], maxBannerHeight: 90 }, inline: { prefer: ['banner'], maxBannerHeight: 250 } },
    practice: { top: { prefer: ['banner'], maxBannerHeight: 90 }, inline: { prefer: ['banner'], maxBannerHeight: 250 } },
    practiceBreak: { top: { prefer: ['banner'], maxBannerHeight: 250 }, inline: { prefer: ['native'], maxBannerHeight: 0 } },
    practiceComplete: { top: { prefer: ['native'], maxBannerHeight: 0 }, inline: { prefer: ['banner'], maxBannerHeight: 250 } }
  };
  var zones = {
    top: { id: 'l2s-ad-rail', run: 0, state: '', kind: '', key: '', width: 0, loadedAt: 0, failure: '' },
    inline: { id: 'l2s-ad-inline', run: 0, state: '', kind: '', key: '', width: 0, loadedAt: 0, failure: '' }
  };

  var current = null;
  var consentMemory = '';
  var changeListener = noop;
  var adsenseScript;
  var resizeTimer;
  var interstitialProvider;
  var interstitialQueue = Promise.resolve();
  var mockIndex = 0;
  var mockCopy = [
    { name: 'Handy Notes', headline: 'Keep the signs you want to practise close by.', body: 'A pretend sponsor message for the Learn2Sign advertising preview.' },
    { name: 'Tea Break Tutor', headline: 'Pause, reset, then try the next sign.', body: 'This is demo copy only; no company, click or offer is real.' },
    { name: 'Clear Recall', headline: 'Small, repeated sessions make recall stronger.', body: 'A text-only placeholder showing where a future interstitial can appear.' }
  ];

  function providerIs(name) {
    return config.enabled === true && config.provider === name;
  }

  // ---------- Adsterra units ----------

  function cleanUnit(unit) {
    if (!unit || typeof unit.key !== 'string' || typeof unit.src !== 'string') return null;
    var key = unit.key.trim();
    if (!/^[A-Za-z0-9]{16,64}$/.test(key)) return null;
    // Adsterra serves codes as https://host/<n>/<key> or //host/<key>/invoke.js. The address must end in the
    // unit's own key, and plain http: is refused. The scheme is kept as given.
    var match = /^(https:)?\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d{2,5})?)\/((?:[A-Za-z0-9_-]+\/){0,3})([A-Za-z0-9]+)(\/invoke\.js)?$/i.exec(unit.src.trim());
    if (!match || match[4] !== key) return null;
    var width = Number(unit.width) || 0;
    var height = Number(unit.height) || 0;
    return { key: key, src: (match[1] ? 'https:' : '') + '//' + match[2].toLowerCase() + '/' + match[3] + key + (match[5] || ''), width: width, height: height };
  }

  function nativeUnit() {
    return cleanUnit(adsterra.nativeBanner);
  }

  function bannerUnits() {
    return (adsterra.banners || []).map(cleanUnit).filter(function (unit) {
      return unit && unit.width > 0 && unit.width <= 970 && unit.height > 0 && unit.height <= 600;
    });
  }

  function pickBanner(units, availableWidth, maxHeight) {
    return units.filter(function (unit) {
      return unit.width <= availableWidth && unit.height <= maxHeight;
    }).sort(function (a, b) {
      return b.width * b.height - a.width * a.height;
    })[0] || null;
  }

  function adsterraReady() {
    return providerIs('adsterra') && Boolean(nativeUnit() || bannerUnits().length);
  }

  // ---------- Consent (UK PECR: ad-network cookies need it) ----------

  function consent() {
    if (consentMemory) return consentMemory;
    var saved = window.DbakPrivacy && window.DbakPrivacy.getItem(CONSENT_KEY);
    return saved === GRANTED ? 'granted' : saved === 'denied' ? 'denied' : 'unknown';
  }

  function setConsent(value) {
    consentMemory = value === 'granted' || value === 'denied' ? value : '';
    // Allowing adverts also allows remembering, so the choice survives reloads and later visits.
    if (consentMemory === 'granted' && window.DbakPrivacy && typeof window.DbakPrivacy.allowRemembering === 'function') {
      window.DbakPrivacy.allowRemembering();
    }
    if (window.DbakPrivacy) window.DbakPrivacy.setItem(CONSENT_KEY, consentMemory === 'granted' ? GRANTED : consentMemory);
    if (current) render(current.slot, current.key);
    changeListener(consentMemory);
  }

  // Practice games need adverts: 'consent' until they are allowed, 'blocked' when their scripts cannot load.
  // An unfilled advert or a slow network is not the visitor's doing, so neither stops a game.
  function practiceState() {
    if (!window.Learn2SignAdConfig) return 'blocked';
    if (!adsterraReady()) return 'ready';
    if (consent() !== 'granted') return 'consent';
    var results = [zones.top, zones.inline].map(function (zone) {
      return zone.failure || (zone.state === 'ad' || zone.state === 'pending' ? 'open' : '');
    }).filter(Boolean);
    return results.length && results.every(function (result) { return result === 'blocked'; }) ? 'blocked' : 'ready';
  }

  // ---------- The ad areas ----------

  function element(zone) {
    return document.getElementById(zone.id);
  }

  function eachZone(callback) {
    Object.keys(zones).forEach(function (name) { callback(zones[name], name); });
  }

  function availableWidth(target) {
    var style = window.getComputedStyle(target);
    return target.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
  }

  // Skips a unit the other area is using, because reusing one code on a screen can conflict.
  function fittingBanner(zone, target, maxHeight) {
    var other = zone === zones.top ? zones.inline : zones.top;
    return pickBanner(bannerUnits().filter(function (unit) { return unit.key !== other.key; }), availableWidth(target), maxHeight);
  }

  function show(slot, refreshKey) {
    var key = String(refreshKey || '');
    if (!SLOTS[slot] || config.enabled !== true || !element(zones.top)) { hide(); return; }
    if (current && current.slot === slot) {
      // The practice view re-renders on every answer. Keep the same adverts instead of reloading them.
      if (current.key === key) return;
      if (zones.top.state === 'ad' && Date.now() - zones.top.loadedAt < minRefreshMs) { current.key = key; return; }
    }
    render(slot, key);
  }

  function clear(zone) {
    var target = element(zone);
    zone.run += 1;
    zone.state = '';
    zone.kind = '';
    zone.key = '';
    zone.width = 0;
    zone.loadedAt = 0;
    zone.failure = '';
    if (!target) return;
    delete target.dataset.adStatus;
    delete target.dataset.adSlot;
    target.hidden = true;
    target.innerHTML = '';
  }

  function hide() {
    current = null;
    eachZone(clear);
  }

  function render(slot, key) {
    eachZone(clear);
    if (config.provider === 'adsterra' && !adsterraReady()) { hide(); return; }
    current = { slot: slot, key: key };
    renderZone('top', slot);
    // Until adverts are allowed, only the top area asks.
    if (!providerIs('adsterra') || consent() === 'granted') renderZone('inline', slot);
  }

  function renderZone(name, slot) {
    var zone = zones[name];
    var target = element(zone);
    if (!target) return;
    var token = zone.run;
    target.dataset.adSlot = slot;
    target.hidden = false;
    zone.state = 'pending';
    if (providerIs('mock')) {
      target.innerHTML = houseAd(slot);
      zone.state = 'house';
      return;
    }
    if (providerIs('adsense')) {
      if (name === 'top') renderAdSense(zone, target, slot, token);
      else clear(zone);
      return;
    }
    if (!providerIs('adsterra')) { clear(zone); return; }
    var choice = consent();
    if (choice === 'unknown') {
      target.innerHTML = consentCard(slot);
      zone.state = 'consent';
      return;
    }
    if (choice === 'denied') {
      target.innerHTML = '<p class="l2s-ad-note">Adverts are off. ' + (slot === 'lookup' ? 'The dictionary works exactly the same.' : 'Practice games need them; the dictionary does not.') + ' <button class="l2s-link-btn" type="button" data-ad-consent="granted">Allow adverts</button></p>';
      zone.state = 'off';
      return;
    }
    var rules = SLOTS[slot][name];
    var attempts = [];
    rules.prefer.forEach(function (kind) {
      if (kind === 'native' && nativeUnit()) attempts.push({ kind: 'native', unit: nativeUnit() });
      if (kind === 'banner') {
        var unit = fittingBanner(zone, target, rules.maxBannerHeight);
        if (unit) attempts.push({ kind: 'banner', unit: unit });
      }
    });
    target.dataset.adStatus = attempts.length ? 'loading' : 'no-fitting-unit';
    tryNext(name, target, attempts, token);
  }

  function tryNext(name, target, attempts, token) {
    var zone = zones[name];
    if (token !== zone.run) return;
    var attempt = attempts.shift();
    if (!attempt) {
      // Blocked, failed or unfilled: say so quietly and never leave an empty box.
      zone.state = 'unavailable';
      zone.key = '';
      if (target.dataset.adStatus === 'script-blocked') zone.failure = 'blocked';
      else if (target.dataset.adStatus !== 'no-fitting-unit') zone.failure = 'unfilled';
      if (name === 'top') {
        target.innerHTML = '<p class="l2s-ad-note">Learn2Sign is free to use. Adverts help pay for it.</p>';
      } else {
        target.innerHTML = '';
        target.hidden = true;
      }
      if (practiceState() === 'blocked') changeListener('');
      return;
    }
    zone.key = attempt.unit.key;
    var load = attempt.kind === 'native' ? loadNative : loadBanner;
    load(zone, target, attempt.unit, token).then(function (filled) {
      if (token !== zone.run) return;
      if (!filled) { tryNext(name, target, attempts, token); return; }
      target.dataset.adStatus = 'frame-ready';
      zone.state = 'ad';
      zone.kind = attempt.kind;
      zone.width = attempt.unit.width;
      zone.loadedAt = Date.now();
    });
  }

  // A break screen is only worth showing when adverts are allowed and have not just failed to load.
  function breakReady() {
    if (providerIs('mock')) return true;
    return adsterraReady() && consent() === 'granted' && zones.top.state !== 'unavailable';
  }

  function adFrame(target, kind) {
    target.innerHTML = '<div class="l2s-ad-meta"><span class="l2s-ad-label">Advertisement</span><button class="l2s-link-btn" type="button" data-ad-consent="ask">Ad choices</button></div>';
    var holder = document.createElement('div');
    holder.className = 'l2s-ad-holder l2s-ad-holder--' + kind;
    target.appendChild(holder);
    return holder;
  }

  function loadBanner(zone, target, unit, token) {
    var holder = adFrame(target, 'banner');
    holder.style.width = unit.width + 'px';
    holder.style.height = unit.height + 'px';
    var options = { key: unit.key, format: 'iframe', height: unit.height, width: unit.width, params: {} };
    return loadSandboxed(zone, target, holder, token, {
      width: unit.width + 'px',
      height: unit.height + 'px',
      body: '<script>window.atOptions=' + JSON.stringify(options) + ';<\/script>',
      src: unit.src,
      filled: 'document.querySelector("iframe")'
    });
  }

  function loadNative(zone, target, unit, token) {
    var holder = adFrame(target, 'native');
    return loadSandboxed(zone, target, holder, token, {
      width: '100%',
      height: '0',
      body: '<div id="container-' + unit.key + '"></div>',
      async: true,
      src: unit.src,
      filled: 'document.getElementById("container-' + unit.key + '").childElementCount > 0'
    });
  }

  // Ad code never runs in the Learn2Sign page. Each unit gets its own sandboxed frame with no
  // allow-top-navigation, so an advert cannot redirect the page (even straight after a tap on "Allow adverts").
  // The frame is a data: document, which always has its own opaque origin, so it cannot reach the page or
  // its storage. allow-same-origin is safe on a data: frame and is needed: without it the sandbox gives
  // Adsterra's own inner frames an opaque origin too, and they render blank. Never use srcdoc or blob: here
  // with allow-same-origin, because those share the page's origin and could lift the sandbox.
  // A tap on the advert itself may open the advertiser in a new tab (allow-popups); untapped pop-ups are blocked.
  // Keys and addresses reaching this point have passed cleanUnit, so they are safe inside the markup.
  function loadSandboxed(zone, target, holder, token, unit) {
    var id = 'l2s-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    var frame = document.createElement('iframe');
    frame.className = 'l2s-ad-frame';
    frame.title = 'Advertisement';
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    frame.setAttribute('scrolling', 'no');
    frame.style.cssText = 'display:block;border:0;width:' + unit.width + ';height:' + unit.height + ';';
    frame.src = 'data:text/html;charset=utf-8,' + encodeURIComponent('<!doctype html><html><head><meta charset="utf-8"><base target="_blank">' +
      '<style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style></head><body>' +
      // A data: frame has no storage or cookies, and the Native Banner fails without them.
      // These stand-ins are memory-only and vanish with the frame.
      '<script>(function(){function mem(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},' +
      'setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},' +
      'key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}}' +
      '["localStorage","sessionStorage"].forEach(function(n){try{window[n].length}catch(e){Object.defineProperty(window,n,{value:mem(),configurable:true})}});' +
      'try{document.cookie}catch(e){var c="";Object.defineProperty(document,"cookie",{get:function(){return c},' +
      'set:function(v){var p=String(v).split(";")[0];c=c?c+"; "+p:p},configurable:true})}})();<\/script>' +
      unit.body +
      '<script>(function(){var id=' + JSON.stringify(id) + ',done=false,start=Date.now();' +
      'function tell(status){parent.postMessage({l2sAd:id,status:status,height:document.documentElement.scrollHeight},"*");}' +
      'function filled(){try{return ' + unit.filled + ';}catch(e){return false;}}' +
      'window.l2sLoaded=function(){tell("loaded");(function poll(){if(filled()){done=true;tell("filled");return;}' +
      'if(Date.now()-start<' + (SCRIPT_TIMEOUT_MS + FILL_TIMEOUT_MS) + ')setTimeout(poll,250);})();};' +
      'window.l2sFailed=function(){tell("script-blocked");};' +
      'if(window.ResizeObserver)new ResizeObserver(function(){if(done)tell("resize");}).observe(document.body);' +
      '})();<\/script>' +
      '<script' + (unit.async ? ' async' : '') + ' data-cfasync="false" src="' + unit.src + '" onload="l2sLoaded()" onerror="l2sFailed()"><\/script>' +
      '</body></html>');

    return new Promise(function (resolve) {
      var scriptLoaded = false;
      var settled = false;
      var timer = window.setTimeout(function () { finish(scriptLoaded ? 'fill-timeout' : 'script-timed-out'); }, SCRIPT_TIMEOUT_MS);
      function finish(failure) {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (failure) {
          window.removeEventListener('message', onMessage);
          if (holder.isConnected) target.dataset.adStatus = failure;
        }
        resolve(!failure && token === zone.run);
      }
      function onMessage(event) {
        if (event.source !== frame.contentWindow || !event.data || event.data.l2sAd !== id) return;
        if (!holder.isConnected || token !== zone.run) { window.removeEventListener('message', onMessage); finish('replaced'); return; }
        var status = event.data.status;
        if (unit.height === '0' && (status === 'filled' || status === 'resize')) {
          var height = Math.min(NATIVE_MAX_HEIGHT, Math.max(0, Number(event.data.height) || 0));
          frame.style.height = height + 'px';
        }
        if (status === 'loaded') {
          scriptLoaded = true;
          window.clearTimeout(timer);
          timer = window.setTimeout(function () { finish('fill-timeout'); }, FILL_TIMEOUT_MS);
        } else if (status === 'filled') finish('');
        else if (status === 'script-blocked') finish('script-blocked');
      }
      window.addEventListener('message', onMessage);
      holder.appendChild(frame);
    });
  }

  function noop() {}

  function consentCard(slot) {
    return '<div class="l2s-ad-consent"><p><strong>' + (slot === 'lookup' ? 'Adverts keep Learn2Sign free.' : 'Practice games need adverts.') + '</strong> Allow adverts from our ad partner, Adsterra, in the dictionary and in practice, with ad breaks between some questions? Adsterra may use cookies or similar technology to show, limit and measure ads. Allowing also lets this browser remember your choices for up to 180 days. Every sign stays free to watch either way.</p>' +
      '<div class="l2s-ad-consent-actions"><button class="l2s-btn l2s-btn--lime" type="button" data-ad-consent="granted">Allow adverts</button><button class="l2s-btn l2s-btn--ghost" type="button" data-ad-consent="denied">No thanks</button><a href="../../privacy.html#learn2sign-adverts">How adverts use data</a></div></div>';
  }

  function onResize() {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      eachZone(function (zone, name) {
        var target = element(zone);
        if (!current || !target || target.hidden) return;
        var newlyFits = target.dataset.adStatus === 'no-fitting-unit' &&
          fittingBanner(zone, target, SLOTS[current.slot][name].maxBannerHeight);
        if (newlyFits || (zone.kind === 'banner' && zone.width > availableWidth(target))) {
          clear(zone);
          renderZone(name, current.slot);
        }
      });
    }, 300);
  }

  // ---------- Mock preview and AdSense ----------

  function houseAd(slot) {
    var copy = slot === 'practiceBreak'
      ? '<strong>Ad-break preview.</strong><span>A full ad break appears here between practice questions.</span>'
      : '<strong>Advertising preview enabled.</strong><span>No ad network or tracker is loaded.</span>';
    return '<div class="l2s-house-ad"><span class="l2s-ad-label">Demo ad area</span>' + copy + '</div>';
  }

  function validAdSense(slot) {
    return /^ca-pub-\d+$/.test(config.client || '') && /^\d+$/.test((config.slots || {})[slot] || '');
  }

  function loadAdSense() {
    if (adsenseScript) return adsenseScript;
    adsenseScript = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(config.client);
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
    return adsenseScript;
  }

  function renderAdSense(zone, target, slot, token) {
    var adSlot = slot === 'learningPlan' ? 'learningPlan' : 'practice';
    if (!validAdSense(adSlot)) {
      target.innerHTML = houseAd(slot);
      zone.state = 'house';
      return;
    }
    target.innerHTML = '<span class="l2s-ad-label">Advertisement</span><ins class="adsbygoogle" style="display:block;width:100%" data-ad-client="' +
      config.client + '" data-ad-slot="' + config.slots[adSlot] + '" data-ad-format="auto" data-full-width-responsive="true"></ins>';
    loadAdSense().then(function () {
      if (token === zone.run) (window.adsbygoogle = window.adsbygoogle || []).push({});
    }).catch(function () {
      if (token === zone.run) target.innerHTML = houseAd(slot);
    });
  }

  // ---------- Practice breaks ----------

  function createBreakCounter(cadence) {
    var settings = cadence || config.cadence || {};
    var correctLimit = Math.max(1, Number(settings.correctAnswersBeforeAd) || 6);
    var incorrectLimit = Math.max(1, Number(settings.incorrectAnswersBeforeAd) || 3);
    var correct = 0;
    var incorrect = 0;
    return {
      record: function (wasCorrect) {
        if (wasCorrect) correct += 1;
        else incorrect += 1;
        var reason = incorrect >= incorrectLimit ? 'incorrectAnswers'
          : correct >= correctLimit ? 'correctAnswers' : '';
        if (reason) correct = incorrect = 0;
        return reason;
      }
    };
  }

  function ensureDialog() {
    var existing = document.getElementById('l2s-ad-dialog');
    if (existing) return existing;
    var dialog = document.createElement('dialog');
    dialog.id = 'l2s-ad-dialog';
    dialog.className = 'l2s-ad-dialog';
    dialog.setAttribute('aria-labelledby', 'l2s-ad-headline');
    dialog.innerHTML =
      '<div class="l2s-ad-dialog-card">' +
        '<span class="l2s-ad-demo-label">Demo advertisement · no tracking</span>' +
        '<span class="l2s-ad-brand" data-ad-brand></span>' +
        '<h2 id="l2s-ad-headline" data-ad-headline></h2>' +
        '<p data-ad-body></p>' +
        '<p class="l2s-ad-context" data-ad-context></p>' +
        '<button class="l2s-btn" type="button" data-ad-skip disabled></button>' +
        '<p class="l2s-ad-timer" aria-live="polite"><span data-ad-skip-status></span> <span data-ad-remaining></span></p>' +
      '</div>';
    document.body.appendChild(dialog);
    return dialog;
  }

  function showMockInterstitial(options) {
    var timing = config.mock || {};
    var skipAfter = Math.max(0, Number(timing.skipAfterSeconds) || 5);
    var autoCloseAfter = Math.max(skipAfter, Number(timing.autoCloseAfterSeconds) || 30);
    var creative = mockCopy[mockIndex++ % mockCopy.length];
    var dialog = ensureDialog();
    var skip = dialog.querySelector('[data-ad-skip]');
    var skipStatus = dialog.querySelector('[data-ad-skip-status]');
    var remaining = dialog.querySelector('[data-ad-remaining]');
    dialog.querySelector('[data-ad-brand]').textContent = creative.name;
    dialog.querySelector('[data-ad-headline]').textContent = creative.headline;
    dialog.querySelector('[data-ad-body]').textContent = creative.body;
    dialog.querySelector('[data-ad-context]').textContent = 'Practice starting' + (options.context ? ' · ' + options.context : '');

    return new Promise(function (resolve) {
      var started = Date.now();
      var finished = false;
      var timer;
      function finish() {
        if (finished) return;
        finished = true;
        window.clearInterval(timer);
        dialog.removeEventListener('cancel', cancel);
        skip.removeEventListener('click', finish);
        if (dialog.open) dialog.close();
        resolve();
      }
      function cancel(event) {
        event.preventDefault();
        if (!skip.disabled) finish();
      }
      function update() {
        var elapsed = (Date.now() - started) / 1000;
        var skipIn = Math.max(0, Math.ceil(skipAfter - elapsed));
        var closesIn = Math.max(0, Math.ceil(autoCloseAfter - elapsed));
        skip.disabled = elapsed < skipAfter;
        skip.textContent = skip.disabled ? 'Skip in ' + skipIn : 'Skip advertisement';
        skipStatus.textContent = skip.disabled ? 'Skip available in ' + skipIn + 's.' : 'You can skip now.';
        remaining.textContent = 'Closes automatically in ' + closesIn + 's.';
        if (elapsed >= autoCloseAfter) finish();
      }
      dialog.addEventListener('cancel', cancel);
      skip.addEventListener('click', finish);
      update();
      timer = window.setInterval(update, 200);
      dialog.showModal();
    });
  }

  function runInterstitial(options) {
    options = options || {};
    if (config.enabled !== true) return Promise.resolve();
    if (config.provider === 'mock') return showMockInterstitial(options);
    // Adsterra practice starts are never delayed. Its breaks are ordinary screens (the practiceBreak slot).
    if (config.provider === 'adsterra') return Promise.resolve();
    if (typeof interstitialProvider === 'function') {
      return Promise.resolve(interstitialProvider(options)).catch(function () {});
    }
    return Promise.resolve();
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (event) {
      var button = event.target.closest && event.target.closest('[data-ad-consent]');
      if (!button || !button.closest('.l2s-ad-rail, .l2s-ad-gate')) return;
      setConsent(button.dataset.adConsent);
      // The game takes focus when its own "Allow adverts" screen starts it.
      if (button.closest('.l2s-ad-gate') && consent() === 'granted') return;
      var top = element(zones.top);
      var focusTarget = top && top.querySelector('button, a');
      if (focusTarget) focusTarget.focus();
    });
    window.addEventListener('resize', onResize);
  }

  window.Learn2SignAds = {
    show: show,
    hide: hide,
    breakReady: breakReady,
    practiceState: practiceState,
    onChange: function (listener) { changeListener = listener; },
    createBreakCounter: createBreakCounter,
    registerInterstitialProvider: function (provider) { interstitialProvider = provider; },
    showInterstitial: function (options) {
      interstitialQueue = interstitialQueue.catch(function () {}).then(function () { return runInterstitial(options); });
      return interstitialQueue;
    },
    adsterra: { cleanUnit: cleanUnit, pickBanner: pickBanner, isReady: adsterraReady }
  };
})();
