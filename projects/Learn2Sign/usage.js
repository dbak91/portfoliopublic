/*
 * Anonymous Learn2Sign usage counts. See README.md ("Usage counts").
 * Sends an event name only, stores nothing in the browser, and runs only on the live site.
 */
(function () {
  'use strict';

  var ENDPOINT = 'https://dbak91-ai-playground.azurewebsites.net/api/learn2sign/usage';
  var live = /^(www\.)?dbak91\.co\.uk$/.test(window.location.hostname);
  var source = trafficSource();
  var sent = Object.create(null);

  function trafficSource() {
    var tag = /[?&]from=(reddit|facebook)(?:&|$)/.exec(window.location.search);
    if (tag) return tag[1];
    var host = (/^https:\/\/([^/]+)/.exec(document.referrer) || [])[1] || '';
    var match = /(?:^|\.)(reddit|facebook)\.com$/.exec(host);
    return match ? match[1] : '';
  }

  function objects() {
    return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  }

  function count(event) {
    if (!live || objects() || typeof window.fetch !== 'function') return;
    try {
      window.fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(source ? { event: event, source: source } : { event: event }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        keepalive: true
      }).catch(function () {});
    } catch (error) {}
  }

  function countOnce(event) {
    if (sent[event]) return;
    sent[event] = true;
    count(event);
  }

  function plural(value, word) {
    var number = Math.floor(Number(value)) || 0;
    return number > 0 ? number.toLocaleString('en-GB') + ' ' + word + (number === 1 ? '' : 's') : '';
  }

  // Resolves to text such as "120 visits · 45 practice sessions", or '' when there is nothing to show.
  function totals() {
    if (!live || typeof window.fetch !== 'function') return Promise.resolve('');
    return window.fetch(ENDPOINT, { credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (response) {
      return response.ok ? response.json() : {};
    }).then(function (data) {
      return [plural(data.visits, 'visit'), plural(data.sessions, 'practice session')].filter(Boolean).join(' · ');
    }).catch(function () { return ''; });
  }

  window.Learn2SignUsage = { count: count, countOnce: countOnce, totals: totals };
})();
