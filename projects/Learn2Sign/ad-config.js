/*
 * Learn2Sign advertising settings. Read README.md ("Advertising") before changing this file.
 *
 * provider: 'adsterra' loads real Adsterra units, but only after the visitor allows adverts, and only
 *           in the ad areas above and below the dictionary and practice screens. With no valid units below,
 *           the rail stays hidden and nothing is loaded.
 *           'mock' shows local text-only demo ads (no network requests) for previews.
 *           'adsense' is the earlier Google adapter; it needs client and slots.
 *
 * Units come from the Adsterra dashboard (Websites -> dbak91.co.uk, site 6208351 -> Get code).
 * key: the 'key' in atOptions, or the part after "container-" for the Native Banner.
 * src: the script address exactly as shown. A unit whose src does not end in its own key
 *      (optionally followed by /invoke.js) is ignored.
 */
window.Learn2SignAdConfig = Object.freeze({
  enabled: true,
  provider: 'adsterra',
  cadence: Object.freeze({
    correctAnswersBeforeAd: 6,
    incorrectAnswersBeforeAd: 3
  }),
  mock: Object.freeze({
    skipAfterSeconds: 5,
    autoCloseAfterSeconds: 30
  }),
  adsterra: Object.freeze({
    // An ad already on screen is kept, not reloaded, if the same kind of screen asks again within this time.
    minSecondsBetweenRefreshes: 30,
    // The end-of-session screen (NativeBanner_1, unit 32334561).
    nativeBanner: Object.freeze({ key: 'b4c4a2769eda3920f92cf05e7b33158c', src: 'https://bauval.org/21/b4c4a2769eda3920f92cf05e7b33158c' }),
    // Practice screens use the largest strip that fits (90px tall at most). 300x250 is only a
    // fallback on the end-of-session screen when the Native Banner does not fill.
    banners: Object.freeze([
      Object.freeze({ width: 728, height: 90, key: '8275cf9b5f4134cdeb2edf4b4c79cc64', src: 'https://bauval.org/22/8275cf9b5f4134cdeb2edf4b4c79cc64' }),
      Object.freeze({ width: 468, height: 60, key: 'b9a379acf342a02a6a804aba43806ef5', src: 'https://bauval.org/22/b9a379acf342a02a6a804aba43806ef5' }),
      Object.freeze({ width: 320, height: 50, key: 'f2044a0d27135c4b17f2b4d5cef0863d', src: 'https://bauval.org/22/f2044a0d27135c4b17f2b4d5cef0863d' }),
      Object.freeze({ width: 300, height: 250, key: 'fd335c5635c42d85bd5efd4fdc27966d', src: 'https://bauval.org/22/fd335c5635c42d85bd5efd4fdc27966d' })
    ])
  }),
  client: '',
  slots: Object.freeze({
    learningPlan: '',
    practice: ''
  })
});
