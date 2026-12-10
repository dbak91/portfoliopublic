(function () {
  'use strict';
  var choiceKey = 'dbak91-storage-choice';
  var lifetime = 180 * 24 * 60 * 60 * 1000;
  var keys = ['theme', 'homepageView', 'servicesView', 'githubDownloadCounts', 'dbak91-myspace-theme', 'dbak91-myspace-comments', 'cart', 'systemDeskCompare', 'learn2signProgress', 'learn2signAdChoice'];
  var memory = Object.create(null);
  var choice = null;
  var scriptUrl = document.currentScript.src;
  var policyUrl = new URL('../cookies.html#settings', scriptUrl).href;

  function clearSaved() {
    keys.forEach(function (key) {
      try { localStorage.removeItem(key); } catch (error) {}
    });
    memory = Object.create(null);
  }
  try {
    choice = JSON.parse(localStorage.getItem(choiceKey));
    if (!choice || typeof choice.allowed !== 'boolean' || !Number.isFinite(choice.expires) || choice.expires <= Date.now()) {
      choice = null;
      localStorage.removeItem(choiceKey);
    }
  } catch (error) { choice = null; }
  // Remove legacy preferences/comments when no current permission exists.
  if (!choice || !choice.allowed) clearSaved();

  function update() {
    var banner = document.getElementById('storage-notice');
    if (banner) banner.hidden = Boolean(choice);
    document.querySelectorAll('[data-storage-status]').forEach(function (status) {
      status.textContent = choice && choice.allowed ? 'Remembering is on for up to 180 days.' : 'Remembering is off. Display choices are carried in site links; demo activity stays on this page only.';
    });
  }
  function choose(allowed) {
    choice = { allowed: allowed, expires: Date.now() + lifetime };
    if (!allowed) clearSaved();
    try { localStorage.setItem(choiceKey, JSON.stringify(choice)); } catch (error) {}
    update();
  }
  window.DbakPrivacy = {
    isRememberingAllowed: function () {
      return Boolean(choice && choice.allowed);
    },
    // Opting in somewhere else, such as Learn2Sign's "Allow adverts", also turns remembering on.
    allowRemembering: function () {
      if (!(choice && choice.allowed)) choose(true);
    },
    getItem: function (key) {
      if (keys.indexOf(key) < 0) return null;
      if (choice && choice.allowed) {
        try { return localStorage.getItem(key); } catch (error) {}
      }
      return memory[key] || null;
    },
    setItem: function (key, value) {
      if (keys.indexOf(key) < 0) return;
      memory[key] = String(value);
      if (choice && choice.allowed) {
        try { localStorage.setItem(key, String(value)); } catch (error) {}
      }
    }
  };
  // Apply remembered appearance before paint, including on the new information pages.
  var requestedTheme = window.location ? new URL(window.location.href).searchParams.get('theme') : null;
  var savedTheme = window.DbakPrivacy.getItem('theme');
  var theme = requestedTheme === 'dark' || requestedTheme === 'light' ? requestedTheme : savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : 'dark';
  if (document.documentElement) document.documentElement.dataset.theme = theme;
  window.addEventListener('storage', function (event) {
    if (event.key !== choiceKey && event.key !== null) return;
    try { choice = JSON.parse(localStorage.getItem(choiceKey)); } catch (error) { choice = null; }
    if (!choice || typeof choice.allowed !== 'boolean' || !Number.isFinite(choice.expires) || choice.expires <= Date.now()) choice = null;
    if (!choice || !choice.allowed) clearSaved();
    update();
  });
  document.addEventListener('DOMContentLoaded', function () {
    var banner = document.createElement('aside');
    banner.id = 'storage-notice';
    banner.className = 'storage-notice';
    banner.setAttribute('aria-label', 'Optional browser storage');
    banner.innerHTML = '<div><strong>Remember your choices?</strong><p>With your permission, this site remembers display settings and demo activity in this browser for up to 180 days. This choice does not turn on analytics or advertising. Without permission, display choices are carried in site links while demo activity stays on the current page.</p></div><div class="storage-actions"><button type="button" data-storage-action="allow">Allow remembering</button><button type="button" data-storage-action="reject">Continue without remembering</button><a href="' + policyUrl + '">Storage details &amp; settings</a></div>';
    document.body.appendChild(banner);
    document.addEventListener('click', function (event) {
      var button = event.target.closest('[data-storage-action]');
      if (!button) return;
      var action = button.dataset.storageAction;
      if (action === 'allow' || action === 'reject') choose(action === 'allow');
      if (action === 'clear') {
        clearSaved();
        choose(false);
        var result = document.getElementById('storage-result');
        if (result) result.textContent = 'Saved display settings and demo data have been removed. Remembering is off. Reload other open site tabs to clear their displayed demo data.';
      }
    });
    update();
  });
})();
