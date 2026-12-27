// Runs before anything is drawn, so the app never flashes in the wrong colours or at the wrong size.
// Plain, older JavaScript on purpose: on a browser too old for the app, this file still has to explain that.
(function () {
  var root = document.documentElement;
  var read = function (k) { try { return localStorage.getItem('kharchly-' + k); } catch (e) { return null; } }; // storage may be off
  var supports = function (rule) { return !!(window.CSS && CSS.supports && CSS.supports(rule)); };
  var system = matchMedia('(prefers-color-scheme: dark)'), clear = matchMedia('(prefers-reduced-transparency: reduce)');
  root.dataset.os = /Android/.test(navigator.userAgent) ? 'android' : 'other';

  // Both ways of asking, so a browser that knows only one of them is never turned away by mistake.
  var knows = function (name, value) { return supports('(' + name + ': ' + value + ')') || !!(window.CSS && CSS.supports && CSS.supports(name, value)); };
  if (!knows('color', 'color-mix(in srgb, red, blue)') || !knows('height', '100dvh') || !window.HTMLDialogElement) {
    window.kharchlyOld = true;
    addEventListener('DOMContentLoaded', function () {
      var p = document.createElement('p');
      p.textContent = /Android/.test(navigator.userAgent)
        ? 'This browser is too old for Kharchly. Update Chrome in the Play Store, then open Kharchly again. Nothing you saved is lost.'
        : 'This browser is too old for Kharchly. Update your browser or your phone, then open Kharchly again. Nothing you saved is lost.';
      p.style.cssText = 'margin:20vh auto 0;max-width:340px;padding:0 24px;font:18px/1.5 sans-serif;text-align:center';
      document.body.appendChild(p);
    });
  }

  // A phone with little memory starts with light effects. Any other phone starts with all of them, and the app
  // turns them down by itself if it sees that phone struggle (src/ui/effects.ts).
  var weak = function () {
    var memory = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
    return clear.matches || memory <= 2 || (memory <= 4 && cores <= 4) || read('slow') !== null;
  };
  var SCALE = { small: 0.9, large: 1.15, larger: 1.3 };
  var apply = function () {
    var theme = read('theme'), effects = read('effects'), text = SCALE[read('text')] || 1;
    var dark = theme === 'dark' || (theme !== 'light' && system.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.accent = read('accent') || 'indigo';
    root.dataset.effects = effects === 'full' || effects === 'light' ? effects : weak() ? 'light' : 'full';
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].content = dark ? '#0b0d11' : '#f8f9fa';
    // On an iPhone the size chosen here multiplies the phone's own Text Size, which has to be measured first.
    root.style.fontSize = '';
    root.style.setProperty('--text-scale', String(text));
    if (text !== 1 && supports('(-webkit-touch-callout: none) and (font: -apple-system-body)')) {
      root.style.font = '-apple-system-body';
      var size = parseFloat(getComputedStyle(root).fontSize);
      root.style.font = '';
      root.style.fontSize = Math.min(size * text, Math.max(size, 30)) + 'px';
    }
  };
  apply();
  var follow = function (m) { if (m.addEventListener) m.addEventListener('change', apply); };
  follow(system); follow(clear);
  addEventListener('kharchly-look', apply);

  // The data is asked for now, while the app itself is still being read, so neither waits for the other. src/lib/db.ts picks it up.
  if (window.Promise && window.indexedDB && window.self === window.top) try {
    window.kharchlyMark = read('mark');
    window.kharchlyEarly = new Promise(function (done) {
      var r = indexedDB.open('kharchly', 4);
      r.onupgradeneeded = function () { r.transaction.abort(); }; // a new phone, or an older version's data: the app sees to it
      r.onblocked = function () { done(null); };
      r.onerror = function (e) { e.preventDefault(); done(null); };
      r.onsuccess = function () {
        var db = r.result, rows = [], pack, names = ['settings', 'categories', 'accounts', 'entries', 'recurring', 'goals', 'flows', 'people']; // in the order of STORES
        try {
          var tx = db.transaction(names.concat('pack'), 'readonly');
          var all = function (name, i) { tx.objectStore(name).getAll().onsuccess = function (e) { rows[i] = e.target.result; }; };
          tx.oncomplete = function () { done({ db: db, rows: rows, pack: pack }); };
          tx.onabort = function () { done({ db: db }); };
          tx.objectStore('pack').getAll().onsuccess = function (e) { pack = e.target.result; if (!pack.some(function (n) { return n.key === 'entries'; })) all('entries', 3); };
          names.forEach(function (name, i) { if (i !== 3) all(name, i); });
        } catch (e) { done({ db: db }); }
      };
    });
  } catch (e) { /* storage is off: the app says so itself */ }

  // Chrome and its relatives offer a real Install button. The offer can come before the app has loaded, so keep it.
  addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); window.kharchlyInstall = e; dispatchEvent(new Event('kharchly-install')); });
  addEventListener('appinstalled', function () { window.kharchlyInstall = null; dispatchEvent(new Event('kharchly-install')); });
})();
