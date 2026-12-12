'use strict';
/* Boot and hash router.
   Customer app: #welcome, #table-N (a table's QR code), #order (online ordering: takeaway or delivery), #home, #search, #menu, #cart, #orders, #account, #saved.
   A branch other than the main one adds its id: #table-N@branch and #order@branch.
   Billing software: #staff (online and QR orders), #staff-pos (counter billing), #staff-bills, #staff-menu, #staff-stock, #staff-customers,
   #staff-reports, #staff-tables, #staff-setup, #staff-today. */
(() => {
  const { $, esc, icon, toast } = UI;
  const CUST = ['home', 'menu', 'cart', 'orders', 'account', 'saved', 'search'];
  let app = null, current = '';

  function welcome() {
    document.body.classList.remove('c-mode', 's-mode');
    const s = Data.state.settings, m = Data.state.mode;
    const note = m === 'cloud' ? 'Orders sync live between every device signed in to Claude. Open the customer app on your phone and the billing software on a laptop, then place an order.'
      : m === 'connecting' ? 'Connecting to the shared café database…'
        : m === 'local-preview' ? 'Sign in to Claude to sync orders between devices. Until then, everything is saved in this browser.'
          : 'Running in this browser. Orders sync between tabs on this device. Connect a shared database to sync phones and the counter.';
    app.onclick = null; app.oninput = null; app.onchange = null; app.onkeydown = null; app.onsubmit = null;
    app.innerHTML = `<div class="welcome"><div class="w-in">
      <div class="w-brand"><span class="mark">${icon('cup')}</span><b class="wm"><span>${esc(s.name)}</span>${s.tagline ? ` <em>${esc(s.tagline)}</em>` : ''}</b></div>
      <h1>Order at the table, ahead for <em>takeaway</em> or delivery, and bill at the counter</h1>
      <p class="lead">One link for the whole café. Guests scan the QR code on their table or open the online app, look at every dish in 3D and VR, order, follow their token live and get the bill on their phone. Staff run the order queue, counter billing, stock and GST reports.</p>
      <div class="doors">
        <a class="door" href="#table-3"><span class="door-ic">${icon('qr', 'lg')}</span><h2>Table QR menu</h2><p>What guests see after scanning the QR code on Table 3. Orders reach the counter with a token and a live timer.</p><span class="go">Open as Table 3 ${icon('arrowR', 'sm')}</span></a>
        <a class="door" href="#order"><span class="door-ic">${icon('takeaway', 'lg')}</span><h2>Online ordering app</h2><p>Takeaway or delivery to the door, with the address found from the phone’s location, plus links to the café on Zomato and Swiggy. Guests sign in once with their phone number and a 4-digit PIN, earn points and can install the app.</p><span class="go">Open the app ${icon('arrowR', 'sm')}</span></a>
        <a class="door s" href="#staff"><span class="door-ic">${icon('register', 'lg')}</span><h2>Billing software</h2><p>Online and QR orders with live timers, counter billing, bills, stock switches, the menu, reports and table QR codes.</p><span class="go">Open billing ${icon('arrowR', 'sm')}</span></a>
      </div>
      <div class="w-tables">Jump to a table ${Array.from({ length: Math.min(8, s.tables || 12) }, (_, i) => `<a href="#table-${i + 1}">${i + 1}</a>`).join('')}</div>
      <div class="w-note">${icon('info', 'sm')}<span>${esc(note)}</span></div></div></div>`;
  }

  function go(where) { if (where !== 'cust') Cust.leave(); if (where !== 'staff') Staff.leave(); current = where; }
  const KEEP = {}; // route(KEEP) redraws the page without closing an open sheet (used once the data has loaded)
  function route(how) {
    const h = decodeURIComponent((location.hash || '').slice(1));
    if (how !== KEEP) UI.closeAll();
    let m;
    if ((m = /^table-(\d{1,3})(?:@([\w-]{1,40}))?$/.exec(h))) { go('cust'); Cust.show('home', { table: +m[1], branch: m[2] || Data.MAIN }); return; }
    if ((m = /^order(?:@([\w-]{1,40}))?$/.exec(h))) { go('cust'); Cust.show('home', { online: true, branch: m[1] || '' }); return; }
    if (CUST.includes(h) || ['bills', 'ar', 'vr'].includes(h)) { go('cust'); Cust.show(h === 'bills' ? 'orders' : CUST.includes(h) ? h : 'home'); return; }
    if (h === 'staff' || h.startsWith('staff-')) { go('staff'); Staff.show(h === 'staff' ? 'orders' : h.slice(6)); return; }
    go('welcome'); welcome();
  }

  let pending = false;
  function onData() {
    if (pending) return; pending = true;
    requestAnimationFrame(() => {
      pending = false;
      Staff.watch();
      if (current === 'staff') Staff.onData(); else if (current === 'welcome') welcome();
      Cust.onData(); // follows this guest's orders on every screen (ready and paid alerts)
      Data.upgrade(); // once: a menu saved by an older version gets the new dishes and photos
    });
  }
  Data.onWriteError((e) => {
    const c = e && e.code;
    const msg = c === 'invalid_argument' ? 'You can view this café but not change it. Ask the owner for edit access.'
      : c === 'quota_exceeded' ? 'The café database is full. Export your data and remove old sample sales.'
        : c === 'resource_exhausted' ? 'Too many changes at once. Wait a moment and try again.'
          : 'Could not save. Check your connection and try again.';
    toast(msg, 'bad', 4500);
  });
  async function waitForRuntime(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (UI.inClaude()) return true; await new Promise((r) => setTimeout(r, 60)); }
    return false;
  }
  // installable app: a service worker (not inside the Claude preview) and the browser's install prompt
  function pwa() {
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); Cust.setInstall(e); });
    window.addEventListener('appinstalled', () => { Cust.setInstall(null); toast('App installed. Open it from your home screen.'); });
    if (!('serviceWorker' in navigator) || UI.inClaude() || !/^https?:$/.test(location.protocol)) return;
    navigator.serviceWorker.register('sw.js').catch(() => { /* hosting without sw.js: the app still works */ });
  }
  async function boot() {
    app = $('#app');
    Cust.mount(app); Staff.mount(app);
    Data.on(onData);
    window.addEventListener('hashchange', route);
    pwa();
    route();
    await waitForRuntime(900);
    await Data.init();
    Cust.ready();
    if (Viewer.ok()) for (const [k] of Dishes.LIST) Viewer.requestThumb(k);
    route(KEEP); // a guest may already have opened sign-in or a dish while the data loaded
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
