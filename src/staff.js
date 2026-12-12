'use strict';
/* Billing software for the counter: online and QR orders with tokens and live timers, counter billing (POS), bills,
   today's dashboard, the day close (cash count, expenses, day-end report), menu with stock in/out switches, recipe-based stock
   with supplier orders, customers and points, reports, table QR codes, setup. */
const Staff = (() => {
  const { $, $$, esc, icon, vmark, toast, modal, confirmBox } = UI;
  const D = Data;
  // the pages show one branch at a time (curBranch); G() is everything, for guests' cards and the overview
  const S = () => D.view(curBranch), X = () => D.derived(curBranch), set = () => D.eff(curBranch), G = () => D.state;
  const C = { upi: '#1570EF', card: '#0B0B0C', cash: '#22884F', bar: '#1C1C1E', barSoft: '#D9D9DC', grid: '#EFEFF1', axis: '#A1A1A6', base: '#E3E3E6' };
  const PAY = { cash: 'Cash', upi: 'UPI', card: 'Card', counter: 'At the counter' };
  const PAGES = [
    ['overview', 'grid', 'All branches'], ['orders', 'bell', 'Orders'], ['kitchen', 'chef', 'Kitchen'], ['waiter', 'service', 'Waiter'], ['live', 'timer', 'Live orders'], ['pos', 'register', 'Billing'], ['bills', 'receipt', 'Bills'], ['today', 'home', 'Today'], ['close', 'wallet', 'Day close'],
    ['menu', 'utensils', 'Menu'], ['stock', 'box', 'Stock'], ['buy', 'truck', 'Purchasing'], ['customers', 'users', 'Customers'], ['reports', 'chart', 'Reports'],
    ['tables', 'qr', 'Tables & QR'], ['team', 'badge', 'Team'], ['branches', 'store', 'Branches'], ['activity', 'list', 'Activity'], ['setup', 'sliders', 'Setup'],
  ];
  // the pages each role opens. Menu is the stock in/out switches for everyone but the owner, who also edits dishes and prices.
  const ACCESS = {
    owner: PAGES.map((p) => p[0]),
    region: ['overview', 'orders', 'kitchen', 'waiter', 'live', 'pos', 'bills', 'today', 'close', 'menu', 'stock', 'buy', 'customers', 'reports', 'tables', 'team', 'activity', 'setup'],
    manager: ['orders', 'kitchen', 'waiter', 'live', 'pos', 'bills', 'today', 'close', 'menu', 'stock', 'buy', 'customers', 'reports', 'tables', 'team', 'activity', 'setup'],
    cashier: ['orders', 'kitchen', 'waiter', 'live', 'pos', 'bills', 'close', 'menu'],
    kitchen: ['kitchen', 'live', 'menu'],
    waiter: ['waiter', 'live'],
    purchase: ['buy', 'stock'],
  };
  const ALIAS = { billing: 'pos', expenses: 'close', dayclose: 'close', purchasing: 'buy', kds: 'kitchen', staff: 'team', serve: 'waiter', waiters: 'waiter', captain: 'waiter', flow: 'live', board: 'live' };
  const href = (p) => '#staff' + (p === 'orders' ? '' : '-' + p);
  let root = null, page = 'orders', unlocked = false, navOpen = false, ticker = 0, pinBuf = '', audioOk = false;
  let custUnwatch = null, custAdapter = null, drawer = null, cdlg = null, soundOn = true, primed = false, lastPage = '', jumpIO = null;
  const seen = new Set(), payWas = new Map(), seenCalls = new Set(), stWas = new Map(), runWas = new Map();
  // the order flow on this device: when it last rang for orders waiting to be accepted, orders it accepted by itself,
  // ready orders it has reminded waiters about, the screen kept on for a waiter
  let lastRing = 0, wakeLock = null;
  const autoTried = new Set(), passNag = new Map();
  const pos = { lines: [], type: 'dine-in', table: '', disc: '', discMode: 'pct', cat: 'All', q: '', phone: '', name: '', addr: '', usePts: false, useRew: false };
  const qf = { src: 'all' }, bf = { range: 'today', status: 'all', src: 'all', q: '' }, mf = { q: '', cat: 'All' }, sf = { tab: 'items', q: '' }, rf = { range: '7d' }, cf = { q: '', seg: 'all', sort: 'last' };
  // the person signed in on this device ({ id, name, role, branch, region }) and the branch the pages show
  let me = null, curBranch = D.MAIN, clockMode = false, teamUnwatch = null, teamAdapter = null, posDiscBy = null;
  try { const raw = sessionStorage.getItem('km.staff'); me = raw === '1' ? { id: 'owner', name: 'Owner', role: 'owner' } : raw ? JSON.parse(raw) : null; } catch (e) { me = null; }
  try { curBranch = localStorage.getItem('km.branch') || D.MAIN; } catch (e) { curBranch = D.MAIN; }
  let wantBranch = curBranch; // the branch this device last chose: it comes back once the branches have loaded
  unlocked = !!(me && me.role);
  try { soundOn = localStorage.getItem('km.staff.sound') !== '0'; } catch (e) { soundOn = true; }
  try { const p0 = JSON.parse(sessionStorage.getItem('km.pos') || 'null'); if (p0 && Array.isArray(p0.lines)) Object.assign(pos, p0, { q: '' }); } catch (e) { /* ignore */ }
  const savePos = () => { try { sessionStorage.setItem('km.pos', JSON.stringify(pos)); } catch (e) { /* ignore */ } };
  // a fresh bill (the order type stays); the checkout in the bill panel, the bill just finished, and the tile picked with the arrow keys
  const BLANK = () => ({ lines: [], disc: '', table: '', phone: '', name: '', addr: '', usePts: false, useRew: false });
  let posPay = null, posDone = null, posHiId = '';
  // bills put on hold at this counter, kept on this device for 12 hours
  const HELD = 'km.pos.held';
  function heldBills() {
    try { const a = JSON.parse(localStorage.getItem(HELD) || '[]'); return Array.isArray(a) ? a.filter((h) => h && h.id && Array.isArray(h.lines) && h.lines.length && Date.now() - (+h.at || 0) < 12 * 36e5) : []; } catch (e) { return []; }
  }
  const saveHeld = (a) => { try { localStorage.setItem(HELD, JSON.stringify(a.slice(0, 12))); } catch (e) { /* ignore */ } };

  /* ---------------- helpers ---------------- */
  const paid = (o) => !!o.pay && o.pay.status === 'paid';
  const sales = (o) => o.status !== 'cancelled' && (!o.pay || o.pay.status !== 'refunded');
  const owing = (o) => o.status !== 'cancelled' && !!o.pay && (o.pay.status === 'unpaid' || o.pay.status === 'pending');
  const unpaidOrders = () => S().orders.filter(owing);
  const whereOf = (o) => (o.type === 'takeaway' ? 'Takeaway' : o.type === 'delivery' ? 'Delivery' : o.table ? `Table ${o.table}` : 'Dine-in');
  const srcKey = (o) => D.srcKey(o);
  const doneWord = (o) => (o.type === 'takeaway' ? 'Collected' : o.type === 'delivery' ? 'Delivered' : 'Served');
  // a delivery ticket: who and where, with a call button and the address on a map
  function addrBlock(o) {
    const a = o.addr || {}, ph = D.cleanPhone(a.phone || o.phone), txt = D.addrText(a);
    const map = D.hasPoint(a) ? `https://www.google.com/maps?q=${a.lat},${a.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(txt)}`;
    return `<div class="tkt-addr">${icon('pin', 'sm')}<span class="grow"><b>${esc(a.name || o.custName || 'Guest')}</b><span>${esc(txt || 'No address given')}</span></span>
      ${ph ? `<a class="icon-b" href="tel:+91${ph}" aria-label="Call ${esc(a.name || 'the guest')}" title="Call">${icon('phone', 'sm')}</a>` : ''}${txt ? `<a class="icon-b" href="${esc(map)}" target="_blank" rel="noopener" aria-label="Open the address on a map" title="Map">${icon('ext', 'sm')}</a>` : ''}</div>`;
  }
  const srcOf = (o) => (o.source === 'waiter' ? 'Waiter' : { counter: 'Counter', online: 'Online app', table: 'Table QR' }[srcKey(o)]);
  const readyAt = (o) => { let at = 0; for (const x of o.log || []) if (x.s === 'ready') at = x.at; return at; };
  const doneAt = (o) => (o.status === 'new' || o.status === 'preparing' ? 0 : readyAt(o) || (o.status === 'served' || o.status === 'cancelled' ? ((o.log || []).slice(-1)[0] || {}).at || 0 : 0));
  const waitMs = () => Math.max(1, Number(set().waitAlert) || 15) * 60000;
  /* the order flow: each step's own timer. Waiting to be accepted turns red after 2 minutes, cooking after the wait
     alert, a ready dine-in order left at the pass after passAlert; a waiter carrying an order has no limit */
  const ACCEPT_LATE = 2 * 60000, CALL_LATE = 3 * 60000;
  const passMs = () => Math.max(1, Number(set().passAlert) || 2) * 60000;
  const firstOf = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  function clockOf(o) {
    const k = D.stageOf(o), since = D.stageSince(o), dine = D.isDine(o), st = D.stages(o);
    if (k === 'waiting') return { since, late: ACCEPT_LATE, warn: ACCEPT_LATE / 2, label: 'to accept' };
    if (k === 'kitchen') return { since, late: waitMs(), warn: waitMs() * 0.66, label: 'in the kitchen' };
    if (k === 'pass') return dine ? { since, late: passMs(), warn: passMs() / 2, label: 'at the pass' } : { since, late: 0, label: o.type === 'delivery' ? 'out for delivery' : 'ready to collect' };
    if (k === 'carrying') return { since, late: 0, label: `with ${firstOf(o.run.name) || 'a waiter'}` };
    const end = (st.served || st.cancelled || st.ready || {}).at || since;
    return { since: o.createdAt, until: end, late: 0, label: k === 'cancelled' ? 'cancelled' : 'in all' };
  }
  const flagOf = (c, now = Date.now()) => (c.until || !c.late ? '' : now - c.since >= c.late ? ' late' : now - c.since >= (c.warn || c.late * 0.66) ? ' warn' : '');
  // a running timer: data-warn and data-late (ms) colour it; 0 never does
  const tmHtml = (c, cls = '') => `<b class="tm${cls ? ' ' + cls : ''}${flagOf(c)}" data-since="${c.since}"${c.until ? ` data-until="${c.until}"` : ''} data-late="${c.late || 0}"${c.late ? ` data-warn="${Math.round(c.warn || c.late * 0.66)}"` : ''}>${UI.mmss(c.since, c.until || undefined)}</b>`;
  // the order's steps so far, each with its time and who did it: placed, accepted, ready, taken by a waiter, served
  function trail(o, short = false) {
    const st = D.stages(o), t = (e) => esc(D.time12(e.at)), nm = (e) => (e.name && e.by !== 'auto' ? ` · ${esc(short ? firstOf(e.name) : e.name)}` : e.by === 'auto' ? ' · by itself' : '');
    const steps = [];
    steps.push(`<span>${o.source === 'waiter' ? 'Taken' : 'Placed'} ${t(st.placed)}${st.placed.name ? ` · ${esc(short ? firstOf(st.placed.name) : st.placed.name)}` : ''}</span>`);
    if (st.accepted && o.source === 'portal') steps.push(`<span>Accepted ${t(st.accepted)}${nm(st.accepted)}</span>`);
    if (st.ready) steps.push(`<span>${o.type === 'delivery' ? 'Sent out' : 'Ready'} ${t(st.ready)}${nm(st.ready)}</span>`);
    if (st.picked && !st.served) steps.push(`<span class="go">${esc(firstOf(st.picked.name) || 'A waiter')} is taking it</span>`);
    if (st.served) steps.push(`<span>${esc(doneWord(o))} ${t(st.served)}${st.picked && st.picked.name ? ` · ${esc(short ? firstOf(st.picked.name) : st.picked.name)}` : nm(st.served)}</span>`);
    if (st.cancelled) steps.push(`<span class="bad">${o.status === 'cancelled' && st.cancelled.why ? 'Declined' : 'Cancelled'} ${t(st.cancelled)}${st.cancelled.name ? ` · ${esc(st.cancelled.name)}` : ''}</span>`);
    return `<p class="trail">${steps.join('')}</p>`;
  }
  const hasApp = (o) => o.source === 'portal' || (!!o.phone && (S().customers || []).some((c) => c.phone === o.phone));
  const inQueue = (o) => o.status !== 'cancelled' && (['new', 'preparing', 'ready'].includes(o.status) || (o.status === 'served' && owing(o) && Date.now() - o.createdAt < 24 * 36e5));
  const stockIssues = () => Object.values(X().stockMap).filter((s) => s.state === 'low' || s.state === 'out');
  const status = (d) => D.dishStatus(d, X().stockMap, set(), new Date());
  const mins = (ms) => (ms < 60000 ? 'Under 1 min' : Math.round(ms / 60000) + ' min');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  const sumBy = (list, f) => list.reduce((s, o) => s + f(o), 0);
  const mask = (p) => (p ? 'xx' + String(p).slice(-4) : '');
  const fmtQty = (q, u) => { const a = Math.abs(q); if (u === 'g' && a >= 1000) return (q / 1000).toFixed(a >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + ' kg'; if (u === 'ml' && a >= 1000) return (q / 1000).toFixed(a >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + ' L'; return D.NUM.format(Math.round(q * 100) / 100) + ' ' + u; };
  const chip = (k, t) => `<span class="chip ${k}">${t}</span>`;
  const emptyBox = (ic, h, p = '', extra = '') => `<div class="empty"><span class="empty-ic">${icon(ic)}</span><h2>${esc(h)}</h2>${p ? `<p>${p}</p>` : ''}${extra}</div>`;
  function rangeOf(r) {
    const now = Date.now(), sod = D.startOfDay(now);
    if (r === 'today') return [sod, now + 1];
    if (r === 'yesterday') return [sod - 864e5, sod];
    if (r === '7d') return [sod - 6 * 864e5, now + 1];
    if (r === '30d') return [sod - 29 * 864e5, now + 1];
    if (r === 'month') { const d = new Date(now); return [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), now + 1]; }
    return [0, now + 1];
  }
  const inRange = (o, [a, b]) => o.createdAt >= a && o.createdAt < b;
  const csv = (rows) => rows.map((r) => r.map((v) => { let s = String(v == null ? '' : v); if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && isNaN(+s))) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
  const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 40) || 'item';

  /* ---------------- sign-in: one PIN per person, a role and the branches it covers ---------------- */
  const role = () => (me && me.role) || 'cashier';
  const isMgr = () => D.MANAGERS.includes(role());
  const isOwner = () => role() === 'owner';
  const scope = () => D.scopeOf(me);
  const allowed = (p) => (ACCESS[role()] || []).includes(p) && (p !== 'overview' || scope().length > 1);
  const landing = () => ({ region: scope().length > 1 ? 'overview' : 'orders', kitchen: 'kitchen', purchase: 'buy', waiter: 'waiter' }[role()] || 'orders');
  const pinDots = (n) => [0, 1, 2, 3].map((i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
  const pinKeys = (attr) => `${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" ${attr}="${n}">${n}</button>`).join('')}<button type="button" ${attr}="clr" aria-label="Clear">${icon('x')}</button><button type="button" ${attr}="0">0</button><button type="button" ${attr}="del" aria-label="Delete">${icon('back')}</button>`;
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
  // the page's branch stays inside the person's branches; this device remembers the last one chosen, even when the
  // page draws before the branches have loaded
  function rememberBranch(id) { wantBranch = id; try { localStorage.setItem('km.branch', id); } catch (e) { /* ignore */ } }
  function fixBranch() {
    const sc = scope(); if (!sc.length) return;
    if (wantBranch && wantBranch !== curBranch && sc.includes(wantBranch)) curBranch = wantBranch;
    if (!sc.includes(curBranch)) curBranch = sc[0];
  }
  function pickBranch(id) {
    if (!scope().includes(id) || id === curBranch) return;
    curBranch = id; posPay = null; posDone = null; kReset();
    rememberBranch(id);
    if (!allowed(page)) page = landing();
    render();
  }
  function lockScreen() {
    const st = G().settings, first = !(G().staff || []).some((x) => x.active !== false) && String(st.pin || '1234') === '1234', br = D.eff(curBranch);
    root.innerHTML = `<div class="lock"><div class="lock-in">
      <span class="mark lg">${icon(clockMode ? 'clock' : 'register')}</span>
      <h1>${esc(st.name)}</h1><p class="lock-sub">${clockMode ? 'Clock in or out' : 'Billing software'}</p>
      ${br.multi ? `<p class="lock-br">${icon('store', 'sm')}${esc(br.branchName)}</p>` : ''}
      <p>${clockMode ? 'Enter your PIN to start or end your shift.' : `Enter your 4-digit PIN${first ? '. The owner’s starting PIN is 1234; change it in Setup.' : '.'}`}</p>
      <div class="pin-dots" aria-hidden="true">${pinDots(pinBuf.length)}</div>
      <div class="pinpad" role="group" aria-label="PIN keypad">${pinKeys('data-pin')}</div>
      <button class="lock-mode" data-clockmode>${icon(clockMode ? 'lock' : 'clock', 'sm')}${clockMode ? 'Sign in instead' : 'Clock in or out'}</button>
      <a class="lock-back" href="#welcome">${icon('chevL', 'sm')}Back to start</a></div></div>`;
  }
  function pinPress(k) {
    if (k === 'clr') pinBuf = ''; else if (k === 'del') pinBuf = pinBuf.slice(0, -1); else if (pinBuf.length < 4) pinBuf += k;
    if (pinBuf.length === 4) {
      const who = D.findStaff(pinBuf);
      if (who) { pinBuf = ''; if (clockMode) { clockToggle(who); lockScreen(); } else signIn(who); return; }
      lockScreen(); const p = $('.pin-dots', root); if (p) p.classList.add('shake'); UI.vibrate(120);
      if (!G().team) toast('The team list is still loading. Try again in a moment.', 'info', 2500);
      setTimeout(() => { pinBuf = ''; if (!unlocked) lockScreen(); }, 450); return;
    }
    lockScreen();
  }
  function signIn(who) {
    if (!D.scopeOf(who).length) { toast('Your branch is switched off. Ask the owner.', 'warn', 4000); lockScreen(); return; }
    me = { id: who.id, name: who.name, role: who.role, branch: who.branch || '', region: who.region || '' };
    unlocked = true; clockMode = false;
    try { sessionStorage.setItem('km.staff', JSON.stringify(me)); } catch (e) { /* ignore */ }
    if (me.branch && scope().includes(me.branch)) { curBranch = me.branch; rememberBranch(me.branch); }
    fixBranch();
    UI.unlockAudio(); audioOk = true;
    audit('login', 'Signed in');
    if (!allowed(page)) { page = landing(); try { history.replaceState(null, '', href(page)); } catch (e) { /* ignore */ } }
    render();
  }
  // a role or branch changed by a manager reaches a signed-in person at once; a switched-off account is signed out
  function refreshMe() {
    if (!me || me.id === 'owner' || !G().team) return true;
    const x = (G().staff || []).find((p) => p.id === me.id);
    if (!x || x.active === false) { act('lock'); toast('This account was switched off. Ask a manager.', 'warn', 4000); return false; }
    if (x.role !== me.role || (x.branch || '') !== me.branch || (x.region || '') !== me.region || x.name !== me.name) {
      me = { id: x.id, name: x.name, role: x.role, branch: x.branch || '', region: x.region || '' };
      try { sessionStorage.setItem('km.staff', JSON.stringify(me)); } catch (e) { /* ignore */ }
      fixBranch(); if (!allowed(page)) page = landing();
    }
    return true;
  }
  // clocking in and out: from the lock screen with a PIN, or from the menu once signed in
  const openShift = (id) => D.onShift(G().shifts).find((x) => x.staff === id) || null;
  const hrsText = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim(); };
  async function clockToggle(who) {
    const open = openShift(who.id), now = Date.now();
    try {
      if (open) {
        await D.api.putShift(Object.assign({}, open, { out: now }));
        toast(`${who.name} clocked out at ${D.time12(now)}, after ${hrsText(now - open.in)}`, 'ok', 4000);
        audit('clock', `Clocked out after ${hrsText(now - open.in)}`, who);
      } else {
        await D.api.putShift({ id: D.rid('sh_'), staff: who.id, name: who.name, role: who.role, branch: curBranch, in: now });
        toast(`${who.name} clocked in at ${D.time12(now)}`, 'ok', 3500);
        audit('clock', 'Clocked in', who);
      }
    } catch (e) { /* handled globally */ }
    if (unlocked) updateShell();
  }
  // the activity log: who did what, at which branch and when
  function audit(kind, text, who = me, extra = {}) {
    if (!who) return;
    D.api.addAudit(Object.assign({ id: D.rid('au_'), at: Date.now(), by: who.id, name: who.name, role: who.role, branch: curBranch, kind, text: String(text).slice(0, 240) }, extra)).catch(() => {});
  }
  // A manager's PIN for what counter staff can't do alone: cancel an order, refund a bill, a big discount.
  // Resolves with the approver (the person signed in, when they are a manager), or null.
  function approve(what) {
    if (isMgr()) return Promise.resolve(me);
    return new Promise((resolve) => {
      let buf = '', done = false;
      const m = modal({
        title: 'Manager approval', cls: 'approve-dialog',
        body: `<p class="muted ap-why">${icon('shield', 'sm')}<span>${esc(what)} needs a manager. Ask a manager to enter their PIN.</span></p><div class="pin-dots" data-apd aria-hidden="true">${pinDots(0)}</div><div class="pinpad sm" role="group" aria-label="Manager PIN keypad">${pinKeys('data-apin')}</div>`,
        actions: [{ label: 'Cancel', cls: 'ghost' }], onClose: () => { if (!done) resolve(null); },
      });
      const dots = $('[data-apd]', m.el);
      const press = (k) => {
        if (k === 'clr') buf = ''; else if (k === 'del') buf = buf.slice(0, -1); else if (buf.length < 4) buf += k;
        dots.innerHTML = pinDots(buf.length);
        if (buf.length < 4) return;
        const who = D.findStaff(buf);
        if (who && D.MANAGERS.includes(who.role) && D.scopeOf(who).includes(curBranch)) { done = true; m.close(); resolve(who); return; }
        dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); UI.vibrate(120);
        toast(who ? `${who.name} can’t approve this here` : 'That PIN is not a manager’s', 'warn', 2400);
        setTimeout(() => { buf = ''; dots.innerHTML = pinDots(0); }, 400);
      };
      m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-apin]'); if (b) press(b.dataset.apin); });
      m.el.addEventListener('keydown', (e) => { if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); press('del'); } });
      setTimeout(() => { const b = $('[data-apin="1"]', m.el); if (b) b.focus(); }, 40);
    });
  }

  /* ---------------- shell: side rail, the two billing modes, tools ---------------- */
  function counts() {
    const st = S(), q = st.orders.filter(inQueue);
    return { q: q.length, nNew: q.filter((o) => o.status === 'new').length, cook: q.filter((o) => o.status === 'preparing').length, pass: q.filter((o) => o.status === 'ready' && !o.run && D.isDine(o)).length + D.openCalls(st.calls).length, low: stockIssues().length, out: st.menu.filter((d) => d.soldOut && d.active !== false).length };
  }
  function railLinks(c) {
    const waitPo = allowed('buy') && isMgr() ? (G().purchases || []).filter((x) => x.status === 'waiting' && D.bOf(x) === curBranch).length : 0;
    const badge = (k) => (k === 'orders' && c.nNew ? `<b class="s-badge">${c.nNew}</b>` : k === 'kitchen' && c.cook ? `<b class="s-badge">${c.cook}</b>` : k === 'waiter' && c.pass ? `<b class="s-badge">${c.pass}</b>` : k === 'stock' && c.low ? `<b class="s-badge warn">${c.low}</b>` : k === 'menu' && c.out ? `<b class="s-badge mute">${c.out}</b>` : k === 'buy' && waitPo ? `<b class="s-badge warn">${waitPo}</b>` : '');
    return PAGES.filter(([k]) => allowed(k)).map(([k, ic, l]) => `<a href="${href(k)}" class="${page === k ? 'on' : ''}" title="${l}" ${page === k ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}</span>${badge(k)}</a>`).join('');
  }
  function modeTabs(c) {
    return (allowed('orders') ? `<a href="#staff" class="${page === 'orders' ? 'on' : ''}" ${page === 'orders' ? 'aria-current="page"' : ''}>${icon('bell', 'sm')}<span class="l">Online &amp; QR orders</span><span class="s">Orders</span>${c.q ? `<b>${c.q}</b>` : ''}</a>` : '')
      + (allowed('pos') ? `<a href="#staff-pos" class="${page === 'pos' ? 'on' : ''}" ${page === 'pos' ? 'aria-current="page"' : ''}>${icon('register', 'sm')}<span class="l">Counter billing</span><span class="s">Billing</span></a>` : '');
  }
  // the branch the pages show: a picker for people who cover several branches, a label for the rest
  function branchPick() {
    const sc = scope(), here = set();
    if (sc.length <= 1) return here.multi ? `<span class="s-br">${icon('store', 'sm')}<span>${esc(here.branchName)}</span></span>` : '';
    const opt = (id) => { const b = D.branchById(id); return `<option value="${esc(id)}" ${id === curBranch ? 'selected' : ''}>${esc(b ? b.name : id)}${b && b.active === false ? ' (switched off)' : ''}</option>`; };
    const regs = D.regions().filter((r) => sc.some((id) => (D.branchById(id) || {}).region === r.id)), loose = sc.filter((id) => !regs.some((r) => (D.branchById(id) || {}).region === r.id));
    const opts = regs.length ? regs.map((r) => `<optgroup label="${esc(r.name)}">${sc.filter((id) => (D.branchById(id) || {}).region === r.id).map(opt).join('')}</optgroup>`).join('') + (loose.length ? `<optgroup label="No region">${loose.map(opt).join('')}</optgroup>` : '') : sc.map(opt).join('');
    return `<label class="s-br pick">${icon('store', 'sm')}<select data-branch aria-label="Branch">${opts}</select>${icon('chevD', 'sm')}</label>`;
  }
  function meBlock() {
    const sh = me ? openShift(me.id) : null;
    return `<div class="s-me"><span class="s-av" aria-hidden="true">${esc(initials(me && me.name))}</span><span class="grow"><b>${esc(me ? me.name : '')}</b><small>${esc(D.roleName(role()))}${sh ? ` · on shift since ${esc(D.time12(sh.in))}` : ''}</small></span></div>
      <button class="s-mini" data-a="clock" title="${sh ? 'Clock out' : 'Clock in'}">${icon('clock', 'sm')}<span>${sh ? 'Clock out' : 'Clock in'}</span></button>`;
  }
  const stockTool = (c) => `${icon('box', 'sm')}<span>Stock in/out</span>${c.out ? `<b>${c.out} out</b>` : ''}`;
  // calls from tables (a server, the bill, water) and guest ratings
  const callTxt = (c) => `Table ${c.table} ${(D.CALLS[c.kind] || D.CALLS.staff)[1]}`;
  const callIc = (k) => icon(k === 'bill' ? 'receipt' : k === 'water' ? 'water' : 'service');
  const callsPill = () => { const l = D.openCalls(S().calls); return l.length ? `<a class="s-calls" href="#staff" title="Calls from tables">${icon('service', 'sm')}<span>${esc(l.length === 1 ? callTxt(l[0]) : `${l.length} tables need you`)}</span></a>` : ''; };
  const starsOf = (n) => `<span class="fb-stars" role="img" aria-label="${Math.round(n * 10) / 10} out of 5 stars">${[1, 2, 3, 4, 5].map((k) => icon('star', k <= Math.round(n) ? 'fill' : '')).join('')}</span>`;
  function callStrip() {
    const l = D.openCalls(S().calls);
    if (!l.length) return '';
    return `<div class="calls" role="region" aria-label="Calls from tables">${l.map((c) => {
      const o = c.kind === 'bill' ? S().orders.find((x) => x.table === c.table && x.createdAt >= D.startOfDay() && owing(x)) : null;
      return `<div class="call-c ${esc(c.kind)}${c.run ? ' wr-call run' : ''}"><span class="call-ic">${callIc(c.kind)}</span><span class="grow"><b>${esc(callTxt(c))}</b><small>${c.run ? `${esc(firstOf(c.run.name) || 'Someone')} is on the way · ` : ''}Waiting <span class="tm" data-since="${c.at}" data-late="${c.run ? 0 : CALL_LATE}">${UI.mmss(c.at)}</span></small></span>
        ${o ? `<button class="btn sm ghost" data-bill="${esc(o.id)}">${icon('receipt', 'sm')}Bill ${D.money(o.total)}</button>` : ''}<button class="btn sm ok" data-calldone="${esc(c.id)}">${icon('check', 'sm')}Done</button></div>`;
    }).join('')}</div>`;
  }
  async function callDone(id) { try { await D.api.patchCall(id, { status: 'done', doneAt: Date.now() }); toast('Done', 'ok', 1400); } catch (e) { /* handled globally */ } }
  function shell(body) {
    const st = S(), c = counts();
    const sync = st.mode === 'cloud' ? (st.error ? ['err', 'Sync problem, retrying'] : st.synced ? ['ok', 'Synced across devices'] : ['', 'Connecting…']) : st.mode === 'connecting' ? ['', 'Connecting…'] : ['', 'Saved on this device'];
    return `<div class="sapp${navOpen ? ' nav-open' : ''}" data-page="${page}">
      <nav class="s-rail${PAGES.filter(([k]) => allowed(k)).length > 12 ? ' many' : ''}" aria-label="Billing software">
        <a class="s-brand" href="#staff"><span class="mark">${icon('cup')}</span><span><b>${esc(set().name)}</b><small>Billing</small></span></a>
        <div class="s-links">${railLinks(c)}</div>
        <div class="s-foot">${meBlock()}<span class="s-sync ${sync[0]}"><i></i>${sync[1]}</span>
          <a class="s-mini" href="${curBranch === D.MAIN ? '#order' : `#order@${esc(curBranch)}`}" title="Customer app">${icon('ext', 'sm')}<span>Customer app</span></a>
          <button class="s-mini" data-a="lock" title="Lock or switch person">${icon('lock', 'sm')}<span>Lock</span></button></div>
      </nav>
      <div class="s-scrim" data-a="nav" aria-hidden="true"></div>
      <div class="s-main">
        <header class="s-top">
          <button class="s-menu" data-a="nav" aria-label="Open the menu">${icon('menu')}</button>
          <nav class="s-modes" aria-label="Billing mode">${modeTabs(c)}</nav>
          <span class="s-brw">${branchPick()}</span>
          <span class="grow"></span>
          <span class="s-callw">${allowed('orders') ? callsPill() : ''}</span>
          ${role() !== 'purchase' ? `<button class="s-tool" data-a="stock">${stockTool(c)}</button>` : ''}
          <button class="s-tool icon" data-a="sound" aria-pressed="${soundOn}" aria-label="${soundOn ? 'Order sounds are on. Turn off' : 'Order sounds are off. Turn on'}" title="${soundOn ? 'Order sounds on' : 'Order sounds off'}">${icon(soundOn ? 'sound' : 'mute', 'sm')}</button>
          <span class="s-clock"><b data-clock>${esc(D.time12(Date.now()))}</b><small>${esc(D.dateShort(Date.now()))}</small></span>
        </header>
        <main class="s-body">${body}</main>
      </div></div>`;
  }
  // badges and counters without redrawing the page (used while billing)
  function updateShell() {
    if (!root || !unlocked) return;
    const c = counts();
    const l = $('.s-links', root); if (l) l.innerHTML = railLinks(c);
    const m = $('.s-modes', root); if (m) m.innerHTML = modeTabs(c);
    const t = $('.s-tool[data-a=stock]', root); if (t) t.innerHTML = stockTool(c);
    const w = $('.s-callw', root); if (w) w.innerHTML = allowed('orders') ? callsPill() : '';
    const f = $('.s-me', root); if (f && f.parentNode) { const tmp = document.createElement('div'); tmp.innerHTML = meBlock(); const btn = f.nextElementSibling; f.replaceWith(tmp.firstElementChild); if (btn && btn.matches('[data-a=clock]')) btn.replaceWith(tmp.lastElementChild); }
  }
  const head = (title, sub, acts = '') => `<div class="s-head"><div class="grow"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${acts ? `<div class="s-acts">${acts}</div>` : ''}</div>`;
  function modeBanner() {
    const m = S().mode;
    if (m === 'cloud' && !S().menu.length && S().synced) return `<div class="banner info">${icon('info')}<span class="grow">Your shared café database is empty. Load the starter menu and stock to begin. You can edit everything afterwards.</span><button class="btn sm" data-a="seed">Load starter menu</button></div>`;
    if (m === 'local-preview') return `<div class="banner info">${icon('info')}<span>Sign in to Claude to sync orders between devices. Until then, changes stay in this browser.</span></div>`;
    if (S().error === 'slow') return `<div class="banner warn">${icon('alert')}<span>The shared database is slow to answer. Data may be out of date.</span></div>`;
    return '';
  }
  function render() {
    if (!root) return;
    // the team (for PINs), shifts, the activity log and purchase orders load as soon as the billing software opens
    if (G().ready && teamAdapter !== D.api.adapter) { if (teamUnwatch) teamUnwatch(); teamUnwatch = D.api.watchTeam(); teamAdapter = D.api.adapter; }
    if (!unlocked) return lockScreen();
    if (!refreshMe()) return;
    if (!scope().length) { act('lock'); toast('Your branch is switched off. Ask the owner.', 'warn', 4000); return; }
    fixBranch();
    if (!allowed(page)) { page = landing(); try { history.replaceState(null, '', href(page)); } catch (e) { /* ignore */ } }
    if (S().ready && custAdapter !== D.api.adapter) { if (custUnwatch) custUnwatch(); const u1 = D.api.watchCustomers(), u2 = D.api.watchBooks(); custUnwatch = () => { u1(); u2(); }; custAdapter = D.api.adapter; }
    const y = lastPage === page ? window.scrollY : 0; lastPage = page;
    const pages = { overview, orders, kitchen, waiter: waiterPage, live, pos: billing, bills, today, close: closePage, menu: menuPage, stock: stockPage, buy: buyPage, customers, reports, tables, team, branches: branchesPage, activity, setup };
    const body = S().ready ? (pages[page] || orders)() : `<div class="empty"><span class="empty-ic spin">${icon('cup')}</span><h2>Loading café data</h2></div>`;
    root.innerHTML = shell(modeBanner() + body);
    bindCharts(); watchJump();
    window.scrollTo(0, y);
  }
  // every second: running timers (amber, then red when their step runs late), the clock, and the order flow's duties
  function tick() {
    if (!root || !unlocked || !document.body.classList.contains('s-mode')) return;
    const now = Date.now(), wm = waitMs();
    for (const el of $$('[data-since]', root)) {
      const t = +el.dataset.since, u = +el.dataset.until || 0;
      el.textContent = UI.mmss(t, u || undefined);
      if (!u) {
        // data-late is the limit in ms (0: none); without it, the wait alert
        const lim = el.dataset.late != null ? +el.dataset.late : wm; if (!lim) continue;
        const age = now - t, w = el.dataset.warn != null ? +el.dataset.warn : lim * 0.66, late = age >= lim, warn = !late && age >= w;
        el.classList.toggle('warn', warn); el.classList.toggle('late', late);
        const card = el.closest('.tkt,.kds-t,.wr-card,.lv-r'); if (card) { card.classList.toggle('warn', warn); card.classList.toggle('late', late); if (card.classList.contains('fresh') && age > 90000) card.classList.remove('fresh'); }
      }
    }
    const c = $('[data-clock]', root); if (c) c.textContent = D.time12(now);
    flowDuties(now);
  }
  /* what this device does for the order flow, from the role and the page it shows:
     the counter rings every 30 seconds while an order waits to be accepted, and accepts it by itself after acceptAfter
     minutes when that is set; a waiter's phone rings again for a ready order still at the pass after passAlert minutes */
  const devMode = () => (page === 'kitchen' ? 'kitchen' : page === 'waiter' ? 'waiter' : role() === 'kitchen' ? 'kitchen' : role() === 'waiter' ? 'waiter' : allowed('orders') ? 'counter' : '');
  function flowDuties(now) {
    if (!S().ready) return;
    const mode = devMode(), list = S().orders;
    if (mode === 'counter') {
      const waiting = list.filter((o) => o.status === 'new' && now - o.createdAt < 3 * 36e5);
      if (waiting.length && soundOn && now - lastRing >= 30000 && waiting.some((o) => now - o.createdAt >= 25000)) { lastRing = now; UI.chime('new'); }
      const after = Math.max(0, Number(set().acceptAfter) || 0) * 60000;
      if (after) for (const o of waiting) {
        if (o.source !== 'portal' || now - o.createdAt < after || autoTried.has(o.id)) continue;
        autoTried.add(o.id);
        D.api.patchOrder(o.id, { status: 'preparing', log: [...(o.log || []), { s: 'preparing', at: now, by: 'auto', name: '' }] }).catch(() => {});
      }
    }
    if (mode === 'waiter') {
      const pm = passMs();
      for (const o of list) {
        if (o.status !== 'ready' || o.run || !D.isDine(o)) continue;
        const since = D.stageSince(o), n = Math.floor((now - since) / pm);
        if (n < 1 || n > 3 || (passNag.get(o.id) || 0) >= n) continue;
        passNag.set(o.id, n);
        readyAlert(o, true);
      }
    }
  }

  // phones: the bar that jumps to the bill hides while the bill is on screen
  function watchJump() {
    if (jumpIO) { jumpIO.disconnect(); jumpIO = null; }
    const tk = $('[data-ticket]', root), j = $('.pos-jump', root);
    if (!tk || !j || !('IntersectionObserver' in window)) return;
    jumpIO = new IntersectionObserver((es) => { for (const e of es) j.classList.toggle('away', e.isIntersecting); }, { threshold: 0.02 });
    jumpIO.observe(tk);
  }

  /* ---------------- charts (SVG) ---------------- */
  function columns(data, o = {}) {
    const W = 640, H = o.h || 190, pl = 46, pr = 8, pt = 14, pb = 26;
    if (!data.some((d) => d.v > 0)) return `<div class="chart-none">${icon('chart')}<span>${esc(o.none || 'No sales yet')}</span></div>`;
    const max = Math.max(o.min || 1, ...data.map((d) => d.v));
    const nice = (() => { const raw = max / 3, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; })();
    const top = Math.ceil(max / nice) * nice;
    const iw = W - pl - pr, ih = H - pt - pb, n = data.length, slot = iw / n, bw = Math.min(24, slot * 0.62);
    let g = '';
    for (let v = 0; v <= top + 1e-9; v += nice) { const y = pt + ih - (v / top) * ih; g += `<line x1="${pl}" x2="${W - pr}" y1="${y}" y2="${y}" stroke="${C.grid}" stroke-width="1"/><text x="${pl - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${C.axis}">${o.fmtAxis ? o.fmtAxis(v) : v}</text>`; }
    const every = Math.ceil(n / (o.maxLabels || 12));
    data.forEach((d, i) => {
      const x = pl + i * slot + (slot - bw) / 2, h = (d.v / top) * ih, y = pt + ih - h, r = Math.min(4, h / 2, bw / 2);
      const path = h > 0.5 ? `M${x},${pt + ih} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${pt + ih} Z` : '';
      g += `<g data-tip="${esc(d.tip || '')}"><rect x="${pl + i * slot}" y="${pt}" width="${slot}" height="${ih}" fill="transparent"/>${path ? `<path d="${path}" fill="${d.hl === false ? C.barSoft : C.bar}"/>` : ''}</g>`;
      if (i === n - 1 || (i % every === 0 && (n - 1 - i) * slot >= 40)) g += `<text x="${pl + i * slot + slot / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="${C.axis}">${esc(d.l)}</text>`;
    });
    g += `<line x1="${pl}" x2="${W - pr}" y1="${pt + ih}" y2="${pt + ih}" stroke="${C.base}" stroke-width="1"/>`;
    return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label || 'Chart')}">${g}</svg></div>`;
  }
  function hbars(rows, fmt) {
    const max = Math.max(1, ...rows.map((r) => r.v));
    return `<div class="hbars">${rows.map((r) => `<div class="hbar"><span>${esc(r.l)}</span><span class="hb-track"><span class="hb-fill" style="width:${(r.v / max) * 100}%"></span></span><span class="hb-val">${fmt(r)}</span></div>`).join('')}</div>`;
  }
  function split(parts) {
    const tot = parts.reduce((s, p) => s + p.v, 0) || 1;
    return `<div class="split" role="img" aria-label="${esc(parts.map((p) => `${p.l} ${Math.round((p.v / tot) * 100)}%`).join(', '))}">${parts.filter((p) => p.v > 0).map((p) => `<div style="width:${(p.v / tot) * 100}%;background:${p.c}" title="${esc(p.l)}"></div>`).join('')}</div>
      <div class="legend">${parts.map((p) => `<span><i style="background:${p.c}"></i>${esc(p.l)} <b class="money">${D.money(p.v)}</b> <span class="faint">${Math.round((p.v / tot) * 100)}%</span></span>`).join('')}</div>`;
  }
  let tipEl = null;
  function bindCharts() {
    for (const ch of $$('.chart', root)) {
      ch.onpointermove = (e) => {
        const g = e.target.closest('[data-tip]');
        if (!g || !g.dataset.tip) { if (tipEl) tipEl.hidden = true; return; }
        if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'tip'; document.body.appendChild(tipEl); }
        tipEl.hidden = false; tipEl.innerHTML = g.dataset.tip; tipEl.style.left = e.clientX + 'px'; tipEl.style.top = e.clientY - 8 + 'px';
      };
      ch.onpointerleave = () => { if (tipEl) tipEl.hidden = true; };
    }
  }

  /* ---------------- online and QR orders: the queue ---------------- */
  const LANE_NOTE = {
    new: 'Orders from table QR codes and the online app wait here until you accept them. Accepting tells the guest and sends the order to the kitchen.',
    newAuto: 'Orders from the app go straight to the kitchen. To check each one first, turn on accepting in Setup.',
    preparing: 'Accepted orders, and bills from the counter and waiters, cook here until the kitchen presses Ready.',
    ready: 'Ready orders wait at the pass for a waiter, or for the guest to collect. The guest’s phone is alerted.',
    pay: 'Served orders that still need payment wait here.',
  };
  function orders() {
    const all = S().orders.filter(inQueue);
    const list = all.filter((o) => qf.src === 'all' || srcKey(o) === qf.src).sort((a, b) => a.createdAt - b.createdAt);
    const sod = D.startOfDay(), todays = S().orders.filter((o) => o.createdAt >= sod && o.status !== 'cancelled' && !o.demo);
    const preps = todays.map((o) => readyAt(o) - o.createdAt).filter((ms) => ms > 0);
    const avg = preps.length ? sumBy(preps, (x) => x) / preps.length : null;
    const waiting = list.filter((o) => o.status === 'new' || o.status === 'preparing');
    const oldest = waiting.length ? Math.min(...waiting.map((o) => o.createdAt)) : 0;
    const due = list.filter(owing);
    const cnt = (k) => all.filter((o) => k === 'all' || srcKey(o) === k).length;
    const lane = (k, t, f) => { const l = list.filter(f); return `<section class="lane lane-${k}" aria-label="${t}"><h2><span>${t}</span><b>${l.length}</b></h2><div class="lane-b">${l.length ? l.map(ticket).join('') : `<p class="lane-none">${LANE_NOTE[k === 'new' && D.autoAccept(set()) ? 'newAuto' : k]}</p>`}</div></section>`; };
    const done = S().orders.filter((o) => o.createdAt >= sod && o.status === 'served' && paid(o)).slice(0, 12);
    const alertsBtn = UI.canNotify() && Notification.permission === 'default' ? `<button class="btn ghost sm" data-a="alerts">${icon('bell', 'sm')}Desktop alerts</button>` : '';
    const tw = set().takeaway !== false, twOpen = D.openState(set()).open;
    const twBtn = `<button class="btn ghost sm tw-btn${tw && twOpen ? '' : ' off'}" data-a="takeaway" aria-pressed="${tw}" title="${tw ? 'Pause online takeaway and delivery orders' : 'Take online orders again'}"><i></i>${tw ? (twOpen ? 'Online orders on' : 'Online orders closed now') : 'Online orders paused'}</button>`;
    const toAccept = list.filter((o) => o.status === 'new').length;
    return head('Online &amp; QR orders', `Oldest first. ${D.autoAccept(set()) ? '' : 'Accept each new order: the guest is told and the kitchen gets it. '}Each timer shows its own step and turns red when that step runs late. Ready alerts the waiters and the guest’s phone; Paid sends the bill to their app.`,
        `<div class="seg" role="group" aria-label="Show orders from">${[['all', 'All'], ['table', 'Tables'], ['online', 'Online'], ['counter', 'Counter']].map(([k, l]) => `<button data-qf="${k}" aria-pressed="${qf.src === k}">${l}<small>${cnt(k)}</small></button>`).join('')}</div>${twBtn}${alertsBtn}`) +
      `${callStrip()}<div class="q-stats">
        <div><small>${toAccept ? 'To accept' : 'In the queue'}</small><b class="${toAccept ? 'q-hot' : ''}">${toAccept || list.length}</b></div>
        <div><small>Longest wait</small><b>${oldest ? `<span class="tm" data-since="${oldest}">${UI.mmss(oldest)}</span>` : '–'}</b></div>
        <div><small>Average time to ready today</small><b>${avg != null ? mins(avg) : '–'}</b></div>
        <div><small>To collect</small><b class="money">${D.money(sumBy(due, (o) => o.total))}</b></div>
      </div>
      <div class="board">${lane('new', 'To accept', (o) => o.status === 'new')}${lane('preparing', 'In the kitchen', (o) => o.status === 'preparing')}${lane('ready', 'Ready', (o) => o.status === 'ready')}${lane('pay', 'To pay', (o) => o.status === 'served')}</div>
      ${done.length ? `<div class="s-box done-row"><h2>Done today <small>Paid and served</small></h2><div class="chips-s">${done.map((o) => `<button class="chip-s" data-bill="${esc(o.id)}"><b>${esc(o.token || '–')}</b>${esc(whereOf(o))} · ${D.money(o.total)}</button>`).join('')}</div></div>` : ''}`;
  }
  function ticket(o) {
    const p = o.pay || {}, age = Date.now() - o.createdAt, ck = clockOf(o), flag = flagOf(ck);
    const fresh = o.status === 'new' && age < 90000 ? ' fresh' : '';
    const payChip = paid(o) ? chip('ok', `${icon('check', 'sm')}Paid · ${PAY[p.method] || ''}`) : p.status === 'pending' ? chip('warn', `${icon('upi', 'sm')}UPI to confirm`) : chip('bad', 'Not paid');
    const id = esc(o.id), del = o.type === 'delivery', acts = [];
    if (o.status === 'new') acts.push(`<button class="btn sm ghost" data-decline="${id}">Decline</button><button class="btn sm ok" data-accept="${id}">${icon('check', 'sm')}Accept</button>`);
    if (o.status === 'preparing') acts.push(`<button class="btn sm" data-next="${id}" data-to="ready">${icon(del ? 'scooter' : 'bell', 'sm')}${del ? 'Send out' : 'Ready'}</button>`);
    if (o.status === 'ready') acts.push(`<button class="btn sm ${paid(o) ? '' : 'ghost'}" data-next="${id}" data-to="served">${doneWord(o)}</button>`);
    if (!paid(o) && o.status !== 'new') acts.push(`<button class="btn sm ${p.status === 'pending' ? 'warn' : 'ok'}" data-collect="${id}">${p.status === 'pending' ? 'Confirm UPI' : `${icon('check', 'sm')}Paid`}</button>`);
    return `<article class="tkt s-${o.status}${flag}${fresh}" data-tkt="${id}">
      <button class="tkt-h" data-bill="${id}" aria-label="Token ${esc(o.token || '')}, ${esc(whereOf(o))}, order ${id}. Details">
        <span class="tkt-tok"><small>Token</small><b>${esc(o.token || '–')}</b></span>
        <span class="tkt-who"><b>${esc(whereOf(o))}</b><small>${esc(srcOf(o))}${o.source === 'waiter' && o.by ? ` · ${esc(firstOf(o.by))}` : ''} · ${esc(D.time12(o.createdAt))}</small>${o.custName || o.phone ? `<small class="cu">${icon('user', 'sm')}${esc(o.custName || 'Guest')}${o.phone ? ' · ' + esc(mask(o.phone)) : ''}</small>` : ''}</span>
        <span class="tkt-time">${tmHtml(ck)}<small>${esc(ck.label)}</small></span>
      </button>
      <ul class="tkt-items">${(o.items || []).map((l) => `<li><b>${l.qty}×</b><span>${esc(l.name)}${(l.ex || []).length ? `<small>+ ${esc(l.ex.map((x) => x.name).join(', '))}</small>` : ''}${l.note ? `<small class="note">${esc(l.note)}</small>` : ''}</span></li>`).join('')}</ul>
      ${o.pickupAt && o.status !== 'served' ? `<div class="tkt-pick">${icon('clock', 'sm')}Pick up around ${esc(D.time12(o.pickupAt))}</div>` : ''}
      ${del ? addrBlock(o) : ''}
      ${prefOf(o.phone) ? `<div class="tkt-pick pref">${icon('info', 'sm')}${esc(prefOf(o.phone))}</div>` : ''}
      ${o.stampUse ? `<div class="tkt-pick">${icon('gift', 'sm')}Stamp card reward, ${D.money(o.stampOff || 0)} off</div>` : ''}
      ${o.status !== 'new' ? trail(o, true) : ''}
      <div class="tkt-pay"><b class="money">${D.money(o.total)}</b>${payChip}<span class="tkt-tools">
        <button class="icon-b" data-kot="${id}" aria-label="Kitchen ticket for token ${esc(o.token || '')}" title="Kitchen ticket">${icon(UI.canPrint() ? 'print' : 'download', 'sm')}</button>
        <button class="icon-b danger" data-cancel="${id}" aria-label="Cancel token ${esc(o.token || '')}" title="Cancel order">${icon('trash', 'sm')}</button></span></div>
      <div class="tkt-acts">${acts.join('')}</div>
    </article>`;
  }
  // a step in the log says who did it and when
  const step = (s, extra = {}) => Object.assign({ s, at: Date.now(), by: me ? me.id : '', name: me ? me.name : '' }, extra);
  async function advance(id, to) {
    const o = S().orders.find((x) => x.id === id); if (!o || o.status === to) return;
    const t = o.token ? `Token ${o.token}` : id, guest = hasApp(o);
    // served by someone at the counter: they took it, unless a waiter already had it
    const run = to === 'served' && D.isDine(o) && !o.run ? { run: { by: me.id, name: me.name, at: Date.now() } } : {};
    try {
      await D.api.patchOrder(id, Object.assign({ status: to, log: [...(o.log || []), step(to)] }, run));
      if (to === 'preparing') toast(`${t} accepted. The kitchen has it${guest ? ' and the guest is told' : ''}.`, 'ok', 2600);
      else if (to === 'ready') toast(o.type === 'delivery' ? `${t} is out for delivery.${guest ? ' The guest’s phone has been alerted.' : ''}` : guest ? `${t} is ready. The guest’s phone has been alerted.` : `${t} is ready. Call it out at the counter.`, 'ok', 3600);
      else toast(`${t} ${doneWord(o).toLowerCase()}${paid(o) ? '' : '. Payment is still due under To pay.'}`, paid(o) ? 'ok' : 'warn', 3600);
    } catch (e) { /* handled globally */ }
  }
  // the counter accepts an order from the guest app or a table QR code: the guest is told and the kitchen gets it
  const accept = (id) => advance(id, 'preparing');
  // or declines it with a reason the guest sees. A paid order is refunded, which needs a manager.
  async function decline(id) {
    const o = S().orders.find((x) => x.id === id); if (!o || o.status !== 'new') return;
    const wasPaid = paid(o), t = o.token ? `token ${o.token}` : id;
    const why = await new Promise((resolve) => {
      let done = false;
      const m = modal({
        title: `Decline ${t}?`, cls: 'decline-dialog',
        body: `<p class="muted">${esc(whereOf(o))} · ${esc((o.items || []).map((l) => `${l.qty}× ${l.name}`).join(', '))}</p>
          <p class="dc-h">Tell the guest why</p><div class="dc-list" role="radiogroup" aria-label="Reason">${D.DECLINE.map((r, i) => `<label class="dc-r"><input type="radio" name="dcw" value="${esc(r)}" ${i === 0 ? 'checked' : ''}><span>${esc(r)}</span></label>`).join('')}
          <label class="dc-r"><input type="radio" name="dcw" value=""><span>Something else</span></label></div>
          <input class="in" data-dcother maxlength="80" placeholder="Your reason, in a few words" hidden>
          ${wasPaid ? `<p class="dc-warn">${icon('alert', 'sm')}<span>This order is paid (${esc(PAY[(o.pay || {}).method] || 'online')}), so it will be marked as refunded. Give the money back.</span></p>` : ''}`,
        actions: [{ label: 'Keep order', cls: 'ghost' }, { label: 'Decline order', cls: 'danger', onClick: (mm) => {
          const r = $('input[name=dcw]:checked', mm.el), other = $('[data-dcother]', mm.el).value.trim().replace(/\s+/g, ' ').slice(0, 80);
          const w = r && r.value ? r.value : other;
          if (!w) { toast('Give a reason for the guest', 'warn'); return false; }
          done = true; resolve(w);
        } }],
        onClose: () => { if (!done) resolve(null); },
      });
      m.el.addEventListener('change', (e) => { if (e.target.name === 'dcw') { const i = $('[data-dcother]', m.el); i.hidden = !!e.target.value; if (!e.target.value) i.focus(); } });
    });
    if (!why) return;
    const by = wasPaid ? await approve(`Refunding order ${id}`) : me; if (!by) return;
    const cur = S().orders.find((x) => x.id === id); if (!cur || cur.status !== 'new') { toast('Someone else answered this order already', 'info'); return; }
    try {
      await D.api.patchOrder(id, { status: 'cancelled', why, log: [...(cur.log || []), step('cancelled', { by: by.id, name: by.name, why })], pay: Object.assign({}, cur.pay, wasPaid ? { status: 'refunded', refundAt: Date.now(), refundBy: by.name } : {}) });
    } catch (e) { return; }
    audit('cancel', `Declined ${id}${o.token ? `, token ${o.token}` : ''}: ${why}${wasPaid ? `. Refunded ${D.money(o.total)}` : ''}${by.id !== me.id ? `. Approved by ${by.name}` : ''}`);
    toast(`${o.token ? `Token ${o.token}` : id} declined. The guest sees why.`, 'info', 3000);
  }
  async function cancelOrder(id) {
    const o = S().orders.find((x) => x.id === id); if (!o) return;
    const wasPaid = paid(o);
    const ok = await confirmBox(`Cancel order ${id}${o.token ? ` (token ${o.token})` : ''}? Its ingredients go back into stock.${wasPaid ? ' It was already paid, so it will be marked as refunded.' : ''}`, { title: 'Cancel this order?', ok: 'Cancel order', cancel: 'Keep order', danger: true });
    if (!ok) return;
    const by = await approve(`Cancelling order ${id}`); if (!by) return;
    await D.api.patchOrder(id, { status: 'cancelled', log: [...(o.log || []), step('cancelled', { by: by.id, name: by.name })], pay: Object.assign({}, o.pay, wasPaid ? { status: 'refunded', refundAt: Date.now(), refundBy: by.name } : {}) });
    audit('cancel', `Cancelled ${id}${o.token ? `, token ${o.token}` : ''}, ${D.money(o.total)}${wasPaid ? ', refunded' : ''}${by.id !== me.id ? `. Approved by ${by.name}` : ''}`);
    toast(`${id} cancelled`);
  }
  // a guest's standing preferences and allergies, from their profile
  const prefOf = (phone) => { if (!phone) return ''; const c = (S().customers || []).find((x) => x.phone === phone); return (c && c.note) || ''; };
  const kotHtml = (o) => `<div class="kot-p"><h1>Token ${esc(o.token || '–')}</h1><div>${esc(whereOf(o))} · ${esc(o.id)} · ${esc(D.time12(o.createdAt))}</div>${o.custName ? `<div>${esc(o.custName)}</div>` : ''}${prefOf(o.phone) ? `<div><b>Guest note: ${esc(prefOf(o.phone))}</b></div>` : ''}<hr><ul>${(o.items || []).map((l) => `<li><b>${l.qty} x ${esc(l.name)}</b>${(l.ex || []).map((x) => `<small>+ ${esc(x.name)}</small>`).join('')}${l.note ? `<small>${esc(l.note)}</small>` : ''}</li>`).join('')}</ul><hr></div>`;
  const kotDoc = (o) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>KOT ${esc(o.id)}</title><style>body{font-family:ui-monospace,Menlo,monospace;font-size:14px;max-width:300px;margin:10px auto}h1{font-size:26px;margin:0}hr{border:0;border-top:1px dashed #000}ul{padding-left:18px}li{margin:4px 0}small{display:block;color:#444}</style></head><body>${kotHtml(o)}</body></html>`;
  function printHtml(inner) {
    let area = $('#print-area'); if (!area) { area = document.createElement('div'); area.id = 'print-area'; document.body.appendChild(area); }
    area.innerHTML = inner;
    try { window.print(); } catch (e) { /* ignore */ }
    setTimeout(() => { area.innerHTML = ''; }, 1000);
  }
  const kot = (o) => (UI.canPrint() ? printHtml(kotHtml(o)) : UI.download(`KOT-${o.id}.html`, kotDoc(o), 'text/html'));
  const printBill = (o) => (UI.canPrint() ? printHtml(Invoice.lines(o)) : UI.download(`${o.id}-bill.html`, Invoice.html(o), 'text/html'));

  /* ---------------- taking payment ---------------- */
  // a UPI payment link with the amount, for the QR code the guest scans
  const upiLink = (s, a, ref) => `upi://pay?pa=${encodeURIComponent((s.upiId || '').trim().toLowerCase()).replace('%40', '@')}&pn=${encodeURIComponent(s.upiName || s.name)}&am=${(a / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent('Bill ' + ref)}&tr=${encodeURIComponent(ref)}`;
  // one dialog for cash (with change), UPI (QR with the amount) and card (terminal)
  function payDialog(o) {
    const s = set(); let method = o.method || 'cash';
    const m = modal({
      title: o.title || `Collect ${D.money(o.amount)}`, cls: 'pay-dialog',
      body: `<div class="pd-amt"><small>Amount to collect</small><b class="money">${D.money(o.amount)}</b></div>
        <div class="seg full pd-m" role="group" aria-label="Payment method">${['cash', 'upi', 'card'].map((k) => `<button type="button" data-pm2="${k}" aria-pressed="${k === method}">${icon(k, 'sm')}${PAY[k]}</button>`).join('')}</div>
        <div class="pd-body" data-pbody></div>${o.extra || ''}`,
      actions: [{ label: 'Back', cls: 'ghost' }, { label: 'Payment received', cls: 'ok', onClick: (mm) => confirm(mm) }],
    });
    const okBtn = m.foot.lastChild;
    function draw() {
      const box = $('[data-pbody]', m.el), a = o.amount;
      if (method === 'cash') {
        const sugg = [a, Math.ceil(a / 5000) * 5000, Math.ceil(a / 10000) * 10000, Math.ceil(a / 50000) * 50000, 200000].filter((v, i, arr) => v >= a && arr.indexOf(v) === i).slice(0, 5);
        box.innerHTML = `<label class="field"><span>Cash received (₹)</span><input class="in big" inputmode="decimal" value="${(a / 100).toFixed(0)}" data-recv></label>
          <div class="pd-quick">${sugg.map((v) => `<button type="button" class="btn light sm" data-quick="${v}">${D.money(v)}</button>`).join('')}</div>
          <div class="pd-change"><span>Change to return</span><b class="money" data-change>₹0</b></div>`;
        const inp = $('[data-recv]', box), ch = $('[data-change]', box);
        const upd = () => { const r = Math.round((parseFloat(inp.value) || 0) * 100); ch.textContent = r < a ? `${D.money(a - r)} short` : D.money(r - a); ch.parentNode.classList.toggle('short', r < a); };
        inp.oninput = upd; upd(); setTimeout(() => { if (inp.isConnected) { inp.focus(); inp.select(); } }, 40);
        okBtn.textContent = 'Cash received';
      } else if (method === 'upi') {
        const link = upiLink(s, a, o.ref);
        box.innerHTML = `<div class="upi-box"><div class="qr">${QR.svg(link, { margin: 1, dark: '#1C1A17' })}</div><b>Guest scans to pay ${D.money(a)}</b><span class="muted">UPI ID ${esc(s.upiId)} · reference ${esc(o.ref)}</span></div>
          <div class="testnote">${icon('info', 'sm')}<span>Confirm only after the payment shows in your UPI app or soundbox.</span></div>
          <label class="field"><span>UPI reference <small>optional</small></span><input class="in" data-uref placeholder="12-digit UTR"></label>`;
        okBtn.textContent = 'UPI received';
      } else {
        box.innerHTML = `<p class="muted" style="margin:2px 0 14px">Take the payment on your card machine, then record it here.</p>
          <label class="field"><span>Last 4 digits of the card <small>optional</small></span><input class="in" inputmode="numeric" maxlength="4" data-l4></label>`;
        okBtn.textContent = 'Card payment done';
      }
    }
    function confirm(mm) {
      const pay = { method, status: 'paid', at: Date.now(), by: 'staff' };
      if (method === 'cash') { const recv = Math.round((parseFloat($('[data-recv]', mm.el).value) || 0) * 100); if (recv < o.amount) { toast('Cash received is less than the total', 'warn'); return false; } pay.received = recv; pay.change = recv - o.amount; }
      if (method === 'upi') pay.ref = ($('[data-uref]', mm.el).value || '').trim() || o.ref;
      if (method === 'card') { pay.last4 = ($('[data-l4]', mm.el).value || '').replace(/\D/g, '').slice(-4); pay.ref = 'POS'; }
      return o.onDone(pay, mm);
    }
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pm2]'); if (b) { method = b.dataset.pm2; $$('[data-pm2]', m.el).forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(); return; }
      const q = e.target.closest('[data-quick]'); if (q) { const inp = $('[data-recv]', m.el); inp.value = (+q.dataset.quick / 100).toFixed(0); inp.oninput(); }
    });
    m.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-recv],[data-uref],[data-l4]')) { e.preventDefault(); okBtn.click(); } });
    draw();
    return m;
  }
  function collect(id) {
    const o = S().orders.find((x) => x.id === id); if (!o) return;
    const p = o.pay || {};
    if (paid(o)) { toast(`Token ${o.token || id} is already paid`); return; }
    if (p.status === 'pending') {
      modal({
        title: `Confirm UPI for token ${o.token || id}`,
        body: `<p class="muted" style="margin-top:0">The guest says they paid <b class="money">${D.money(o.total)}</b> by UPI${p.ref ? ` with reference <b>${esc(p.ref)}</b>` : ''}. Check your UPI app or soundbox before confirming.</p>`,
        actions: [
          { label: 'Not received', cls: 'ghost danger', onClick: async () => { await D.api.patchOrder(o.id, { pay: Object.assign({}, p, { status: 'unpaid', claimed: false }) }); toast('Marked as not paid. The guest can pay at the counter.', 'warn'); } },
          { label: 'Collect another way', cls: 'ghost', onClick: () => { setTimeout(() => payFor(o), 40); } },
          { label: 'UPI received', cls: 'ok', onClick: () => markPaid(o, Object.assign({}, p, { status: 'paid', at: Date.now(), by: 'staff' })) },
        ],
      });
      return;
    }
    payFor(o);
  }
  function payFor(o) {
    const serve = o.status === 'ready';
    payDialog({
      amount: o.total, ref: o.id, title: `Token ${o.token || '–'} · ${whereOf(o)}`,
      extra: serve ? `<label class="row-sw"><span>Also mark as ${doneWord(o).toLowerCase()}</span><span class="switch"><input type="checkbox" data-alsoserve checked></span></label>` : '',
      onDone: (pay, mm) => { const cb = $('[data-alsoserve]', mm.el); return markPaid(o, pay, serve && cb && cb.checked); },
    });
  }
  async function markPaid(o, pay, alsoServe) {
    const patch = { pay };
    if (alsoServe) { patch.status = 'served'; patch.log = [...(o.log || []), { s: 'served', at: Date.now() }]; }
    try { await D.api.patchOrder(o.id, patch); } catch (e) { return false; }
    const fresh = Object.assign({}, o, patch), guest = hasApp(o);
    if (pay.change) { setTimeout(() => receiptDialog(fresh, pay.change), 60); return true; }
    toast(`Token ${o.token || o.id} paid${guest ? '. The bill is in the guest’s app.' : ''}`, 'ok', 4500, { label: 'Bill', onClick: () => receiptDialog(fresh) });
    return true;
  }
  function receiptDialog(o, change) {
    const isPaid = paid(o);
    return modal({
      title: isPaid ? `Bill ${o.id}` : `Token ${o.token || ''} sent to the kitchen`, cls: 'receipt-dialog',
      body: `<div class="rd-tok"><span class="tok-big"><small>Token</small><b>${esc(o.token || '–')}</b></span><span class="grow"><b>${esc(whereOf(o))}</b><small>${isPaid ? `Paid by ${esc(PAY[o.pay.method] || 'card')}` : `Collect ${D.money(o.total)} later. It waits in Orders under To pay.`}</small>${o.custName || o.phone ? `<small>${esc(o.custName || 'Guest')}${o.phone ? ' · ' + esc(mask(o.phone)) : ''}${o.stamps ? ` · ${isPaid ? `${plural(o.stamps, 'stamp')} added` : `earns ${plural(o.stamps, 'stamp')} once paid`}` : ''}${o.stampUse ? ' · reward used' : ''}${o.earn ? ` · earns ${esc(o.earn)} points` : ''}</small>` : ''}</span></div>
        ${change ? `<div class="banner ok">${icon('cash')}<span>Return change of <b class="money">${D.money(change)}</b></span></div>` : ''}
        ${isPaid ? Invoice.lines(o) : ''}`,
      actions: [
        { label: 'Kitchen ticket', icon: UI.canPrint() ? 'print' : 'download', cls: 'ghost', close: false, onClick: () => kot(o) },
        ...(isPaid ? [{ label: UI.canPrint() ? 'Print bill' : 'Download bill', icon: UI.canPrint() ? 'print' : 'download', cls: 'ghost', close: false, onClick: () => printBill(o) }] : []),
        { label: 'Done', cls: '' },
      ],
    });
  }

  /* ---------------- counter billing (POS) ---------------- */
  const posVisible = () => S().menu.filter(D.visible);
  const posDelOn = () => set().delivery !== false;
  // "3 vada", "3x vada" or "vada x3" adds three at once
  function posQuery() {
    const q = pos.q.trim();
    let m = q.match(/^(\d{1,2})\s*(?:[x×*]\s+|\s+|(?=[^\d\s]))(.+)$/i);
    if (m) return { n: Math.min(50, +m[1] || 1), text: m[2].trim() };
    m = q.match(/^(.*?\S)(?:\s+[x×*]|\s*[×*])\s*(\d{1,2})$/i);
    if (m) return { n: Math.min(50, +m[2] || 1), text: m[1].trim() };
    return { n: 1, text: q };
  }
  // the dish Enter adds: the one picked with the arrow keys, else the first match of a search
  function posTarget(list) {
    const ok = list.filter((d) => status(d).ok);
    return ok.find((d) => d.id === posHiId) || (pos.q.trim() ? ok[0] : null) || null;
  }
  function posFiltered() {
    const ql = posQuery().text.toLowerCase();
    return posVisible().filter((d) => (ql ? `${d.name} ${d.category} ${(d.tags || []).join(' ')}`.toLowerCase().includes(ql) : pos.cat === 'All' || d.category === pos.cat));
  }
  function posLines() {
    const out = [];
    for (const l of pos.lines) {
      const d = X().menuById[l.id]; if (!d) continue;
      out.push({ key: l.key, id: d.id, name: d.name, price: D.lineUnit(d, l.ex), base: d.price, qty: l.qty, note: l.note || '', veg: d.veg, model: d.model, ex: D.pickExtras(d, l.ex).map((x) => ({ id: x.id, name: x.name, price: x.price })) });
    }
    return out;
  }
  function posCustomer() {
    const ph = D.cleanPhone(pos.phone); if (!ph) return null;
    const c = (S().customers || []).find((x) => x.phone === ph) || null;
    const mine = G().orders.filter((o) => o.phone === ph);
    return { phone: ph, name: (c && c.name) || ((mine.find((o) => o.custName) || {}).custName) || '', known: !!c, c, prev: mine.filter(sales).length,
      pts: D.points(ph, mine, set()), card: D.card(ph, mine, set(), (c && c.stampAdj) || []) };
  }
  function posBill() {
    const lines = posLines(), s = set(), cu = posCustomer();
    const sub = lines.reduce((a, l) => a + Math.round(l.price * 100) * l.qty, 0);
    const redeem = cu && pos.usePts ? D.redeemable(cu.pts.balance, sub, s) : 0;
    const rew = cu && pos.useRew && D.stampOn(s) && cu.card.ready > 0 ? D.rewardOff(sub - redeem * 100, s) : 0;
    const manual = pos.discMode === 'pct' ? Math.round((sub * Math.min(100, Math.max(0, parseFloat(pos.disc) || 0))) / 100) : Math.round(Math.max(0, parseFloat(pos.disc) || 0) * 100);
    const del = pos.type === 'delivery' && posDelOn(), fee = del && sub > 0 ? D.deliveryFee(sub, s) : 0;
    const b = D.bill(lines, { rate: s.gstRate, incl: s.taxInclusive, disc: redeem || rew ? redeem * 100 + rew : manual, fee });
    b.redeem = redeem; b.stampOff = rew; b.stampUse = rew ? 1 : 0; b.freeDel = del && !fee && sub > 0;
    return b;
  }
  const posCount = () => pos.lines.reduce((a, l) => a + l.qty, 0);
  function billing() {
    const vis = posVisible(), cats = ['All', ...new Set(vis.map((d) => d.category))];
    if (!cats.includes(pos.cat)) pos.cat = 'All';
    return `<div class="pos">
      <section class="pos-l" aria-label="Dishes">
        <div class="pos-tools"><label class="s-search">${icon('search')}<input type="search" placeholder="Search dishes" value="${esc(pos.q)}" data-pq aria-label="Search dishes" autocomplete="off"><kbd>/</kbd></label></div>
        <div class="pos-cats" role="group" aria-label="Categories">${cats.map((c) => `<button data-pc="${esc(c)}" aria-pressed="${pos.cat === c && !pos.q.trim()}"><span>${esc(c)}</span><small>${c === 'All' ? vis.length : vis.filter((d) => d.category === c).length}</small></button>`).join('')}</div>
        <div class="tiles" data-tiles>${tilesHtml()}</div>
      </section>
      <aside class="pos-r" data-ticket aria-label="Current bill">${ticketHtml()}</aside>
      <button class="pos-jump" data-a="jump" ${posCount() ? '' : 'hidden'}>${jumpHtml()}</button>
    </div>`;
  }
  const jumpHtml = () => `${icon('receipt', 'sm')}<span class="grow">Current bill · ${plural(posCount(), 'item')}</span><b class="money">${D.money(posBill().total)}</b>`;
  function tilesHtml() {
    const list = posFiltered(), pq = posQuery(), hi = posTarget(list);
    if (!list.length) return emptyBox('search', 'No dishes match', pos.q ? 'Try another word.' : 'Dishes switched to out of stock are hidden. Turn them back on under Stock in/out.');
    return list.map((d) => {
      const s = status(d), q = pos.lines.filter((l) => l.id === d.id).reduce((a, l) => a + l.qty, 0), on = !!hi && hi.id === d.id;
      return `<button class="tile${s.ok ? '' : ' off'}${q ? ' in' : ''}${on ? ' hi' : ''}" data-padd="${esc(d.id)}" ${s.ok ? '' : 'aria-disabled="true"'} aria-label="${esc(d.name)}, ${D.rupees(d.price)}${q ? `, ${q} in the bill` : ''}">
        <span class="tile-img">${Viewer.pic(d)}</span>${q ? `<b class="tile-q">${q}</b>` : ''}${on && pq.n > 1 ? `<b class="tile-go">+${pq.n}</b>` : ''}
        <span class="tile-n">${vmark(d.veg, D.isEgg(d))}<span>${esc(d.name)}</span></span>
        <span class="tile-f"><span class="money">${D.rupees(d.price)}</span>${s.ok ? (s.low ? `<small class="low">${s.portions} left</small>` : '') : `<small class="why">${esc(s.short || s.label)}</small>`}</span></button>`;
    }).join('');
  }
  const sumRows = (b) => `<div><span>Item total</span><span>${D.money(b.sub, true)}</span></div>
    ${D.discParts(b).map(([t, v]) => `<div class="good"><span>${esc(t)}</span><span>−${D.money(v, true)}</span></div>`).join('')}
    ${b.fee ? `<div><span>Delivery charge</span><span>${D.money(b.fee, true)}</span></div>` : b.freeDel ? '<div class="good"><span>Delivery</span><span>Free</span></div>' : ''}
    ${b.incl ? `<div class="sub"><span>Includes GST ${b.rate}%</span><span>${D.money(b.cgst + b.sgst, true)}</span></div>` : `<div class="sub"><span>CGST ${b.rate / 2}%</span><span>${D.money(b.cgst, true)}</span></div><div class="sub"><span>SGST ${b.rate / 2}%</span><span>${D.money(b.sgst, true)}</span></div>`}
    ${b.round ? `<div class="sub"><span>Round off</span><span>${b.round > 0 ? '+' : '−'}${D.money(Math.abs(b.round), true)}</span></div>` : ''}
    <div class="tot"><span>Total</span><span>${D.money(b.total)}</span></div>`;
  const TYPES = [['dine-in', 'dine', 'Dine-in'], ['takeaway', 'takeaway', 'Takeaway'], ['delivery', 'scooter', 'Delivery']];
  // the address this phone number last had an order delivered to
  function lastAddr(ph) {
    const o = S().orders.filter((x) => x.phone === ph && x.type === 'delivery' && x.addr).sort((a, b) => b.createdAt - a.createdAt)[0];
    return o ? D.addrText(o.addr) : '';
  }
  function ticketHtml() {
    if (pos.type === 'delivery' && !posDelOn()) pos.type = 'takeaway';
    const lines = posLines(), b = posBill(), s = set(), n = s.tables || 12, cu = posCustomer(), items = posCount(), del = pos.type === 'delivery';
    if (!lines.length) posPay = null;
    const canPts = cu && s.loyalty !== false ? D.redeemable(cu.pts.balance, b.sub, s) : 0;
    const phoneHint = del ? 'Guest phone' : D.stampOn(s) ? 'Guest phone, for the stamp card' : s.loyalty !== false ? 'Guest phone, for points' : 'Guest phone (optional)';
    const last = del && cu && !String(pos.addr || '').trim() ? lastAddr(cu.phone) : '';
    return `<div class="tk-head"><div class="grow"><h2>Current bill</h2><small>${items ? plural(items, 'item') : 'No items yet'}</small></div>${lines.length ? `<button class="btn xs ghost" data-a="phold" title="Keep this bill aside and start another">${icon('pause', 'sm')}Hold</button><button class="btn xs ghost" data-a="pclear">Clear</button>` : ''}</div>
      ${heldHtml()}
      <div class="seg full" role="group" aria-label="Order type">${TYPES.filter(([k]) => k !== 'delivery' || posDelOn()).map(([k, ic, l]) => `<button data-pt="${k}" aria-pressed="${pos.type === k}">${icon(ic, 'sm')}${l}</button>`).join('')}</div>
      <div class="tk-meta">${pos.type === 'dine-in' ? `<select class="in sm" data-ptable aria-label="Table"><option value="">No table</option>${Array.from({ length: n }, (_, i) => `<option value="${i + 1}" ${+pos.table === i + 1 ? 'selected' : ''}>Table ${i + 1}</option>`).join('')}</select>` : ''}
        ${del ? `<label class="tk-phone">${icon('user', 'sm')}<input data-pname maxlength="40" placeholder="Guest name" value="${esc(pos.name)}" aria-label="Guest name" autocomplete="off"></label>` : ''}
        <label class="tk-phone">${icon('phone', 'sm')}<input data-pphone type="tel" inputmode="numeric" maxlength="14" placeholder="${phoneHint}" value="${esc(pos.phone)}" aria-label="Guest phone number" autocomplete="off"></label></div>
      ${del ? `<label class="tk-addr">${icon('pin', 'sm')}<textarea data-paddr rows="2" maxlength="160" placeholder="Delivery address: flat, street, area, landmark" aria-label="Delivery address">${esc(pos.addr)}</textarea></label>
        ${last ? `<button class="tk-last" data-a="plast">${icon('history', 'sm')}<span class="grow">Last address: <b>${esc(last)}</b></span><span class="tk-use">Use</span></button>` : ''}` : ''}
      ${cu ? `<div class="tk-cust">${icon('user', 'sm')}<span class="grow">${custLine(cu)}</span>${cu.known || cu.prev ? `<button class="btn xs ghost" data-cust="${esc(cu.phone)}">Profile</button>` : ''}</div>${cu.c && cu.c.note ? `<div class="tk-pref">${icon('info', 'sm')}<span>${esc(cu.c.note)}</span></div>` : ''}` : ''}
      <div class="tk-lines">${lines.length ? lines.map((l) => `<div class="tl"><button class="tl-n" data-pedit="${esc(l.key)}" title="Add-ons and note">${vmark(l.veg)}<span><b>${esc(l.name)}</b>${l.ex.length ? `<small>+ ${esc(l.ex.map((x) => x.name).join(', '))}</small>` : ''}${l.note ? `<small class="note">${esc(l.note)}</small>` : ''}<small class="u">${D.rupees(l.price)} each</small></span></button>
          <div class="stepper sm"><button data-pdec="${esc(l.key)}" aria-label="One less ${esc(l.name)}">${icon('minus', 'sm')}</button><span>${l.qty}</span><button data-pinc="${esc(l.key)}" aria-label="One more ${esc(l.name)}">${icon('plus', 'sm')}</button></div>
          <b class="money tl-a">${D.money(Math.round(l.price * 100) * l.qty)}</b></div>`).join('') : `<div class="tk-empty">${icon('register', 'lg')}<b>Tap a dish to start a bill</b><span>Press / to search. Type 2 vada to add two.</span></div>`}</div>
      <div class="tk-bottom">${posPay ? payHtml(b) : !lines.length && posDone ? doneHtml() : `
        ${cu && D.stampOn(s) && cu.card.ready ? `<label class="pts-row st-row rew">${icon('gift')}<span class="grow"><b>Use the stamp card reward, up to ${D.rupees(s.stampValue)} off</b><small>${esc(s.stampReward || 'The guest’s card is full')}${cu.card.ready > 1 ? ` · ${cu.card.ready} rewards ready` : ''}</small></span><span class="switch"><input type="checkbox" data-prew ${pos.useRew ? 'checked' : ''} aria-label="Use the stamp card reward"></span></label>` : ''}
        ${canPts ? `<label class="pts-row">${icon('ticket')}<span class="grow"><b>Use ${canPts} points, save ${D.rupees(canPts)}</b><small>${cu.pts.balance} points available</small></span><span class="switch"><input type="checkbox" data-ppts ${pos.usePts ? 'checked' : ''} aria-label="Use points"></span></label>` : ''}
        <div class="tk-disc"><span>${icon('spark', 'sm')}Discount</span><input class="in sm" inputmode="decimal" placeholder="0" value="${esc(pos.disc)}" data-pdisc ${b.redeem || b.stampOff ? 'disabled' : ''} aria-label="Discount"><div class="seg sm"><button data-pdm="pct" aria-pressed="${pos.discMode === 'pct'}" aria-label="Percent">%</button><button data-pdm="amt" aria-pressed="${pos.discMode === 'amt'}" aria-label="Rupees">₹</button></div></div>
        <div class="sum" data-ptot>${sumRows(b)}</div>
        <div data-pst>${stampHint(b, cu, lines.length)}</div>
        <div class="tk-pay">${['cash', 'upi', 'card'].map((k) => `<button class="btn pay-${k}" data-pay="${k}" ${lines.length ? '' : 'disabled'}>${icon(k)}<span>${PAY[k]}</span></button>`).join('')}</div>
        <button class="btn ghost block tk-later" data-pay="later" ${lines.length ? '' : 'disabled'}>${icon('clock', 'sm')}${del ? 'Send to kitchen, pay on delivery' : 'Send to kitchen, pay later'}</button>
        <p class="tk-keys">${icon('keyboard', 'sm')}<span><kbd>/</kbd> search · <kbd>↓</kbd> pick · <kbd>Enter</kbd> add · <kbd>Ctrl</kbd> + <kbd>Enter</kbd> pay</span></p>`}
      </div>`;
  }
  // paying in the bill panel: cash with the change, the UPI QR code, or the card machine
  const recvOf = (a) => (!posPay || String(posPay.recv).trim() === '' ? a : Math.round((parseFloat(posPay.recv) || 0) * 100));
  const changeHtml = (r, a) => (r < a ? `<span>Short by</span><b class="money">${D.money(a - r)}</b>` : `<span>Change to return</span><b class="money">${D.money(r - a)}</b>`);
  function payHtml(b) {
    const s = set(), m = posPay.method, a = b.total;
    let body;
    if (m === 'cash') {
      const r = recvOf(a), sugg = [a, ...[5000, 10000, 20000, 50000, 100000, 200000].map((st) => Math.ceil(a / st) * st)].filter((v, i, arr) => v >= a && arr.indexOf(v) === i).slice(0, 4);
      body = `<label class="tp-recv"><span>Cash received</span><span class="tp-in"><i>₹</i><input data-precv inputmode="decimal" autocomplete="off" placeholder="${(a / 100).toFixed(0)}" value="${esc(posPay.recv)}" aria-label="Cash received in rupees"></span></label>
        <div class="tp-quick">${sugg.map((v, i) => `<button type="button" class="btn light xs" data-pquick="${v}">${i === 0 ? 'Exact' : D.money(v)}</button>`).join('')}</div>
        <div class="pd-change${r < a ? ' short' : ''}" data-pchange>${changeHtml(r, a)}</div>`;
    } else if (m === 'upi') {
      body = `<div class="tp-upi"><div class="qr">${QR.svg(upiLink(s, a, posPay.ref), { margin: 1, dark: '#1C1A17' })}</div><div class="grow"><b>Guest scans to pay ${D.money(a)}</b><small>Confirm once it shows in your UPI app or soundbox.</small><input class="in sm" data-puref placeholder="UPI reference, optional" value="${esc(posPay.uref)}" aria-label="UPI reference, optional" autocomplete="off"></div></div>`;
    } else {
      body = `<div class="tp-card"><p>Take ${D.money(a)} on the card machine, then confirm here.</p><input class="in sm" data-pl4 inputmode="numeric" maxlength="4" placeholder="Last 4 digits of the card, optional" value="${esc(posPay.l4)}" aria-label="Last 4 digits of the card, optional" autocomplete="off"></div>`;
    }
    return `<div class="tk-co">
      <div class="tp-head"><button class="icon-b" data-a="pback" aria-label="Back to the bill" title="Back to the bill">${icon('back', 'sm')}</button><span class="grow"><small>To collect</small><b class="money">${D.money(a)}</b></span>${b.disc ? `<small class="tp-off">${D.money(b.disc)} off</small>` : ''}</div>
      <div class="seg full tp-m" role="group" aria-label="Payment method">${['cash', 'upi', 'card'].map((k) => `<button data-ppm="${k}" aria-pressed="${k === m}">${icon(k, 'sm')}${PAY[k]}</button>`).join('')}</div>
      ${body}
      <button class="btn block pay-${m} tp-ok" data-a="pconfirm">${icon('check', 'sm')}${m === 'cash' ? 'Cash received' : m === 'upi' ? 'UPI received' : 'Card payment done'}</button>
      <p class="tk-keys"><kbd>Enter</kbd> confirm · <kbd>Esc</kbd> back to the bill</p>
    </div>`;
  }
  // the bill just finished: token, payment and change, then print, kitchen ticket and WhatsApp
  function doneHtml() {
    const o = S().orders.find((x) => x.id === posDone.id) || posDone.o, isPaid = paid(o), ch = isPaid ? posDone.change : 0, del = o.type === 'delivery';
    const who = o.custName || o.phone ? `${esc(o.custName || 'Guest')}${o.phone ? ' · ' + esc(mask(o.phone)) : ''}` : '';
    const loyal = o.phone ? [o.stamps ? (isPaid ? `${plural(o.stamps, 'stamp')} added` : `earns ${plural(o.stamps, 'stamp')} once paid`) : '', o.stampUse ? 'reward used' : '', o.earn ? (isPaid ? `${o.earn} points earned` : `earns ${o.earn} points`) : ''].filter(Boolean).join(' · ') : '';
    const pr = UI.canPrint() ? 'print' : 'download';
    return `<div class="tk-done" role="status">
      <div class="td-top"><span class="tok-big"><small>Token</small><b>${esc(o.token || '–')}</b></span>
        <span class="grow"><b>${isPaid ? `Paid ${D.money(o.total)}` : o.status === 'cancelled' ? 'Cancelled' : 'Sent to the kitchen'}</b>
          <small>${isPaid ? esc(Invoice.payLabel(o)) : `Collect ${D.money(o.total)} ${del ? 'on delivery' : 'later'}`} · ${esc(whereOf(o))}</small>
          ${who ? `<small>${who}${loyal ? ` · ${loyal}` : ''}</small>` : ''}</span>
        <button class="icon-b" data-a="pnext" aria-label="Close" title="Close">${icon('x', 'sm')}</button></div>
      ${del && o.addr ? `<p class="td-addr">${icon('pin', 'sm')}<span>${esc(D.addrText(o.addr))}</span></p>` : ''}
      ${ch ? `<div class="td-change">${icon('cash')}<span class="grow">Return change</span><b class="money">${D.money(ch)}</b></div>` : ''}
      <div class="td-acts">${isPaid ? `<button class="btn light sm" data-pdo="bill">${icon(pr, 'sm')}${UI.canPrint() ? 'Print bill' : 'Bill'}</button>` : o.status !== 'cancelled' ? `<button class="btn ok sm" data-collect="${esc(o.id)}">${icon('cash', 'sm')}Take payment</button>` : ''}
        <button class="btn light sm" data-pdo="kot">${icon(pr, 'sm')}Kitchen ticket</button>
        ${isPaid && o.phone ? `<a class="btn light sm" href="https://wa.me/91${esc(o.phone)}?text=${encodeURIComponent(billText(o))}" target="_blank" rel="noopener">${icon('chat', 'sm')}WhatsApp bill</a>` : ''}</div>
    </div>`;
  }
  // the bill as a WhatsApp message
  function billText(o) {
    const s = set(), r = (p) => D.money(p, true);
    return [`*${s.name}*`, `Bill ${o.inv || o.id} · Token ${o.token || '–'}`, `${D.dateShort(o.createdAt)}, ${D.time12(o.createdAt)} · ${whereOf(o)}`, '',
      ...(o.items || []).map((l) => `${l.qty} x ${l.name}${(l.ex || []).length ? ` (+ ${l.ex.map((x) => x.name).join(', ')})` : ''}  ${r(Math.round(l.price * 100) * l.qty)}`), '',
      `Item total ${r(o.sub)}`, ...D.discParts(o).map(([t, v]) => `${t} −${r(v)}`), ...(o.fee ? [`Delivery charge ${r(o.fee)}`] : []),
      ...(o.incl ? [`Includes GST ${o.rate}% ${r(o.cgst + o.sgst)}`] : [`CGST ${o.rate / 2}% ${r(o.cgst)}`, `SGST ${o.rate / 2}% ${r(o.sgst)}`]),
      ...(o.round ? [`Round off ${o.round > 0 ? '+' : '−'}${r(Math.abs(o.round))}`] : []), `*Total ${D.money(o.total)}*`, `Paid by ${Invoice.payLabel(o)}`, '',
      `GSTIN ${s.gstin} · FSSAI ${s.fssai}`, `Thank you for visiting ${s.name}!`].join('\n');
  }
  // bills on hold: tap one to bring it back
  const holdName = (h) => (h.type === 'delivery' ? 'Delivery' : h.type === 'takeaway' ? 'Takeaway' : h.table ? `Table ${h.table}` : 'Dine-in') + (String(h.name || '').trim() ? ` · ${String(h.name).trim()}` : D.cleanPhone(h.phone) ? ` · ${mask(D.cleanPhone(h.phone))}` : '');
  function heldHtml() {
    const list = heldBills(); if (!list.length) return '';
    return `<div class="tk-held" role="group" aria-label="Bills on hold"><span class="th-l">${icon('pause', 'sm')}On hold</span>${list.map((h) => {
      const n = h.lines.reduce((a, l) => a + (+l.qty || 0), 0), sub = h.lines.reduce((a, l) => { const d = X().menuById[l.id]; return a + (d ? Math.round(D.lineUnit(d, l.ex) * 100) * (+l.qty || 0) : 0); }, 0);
      return `<span class="th"><button class="th-b" data-presume="${esc(h.id)}" title="Bring this bill back"><b>${esc(holdName(h))}</b><small>${plural(n, 'item')} · ${D.money(sub)}</small></button><button class="th-x" data-pdrop="${esc(h.id)}" aria-label="Discard the bill on hold for ${esc(holdName(h))}" title="Discard">${icon('x', 'sm')}</button></span>`;
    }).join('')}</div>`;
  }
  const snapBill = () => ({ id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: Date.now(), lines: pos.lines, type: pos.type, table: pos.table, phone: pos.phone, name: pos.name, addr: pos.addr, disc: pos.disc, discMode: pos.discMode, usePts: pos.usePts, useRew: pos.useRew });
  const loadBill = (h) => Object.assign(pos, BLANK(), { lines: h.lines, type: h.type || 'dine-in', table: h.table || '', phone: h.phone || '', name: h.name || '', addr: h.addr || '', disc: h.disc || '', discMode: h.discMode || 'pct', usePts: !!h.usePts, useRew: !!h.useRew });
  function posHold() {
    if (!pos.lines.length) return;
    const h = snapBill();
    saveHeld([h, ...heldBills()]);
    Object.assign(pos, BLANK()); posPay = null; posDone = null; posHiId = ''; savePos(); refreshPos();
    toast(`${holdName(h)} is on hold. Tap it at the top of the bill to bring it back.`, 'info', 3600);
  }
  function posResume(id) {
    const list = heldBills(), h = list.find((x) => x.id === id); if (!h) { refreshPos(); return; }
    const rest = list.filter((x) => x !== h), swap = pos.lines.length ? snapBill() : null;
    saveHeld(swap ? [swap, ...rest] : rest);
    loadBill(h); posPay = null; posDone = null; posHiId = ''; savePos(); refreshPos();
    if (swap) toast(`${holdName(swap)} went on hold in its place`, 'info', 3000);
  }
  async function posDrop(id) {
    const h = heldBills().find((x) => x.id === id); if (!h) return;
    if (!(await confirmBox(`Discard the bill on hold for ${holdName(h)}? Nothing from it went to the kitchen.`, { title: 'Discard this bill?', ok: 'Discard', danger: true }))) return;
    saveHeld(heldBills().filter((x) => x.id !== id)); refreshPos();
  }
  // the guest on the bill: name, stamp card, points
  function custLine(cu) {
    const s = set(), cd = cu.card, bits = [];
    if (!cu.known && !cu.prev) return `<b>New guest</b> · ${D.stampOn(s) ? 'stamps' : 'points'} are saved to this number`;
    if (D.stampOn(s)) bits.push(`${cd.stamps} of ${cd.goal} stamps${cd.ready ? ` · <span class="rw">${plural(cd.ready, 'reward')} ready</span>` : ''}`);
    if (s.loyalty !== false) bits.push(`${cu.pts.balance} points`);
    if (!bits.length) bits.push(plural(cu.prev, 'visit'));
    return `<b>${esc(cu.name || 'Guest')}</b> · ${bits.join(' · ')}`;
  }
  // what this bill earns on the stamp card, and how much more earns the next stamp
  function stampHint(b, cu, n) {
    const s = set(); if (!D.stampOn(s) || !n) return '';
    const earn = D.stampsFor(b.total, s), gap = D.stampGap(b.total, s), more = gap ? `${D.money(gap)} more for ${earn ? 'another' : 'a'} stamp` : '';
    if (!cu) return earn ? `<p class="tk-stamp">${icon('stamp', 'sm')}<span>Add the guest’s phone to give ${plural(earn, 'stamp')}</span></p>` : '';
    return `<p class="tk-stamp${earn ? ' on' : ''}">${icon('stamp', 'sm')}<span>${earn ? `This bill earns ${plural(earn, 'stamp')}` : 'No stamp on this bill yet'}${more ? ` · ${more}` : ''}</span></p>`;
  }
  // redraw a part while keeping the cursor in the field being typed in
  function keepFocus(box, fn) {
    const a = document.activeElement, keys = ['data-pphone', 'data-pdisc', 'data-pq', 'data-pname', 'data-paddr', 'data-precv', 'data-puref', 'data-pl4'];
    const k = a && box.contains(a) ? keys.find((x) => a.hasAttribute(x)) : null;
    let at = null; try { at = k ? a.selectionStart : null; } catch (e) { at = null; }
    fn();
    if (k) { const b = $(`[${k}]`, box); if (b) { b.focus(); try { if (at != null) b.setSelectionRange(at, at); } catch (e) { /* ignore */ } } }
  }
  function refreshPos() {
    if (page !== 'pos' || !root || !unlocked) return;
    const t = $('[data-ticket]', root); if (t) keepFocus(t, () => { t.innerHTML = ticketHtml(); });
    const g = $('[data-tiles]', root); if (g) g.innerHTML = tilesHtml();
    const j = $('.pos-jump', root); if (j) { j.hidden = !posCount(); j.innerHTML = jumpHtml(); }
  }
  function refreshTotals() {
    const b = posBill(), t = $('[data-ptot]', root); if (t) t.innerHTML = sumRows(b);
    const st = $('[data-pst]', root); if (st) st.innerHTML = stampHint(b, posCustomer(), pos.lines.length);
    const j = $('.pos-jump', root); if (j) j.innerHTML = jumpHtml();
  }
  // adds n portions, as many as the stock allows, and returns how many went in
  function posAdd(id, note = '', ex = [], n = 1) {
    const d = X().menuById[id]; if (!d) return 0;
    const s = status(d); if (!s.ok) { toast(`${d.name}: ${s.label}`, 'warn'); return 0; }
    const key = D.lineKey(id, note, ex);
    let added = 0;
    for (; added < n; added++) {
      const reserve = D.consumption(pos.lines, X().menuById);
      if (!D.dishStatus(d, X().stockMap, set(), new Date(), reserve).ok) { toast(added ? `Added ${added}. Not enough stock for more ${d.name}` : `Not enough stock for another ${d.name}`, 'warn'); break; }
      const out = D.pickExtras(d, ex).find((x) => !D.extraOk(x, X().stockMap, reserve));
      if (out) { toast(`${out.name} has run out`, 'warn'); break; }
      const l = pos.lines.find((x) => x.key === key);
      if (l) l.qty += 1; else pos.lines.push({ key, id, qty: 1, note: String(note || '').trim(), ex: D.exIds(ex) });
    }
    if (added) { posDone = null; savePos(); refreshPos(); }
    return added;
  }
  // Enter in the search adds the picked dish, or the first match, as many as typed ("3 vada")
  function posEnter(input) {
    const d = posTarget(posFiltered());
    if (!d) { if (pos.q.trim()) toast('No dish matches that', 'warn', 1800); return; }
    if (posAdd(d.id, '', [], posQuery().n)) { pos.q = ''; input.value = ''; posHiId = ''; refreshPos(); }
  }
  // the arrow keys pick a tile while the cursor is in the search
  function posMove(dir) {
    const list = posFiltered(), ok = list.filter((d) => status(d).ok); if (!ok.length) return;
    const cur = posTarget(list), i = cur ? ok.findIndex((d) => d.id === cur.id) : -1;
    posHiId = ok[i < 0 ? (dir > 0 ? 0 : ok.length - 1) : (i + dir + ok.length) % ok.length].id;
    const g = $('[data-tiles]', root); if (g) g.innerHTML = tilesHtml();
    const el = $('.tile.hi', root); if (el) el.scrollIntoView({ block: 'nearest' });
  }
  function posBump(key, n) {
    const l = pos.lines.find((x) => x.key === key); if (!l) return;
    if (n > 0) { posAdd(l.id, l.note, l.ex); return; }
    l.qty += n; if (l.qty <= 0) pos.lines = pos.lines.filter((x) => x !== l);
    savePos(); refreshPos();
  }
  // a line's add-ons, note and quantity
  function lineEditor(key) {
    const l = pos.lines.find((x) => x.key === key); if (!l) return;
    const d = X().menuById[l.id]; if (!d) return;
    let ex = l.ex.slice(), note = l.note || '', n = l.qty;
    const others = pos.lines.filter((x) => x !== l), r = D.consumption(others, X().menuById);
    const m = modal({
      title: d.name,
      body: `${(d.extras || []).length ? `<h3 class="sheet-sub" style="margin-top:0">Add-ons</h3><div class="ds-ex">${d.extras.map((x) => { const okx = D.extraOk(x, X().stockMap, r); return `<label class="exrow${okx ? '' : ' off'}"><input type="checkbox" data-lx="${esc(x.id)}" ${ex.includes(x.id) ? 'checked' : ''} ${okx || ex.includes(x.id) ? '' : 'disabled'}><span class="grow">${esc(x.name)}${okx ? '' : ' <small>Out of stock</small>'}</span><span class="money">${x.price ? '+' + D.rupees(x.price) : 'Free'}</span></label>`; }).join('')}</div>` : '<p class="muted" style="margin-top:0">This dish has no add-ons.</p>'}
        <label class="field" style="margin-top:14px"><span>Note for the kitchen</span><input class="in" maxlength="80" value="${esc(note)}" data-ln placeholder="Less sugar, no onion, extra hot"></label>
        <div class="row"><span class="grow muted">Quantity</span><div class="stepper"><button data-lq="-1" aria-label="One less">${icon('minus', 'sm')}</button><span data-lqv>${n}</span><button data-lq="1" aria-label="One more">${icon('plus', 'sm')}</button></div></div>`,
      actions: [
        { label: 'Remove', cls: 'ghost danger', onClick: () => { pos.lines = pos.lines.filter((x) => x !== l); savePos(); refreshPos(); } },
        { label: 'Save', cls: '', onClick: () => {
          const nk = D.lineKey(l.id, note, ex), merged = { key: nk, id: l.id, qty: n, note: note.trim(), ex: D.exIds(ex) };
          const same = others.find((x) => x.key === nk);
          const next = same ? others.map((x) => (x === same ? Object.assign({}, x, { qty: x.qty + n }) : x)) : pos.lines.map((x) => (x === l ? merged : x));
          const need = D.consumption(next, X().menuById), sm = X().stockMap;
          for (const ing in need) if (sm[ing] && sm[ing].state !== 'new' && sm[ing].qty < need[ing] - 1e-9) { toast('Not enough stock for that', 'warn'); return false; }
          pos.lines = next; savePos(); refreshPos();
        } },
      ],
    });
    m.el.addEventListener('change', (e) => { const x = e.target.closest('[data-lx]'); if (x) ex = x.checked ? [...ex, x.dataset.lx] : ex.filter((k) => k !== x.dataset.lx); });
    m.el.addEventListener('input', (e) => { if (e.target.matches('[data-ln]')) note = e.target.value; });
    m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-lq]'); if (b) { n = Math.max(1, Math.min(50, n + +b.dataset.lq)); $('[data-lqv]', m.el).textContent = n; } });
  }
  const focusIn = (sel) => setTimeout(() => { const i = $(sel, root); if (i) i.focus(); }, 30);
  // the bill can be charged: every dish still available, and a delivery has a phone number and an address
  function posReady() {
    const lines = posLines(); if (!lines.length) return false;
    for (const l of lines) { const st = status(X().menuById[l.id]); if (!st.ok) { toast(`${l.name}: ${st.label}. Remove it to continue.`, 'warn'); return false; } }
    if (pos.type === 'delivery') {
      if (!D.cleanPhone(pos.phone)) { toast('Add the guest’s phone number for the delivery', 'warn'); focusIn('[data-pphone]'); return false; }
      if (String(pos.addr || '').trim().length < 6) { toast('Add the delivery address', 'warn'); focusIn('[data-paddr]'); return false; }
    }
    return true;
  }
  // the checkout's field gets the cursor, except on touch screens, where it would open the keyboard
  const focusPay = () => {
    if (window.matchMedia && matchMedia('(hover: none)').matches) return;
    setTimeout(() => { const i = $('[data-precv],[data-puref],[data-pl4]', root); if (i) { i.focus(); try { i.select(); } catch (e) { /* ignore */ } } }, 30);
  };
  // Cash, UPI and Card open the checkout in the bill panel; pay later sends the order to the kitchen straight away
  // a manual discount above the limit (settings.discMax, %) needs a manager's PIN once per bill
  const manualPct = () => { const b = posBill(); return b.sub && !b.redeem && !b.stampOff && b.disc ? Math.round((b.disc / b.sub) * 1000) / 10 : 0; };
  async function discOk() {
    const pct = manualPct(), max = Math.max(0, Number(set().discMax) || 0);
    if (!pct || pct <= max || isMgr() || (posDiscBy && posDiscBy.pct >= pct)) return true;
    const by = await approve(`A ${pct}% discount, above the ${max}% counter staff can give`);
    if (!by) return false;
    posDiscBy = { pct, name: by.name, id: by.id };
    return true;
  }
  async function posCharge(method) {
    if (!posReady() || !(await discOk())) return;
    if (method === 'later') { const o = await createPosOrder({ method: 'counter', status: 'unpaid' }); if (o) posFinish(o, 0); return; }
    posPay = { method, recv: '', uref: '', l4: '', ref: (set().prefix || 'VC') + 'P' + Date.now().toString(36).toUpperCase().slice(-5) };
    refreshPos(); focusPay();
  }
  async function posConfirm() {
    if (!posPay || posPay.busy || !posReady()) return;
    const a = posBill().total, m = posPay.method, pay = { method: m, status: 'paid', at: Date.now(), by: 'staff' };
    if (m === 'cash') { const r = recvOf(a); if (r < a) { toast(`The cash received is ${D.money(a - r)} short`, 'warn'); focusPay(); return; } pay.received = r; pay.change = r - a; }
    if (m === 'upi') pay.ref = String(posPay.uref || '').trim() || posPay.ref;
    if (m === 'card') { pay.last4 = String(posPay.l4 || '').replace(/\D/g, '').slice(-4); pay.ref = 'POS'; }
    posPay.busy = true;
    const okb = $('[data-a="pconfirm"]', root); if (okb) okb.disabled = true;
    const o = await createPosOrder(pay);
    if (!o) { if (posPay) posPay.busy = false; if (okb) okb.disabled = false; return; }
    posFinish(o, pay.change || 0);
  }
  function posFinish(o, change) {
    posPay = null; posHiId = ''; posDone = { id: o.id, o, change };
    const i = $('[data-pq]', root); if (i) i.value = '';
    refreshPos();
  }
  async function createPosOrder(pay) {
    const lines = posLines(), b = posBill(), cu = posCustomer(), s = set(), del = pos.type === 'delivery';
    try {
      const { no, token } = await D.api.nextNo(curBranch), now = Date.now(), ids = D.orderIds(no, s.prefix || 'VC', now);
      const name = String(pos.name || '').trim() || (cu ? cu.name || '' : '');
      const order = Object.assign({
        id: ids.id, no, inv: ids.inv, token, createdAt: now, table: pos.type === 'dine-in' && pos.table ? +pos.table : null, type: pos.type, source: 'pos', customer: null,
        phone: cu ? cu.phone : null, custName: name,
        items: lines.map((l) => ({ id: l.id, name: l.name, price: l.price, base: l.base, qty: l.qty, note: l.note, veg: l.veg, model: l.model, ex: l.ex })),
        // billed at the counter: accepted at once, straight to the kitchen
        status: 'preparing', log: [{ s: 'new', at: now }, { s: 'preparing', at: now, by: me ? me.id : '', name: me ? me.name : '' }], use: D.consumption(pos.lines, X().menuById), pay, note: '', branch: curBranch, by: me ? me.name : '', byId: me ? me.id : '',
      }, b);
      delete order.freeDel;
      const pct = manualPct();
      if (pct) { order.discPct = pct; if (posDiscBy && posDiscBy.id !== (me && me.id)) order.discBy = posDiscBy.name; }
      if (del) order.addr = D.cleanAddr({ name, phone: cu ? cu.phone : '', line: pos.addr });
      if (!b.redeem) delete order.redeem;
      if (!b.stampUse) { delete order.stampUse; delete order.stampOff; }
      if (cu) { order.earn = D.earnFor(b.total, s); order.stamps = D.stampsFor(b.total, s); }
      await D.api.putOrder(order);
      if (pct) audit('discount', `${pct}% off ${order.id} (${D.money(order.disc)})${order.discBy ? `. Approved by ${order.discBy}` : ''}`);
      posDiscBy = null;
      // the next guest at the counter is a walk-in, not another delivery
      Object.assign(pos, BLANK(), { q: '' }, del ? { type: 'dine-in' } : {}); savePos();
      return order;
    } catch (e) { toast('Could not save the bill. Try again.', 'bad'); return null; }
  }

  /* ---------------- stock in and out (quick switches) ---------------- */
  function stockDrawer() {
    if (drawer) return;
    let q = '';
    const m = modal({
      title: 'Stock in and out', wide: true, cls: 'stock-drawer', foot: false, onClose: () => { drawer = null; },
      body: `<p class="muted" style="margin:0 0 12px">Switch a dish off when it runs out. It disappears from the customer app and from billing at once. Switch it on again when it’s back.</p>
        <label class="s-search">${icon('search')}<input type="search" placeholder="Search dishes" data-sdq aria-label="Search dishes"></label><div data-sdl></div>`,
    });
    const draw = () => {
      const ql = q.trim().toLowerCase(), menu = S().menu.filter((d) => d.active !== false), list = menu.filter((d) => !ql || d.name.toLowerCase().includes(ql));
      const out = menu.filter((d) => d.soldOut).length, groups = {};
      for (const d of list) (groups[d.category] = groups[d.category] || []).push(d);
      $('[data-sdl]', m.el).innerHTML = `<p class="sd-sum">${plural(menu.length, 'dish', 'dishes')} on the menu · <b>${out} out of stock</b></p>` + (Object.entries(groups).map(([c, ds]) => `<h3 class="sheet-sub">${esc(c)}</h3><div class="sd-list">${ds.map((d) => {
        const st = status(d), ing = st.reason === 'stock' && st.ing ? X().stockById[st.ing] : null;
        const note = d.soldOut ? 'Out of stock · hidden from the app and billing' : ing ? `Sold out: ${esc(ing.name)} ran out. Record a purchase under Stock.` : st.ok ? (st.portions != null ? `In stock · ${st.portions} portions left from stock` : 'In stock') : esc(st.label);
        return `<label class="sd-row${d.soldOut ? ' off' : ''}"><span class="sd-img">${Viewer.pic(d)}</span><span class="grow"><b>${vmark(d.veg)}<span>${esc(d.name)}</span></b><small>${note}</small></span><span class="sd-state">${d.soldOut ? 'Out' : 'In'}</span><span class="switch stock"><input type="checkbox" data-sold="${esc(d.id)}" ${d.soldOut ? '' : 'checked'} aria-label="${esc(d.name)} in stock"></span></label>`;
      }).join('')}</div>`).join('') || '<p class="muted">No dishes match.</p>');
    };
    m.el.addEventListener('input', (e) => { if (e.target.matches('[data-sdq]')) { q = e.target.value; draw(); } });
    m.el.addEventListener('change', (e) => { const t = e.target.closest('[data-sold]'); if (t) setSoldOut(t.dataset.sold, !t.checked); });
    draw(); drawer = { m, draw };
  }
  async function setSoldOut(id, out) {
    const d = X().menuById[id]; if (!d) return;
    const where = set().multi ? ` at ${set().branchName}` : '';
    try { await D.setOut(curBranch, id, out); audit('out', `${d.name} ${out ? 'out of stock' : 'back in stock'}`); toast(out ? `${d.name} is out of stock${where}. Hidden from the app and billing.` : `${d.name} is back in stock${where}`, out ? 'warn' : 'ok'); } catch (e) { /* handled globally */ }
  }

  /* ---------------- bills ---------------- */
  function billsFiltered() {
    const r = rangeOf(bf.range), ql = bf.q.trim().toLowerCase();
    return S().orders.filter((o) => inRange(o, r)
      && (bf.src === 'all' || srcKey(o) === bf.src)
      && (bf.status === 'all' || (bf.status === 'unpaid' ? owing(o) : bf.status === 'paid' ? paid(o) && o.status !== 'cancelled' : o.status === 'cancelled' || (o.pay && o.pay.status === 'refunded')))
      && (!ql || o.id.toLowerCase().includes(ql) || String(o.token || '') === ql || String(o.table || '') === ql || (o.custName || '').toLowerCase().includes(ql) || String(o.phone || '').includes(ql) || (o.items || []).some((l) => l.name.toLowerCase().includes(ql))));
  }
  function payCell(o) {
    const p = o.pay || {};
    if (o.status === 'cancelled') return chip('', p.status === 'refunded' ? 'Refunded' : 'Cancelled');
    return p.status === 'paid' ? chip('ok', PAY[p.method] || 'Paid') : p.status === 'pending' ? chip('warn', 'UPI to confirm') : p.status === 'refunded' ? chip('', 'Refunded') : chip('bad', 'Not paid');
  }
  const stChip = (o) => { const m = { new: ['new', 'To accept'], preparing: ['info', 'In the kitchen'], ready: ['ok', o.type === 'delivery' ? 'On the way' : o.run ? `${firstOf(o.run.name) || 'A waiter'} has it` : 'Ready'], served: ['', doneWord(o)], cancelled: ['bad', o.why ? 'Declined' : 'Cancelled'] }[o.status] || ['', o.status]; return chip(m[0], m[1]); };
  function bills() {
    const list = billsFiltered(), tot = sumBy(list.filter(sales), (o) => o.total);
    const pills = (key, opts) => `<div class="pills">${opts.map(([k, l]) => `<button class="pill" data-${key}="${k}" aria-pressed="${bf[{ br: 'range', bs: 'status', bsrc: 'src' }[key]] === k}">${l}</button>`).join('')}</div>`;
    return head('Bills', `${plural(list.length, 'bill')} · ${D.money(tot)} in sales for this view`, `<button class="btn ghost sm" data-a="bcsv">${icon('download', 'sm')}Export CSV</button>`) +
      `<div class="s-filters"><label class="s-search">${icon('search')}<input type="search" placeholder="Order ID, token, table, guest or dish" value="${esc(bf.q)}" data-bq aria-label="Search bills"></label>
        ${pills('br', [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', '7 days'], ['30d', '30 days'], ['all', 'All']])}
        ${pills('bs', [['all', 'Any status'], ['unpaid', 'Not paid'], ['paid', 'Paid'], ['void', 'Cancelled']])}
        ${pills('bsrc', [['all', 'Everywhere'], ['counter', 'Counter'], ['table', 'Table QR'], ['online', 'Online']])}</div>
      <div class="s-table"><table class="tbl"><thead><tr><th>Order</th><th>Token</th><th>Time</th><th>Where</th><th>Guest</th><th>Items</th><th class="r">Total</th><th>Payment</th><th>Status</th></tr></thead><tbody>
      ${list.slice(0, 300).map((o) => `<tr class="click" data-bill="${esc(o.id)}" tabindex="0"><td><b>${esc(o.id)}</b>${o.demo ? ' <span class="faint">sample</span>' : ''}</td><td class="num">${esc(o.token || '–')}</td><td>${D.dateShort(o.createdAt)}, ${D.time12(o.createdAt)}</td><td>${esc(whereOf(o))}<br><span class="faint">${esc(srcOf(o))}</span></td>
        <td>${o.custName || o.phone ? `${esc(o.custName || 'Guest')}${o.phone ? `<br><span class="faint">${esc(mask(o.phone))}</span>` : ''}` : '<span class="faint">–</span>'}</td>
        <td class="items">${esc((o.items || []).map((l) => `${l.qty}× ${l.name}`).join(', ')).slice(0, 90)}</td><td class="r money">${D.money(o.total)}</td><td>${payCell(o)}</td><td>${stChip(o)}</td></tr>`).join('') || `<tr><td colspan="9">${emptyBox('receipt', 'No bills in this view')}</td></tr>`}
      </tbody></table></div>${list.length > 300 ? `<p class="faint">Showing the latest 300. Export CSV for all ${list.length}.</p>` : ''}`;
  }
  function billDialog(id) {
    const o = S().orders.find((x) => x.id === id); if (!o) return;
    const p = o.pay || {}, canCollect = o.status !== 'cancelled' && p.status !== 'paid' && p.status !== 'refunded';
    const acts = [];
    if (o.status !== 'cancelled') acts.push({ label: 'Cancel order', cls: 'ghost danger', onClick: () => { setTimeout(() => cancelOrder(o.id), 30); } });
    if (p.status === 'paid' && o.status !== 'cancelled') acts.push({ label: 'Refund', cls: 'ghost', onClick: async () => { const ok = await confirmBox(`Refund ${D.money(o.total)} for ${o.id}? Return the money the same way it was paid.`, { title: 'Refund this bill?', ok: 'Mark refunded', danger: true }); if (!ok) return; const by = await approve(`Refunding ${o.id}`); if (!by) return; await D.api.patchOrder(o.id, { pay: Object.assign({}, p, { status: 'refunded', refundAt: Date.now(), refundBy: by.name }) }); audit('refund', `Refunded ${o.id}, ${D.money(o.total)} by ${PAY[p.method] || 'the same method'}${by.id !== me.id ? `. Approved by ${by.name}` : ''}`); toast(`${o.id} refunded`); } });
    acts.push({ label: 'Kitchen ticket', icon: UI.canPrint() ? 'print' : 'download', cls: 'ghost', close: false, onClick: () => kot(o) });
    acts.push({ label: UI.canPrint() ? 'Print bill' : 'Download bill', icon: UI.canPrint() ? 'print' : 'download', cls: 'ghost', close: false, onClick: () => printBill(o) });
    if (canCollect) acts.push({ label: p.status === 'pending' ? 'Confirm UPI' : 'Collect payment', cls: 'ok', onClick: () => { setTimeout(() => collect(o.id), 30); } });
    const LOG = { new: o.source === 'waiter' ? 'Taken by a waiter' : 'Placed', preparing: o.source === 'portal' ? 'Accepted' : 'To the kitchen', ready: o.type === 'delivery' ? 'Sent out' : 'Ready', served: doneWord(o), cancelled: o.why ? 'Declined' : 'Cancelled', run: 'Taken from the pass' };
    const steps = [...(o.log || []), ...(o.run && o.run.at ? [{ s: 'run', at: o.run.at, name: o.run.name || '' }] : [])].sort((a, b) => (a.at || 0) - (b.at || 0));
    const logName = (l) => (l.by === 'auto' ? 'by itself' : l.name || (l.s === 'cancelled' ? l.by : '') || (l.s === 'new' && (o.source === 'pos' || o.source === 'waiter') ? o.by : '') || '');
    modal({
      title: `Token ${o.token || '–'} · ${o.id}`, wide: true, cls: 'bill-dialog',
      body: `<div class="bd"><div class="bd-side">
          <div class="rd-tok"><span class="tok-big"><small>Token</small><b>${esc(o.token || '–')}</b></span><span class="grow"><b>${esc(whereOf(o))}</b><small>${esc(srcOf(o))}</small>${o.custName || o.phone ? `<small>${esc(o.custName || 'Guest')}${o.phone ? ' · ' + esc(D.fmtPhone(o.phone)) : ''}</small>` : ''}</span></div>
          <div class="row wrap" style="gap:6px">${stChip(o)}${payCell(o)}${o.demo ? chip('', 'Sample') : ''}</div>
          <ol class="bd-log">${steps.map((l) => `<li><b>${esc(l.recall ? 'Recalled to the kitchen' : LOG[l.s] || l.s)}${logName(l) ? ` <span class="faint">${esc(logName(l))}</span>` : ''}</b><span>${esc(D.time12(l.at))}${l.s !== 'new' ? ` · ${esc(UI.mmss(o.createdAt, l.at))} after ordering` : ''}${l.why ? ` · ${esc(l.why)}` : ''}</span></li>`).join('')}${p.status === 'paid' && p.at ? `<li class="paid"><b>Paid by ${esc(PAY[p.method] || '')}</b><span>${esc(D.time12(p.at))}${p.change ? ` · change ${esc(D.money(p.change))}` : ''}</span></li>` : ''}</ol>
          ${o.pickupAt ? `<p class="fine">${icon('clock', 'sm')} Pick up around ${esc(D.time12(o.pickupAt))}</p>` : ''}
          ${o.rating ? `<div class="bd-rate">${starsOf(o.rating.stars)}${o.rating.text ? `<p>“${esc(o.rating.text)}”</p>` : ''}<small>Guest’s rating, ${esc(D.dateShort(o.rating.at))}, ${esc(D.time12(o.rating.at))}</small></div>` : ''}
        </div><div class="bd-bill">${Invoice.lines(o)}</div></div>`,
      actions: acts,
    });
  }
  function exportBills() {
    const list = billsFiltered();
    const rows = [['Invoice', 'Order', 'Token', 'Date', 'Time', 'Table', 'Type', 'Source', 'Guest', 'Phone', 'Items', 'Sub total', 'Discount', 'Points used', 'Taxable', 'CGST', 'SGST', 'Round off', 'Total', 'Payment', 'Payment status', 'Order status']];
    for (const o of list) rows.push([o.inv, o.id, o.token || '', D.dayKey(o.createdAt), D.time12(o.createdAt), o.table || '', o.type, srcOf(o), o.custName || '', o.phone || '', (o.items || []).map((l) => `${l.qty} x ${l.name}${(l.ex || []).length ? ' (+ ' + l.ex.map((x) => x.name).join(', ') + ')' : ''}`).join('; '), (o.sub / 100).toFixed(2), ((o.disc || 0) / 100).toFixed(2), o.redeem || 0, (o.taxable / 100).toFixed(2), (o.cgst / 100).toFixed(2), (o.sgst / 100).toFixed(2), ((o.round || 0) / 100).toFixed(2), (o.total / 100).toFixed(2), (o.pay || {}).method || '', (o.pay || {}).status || '', o.status]);
    UI.download(`bills-${bf.range}-${D.dayKey(Date.now())}.csv`, csv(rows), 'text/csv');
  }

  /* ---------------- today ---------------- */
  function today() {
    const all = S().orders, sod = D.startOfDay(), now = Date.now();
    const td = all.filter((o) => o.createdAt >= sod && sales(o));
    const yd = all.filter((o) => o.createdAt >= sod - 864e5 && o.createdAt < now - 864e5 && sales(o));
    const tSales = sumBy(td, (o) => o.total), ySales = sumBy(yd, (o) => o.total);
    const delta = ySales ? Math.round(((tSales - ySales) / ySales) * 100) : null;
    const up = unpaidOrders(), preps = td.map((o) => readyAt(o) - o.createdAt).filter((x) => x > 0);
    const kpis = `<div class="kpis">
      <div class="kpi"><small>Sales today</small><b class="money">${D.money(tSales)}</b><span class="${delta == null ? '' : delta >= 0 ? 'up' : 'down'}">${delta == null ? 'No sales yesterday by this time' : `${delta >= 0 ? '+' : ''}${delta}% vs this time yesterday`}</span></div>
      <div class="kpi"><small>Orders today</small><b>${td.length}</b><span>${td.filter((o) => o.source === 'pos').length} at the counter · ${td.filter((o) => o.source === 'portal').length} from the app and QR</span></div>
      <div class="kpi"><small>Average order</small><b class="money">${D.money(td.length ? Math.round(tSales / td.length / 100) * 100 : 0)}</b><span>GST included</span></div>
      <div class="kpi"><small>Average time to ready</small><b>${preps.length ? mins(sumBy(preps, (x) => x) / preps.length) : '–'}</b><span>From order to Ready</span></div>
      <div class="kpi"><small>Waiting for payment</small><b class="money">${D.money(sumBy(up, (o) => o.total))}</b><span>${plural(up.length, 'bill')}</span></div></div>`;
    if (!all.length) {
      return head('Today', esc(D.dateLong(now)), `<a class="btn" href="#staff-pos">${icon('plus')}New bill</a>`) + kpis +
        `<div class="s-box">${emptyBox('chart', 'No sales yet', 'Place a test order from the customer app, or add six weeks of sample sales to explore the dashboard, reports and customers. Sample sales are marked and can be removed in Setup.', `<div class="row" style="justify-content:center;margin-top:14px;flex-wrap:wrap"><a class="btn" href="#order">Open the customer app</a><button class="btn ghost" data-a="sample">Add sample sales</button></div>`)}</div>`;
    }
    const hrs = td.map((o) => new Date(o.createdAt).getHours()), byHour = []; for (let h = Math.min(7, ...hrs), h1 = Math.max(22, ...hrs); h <= h1; h++) { const v = sumBy(td.filter((o) => new Date(o.createdAt).getHours() === h), (o) => o.total); byHour.push({ l: h % 12 === 0 ? '12' + (h < 12 ? 'a' : 'p') : (h % 12) + (h < 12 ? 'a' : 'p'), v, tip: `<b>${D.money(v)}</b> between ${D.hm(D.pad2(h) + ':00')} and ${D.hm(D.pad2((h + 1) % 24) + ':00')}` }); }
    const days = []; for (let k = 13; k >= 0; k--) { const a = sod - k * 864e5, b = a + 864e5; const l = all.filter((o) => o.createdAt >= a && o.createdAt < b && sales(o)); const v = sumBy(l, (o) => o.total); days.push({ l: k === 0 ? 'Today' : D.dateShort(a), v, tip: `<b>${D.money(v)}</b> on ${D.dateShort(a)}, ${l.length} orders` }); }
    const top = {}; for (const o of td) for (const l of o.items || []) top[l.name] = (top[l.name] || 0) + l.qty;
    const topRows = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([l, v]) => ({ l, v }));
    const paidL = td.filter(paid);
    const payParts = ['upi', 'card', 'cash'].map((k) => ({ l: PAY[k], c: C[k], v: sumBy(paidL.filter((o) => o.pay.method === k), (o) => o.total) }));
    const attn = [];
    for (const o of up.slice(0, 5)) attn.push(`<button data-bill="${esc(o.id)}"><span class="at-ic ${o.pay.status === 'pending' ? 'warn' : 'info'}">${icon(o.pay.status === 'pending' ? 'upi' : 'receipt')}</span><span class="grow"><b>Token ${esc(o.token || '–')} ${o.pay.status === 'pending' ? 'says paid by UPI' : 'not paid'}</b><small>${esc(whereOf(o))} · ${D.money(o.total)} · ${UI.ago(o.createdAt)} ago</small></span></button>`);
    for (const s of stockIssues().slice(0, 6)) attn.push(`<a href="#staff-stock"><span class="at-ic ${s.state === 'out' ? 'bad' : 'warn'}">${icon('box')}</span><span class="grow"><b>${esc(s.name)} ${s.state === 'out' ? 'is out' : 'is running low'}</b><small>${fmtQty(Math.max(0, s.qty), s.unit)} left, reorder at ${fmtQty(s.reorder, s.unit)}</small></span></a>`);
    const soldOut = S().menu.filter((d) => d.active !== false && (d.soldOut || status(d).reason === 'stock'));
    const fb = D.feedback(all, sod - 6 * 864e5), fbToday = D.feedback(all, sod);
    for (const o of fbToday.list.filter((x) => x.rating.stars <= 2).slice(0, 3)) attn.push(`<button data-bill="${esc(o.id)}"><span class="at-ic bad">${icon('star')}</span><span class="grow"><b>${plural(o.rating.stars, 'star')} from ${esc(whereOf(o))}</b><small>${o.rating.text ? `“${esc(o.rating.text)}”` : 'No note'} · token ${esc(o.token || '–')}</small></span></button>`);
    if (soldOut.length) attn.push(`<button data-a="stock"><span class="at-ic bad">${icon('utensils')}</span><span class="grow"><b>${plural(soldOut.length, 'dish', 'dishes')} out of stock</b><small>${esc(soldOut.map((d) => d.name).join(', '))}</small></span></button>`);
    const yk = D.dayKey(sod - 1), yb = D.dayBounds(yk);
    if (S().books && all.some((o) => o.createdAt >= yb[0] && o.createdAt < yb[1] && sales(o)) && !closeOf(yk)) attn.unshift(`<a href="#staff-close" data-kday="${yk}"><span class="at-ic warn">${icon('wallet')}</span><span class="grow"><b>Yesterday is not closed</b><small>Count the cash and print the day report</small></span></a>`);
    return head('Today', esc(D.dateLong(now)), `<a class="btn ghost" href="#staff-close">${icon('wallet')}Day close</a><a class="btn ghost" href="#staff">${icon('bell')}Orders</a><a class="btn" href="#staff-pos">${icon('plus')}New bill</a>`) + kpis +
      `<div class="dash"><div class="col">
        <div class="s-box"><h2>Sales by hour <small>Today, GST included</small></h2>${columns(byHour, { label: 'Sales by hour today', fmtAxis: (v) => D.compact(v), min: 10000, none: 'No sales yet today' })}</div>
        <div class="s-box"><h2>Last 14 days <small>Daily sales</small></h2>${columns(days, { label: 'Daily sales, last 14 days', fmtAxis: (v) => D.compact(v), maxLabels: 7, min: 10000 })}</div>
      </div><div class="col">
        <div class="s-box"><h2>Needs attention</h2>${attn.length ? `<div class="attn">${attn.join('')}</div>` : '<p class="muted">Nothing needs you right now.</p>'}</div>
        <div class="s-box"><h2>Guest feedback <small>Last 7 days</small></h2>${fb.n ? `<div class="fb-top"><b class="fb-avg">${fb.avg.toFixed(1)}</b><span class="grow">${starsOf(fb.avg)}<small>${plural(fb.n, 'rating')}${fbToday.n ? ` · ${fbToday.n} today` : ''}</small></span></div>
          ${fb.list.some((o) => o.rating.text) ? `<div class="fb-list">${fb.list.filter((o) => o.rating.text).slice(0, 4).map((o) => `<button class="fb-i" data-bill="${esc(o.id)}">${starsOf(o.rating.stars)}<span class="grow">“${esc(o.rating.text)}”<small>${esc(whereOf(o))} · ${esc(D.dateShort(o.rating.at))}</small></span></button>`).join('')}</div>` : ''}`
          : '<p class="muted">No ratings yet. Guests rate an order in the app once it is served or paid.</p>'}</div>
        <div class="s-box"><h2>Top dishes today</h2>${topRows.length ? hbars(topRows, (r) => `${r.v} sold`) : '<p class="muted">No dishes sold yet today.</p>'}</div>
        <div class="s-box"><h2>Payments today <small>Paid bills</small></h2>${sumBy(payParts, (p) => p.v) ? split(payParts) : '<p class="muted">No paid bills yet today.</p>'}</div>
      </div></div>`;
  }

  /* ---------------- day close: the cash drawer, expenses and the day-end (Z) report ---------------- */
  const kf = { day: '', edit: false, notes: {}, coins: '', keep: '', float: '', note: '' };
  let kJump = false;
  const todayKey = () => D.dayKey(Date.now());
  const kDay = () => (/^\d{4}-\d{2}-\d{2}$/.test(kf.day) && kf.day <= todayKey() ? kf.day : todayKey());
  const kReset = () => Object.assign(kf, { edit: false, notes: {}, coins: '', keep: '', float: '', note: '' });
  function setKDay(day) { if (day !== kf.day) { kf.day = day; kReset(); } }
  const closeOf = (day) => (S().closes || []).find((c) => c.day === day) || null;
  const toPaise = (v) => Math.max(0, Math.round((parseFloat(String(v == null ? '' : v).replace(/[,\s₹]/g, '')) || 0) * 100));
  const rs = (p) => String(Math.round(Number(p) || 0) / 100);
  const noteCount = (n) => Math.max(0, Math.floor(Number(kf.notes[n]) || 0));
  const counting = () => D.NOTES.some((n) => String(kf.notes[n] ?? '') !== '') || String(kf.coins) !== '';
  const expPay = (k) => (Object.prototype.hasOwnProperty.call(D.EXP_PAY, k) ? D.EXP_PAY[k] : String(k || ''));
  const expIc = (k) => (k === 'cash' ? 'cash' : k === 'upi' ? 'upi' : k === 'card' ? 'card' : 'wallet');
  const diffTxt = (d) => (d == null ? ['', 'Not counted yet'] : d === 0 ? ['ok', 'Cash matches'] : d < 0 ? ['bad', `Short by ${D.money(-d, true)}`] : ['warn', `Over by ${D.money(d, true)}`]);
  // the drawer for the chosen day: a saved close as it was counted, or the count being entered now
  function till() {
    const day = kDay(), c = closeOf(day), live = !c || kf.edit;
    const float = live ? (kf.float !== '' ? toPaise(kf.float) : c ? c.float : D.floatFor(S().closes, day)) : c.float;
    const rep = D.dayReport(S().orders, S().expenses, day, float);
    if (!live) return { day, c, live, rep, float: c.float, cashIn: c.cashIn, cashBack: c.cashBack || 0, cashExp: c.cashExp, expected: c.expected, counted: c.counted, diff: c.diff, keep: c.keep, dep: c.counted - c.keep, changed: c.expected !== rep.expected };
    const counted = counting() ? D.cashCount(kf.notes, kf.coins) : null;
    const keep = kf.keep !== '' ? toPaise(kf.keep) : counted == null ? float : Math.min(counted, float);
    return { day, c, live, rep, float, cashIn: rep.cashIn, cashBack: rep.cashBack, cashExp: rep.cashExp, expected: rep.expected, counted, diff: counted == null ? null : counted - rep.expected, keep, dep: counted == null ? null : counted - keep };
  }
  function closePage() {
    if (!kf.day) kf.day = todayKey();
    const k = till(), rep = k.rep, t0 = D.dayBounds(k.day)[0], m = (p) => D.money(p, true), [dc, dt] = diffTxt(k.diff), pr = UI.canPrint();
    const acts = `<input class="in k-date" type="date" data-kdate value="${esc(k.day)}" max="${todayKey()}" aria-label="Day to close">
      <button class="btn ghost" data-a="zprint">${icon(pr ? 'print' : 'download', 'sm')}Day report</button><button class="btn" data-a="exnew">${icon('plus')}Add expense</button>`;
    const banner = k.c && !kf.edit
      ? (k.changed ? `<div class="banner warn k-ban">${icon('alert')}<span class="grow">Bills, payments or expenses changed after this day was closed. Count the cash again to update the close.</span><button class="btn sm" data-a="kedit">Count again</button></div>`
        : `<div class="banner ok k-ban">${icon('check')}<span class="grow">Closed at ${esc(D.time12(k.c.at))}${k.c.at >= rep.to ? ` on ${esc(D.dateShort(k.c.at))}` : ''}. ${esc(dt)}.</span></div>`)
      : rep.owing ? `<div class="banner info k-ban">${icon('receipt')}<span class="grow">${plural(rep.owing, 'bill')} from this day ${rep.owing === 1 ? 'is' : 'are'} not paid yet (${D.money(rep.unpaid)}). Collect ${rep.owing === 1 ? 'it' : 'them'} before you count, or close with ${rep.owing === 1 ? 'it' : 'them'} unpaid.</span></div>` : '';
    const kpis = `<div class="kpis k4">
      <div class="kpi"><small>Sales</small><b class="money">${D.money(rep.gross)}</b><span>${plural(rep.bills, 'bill')}${rep.cancelled ? ` · ${rep.cancelled} cancelled` : ''}</span></div>
      <div class="kpi"><small>Cash taken</small><b class="money">${D.money(rep.pay.cash)}</b><span>UPI ${D.money(rep.pay.upi)} · card ${D.money(rep.pay.card)}</span></div>
      <div class="kpi"><small>Spent</small><b class="money">${D.money(rep.exp.total)}</b><span>${D.money(rep.exp.cash)} from the drawer</span></div>
      <div class="kpi"><small>Expected in the drawer</small><b class="money" data-kexpk>${D.money(k.expected)}</b><span data-kkpi>${esc(dt)}</span></div></div>`;
    const sum = `<div class="kv k-sum">
        <div><span>Opening cash</span>${k.live ? `<label class="k-float"><span class="sr">Opening cash in rupees</span>₹<input class="in" inputmode="decimal" data-kfloat value="${esc(kf.float !== '' ? kf.float : rs(k.float))}"></label>` : `<b class="money">${m(k.float)}</b>`}</div>
        <div><span>Cash sales</span><b class="money">+ ${m(k.cashIn)}</b></div>
        ${k.cashBack ? `<div><span>Cash refunds</span><b class="money">− ${m(k.cashBack)}</b></div>` : ''}
        <div><span>Cash expenses</span><b class="money">− ${m(k.cashExp)}</b></div>
        <div class="k-tot"><span>Expected in the drawer</span><b class="money" data-kexp>${m(k.expected)}</b></div></div>`;
    const count = k.live ? `<h3 class="k-h">Count the drawer</h3>
      <div class="k-notes">${D.NOTES.map((n) => `<label class="k-note"><span class="k-den">₹${n}</span><span class="k-x" aria-hidden="true">×</span><input class="in" type="number" min="0" step="1" inputmode="numeric" data-knote="${n}" value="${esc(kf.notes[n] ?? '')}" placeholder="0" aria-label="Number of ₹${n} notes"><b class="money" data-knv="${n}">${m(noteCount(n) * n * 100)}</b></label>`).join('')}
        <label class="k-note"><span class="k-den">Coins</span><span class="k-x" aria-hidden="true">₹</span><input class="in" inputmode="decimal" data-kcoins value="${esc(kf.coins)}" placeholder="0" aria-label="Coins in rupees"><b class="money" data-knv="coins">${m(toPaise(kf.coins))}</b></label></div>
      <div class="kv k-sum">
        <div class="k-tot"><span>Counted</span><b class="money" data-kcount>${k.counted == null ? '–' : m(k.counted)}</b></div>
        <div><span>Difference</span><b class="k-diff ${dc}" data-kdiff>${esc(dt)}</b></div></div>
      <div class="grid2 k-keep"><label class="field"><span>Keep in the drawer for tomorrow (₹)</span><input class="in" inputmode="decimal" data-kkeep value="${esc(kf.keep !== '' ? kf.keep : rs(k.keep))}"></label>
        <div class="field"><span>To deposit or hand over</span><b class="money k-dep" data-kdep>${k.dep == null ? '–' : m(k.dep)}</b></div></div>
      <label class="field"><span>Note <small>optional</small></span><input class="in" data-kmemo maxlength="200" value="${esc(kf.note)}" placeholder="Anything the owner should know about the count"></label>
      <div class="row k-go">${kf.edit ? '<button class="btn ghost" data-a="kcancel">Cancel</button>' : ''}<button class="btn ok" data-a="kclose">${icon('check')}${kf.edit ? 'Save the new count' : 'Close the day'}</button></div>`
      : `<div class="kv k-sum">
          <div class="k-tot"><span>Counted</span><b class="money">${m(k.counted)}</b></div>
          <div><span>Difference</span><b class="k-diff ${dc}">${esc(dt)}</b></div>
          <div><span>Kept for tomorrow</span><b class="money">${m(k.keep)}</b></div>
          <div><span>Deposited or handed over</span><b class="money">${m(k.dep)}</b></div></div>
        ${k.c.note ? `<p class="k-memo">${esc(k.c.note)}</p>` : ''}
        <div class="row k-go"><button class="btn ghost" data-a="kedit">${icon('edit', 'sm')}Count again</button><button class="btn" data-a="zprint">${icon(pr ? 'print' : 'download', 'sm')}${pr ? 'Print day report' : 'Download day report'}</button></div>`;
    const exl = rep.exp.list.slice().reverse();
    const expBox = `<div class="s-box"><div class="bx-h"><h2>Expenses <small>${exl.length ? `${plural(exl.length, 'entry', 'entries')} · ${D.money(rep.exp.total)}` : 'Nothing recorded'}</small></h2><button class="btn sm ghost" data-a="exnew">${icon('plus', 'sm')}Add</button></div>
      ${exl.length ? `<div class="exl">${exl.map((x) => `<div class="ex-i"><span class="at-ic ${x.method === 'cash' ? 'warn' : 'info'}">${icon(expIc(x.method))}</span><span class="grow"><b>${esc(D.expCat(x.cat))}</b><small>${x.note ? esc(x.note) + ' · ' : ''}${esc(expPay(x.method))} · ${esc(D.time12(x.at))}</small></span><b class="money">${m(x.amount)}</b><button class="icon-b" data-exdel="${esc(x.id)}" aria-label="Delete this expense">${icon('trash', 'sm')}</button></div>`).join('')}</div>`
        : '<p class="muted">Add milk, vegetables, gas and anything else you paid for. Cash paid from the drawer comes off the cash you should have.</p>'}</div>`;
    const salesBox = `<div class="s-box"><h2>Sales <small>${rep.first ? `${esc(rep.first)} to ${esc(rep.last)}` : 'No bills on this day'}</small></h2><div class="kv">
      <div><span>Bills</span><b class="num">${rep.bills}${rep.cancelled ? ` <span class="faint">and ${rep.cancelled} cancelled</span>` : ''}</b></div>
      <div><span>Item total</span><b class="money">${m(rep.sub)}</b></div>
      ${rep.disc ? `<div><span>Discounts and rewards</span><b class="money">− ${m(rep.disc)}</b></div>` : ''}
      ${rep.fee ? `<div><span>Delivery charges</span><b class="money">${m(rep.fee)}</b></div>` : ''}
      <div><span>Taxable value</span><b class="money">${m(rep.taxable)}</b></div>
      <div><span>CGST</span><b class="money">${m(rep.cgst)}</b></div><div><span>SGST</span><b class="money">${m(rep.sgst)}</b></div>
      ${rep.round ? `<div><span>Round off</span><b class="money">${m(rep.round)}</b></div>` : ''}
      <div class="k-tot"><span>Gross sales</span><b class="money">${m(rep.gross)}</b></div></div></div>`;
    const parts = ['upi', 'card', 'cash'].map((x) => ({ l: PAY[x], c: C[x], v: rep.pay[x] }));
    const payBox = `<div class="s-box"><h2>Payments <small>Money taken on this day</small></h2>${sumBy(parts, (x) => x.v) ? split(parts) : '<p class="muted">No payments on this day.</p>'}
      ${rep.pay.other || rep.refunds || rep.unpaid ? `<div class="kv" style="margin-top:12px">${rep.pay.other ? `<div><span>Other</span><b class="money">${m(rep.pay.other)}</b></div>` : ''}${rep.refunds ? `<div><span>Refunds</span><b class="money">− ${m(rep.refunds)}</b></div>` : ''}${rep.unpaid ? `<div><span>Not yet paid</span><b class="money">${m(rep.unpaid)}</b></div>` : ''}</div>` : ''}</div>`;
    const topBox = rep.items.length ? `<div class="s-box"><h2>Top dishes</h2>${hbars(rep.items.slice(0, 5).map((it) => ({ l: it.name, v: it.qty })), (r) => `${r.v} sold`)}</div>` : '';
    const past = (S().closes || []).slice(0, 10);
    const pastBox = `<div class="s-box"><h2>Past closes</h2>${past.length ? `<div class="s-table flat"><table class="tbl"><thead><tr><th>Day</th><th class="r">Sales</th><th class="r">Counted</th><th class="r">Difference</th></tr></thead><tbody>
      ${past.map((c) => { const [cc] = diffTxt(c.diff); return `<tr class="click${c.day === k.day ? ' on' : ''}" data-kday="${esc(c.day)}" tabindex="0"><td>${esc(D.dateShort(D.dayBounds(c.day)[0]))}</td><td class="r money">${D.money(c.gross || 0)}</td><td class="r money">${D.money(c.counted || 0)}</td><td class="r">${chip(cc, esc(c.diff === 0 ? 'Matches' : (c.diff < 0 ? '−' : '+') + D.money(Math.abs(c.diff || 0))))}</td></tr>`; }).join('')}</tbody></table></div>`
      : '<p class="muted">Days you close appear here with their cash count.</p>'}</div>`;
    return head('Day close', `${esc(D.dateLong(t0))}. Count the cash drawer, record what you spent and print the day-end report.`, acts) + banner + kpis +
      `<div class="dash k-page"><div class="col"><div class="s-box k-box"><h2>Cash drawer <small>${k.live ? (kf.edit ? 'Counting again' : 'Count before you close') : `Closed at ${esc(D.time12(k.c.at))}`}</small></h2>${sum}${count}</div>${expBox}</div>
      <div class="col">${salesBox}${payBox}${topBox}${pastBox}</div></div>`;
  }
  // the count changes as it is typed: update the totals without redrawing the page
  function refreshClose() {
    const k = till(); if (!k.live) return;
    const m = (p) => D.money(p, true), [dc, dt] = diffTxt(k.diff), put = (sel, t) => { for (const el of $$(sel, root)) el.textContent = t; };
    put('[data-kexp]', m(k.expected)); put('[data-kexpk]', D.money(k.expected)); put('[data-kkpi]', dt);
    for (const n of D.NOTES) put(`[data-knv="${n}"]`, m(noteCount(n) * n * 100));
    put('[data-knv="coins"]', m(toPaise(kf.coins))); put('[data-kcount]', k.counted == null ? '–' : m(k.counted)); put('[data-kdep]', k.dep == null ? '–' : m(k.dep));
    const d = $('[data-kdiff]', root); if (d) { d.textContent = dt; d.className = 'k-diff ' + dc; }
    const ki = $('[data-kkeep]', root); if (ki && kf.keep === '' && document.activeElement !== ki) ki.value = rs(k.keep);
  }
  async function closeDay() {
    const k = till(); if (!k.live) return;
    if (k.counted == null) { toast('Count the cash in the drawer first', 'warn'); const f = $('[data-knote]', root); if (f) f.focus(); return; }
    if (k.keep > k.counted) { toast('You can’t keep more than you counted', 'warn'); return; }
    const rep = k.rep, t0 = D.dayBounds(k.day)[0], [, dt] = diffTxt(k.diff);
    const say = [`Counted ${D.money(k.counted, true)} against ${D.money(k.expected, true)} expected: ${lcFirst(dt)}.`, `${D.money(k.keep, true)} stays in the drawer and ${D.money(k.dep, true)} is deposited or handed over.`];
    if (rep.owing) say.push(`${plural(rep.owing, 'bill')} (${D.money(rep.unpaid)}) ${rep.owing === 1 ? 'is' : 'are'} still not paid.`);
    if (!(await confirmBox(say.join(' '), { title: `Close ${D.dateLong(t0)}?`, ok: kf.edit ? 'Save the count' : 'Close the day', cancel: 'Not yet' }))) return;
    const notes = {}; for (const n of D.NOTES) if (noteCount(n)) notes[n] = noteCount(n);
    const c = { day: k.day, branch: curBranch, by: me ? me.name : '', at: Date.now(), float: k.float, cashIn: k.cashIn, cashBack: k.cashBack, cashExp: k.cashExp, expected: k.expected, counted: k.counted, diff: k.diff, keep: k.keep, notes, coins: toPaise(kf.coins), note: String(kf.note || '').trim().slice(0, 200), gross: rep.gross, bills: rep.bills, upi: rep.pay.upi, card: rep.pay.card, spent: rep.exp.total };
    try { await D.api.putClose(c); } catch (e) { return; }
    audit('close', `Closed ${D.dateShort(t0)}: counted ${D.money(k.counted, true)}, ${lcFirst(dt)}`);
    kReset();
    toast(`${D.dateShort(t0)} is closed`, 'ok', 6000, { label: UI.canPrint() ? 'Print report' : 'Day report', onClick: () => zPrint(c.day) });
    render();
  }
  function zLines(day) {
    const st = set(), c = closeOf(day), rep = D.dayReport(S().orders, S().expenses, day, c ? c.float : D.floatFor(S().closes, day)), m = (p) => D.money(p, true), t0 = D.dayBounds(day)[0];
    const row = (l, v, cls) => `<tr${cls ? ` class="${cls}"` : ''}><td>${l}</td><td class="r">${v}</td></tr>`, tb = (rows) => `<table><tbody>${rows}</tbody></table>`, sec = (t) => `<div class="hr"></div><div class="c"><b>${t}</b></div>`;
    const when = (t) => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    const dr = c || rep;
    return `<div class="receipt">
      <div class="c"><h3>${esc(st.name)}</h3>${st.tagline ? `<div class="tg">${esc(st.tagline)}</div>` : ''}<div class="small">${esc(st.address)}<br>GSTIN ${esc(st.gstin)}<br>FSSAI Lic. No. ${esc(st.fssai)}</div></div>
      <div class="hr"></div><div class="c"><b>Day-end report (Z report)</b><br>${esc(new Date(t0).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</div>
      ${tb(row('Printed', esc(when(Date.now()))) + row('Closed', c ? esc(when(c.at)) : 'Not closed yet') + (rep.first ? row('Invoices', `${esc(rep.first)}<br>to ${esc(rep.last)}`) : '') + row('Bills', rep.bills) + (rep.cancelled ? row('Cancelled', rep.cancelled) : ''))}
      ${sec('Sales')}${tb(row('Item total', m(rep.sub)) + (rep.disc ? row('Discounts and rewards', '-' + m(rep.disc)) : '') + (rep.fee ? row('Delivery charges', m(rep.fee)) : '') + row('Taxable value', m(rep.taxable)) + row('CGST', m(rep.cgst)) + row('SGST', m(rep.sgst)) + (rep.round ? row('Round off', m(rep.round)) : '') + row('Gross sales', m(rep.gross), 'tot'))}
      ${sec('Payments')}${tb(row('Cash', m(rep.pay.cash)) + row('UPI', m(rep.pay.upi)) + row('Card', m(rep.pay.card)) + (rep.pay.other ? row('Other', m(rep.pay.other)) : '') + (rep.refunds ? row('Refunds', '-' + m(rep.refunds)) : '') + row('Not yet paid', m(rep.unpaid)))}
      ${sec('Cash drawer')}${tb(row('Opening cash', m(dr.float)) + row('Cash sales', '+' + m(dr.cashIn)) + (dr.cashBack ? row('Cash refunds', '-' + m(dr.cashBack)) : '') + row('Cash expenses', '-' + m(dr.cashExp)) + row('Expected', m(dr.expected), 'tot') +
        (c ? row('Counted', m(c.counted)) + row(c.diff < 0 ? 'Short' : c.diff > 0 ? 'Over' : 'Difference', m(Math.abs(c.diff))) + row('Kept for tomorrow', m(c.keep)) + row('Deposited', m(c.counted - c.keep)) : ''))}
      ${rep.exp.n ? sec('Expenses') + tb(rep.exp.byCat.map(([x, v]) => row(esc(D.expCat(x)), m(v))).join('') + row('Total', m(rep.exp.total), 'tot') + row('From the drawer', m(rep.exp.cash))) : ''}
      ${rep.items.length ? sec('Top dishes') + tb(rep.items.slice(0, 8).map((it) => row(`${it.qty} x ${esc(it.name)}`, m(it.value))).join('')) : ''}
      ${c && c.note ? `<div class="hr"></div><div class="small">Note: ${esc(c.note)}</div>` : ''}
      <div class="hr"></div><div class="c small">SAC ${esc(st.sac || '996331')} · GST ${esc(st.gstRate)}%<br>End of report</div></div>`;
  }
  const zPrint = (day) => (UI.canPrint() ? printHtml(zLines(day)) : UI.download(`day-report-${day}.html`, Invoice.doc(`Day report ${day}`, zLines(day)), 'text/html'));
  function expenseDialog(day) {
    const now = todayKey() === day;
    modal({
      title: 'Add expense',
      body: `<div class="grid2"><label class="field"><span>Amount (₹)</span><input class="in" inputmode="decimal" data-xa autofocus></label>
        <label class="field"><span>Paid by</span><select class="in" data-xm>${Object.entries(D.EXP_PAY).map(([x, l]) => `<option value="${x}">${esc(l)}</option>`).join('')}</select></label></div>
        <label class="field"><span>What for</span><select class="in" data-xc>${D.EXP_CATS.map(([x, l]) => `<option value="${x}">${esc(l)}</option>`).join('')}</select></label>
        <label class="field"><span>Note <small>optional</small></span><input class="in" data-xn maxlength="140" placeholder="For example: LPG cylinder, bill 2231"></label>
        ${now ? '' : `<p class="muted" style="margin:0">This goes on ${esc(D.dateLong(D.dayBounds(day)[0]))}.</p>`}`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, {
        label: 'Add expense', cls: '', onClick: async (mm) => {
          const amount = toPaise($('[data-xa]', mm.el).value);
          if (!(amount > 0)) { toast('Enter the amount', 'warn'); return false; }
          const x = D.cleanExpense({ at: now ? Date.now() : D.dayBounds(day)[0] + 12 * 36e5, amount, cat: $('[data-xc]', mm.el).value, method: $('[data-xm]', mm.el).value, note: $('[data-xn]', mm.el).value, branch: curBranch });
          try { await D.api.putExpenses([x]); } catch (e) { return false; }
          audit('expense', `${D.money(amount, true)} for ${D.expCat(x.cat).toLowerCase()}${x.note ? ` (${x.note})` : ''}, ${expPay(x.method).toLowerCase()}`);
          toast(`${D.money(amount, true)} added to expenses`);
        },
      }],
    });
  }
  async function delExpense(id) {
    const x = (S().expenses || []).find((e) => e.id === id); if (!x) return;
    if (!(await confirmBox(`Delete ${D.money(x.amount, true)} for ${D.expCat(x.cat).toLowerCase()}${x.note ? ` (${x.note})` : ''}?`, { title: 'Delete this expense?', ok: 'Delete', danger: true }))) return;
    try { await D.api.delExpenses([id]); audit('expense', `Deleted ${D.money(x.amount, true)} for ${D.expCat(x.cat).toLowerCase()}`); toast('Expense deleted'); } catch (e) { /* handled globally */ }
  }
  function exportExpenses() {
    const r = rangeOf(rf.range), sp = D.spend(S().expenses, r[0], r[1]), rows = [['Date', 'Time', 'Kind', 'Note', 'Paid by', 'Amount']];
    for (const x of sp.list) rows.push([D.dayKey(x.at), D.time12(x.at), D.expCat(x.cat), x.note || '', expPay(x.method), (x.amount / 100).toFixed(2)]);
    UI.download(`expenses-${rf.range}-${D.dayKey(Date.now())}.csv`, csv(rows), 'text/csv');
  }

  /* ---------------- menu ---------------- */
  function menuPage() {
    const cats = ['All', ...new Set(S().menu.map((d) => d.category))], ql = mf.q.trim().toLowerCase();
    const list = S().menu.filter((d) => (mf.cat === 'All' || d.category === mf.cat) && (!ql || d.name.toLowerCase().includes(ql)));
    const out = S().menu.filter((d) => d.soldOut && d.active !== false).length, own = isOwner(), money = isMgr(), here = set().multi ? ` at ${esc(set().branchName)}` : '';
    const sub = own ? `Dishes, prices, photos, add-ons and recipes${set().multi ? ' for every branch. The stock switches are this branch’s' : ''}.` : `The menu is set by the owner. Switch a dish off when it runs out${here}; it leaves the customer app and billing there at once.`;
    return head('Menu', `${sub} ${out ? `${plural(out, 'dish', 'dishes')} switched to out of stock${here}.` : `Every dish is in stock${here}.`}`, `<button class="btn ghost" data-a="stock">${icon('box', 'sm')}Stock in/out</button>${own ? `<button class="btn" data-a="dnew">${icon('plus')}Add dish</button>` : ''}`) +
      `<div class="s-filters"><label class="s-search">${icon('search')}<input type="search" placeholder="Search the menu" value="${esc(mf.q)}" data-mq aria-label="Search the menu"></label>
        <div class="pills">${cats.map((c) => `<button class="pill" data-mc="${esc(c)}" aria-pressed="${mf.cat === c}">${esc(c)}</button>`).join('')}</div></div>
      <div class="s-table"><table class="tbl"><thead><tr><th></th><th>Dish</th><th>Category</th><th class="r">Price</th>${money ? '<th class="r">Food cost</th><th class="r">Margin</th>' : ''}<th>Available now</th><th>In stock</th>${own ? '<th>On the menu</th><th></th>' : ''}</tr></thead><tbody>
      ${list.map((d) => {
        const s = status(d), fc = D.foodCost(d, X().stockById), price = Math.round(d.price * 100), mg = price ? Math.round(((price - fc) / price) * 100) : 0;
        const av = s.ok ? chip('ok', s.portions != null ? `${s.portions} left` : 'Yes') : chip(s.reason === 'time' ? 'warn' : 'bad', esc(s.short || s.label));
        return `<tr class="${d.active === false ? 'dim' : ''}"><td class="th">${Viewer.pic(d)}</td><td><div class="row" style="gap:7px">${vmark(d.veg, D.isEgg(d))}<b>${esc(d.name)}</b></div><span class="faint">${[d.size, d.from ? `${D.hm(d.from)} to ${D.hm(d.to)}` : '', (d.extras || []).length ? plural(d.extras.length, 'add-on') : ''].filter(Boolean).map(esc).join(' · ')}</span></td>
          <td>${esc(d.category)}</td><td class="r money">${D.rupees(d.price)}${d.was > d.price ? `<br><s class="faint">${D.rupees(d.was)}</s>` : ''}</td>${money ? `<td class="r money">${D.money(fc, true)}</td><td class="r num">${mg}%</td>` : ''}<td>${av}</td>
          <td><label class="switch stock"><input type="checkbox" ${d.soldOut ? '' : 'checked'} data-dsold="${esc(d.id)}" aria-label="${esc(d.name)} in stock"></label></td>
          ${own ? `<td><label class="switch"><input type="checkbox" ${d.active !== false ? 'checked' : ''} data-dact="${esc(d.id)}" aria-label="Show ${esc(d.name)} on the menu"></label></td>
          <td class="r"><button class="btn xs ghost" data-dedit="${esc(d.id)}">${icon('edit', 'sm')}Edit</button></td>` : ''}</tr>`;
      }).join('') || `<tr><td colspan="10">${emptyBox('utensils', 'No dishes yet', own ? 'Add your first dish.' : 'The owner adds dishes to the menu.')}</td></tr>`}</tbody></table></div>`;
  }
  // an uploaded dish photo, fitted into a 640px square and saved with the dish (WebP where the browser can write it)
  async function shrinkPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const N = 640, c = document.createElement('canvas'); c.width = c.height = N;
      const g = c.getContext('2d'), k = Math.min(N / im.naturalWidth, N / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      g.drawImage(im, (N - w) / 2, (N - h) / 2, w, h);
      let out = c.toDataURL('image/webp', 0.8);
      if (!out.startsWith('data:image/webp')) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); out = c.toDataURL('image/jpeg', 0.84); }
      return out;
    } finally { URL.revokeObjectURL(url); }
  }
  function dishEditor(id) {
    if (!isOwner()) return;
    const orig = id ? G().menu.find((x) => x.id === id) || null : null;
    const d = orig ? JSON.parse(JSON.stringify(orig)) : { id: '', name: '', category: S().menu[0] ? S().menu[0].category : 'Coffee', price: 150, was: 0, veg: true, model: '', photo: '', kcal: 0, prep: 5, size: '', from: '', to: '', desc: '', inside: '', allergens: [], tags: [], active: true, soldOut: false, recipe: [], extras: [], sort: S().menu.length };
    d.recipe = d.recipe || []; d.extras = d.extras || []; d.allergens = d.allergens || [];
    const cats = [...new Set([...S().menu.map((x) => x.category), ...D.CATEGORIES])];
    const stock = S().stock.slice().sort((a, b) => a.name.localeCompare(b.name));
    let ctrl = null, view = d.photo ? 'photo' : '3d';
    const f = (n, l, v, extra = '') => `<label class="field"><span>${l}</span><input class="in" name="${n}" value="${esc(v == null ? '' : v)}" ${extra}></label>`;
    const m = modal({
      title: orig ? `Edit ${orig.name}` : 'Add a dish', wide: true, cls: 'dish-editor',
      body: `<div class="ed-grid">
        <div class="ed-side"><div class="ed-stage"><img class="ed-photo" alt="" hidden><div class="stage" data-stage="edit"></div><p class="ed-none">No picture yet. Add a photo or pick a 3D model.</p>
            <div class="seg ed-seg" role="group" aria-label="Picture" hidden><button type="button" data-eview="photo">Photo</button><button type="button" data-eview="3d">3D</button></div></div>
          <div class="field"><span>Photo</span><div class="ed-pacts"><button type="button" class="btn light sm" data-pup>${icon('upload', 'sm')}Upload</button><button type="button" class="btn light sm" data-plib>${icon('image', 'sm')}Photo library</button><button type="button" class="btn ghost sm" data-pdel>Remove</button></div>
            <input type="file" accept="image/*" data-pfile hidden><small class="faint">A square photo on a plain or see-through background looks best.</small></div>
          <div class="field"><span>3D model <small>optional, for the 3D and VR view</small></span><div class="thumbpick" role="radiogroup" aria-label="3D model"><button type="button" data-model="" aria-pressed="${!d.model}" title="No 3D model" aria-label="No 3D model"><span class="tp-none">None</span></button>${Dishes.LIST.map(([k, l]) => `<button type="button" data-model="${k}" aria-pressed="${d.model === k}" title="${esc(l)}" aria-label="${esc(l)}">${Viewer.img(k, l)}</button>`).join('')}</div></div>
          <label class="row-sw"><span>In stock</span><span class="switch stock"><input type="checkbox" name="instock" ${d.soldOut ? '' : 'checked'}></span></label>
          <label class="row-sw"><span>On the menu</span><span class="switch"><input type="checkbox" name="active" ${d.active !== false ? 'checked' : ''}></span></label></div>
        <form class="ed-form" novalidate data-form>
          ${f('name', 'Name', d.name, 'required maxlength="60"')}
          <div class="grid3"><label class="field"><span>Category</span><input class="in" name="category" list="catlist" value="${esc(d.category)}"><datalist id="catlist">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
            ${f('price', 'Price (₹, before GST)', d.price, 'inputmode="decimal"')}${f('was', 'Price before the offer <small>optional</small>', d.was || '', 'inputmode="decimal" placeholder="No offer"')}</div>
          <div class="grid3"><label class="field"><span>Type</span><select class="in" name="veg"><option value="1" ${d.veg ? 'selected' : ''}>Vegetarian</option><option value="egg" ${D.isEgg(d) ? 'selected' : ''}>Contains egg</option><option value="0" ${!d.veg && !D.isEgg(d) ? 'selected' : ''}>Non-vegetarian</option></select></label>
            ${f('kcal', 'Calories', d.kcal || '', 'inputmode="numeric"')}${f('prep', 'Prep time (min)', d.prep || '', 'inputmode="numeric"')}</div>
          <div class="grid3">${f('size', 'Size or portion', d.size, 'placeholder="220 ml, 2 pieces"')}<label class="field"><span>Served from</span><input class="in" type="time" name="from" value="${esc(d.from)}"></label><label class="field"><span>Until</span><input class="in" type="time" name="to" value="${esc(d.to)}"></label></div>
          <small class="faint ed-tip">Leave both times empty to serve all day.</small>
          <label class="field"><span>Description</span><textarea class="in" name="desc" maxlength="160" rows="2">${esc(d.desc)}</textarea></label>
          ${f('inside', 'What’s inside', d.inside, 'maxlength="160" placeholder="Ingredients guests read on the dish page"')}
          ${f('tags', 'Labels', (d.tags || []).filter((t) => t !== 'Contains egg').join(', '), 'placeholder="Bestseller, Spicy, Eggless"')}
          <div class="field"><span>Allergens</span><div class="ed-checks">${D.ALLERGENS.map((a) => `<label><input type="checkbox" name="alg" value="${esc(a)}" ${d.allergens.includes(a) ? 'checked' : ''}>${esc(a)}</label>`).join('')}</div></div>
          <div class="field"><span>Add-ons</span><div data-extras class="ed-rows"></div><button type="button" class="btn light sm ed-add" data-xadd>${icon('plus', 'sm')}Add an add-on</button></div>
          <div class="field"><span>Recipe, per serving</span><div data-recipe class="ed-rows"></div><button type="button" class="btn light sm ed-add" data-radd>${icon('plus', 'sm')}Add an ingredient</button></div>
          <div class="banner info" data-cost></div>
        </form></div>`,
      actions: [...(orig ? [{ label: 'Delete', cls: 'ghost danger', onClick: async () => { if (await confirmBox(`Delete ${orig.name}? Past bills keep their copy.`, { title: 'Delete this dish?', ok: 'Delete', danger: true })) { await D.api.delDish(orig.id); toast(`${orig.name} deleted`); } } }] : []),
        { label: 'Cancel', cls: 'ghost' }, { label: 'Save dish', cls: '', onClick: () => save() }],
      onClose: () => Viewer.unmount($('[data-stage=edit]', m.el)),
    });
    const recipeEl = $('[data-recipe]', m.el), extrasEl = $('[data-extras]', m.el);
    // the picture: the photo when there is one, the 3D model on request (or when there is no photo)
    const drawPic = () => {
      const st = $('.ed-stage', m.el), ph = $('.ed-photo', m.el), seg = $('.ed-seg', m.el);
      const v = d.photo && (view === 'photo' || !d.model) ? 'photo' : d.model ? '3d' : 'none';
      st.dataset.view = v; ph.hidden = !d.photo;
      if (d.photo) ph.src = Viewer.photoSrc(d.photo, true); else ph.removeAttribute('src');
      seg.hidden = !(d.photo && d.model); $$('[data-eview]', seg).forEach((b) => b.setAttribute('aria-pressed', b.dataset.eview === v));
      $('[data-pdel]', m.el).hidden = !d.photo;
      const stage = $('[data-stage=edit]', m.el);
      if (v === '3d') { if (ctrl) ctrl.show(d.model, 1); else ctrl = Viewer.mount(stage, Viewer.studio({ key: d.model, fit: 0.85, el: 0.55, table: true })); }
      else if (ctrl) { Viewer.unmount(stage); ctrl = null; }
    };
    const library = () => {
      const lib = D.defaultMenu().filter((x) => x.photo);
      const pm = modal({
        title: 'Photo library', cls: 'photo-lib', wide: true,
        body: `<p class="faint">Photos that come with the app. Pick one for ${esc(d.name || 'this dish')}.</p><div class="plib">${lib.map((x) => `<button type="button" data-lib="${esc(x.photo)}" aria-pressed="${d.photo === x.photo}"><img src="${esc(Viewer.photoSrc(x.photo))}" alt="" loading="lazy"><span>${esc(x.name)}</span></button>`).join('')}</div>`,
      });
      pm.el.addEventListener('click', (e) => { const b = e.target.closest('[data-lib]'); if (b) { d.photo = b.dataset.lib; view = 'photo'; pm.close(); drawPic(); } });
    };
    const drawRecipe = () => {
      recipeEl.innerHTML = d.recipe.map((r, i) => { const s = X().stockById[r.ing]; return `<div class="ed-row"><select class="in sm" data-ring="${i}" aria-label="Ingredient">${stock.map((x) => `<option value="${esc(x.id)}" ${x.id === r.ing ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <span class="ed-q"><input class="in sm" inputmode="decimal" value="${r.qty}" data-rqty="${i}" aria-label="Quantity"><small>${esc(s ? s.unit : '')}</small></span><button type="button" class="icon-b danger" data-rdel="${i}" aria-label="Remove ingredient">${icon('trash', 'sm')}</button></div>`; }).join('') || '<small class="faint">No ingredients yet. Without a recipe the dish never sells out on its own.</small>';
      drawCost();
    };
    const drawExtras = () => {
      extrasEl.innerHTML = d.extras.map((x, i) => `<div class="ed-row"><input class="in sm" value="${esc(x.name)}" data-xname="${i}" placeholder="Oat milk" aria-label="Add-on name"><span class="ed-q"><small>₹</small><input class="in sm" inputmode="decimal" value="${esc(x.price)}" data-xprice="${i}" aria-label="Add-on price"></span><button type="button" class="icon-b danger" data-xdel="${i}" aria-label="Remove add-on">${icon('trash', 'sm')}</button></div>`).join('') || '<small class="faint">No add-ons. Guests can still leave a note for the kitchen.</small>';
    };
    const drawCost = () => {
      const price = Math.round((parseFloat($('[name=price]', m.el).value) || 0) * 100), fc = D.foodCost(d, X().stockById);
      $('[data-cost]', m.el).innerHTML = `${icon('chart')}<span>Food cost <b class="money">${D.money(fc, true)}</b> per serving${price ? `, margin <b>${Math.round(((price - fc) / price) * 100)}%</b>` : ''}. Most cafés keep food cost under 30% of the price.</span>`;
    };
    drawRecipe(); drawExtras();
    m.el.addEventListener('input', (e) => {
      const t = e.target;
      if (t.dataset.rqty != null) { d.recipe[+t.dataset.rqty].qty = parseFloat(t.value) || 0; drawCost(); }
      if (t.dataset.xname != null) d.extras[+t.dataset.xname].name = t.value;
      if (t.dataset.xprice != null) d.extras[+t.dataset.xprice].price = parseFloat(t.value) || 0;
      if (t.name === 'price') drawCost();
    });
    m.el.addEventListener('change', (e) => { const t = e.target; if (t.dataset.ring != null) { d.recipe[+t.dataset.ring].ing = t.value; drawRecipe(); } });
    m.el.addEventListener('change', async (e) => {
      const t = e.target; if (!t.matches('[data-pfile]') || !t.files || !t.files[0]) return;
      try { d.photo = await shrinkPhoto(t.files[0]); view = 'photo'; drawPic(); } catch (err) { toast('That file is not a photo this browser can read', 'bad'); }
      t.value = '';
    });
    m.el.addEventListener('click', (e) => {
      const mo = e.target.closest('[data-model]'); if (mo) { d.model = mo.dataset.model; $$('[data-model]', m.el).forEach((b) => b.setAttribute('aria-pressed', b === mo)); if (d.model) view = '3d'; drawPic(); }
      const ev = e.target.closest('[data-eview]'); if (ev) { view = ev.dataset.eview; drawPic(); }
      if (e.target.closest('[data-pup]')) $('[data-pfile]', m.el).click();
      if (e.target.closest('[data-plib]')) library();
      if (e.target.closest('[data-pdel]')) { d.photo = ''; drawPic(); }
      if (e.target.closest('[data-radd]')) { const used = new Set(d.recipe.map((r) => r.ing)); const first = stock.find((s) => !used.has(s.id)); if (first) { d.recipe.push({ ing: first.id, qty: 1 }); drawRecipe(); } }
      const rd = e.target.closest('[data-rdel]'); if (rd) { d.recipe.splice(+rd.dataset.rdel, 1); drawRecipe(); }
      if (e.target.closest('[data-xadd]')) { d.extras.push({ id: '', name: '', price: 0, recipe: [] }); drawExtras(); const i = $$('[data-xname]', m.el).pop(); if (i) i.focus(); }
      const xd = e.target.closest('[data-xdel]'); if (xd) { d.extras.splice(+xd.dataset.xdel, 1); drawExtras(); }
    });
    setTimeout(drawPic, 40);
    async function save() {
      const fm = $('[data-form]', m.el), val = (n) => fm.elements[n].value.trim();
      const name = val('name'), price = parseFloat(val('price')), was = parseFloat(val('was')) || 0;
      if (!name) { toast('Give the dish a name', 'warn'); fm.elements.name.focus(); return false; }
      if (!(price > 0)) { toast('Enter a price above zero', 'warn'); fm.elements.price.focus(); return false; }
      if (was && was <= price) { toast('The price before the offer must be higher than the price', 'warn'); fm.elements.was.focus(); return false; }
      if ((val('from') && !val('to')) || (!val('from') && val('to'))) { toast('Set both serving times, or leave both empty', 'warn'); return false; }
      Object.assign(d, {
        name, category: val('category') || 'Other', price: Math.round(price * 100) / 100, was: Math.round(was * 100) / 100, veg: val('veg') === '1', kcal: parseInt(val('kcal'), 10) || 0, prep: parseInt(val('prep'), 10) || 0,
        size: val('size'), desc: val('desc'), inside: val('inside'), from: val('from'), to: val('to'), tags: [...(val('tags') ? val('tags').split(',').map((t) => t.trim()).filter((t) => t && t.toLowerCase() !== 'contains egg') : []), ...(val('veg') === 'egg' ? ['Contains egg'] : [])],
        allergens: $$('[name=alg]:checked', m.el).map((x) => x.value), active: $('[name=active]', m.el).checked, soldOut: !$('[name=instock]', m.el).checked,
      });
      d.recipe = d.recipe.filter((r) => r.qty > 0);
      const ids = new Set();
      d.extras = d.extras.filter((x) => String(x.name || '').trim()).map((x) => {
        let xid = x.id || slug(x.name), k = 2; while (ids.has(xid)) xid = (x.id || slug(x.name)) + '-' + k++;
        ids.add(xid);
        return { id: xid, name: String(x.name).trim(), price: Math.max(0, Math.round((Number(x.price) || 0) * 100) / 100), recipe: x.recipe || [] };
      });
      if (!d.id) { const base = slug(name); let idn = base, k = 2; while (X().menuById[idn]) idn = base + '-' + k++; d.id = idn; }
      try { await D.api.putDish(d); audit('menu', orig ? `Changed ${name}${orig.price !== d.price ? `: price ${D.rupees(orig.price)} to ${D.rupees(d.price)}` : ''}` : `Added ${name} at ${D.rupees(d.price)}`); toast(`${name} saved`); } catch (e) { return false; }
    }
  }

  /* ---------------- stock ---------------- */
  function stockPage() {
    const sm = X().stockMap, items = Object.values(sm).sort((a, b) => ({ out: 0, low: 1, ok: 2 }[a.state] - { out: 0, low: 1, ok: 2 }[b.state]) || a.name.localeCompare(b.name));
    const value = sumBy(items, (s) => Math.max(0, s.qty) * (Number(s.cost) || 0) * 100);
    const low = items.filter((s) => s.state === 'low').length, out = items.filter((s) => s.state === 'out').length;
    const usedIn = {}; for (const d of S().menu) for (const r of d.recipe || []) (usedIn[r.ing] = usedIn[r.ing] || []).push(d.name);
    const ql = sf.q.trim().toLowerCase();
    const tabs = `<div class="seg" role="tablist">${[['items', 'Ingredients'], ['buy', `Purchase list${low + out ? ` (${low + out})` : ''}`], ['moves', 'Movements']].map(([k, l]) => `<button role="tab" data-st="${k}" aria-pressed="${sf.tab === k}" aria-selected="${sf.tab === k}">${l}</button>`).join('')}</div>`;
    let body = '';
    if (sf.tab === 'items') {
      body = `<div class="s-filters"><label class="s-search">${icon('search')}<input type="search" placeholder="Search ingredients" value="${esc(sf.q)}" data-sq aria-label="Search ingredients"></label></div>
      <div class="s-table"><table class="tbl"><thead><tr><th>Ingredient</th><th>In stock</th><th class="r">Reorder at</th><th>Status</th><th class="r">Value</th><th>Used in</th><th></th></tr></thead><tbody>
      ${items.filter((s) => !ql || s.name.toLowerCase().includes(ql)).map((s) => {
        const pct = Math.max(0, Math.min(100, (s.qty / Math.max(1, s.reorder * 2.5)) * 100));
        return `<tr><td><b>${esc(s.name)}</b><br><span class="faint">${esc(s.supplier || '')}${s.cost ? `${s.supplier ? ', ' : ''}${D.money(Math.round(s.cost * 100 * (s.unit === 'g' || s.unit === 'ml' ? 1000 : 1)), true)} per ${s.unit === 'g' ? 'kg' : s.unit === 'ml' ? 'L' : s.unit}` : ''}</span></td>
          <td><span class="num">${fmtQty(Math.max(0, s.qty), s.unit)}</span><div class="stockbar ${s.state}"><i style="width:${pct}%"></i></div></td><td class="r num">${fmtQty(s.reorder, s.unit)}</td>
          <td>${s.state === 'out' ? chip('bad', 'Out') : s.state === 'low' ? chip('warn', 'Low') : s.state === 'new' ? chip('info', 'Not counted') : chip('ok', 'OK')}</td>
          <td class="r money">${D.money(Math.round(Math.max(0, s.qty) * (Number(s.cost) || 0) * 100))}</td><td class="used">${esc((usedIn[s.id] || []).join(', ') || 'Not in any recipe')}</td>
          <td><div class="row" style="gap:6px;justify-content:flex-end"><button class="btn xs" data-sbuy="${esc(s.id)}">${icon('plus', 'sm')}Purchase</button><button class="btn xs ghost" data-swaste="${esc(s.id)}">Wastage</button><button class="btn xs ghost" data-scount="${esc(s.id)}">Count</button><button class="icon-b" data-sedit="${esc(s.id)}" aria-label="Edit ${esc(s.name)}">${icon('edit', 'sm')}</button></div></td></tr>`;
      }).join('')}</tbody></table></div>`;
    } else if (sf.tab === 'buy') {
      const list = buyList(items);
      body = list.length ? `<p class="muted buy-note">Grouped by supplier. WhatsApp order opens a chat with the order typed out; save a supplier’s number once to send it straight to them.</p>
        <div class="s-table"><table class="tbl buy"><thead><tr><th>Ingredient</th><th>In stock</th><th class="r">Suggested order</th><th class="r">Estimated cost</th><th></th></tr></thead><tbody>
        ${supplierGroups(list).map((g) => `<tr class="sup-h"><td colspan="5"><div class="sup-row"><span class="grow"><b>${esc(g.name || 'No supplier set')}</b><small>${g.house ? 'Made in-house' : g.phone ? `WhatsApp ${esc(D.fmtPhone(g.phone))}` : g.name ? 'No WhatsApp number saved' : 'Set a supplier on these ingredients to group them'} · ${D.money(g.est)}</small></span>
          ${g.house ? '' : `<a class="btn xs ok wa" href="${esc(g.wa.url)}" target="_blank" rel="noopener" data-wa="${esc(g.key)}">${icon('chat', 'sm')}WhatsApp order</a><button class="btn xs ghost" data-supcopy="${esc(g.key)}">${icon('copy', 'sm')}Copy</button>${g.name ? `<button class="btn xs ghost" data-supnum="${esc(g.name)}">${g.phone ? 'Change number' : 'Add number'}</button>` : ''}`}</div></td></tr>
          ${g.items.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${fmtQty(Math.max(0, s.qty), s.unit)}</td><td class="r num">${fmtQty(s.sug, s.unit)}</td><td class="r money">${D.money(s.est)}</td><td class="r"><button class="btn xs" data-sbuy="${esc(s.id)}" data-sugg="${s.sug}">Received</button></td></tr>`).join('')}`).join('')}
        <tr class="tot"><td colspan="3"><b>Total</b></td><td class="r money"><b>${D.money(sumBy(list, (s) => s.est))}</b></td><td></td></tr></tbody></table></div>
        <div class="row" style="margin-top:12px"><button class="btn ghost sm" data-a="buycopy">${icon('copy', 'sm')}Copy list</button><button class="btn ghost sm" data-a="buycsv">${icon('download', 'sm')}Download CSV</button></div>`
        : `<div class="s-box">${emptyBox('check', 'Nothing to reorder', 'Every ingredient is above its reorder level.')}</div>`;
    } else {
      const sod = D.startOfDay(), used = {};
      for (const o of S().orders) if (o.createdAt >= sod && o.status !== 'cancelled') for (const k in o.use || {}) used[k] = (used[k] || 0) + o.use[k];
      const usedRows = Object.entries(used).map(([k, v]) => ({ s: X().stockById[k], v })).filter((r) => r.s).sort((a, b) => b.v * (b.s.cost || 0) - a.v * (a.s.cost || 0));
      body = `<div class="dash"><div class="s-box"><h2>Stock movements <small>Purchases, wastage, counts and transfers</small></h2>${S().ledger.length ? `<div class="s-table flat"><table class="tbl"><thead><tr><th>When</th><th>Ingredient</th><th>Type</th><th class="r">Change</th><th>Note</th></tr></thead><tbody>
        ${S().ledger.slice(0, 80).map((e) => { const s = X().stockById[e.ing]; return `<tr><td>${D.dateShort(e.at)}, ${D.time12(e.at)}</td><td>${esc(s ? s.name : e.ing)}</td><td>${{ purchase: chip('ok', 'Purchase'), waste: chip('bad', 'Wastage'), count: chip('info', 'Count'), transfer: chip('new', 'Transfer') }[e.type] || esc(e.type)}</td><td class="r num">${e.qty > 0 ? '+' : ''}${s ? fmtQty(e.qty, s.unit) : esc(e.qty)}</td><td class="muted">${esc(e.note || '')}</td></tr>`; }).join('')}</tbody></table></div>` : '<p class="muted">No purchases, wastage or counts recorded yet.</p>'}</div>
        <div class="s-box"><h2>Used today <small>From today’s orders</small></h2>${usedRows.length ? hbars(usedRows.slice(0, 12).map((r) => ({ l: r.s.name, v: r.v * (r.s.cost || 0), q: r.v, u: r.s.unit })), (r) => fmtQty(r.q, r.u)) : '<p class="muted">Nothing used yet today.</p>'}</div></div>`;
    }
    return head('Stock', 'Every order deducts its recipe from stock. Dishes sell out on their own when an ingredient runs out.', `${role() !== 'purchase' ? `<button class="btn ghost" data-a="stock">${icon('utensils', 'sm')}Dishes in/out</button>` : ''}${allowed('buy') ? `<a class="btn ghost" href="#staff-buy">${icon('truck', 'sm')}Purchasing</a>` : ''}<button class="btn" data-a="snew">${icon('plus')}Add ingredient</button>`) +
      `<div class="kpis"><div class="kpi"><small>Ingredients</small><b>${items.length}</b></div><div class="kpi"><small>Running low</small><b class="${low ? 'warn' : ''}">${low}</b></div>
       <div class="kpi"><small>Out</small><b class="${out ? 'bad' : ''}">${out}</b></div><div class="kpi"><small>Stock value</small><b class="money">${D.money(Math.round(value / 100) * 100)}</b></div></div>
      <div class="s-tabs">${tabs}</div>${body}`;
  }
  function buyList(items) {
    return items.filter((s) => s.state === 'low' || s.state === 'out').map((s) => { const r = D.suggest(s); return Object.assign({}, s, { sug: r, est: Math.round(r * (Number(s.cost) || 0) * 100) }); });
  }
  // the purchase list by supplier, each with its WhatsApp order
  function supplierGroups(list) {
    const by = new Map();
    for (const s of list) { const name = String(s.supplier || '').trim(), key = name.toLowerCase(); if (!by.has(key)) by.set(key, { key, name, items: [] }); by.get(key).items.push(s); }
    return [...by.values()].sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.localeCompare(b.name)).map((g) => {
      const phone = D.supplierPhone(set(), g.name);
      return Object.assign(g, { phone, house: /^in[\s-]?house$/i.test(g.name), est: sumBy(g.items, (s) => s.est), wa: D.waOrder(set().name, g.items.map((s) => `${s.name}: ${fmtQty(s.sug, s.unit)}`), phone) });
    });
  }
  const groupOf = (key) => supplierGroups(buyList(Object.values(X().stockMap))).find((g) => g.key === key);
  function supplierNumber(name) {
    const cur = D.supplierPhone(set(), name);
    modal({
      title: `WhatsApp number for ${name}`,
      body: `<label class="field"><span>Mobile number</span><input class="in" type="tel" inputmode="tel" autocomplete="off" data-wn value="${esc(cur ? D.fmtPhone(cur) : '')}" placeholder="98765 43210" autofocus></label><p class="muted" style="margin:0">Purchase orders for ${esc(name)} open this WhatsApp chat. Clear the number to remove it.</p>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, {
        label: 'Save', cls: '', onClick: async (mm) => {
          const raw = $('[data-wn]', mm.el).value.trim(), ph = raw ? D.cleanPhone(raw) : '';
          if (raw && !ph) { toast('Enter a 10-digit mobile number', 'warn'); return false; }
          const k = name.trim().toLowerCase(), list = (Array.isArray(set().suppliers) ? set().suppliers : []).filter((x) => String(x.name || '').trim().toLowerCase() !== k);
          if (ph) list.push({ name: name.trim(), phone: ph });
          try { await D.api.setSettings({ suppliers: list }); } catch (e) { return false; }
          toast(ph ? `Saved the number for ${name}` : `Removed the number for ${name}`);
        },
      }],
    });
  }
  const mv = (e) => D.api.addLedger(Object.assign({ id: D.rid('mv_'), branch: curBranch, by: me ? me.name : '' }, e));
  function stockDialog(kind, id, sugg) {
    const s = X().stockMap[id]; if (!s) return;
    const unitBig = s.unit === 'g' ? 'kg' : s.unit === 'ml' ? 'L' : s.unit, mult = s.unit === 'g' || s.unit === 'ml' ? 1000 : 1;
    const titles = { buy: `Purchase of ${s.name}`, waste: `Wastage of ${s.name}`, count: `Count ${s.name}` };
    const body = kind === 'buy' ? `<div class="grid2"><label class="field"><span>Quantity received (${unitBig})</span><input class="in" inputmode="decimal" data-q autofocus value="${sugg ? +(sugg / mult).toFixed(3) : ''}"></label>
        <label class="field"><span>Cost per ${unitBig} (₹)</span><input class="in" inputmode="decimal" data-c value="${+((s.cost || 0) * mult).toFixed(2)}"></label></div>
        <div class="grid2"><label class="field"><span>Supplier</span><input class="in" data-sup value="${esc(s.supplier || '')}"></label><label class="field"><span>Bill number</span><input class="in" data-ref></label></div>
        <label class="field"><span>Paid</span><select class="in" data-paid><option value="">Not yet, on credit</option>${Object.entries(D.EXP_PAY).map(([x, l]) => `<option value="${x}">${esc(l)}</option>`).join('')}</select></label>`
      : kind === 'waste' ? `<label class="field"><span>Quantity wasted (${unitBig})</span><input class="in" inputmode="decimal" data-q autofocus></label>
        <label class="field"><span>Reason</span><select class="in" data-reason><option>Spoiled</option><option>Expired</option><option>Spilled or dropped</option><option>Made too much</option><option>Sent back by a guest</option><option>Staff meal</option><option>Other</option></select></label>`
        : `<p class="muted" style="margin-top:0">${s.state === 'new' ? 'This branch has not counted it yet. Weigh or count what is on the shelf; from then on every order takes its recipe off this count.' : `The system expects <b>${fmtQty(Math.max(0, s.qty), s.unit)}</b>. Weigh or count what is on the shelf and enter it below. The difference is recorded.`}</p><label class="field"><span>Counted quantity (${unitBig})</span><input class="in" inputmode="decimal" data-q autofocus></label>`;
    modal({
      title: titles[kind], body, actions: [{ label: 'Cancel', cls: 'ghost' }, {
        label: kind === 'buy' ? 'Add to stock' : kind === 'waste' ? 'Record wastage' : 'Save count', cls: '', onClick: async (mm) => {
          const q = parseFloat($('[data-q]', mm.el).value);
          if (!(q >= 0) || (kind !== 'count' && !(q > 0))) { toast('Enter a quantity', 'warn'); return false; }
          const qty = Math.round(q * mult * 1000) / 1000, now = Date.now();
          if (kind === 'buy') {
            const c = parseFloat($('[data-c]', mm.el).value), sup = $('[data-sup]', mm.el).value.trim();
            await D.startTracking(curBranch, s.id, now);
            await mv({ at: now, ing: s.id, type: 'purchase', qty, cost: c >= 0 ? c / mult : s.cost, note: [sup, $('[data-ref]', mm.el).value.trim()].filter(Boolean).join(', ') });
            if ((c >= 0 && Math.abs(c / mult - (s.cost || 0)) > 1e-9) || sup !== (s.supplier || '')) await D.putIngredient(curBranch, s.id, { cost: c >= 0 ? c / mult : s.cost, supplier: sup });
            const paidBy = $('[data-paid]', mm.el).value, amt = Math.round(qty * (c >= 0 ? c / mult : Number(s.cost) || 0) * 100), ref = $('[data-ref]', mm.el).value.trim();
            if (paidBy && amt > 0) await D.api.putExpenses([D.cleanExpense({ at: now, amount: amt, cat: 'ingredients', method: paidBy, note: `${s.name}, ${fmtQty(qty, s.unit)}${sup ? ` from ${sup}` : ''}${ref ? `, bill ${ref}` : ''}`, ing: s.id, branch: curBranch })]);
            audit('stock', `Received ${fmtQty(qty, s.unit)} of ${s.name}${sup ? ` from ${sup}` : ''}`);
            toast(`Added ${fmtQty(qty, s.unit)} of ${s.name}${paidBy && amt > 0 ? ` and ${D.money(amt, true)} to expenses` : ''}`);
          } else if (kind === 'waste') {
            const why = $('[data-reason]', mm.el).value;
            await mv({ at: now, ing: s.id, type: 'waste', qty: -qty, note: why });
            audit('stock', `Wasted ${fmtQty(qty, s.unit)} of ${s.name}: ${why.toLowerCase()}`);
            toast(`Recorded ${fmtQty(qty, s.unit)} wastage`);
          } else {
            await D.putIngredient(curBranch, s.id, { base: qty, baseAt: now });
            await mv({ at: now, ing: s.id, type: 'count', qty: s.state === 'new' ? qty : Math.round((qty - s.qty) * 1000) / 1000, note: `Counted ${fmtQty(qty, s.unit)}` });
            audit('stock', `Counted ${s.name}: ${fmtQty(qty, s.unit)}${s.state === 'new' ? '' : ` (expected ${fmtQty(Math.max(0, s.qty), s.unit)})`}`);
            toast(`${s.name} set to ${fmtQty(qty, s.unit)}`);
          }
        },
      }],
    });
  }
  function ingredientEditor(id) {
    const s = id ? X().stockMap[id] : null, units = ['g', 'ml', 'pc', 'slice'];
    modal({
      title: s ? `Edit ${s.name}` : 'Add an ingredient', body: `<label class="field"><span>Name</span><input class="in" data-n value="${esc(s ? s.name : '')}" autofocus></label>
        <div class="grid2"><label class="field"><span>Unit</span><select class="in" data-u>${units.map((u) => `<option ${s && s.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
        <label class="field"><span>Cost per unit (₹)</span><input class="in" inputmode="decimal" data-c value="${s ? s.cost : ''}"></label></div>
        <div class="grid2"><label class="field"><span>Reorder at${set().multi ? ' <small>this branch</small>' : ''}</span><input class="in" inputmode="decimal" data-r value="${s ? s.reorder : ''}"></label>
        <label class="field"><span>Order up to (par)${set().multi ? ' <small>this branch</small>' : ''}</span><input class="in" inputmode="decimal" data-par value="${s && Number(s.par) > 0 ? s.par : ''}" placeholder="${s ? `${D.parOf(s)}, twice the reorder level` : 'Twice the reorder level'}"></label></div>
        <div class="grid2"><label class="field"><span>Supplier</span><input class="in" data-sup value="${esc(s ? s.supplier || '' : '')}"></label>
        ${s ? '' : '<label class="field"><span>Opening stock</span><input class="in" inputmode="decimal" data-o></label>'}</div>
        <small class="faint">Quantities use the unit you pick, for example grams for coffee beans.</small>`,
      actions: [...(s ? [{ label: 'Delete', cls: 'ghost danger', onClick: async () => { const used = S().menu.filter((d) => (d.recipe || []).some((r) => r.ing === s.id)); if (used.length) { toast(`Used in ${used.map((d) => d.name).join(', ')}. Remove it from those recipes first.`, 'warn', 4000); return false; } if (await confirmBox(`Delete ${s.name}?`, { ok: 'Delete', danger: true })) { await D.api.delStock(s.id); toast(`${s.name} deleted`); } } }] : []),
        { label: 'Cancel', cls: 'ghost' }, { label: 'Save', cls: '', onClick: async (mm) => {
          const name = $('[data-n]', mm.el).value.trim(); if (!name) { toast('Enter a name', 'warn'); return false; }
          const rec = { name, unit: $('[data-u]', mm.el).value, reorder: parseFloat($('[data-r]', mm.el).value) || 0, par: parseFloat($('[data-par]', mm.el).value) || 0, cost: parseFloat($('[data-c]', mm.el).value) || 0, supplier: $('[data-sup]', mm.el).value.trim() };
          if (s) await D.putIngredient(curBranch, s.id, rec);
          else { let idn = slug(name), k = 2; while (X().stockById[idn]) idn = slug(name) + '-' + k++; await D.putIngredient(curBranch, idn, Object.assign({ base: parseFloat($('[data-o]', mm.el).value) || 0, baseAt: Date.now() }, rec)); }
          audit('stock', `${s ? 'Changed' : 'Added'} the ingredient ${name}`);
          toast(`${name} saved`);
        } }],
    });
  }

  /* ---------------- customers ---------------- */
  /* ---------------- customers (CRM): every guest with a phone number, their stamp card, visits and spend ---------------- */
  const DAY = 864e5;
  const SEGS = [['all', 'All guests', ''], ['reward', 'Reward ready', 'Their stamp card is full'], ['regular', 'Regulars', '3 or more visits in the last 60 days'],
    ['new', 'New', 'First visit in the last 30 days'], ['lapsed', 'Not back in 30 days', '2 or more visits, none in the last 30 days'],
    ['bday', 'Birthdays this month', 'Birthday saved in their profile'], ['app', 'Have the app', 'Signed in on the customer app']];
  const SEG_CHIP = [['reward', 'ok', 'Reward ready'], ['regular', 'info', 'Regular'], ['new', 'new', 'New'], ['lapsed', 'warn', 'Not back lately'], ['bday', 'gold', 'Birthday this month']];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  const lcFirst = (t) => String(t).charAt(0).toLowerCase() + String(t).slice(1);
  const avgBill = (g) => (g.n ? D.money(Math.round(g.v / g.n / 100) * 100) : '–');
  const bdayText = (b) => (/^\d{2}-\d{2}$/.test(b || '') ? `${+b.slice(3)} ${MONTHS[+b.slice(0, 2) - 1] || ''}` : '');
  const daysAgo = (t) => { const d = Math.round((D.startOfDay() - D.startOfDay(t)) / DAY); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 14 ? `${d} days ago` : d < 60 ? `${Math.round(d / 7)} weeks ago` : `${Math.round(d / 30)} months ago`; };
  const monthYear = (t) => new Date(t).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const segChips = (g, max = 2) => SEG_CHIP.filter(([k]) => g.seg.has(k)).slice(0, max).map(([, cls, l]) => chip(cls, esc(l))).join(' ');
  const miniCard = (g) => `<span class="mini-card" title="${g.card.stamps} of ${g.card.goal} stamps">${Array.from({ length: g.card.goal }, (_, i) => `<i class="${i < g.card.stamps ? 'on' : ''}"></i>`).join('')}</span>`;
  // one profile per phone number: accounts from the app or added by staff, and numbers typed on counter bills
  function guests() {
    const s = set(), now = Date.now(), by = {}, month = new Date(now).getMonth() + 1;
    const mk = (phone, c) => ({ phone, c, name: (c && c.name) || '', n: 0, v: 0, n60: 0, first: 0, last: 0, orders: [], items: {} });
    for (const c of S().customers || []) if (c && c.phone) by[c.phone] = mk(c.phone, c);
    for (const o of G().orders) {
      if (!o.phone) continue;
      const g = by[o.phone] || (by[o.phone] = mk(o.phone, null));
      if (!g.name && o.custName) g.name = o.custName;
      g.orders.push(o);
      if (!sales(o)) continue;
      g.n++; g.v += o.total || 0; if (now - o.createdAt < 60 * DAY) g.n60++;
      g.first = g.first ? Math.min(g.first, o.createdAt) : o.createdAt; g.last = Math.max(g.last, o.createdAt);
      for (const l of o.items || []) g.items[l.name] = (g.items[l.name] || 0) + l.qty;
    }
    return Object.values(by).map((g) => {
      const c = g.c || {}, t = [g.first, c.createdAt].filter(Boolean);
      g.since = t.length ? Math.min(...t) : 0;
      g.card = D.card(g.phone, g.orders, s, c.stampAdj || [], now);
      g.seg = new Set();
      if (D.stampOn(s) && g.card.ready) g.seg.add('reward');
      if (g.n60 >= 3) g.seg.add('regular');
      if (g.since && now - g.since < 30 * DAY) g.seg.add('new');
      if (g.n >= 2 && now - g.last >= 30 * DAY) g.seg.add('lapsed');
      if (c.bday && +String(c.bday).slice(0, 2) === month) g.seg.add('bday');
      if (c.pin) g.seg.add('app');
      return g;
    });
  }
  function custRows(all) {
    const ql = cf.q.trim().toLowerCase(), qd = ql.replace(/\D/g, '');
    const rows = all.filter((g) => (cf.seg === 'all' || g.seg.has(cf.seg)) && (!ql || g.name.toLowerCase().includes(ql) || (qd.length >= 3 && g.phone.includes(qd))));
    const by = { last: (a, b) => (b.last || b.since) - (a.last || a.since), spent: (a, b) => b.v - a.v, visits: (a, b) => b.n - a.n || b.v - a.v, name: (a, b) => (a.name || '~').localeCompare(b.name || '~') };
    return rows.sort(by[cf.sort] || by.last);
  }
  function customers() {
    const s = set(), all = guests(), now = Date.now(), d0 = new Date(now), som = new Date(d0.getFullYear(), d0.getMonth(), 1).getTime();
    const segs = SEGS.filter(([k]) => k !== 'reward' || D.stampOn(s));
    if (!segs.some(([k]) => k === cf.seg)) cf.seg = 'all';
    const cnt = (k) => (k === 'all' ? all.length : all.filter((g) => g.seg.has(k)).length);
    const rows = custRows(all);
    const withOrders = all.filter((g) => g.n > 0), repeat = withOrders.filter((g) => g.n >= 2).length, active = all.filter((g) => g.last && now - g.last < 30 * DAY).length;
    const ready = sumBy(all, (g) => g.card.ready), month = G().orders.filter((o) => o.createdAt >= som && sales(o));
    const given = sumBy(month.filter(paid), (o) => o.stamps || 0), used = month.filter((o) => o.stampUse), usedV = sumBy(used, (o) => o.stampOff || 0);
    const kpis = `<div class="kpis">
      <div class="kpi"><small>Guests</small><b>${all.length}</b><span>${cnt('app')} with the app · ${active} came in the last 30 days</span></div>
      <div class="kpi"><small>Come back</small><b>${withOrders.length ? Math.round((repeat / withOrders.length) * 100) + '%' : '–'}</b><span>${repeat} of ${withOrders.length} guests ordered more than once</span></div>
      ${D.stampOn(s) ? `<div class="kpi"><small>Stamps given this month</small><b>${given}</b><span>${plural(used.length, 'reward')} used · ${D.money(usedV)} off</span></div>
      <div class="kpi"><small>Rewards ready</small><b>${ready}</b><span>${ready ? `Worth up to ${D.rupees(ready * (Number(s.stampValue) || 0))}` : 'No full cards right now'}</span></div>`
    : `<div class="kpi"><small>Stamp card</small><b>Off</b><span>Turn it on in Setup to reward regulars</span></div>`}</div>`;
    return head('Customers', `Every guest who gave a phone number: visits, spend and ${D.stampOn(s) ? 'stamp card' : 'points'}. Tap a guest for their profile.`,
        `<button class="btn ghost" data-a="ccsv">${icon('download', 'sm')}Export list</button><button class="btn" data-a="cnew">${icon('plus', 'sm')}Add guest</button>`) + kpis +
      `<div class="s-filters"><label class="s-search">${icon('search')}<input type="search" placeholder="Name or phone" value="${esc(cf.q)}" data-cq aria-label="Search guests"></label>
        <label class="s-sort"><span>Sort</span><select class="in sm" data-csort aria-label="Sort guests">${[['last', 'Last visit'], ['spent', 'Most spent'], ['visits', 'Most visits'], ['name', 'Name']].map(([k, l]) => `<option value="${k}" ${cf.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="pills c-segs" role="group" aria-label="Show guests">${segs.map(([k, l, tip]) => `<button class="pill" data-cseg="${k}" aria-pressed="${cf.seg === k}"${tip ? ` title="${esc(tip)}"` : ''}>${l}<small>${cnt(k)}</small></button>`).join('')}</div>
      <div class="s-table"><table class="tbl cust-tbl"><thead><tr><th>Guest</th><th>Phone</th><th class="r">Visits</th><th class="r">Spent</th><th class="r">Average bill</th>${D.stampOn(s) ? '<th>Stamp card</th>' : ''}${s.loyalty !== false ? '<th class="r">Points</th>' : ''}<th>Last visit</th></tr></thead><tbody>
      ${rows.slice(0, 400).map((g) => `<tr class="click" data-cust="${esc(g.phone)}" tabindex="0"><td><div class="row" style="gap:10px"><span class="avatar xs">${esc(UI.initials(g.name)) || icon('user', 'sm')}</span><span class="cu-n"><b>${esc(g.name || 'Guest')}</b>${segChips(g)}</span></div></td>
        <td class="nowrap">${esc(D.fmtPhone(g.phone))}</td><td class="r num">${g.n}</td><td class="r money">${D.money(g.v)}</td><td class="r money">${avgBill(g)}</td>
        ${D.stampOn(s) ? `<td><span class="row" style="gap:8px">${miniCard(g)}<small class="num">${g.card.stamps}/${g.card.goal}</small>${g.card.ready ? chip('ok', `${icon('gift', 'sm')}${g.card.ready > 1 ? g.card.ready + ' ready' : 'Ready'}`) : ''}</span></td>` : ''}
        ${s.loyalty !== false ? `<td class="r num">${D.points(g.phone, g.orders, s).balance}</td>` : ''}
        <td class="nowrap">${g.last ? `${esc(daysAgo(g.last))}<br><span class="faint">${esc(D.dateShort(g.last))}</span>` : '<span class="faint">No orders yet</span>'}</td></tr>`).join('') ||
      `<tr><td colspan="8">${all.length ? emptyBox('search', 'No guests match', 'Try another name, number or group.') : emptyBox('users', 'No guests yet', 'Guests appear here when they sign in on the customer app, or when you add their phone number to a bill.')}</td></tr>`}
      </tbody></table></div>${rows.length > 400 ? `<p class="faint">Showing 400 of ${rows.length}. Export the list for all of them.</p>` : ''}`;
  }
  // a guest's profile: stamp card with manual stamps, habits, favourite dishes, orders, contact and notes
  function custDialog(phone) {
    let g = guests().find((x) => x.phone === phone); if (!g) return;
    const c0 = g.c || {}, bd = /^\d{2}-\d{2}$/.test(c0.bday || '') ? c0.bday.split('-') : ['', ''];
    const m = modal({
      title: 'Guest profile', wide: true, cls: 'cust-dialog', foot: false, onClose: () => { cdlg = null; },
      body: `<div class="cd-grid"><div class="cd-main" data-cmain></div><aside class="cd-side">
        <form class="cd-form" data-cform novalidate><h3 class="sheet-sub" style="margin-top:0">Profile</h3>
          <label class="field"><span>Name</span><input class="in" name="name" maxlength="40" value="${esc(g.name)}" autocomplete="off"></label>
          <div class="field"><span>Birthday</span><div class="grid2"><select class="in" name="bd" aria-label="Birthday, day"><option value="">Day</option>${Array.from({ length: 31 }, (_, i) => `<option value="${D.pad2(i + 1)}" ${bd[1] === D.pad2(i + 1) ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>
            <select class="in" name="bm" aria-label="Birthday, month"><option value="">Month</option>${MONTHS.map((l, i) => `<option value="${D.pad2(i + 1)}" ${bd[0] === D.pad2(i + 1) ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
          <label class="field"><span>Preferences and allergies</span><textarea class="in" name="note" rows="3" maxlength="120" placeholder="Oat milk, less sugar, allergic to peanuts">${esc(c0.note || '')}</textarea><small class="faint">Shows on their bills at the counter, order tickets and kitchen tickets.</small></label>
          <button class="btn block" type="submit">${icon('check', 'sm')}Save profile</button></form>
        ${c0.pin ? `<button class="btn ghost sm block" data-cpin="${esc(phone)}">${icon('refresh', 'sm')}Reset the app PIN</button>` : ''}
      </aside></div>`,
    });
    const draw = () => { const n = guests().find((x) => x.phone === phone); if (n) g = n; const el = $('[data-cmain]', m.el); if (el) el.innerHTML = custMain(g); };
    draw(); cdlg = { m, draw };
    m.el.addEventListener('click', (e) => {
      const t = e.target;
      let el;
      if ((el = t.closest('[data-cadj]'))) return stampAdjust(g, +el.dataset.cadj);
      if ((el = t.closest('[data-cpin]'))) return resetPin(el.dataset.cpin);
      if ((el = t.closest('[data-bill]'))) return billDialog(el.dataset.bill);
      if ((el = t.closest('[data-ccopy]'))) return UI.copy(el.dataset.ccopy);
    });
    m.el.addEventListener('submit', (e) => { e.preventDefault(); saveProfile(phone, e.target); });
  }
  function custMain(g) {
    const s = set(), c = g.c || {}, cd = g.card, fn = firstName(g.name) || 'there', st = D.stampOn(s);
    const paidL = g.orders.filter(sales), part = (f) => paidL.filter(f).length;
    const fav = Object.entries(g.items).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const hour = (o) => new Date(o.createdAt).getHours();
    const when = [['Mornings', part((o) => hour(o) < 12)], ['Afternoons', part((o) => hour(o) >= 12 && hour(o) < 17)], ['Evenings', part((o) => hour(o) >= 17)]].sort((a, b) => b[1] - a[1])[0][0];
    const pays = ['upi', 'card', 'cash'].map((k) => [PAY[k], part((o) => o.pay && o.pay.method === k)]).sort((a, b) => b[1] - a[1]);
    const msg = st && cd.ready ? `Hi ${fn}, your ${s.name} stamp card is full! Your reward is ready: ${s.stampReward || D.rupees(s.stampValue) + ' off your bill'}. See you soon.`
      : g.seg.has('bday') ? `Happy birthday, ${fn}! Warm wishes from all of us at ${s.name}.`
        : g.seg.has('lapsed') ? `Hi ${fn}, we miss you at ${s.name}.${st && cd.stamps ? ` You have ${cd.stamps} of ${cd.goal} stamps on your card.` : ''} See you soon!`
          : `Hi ${fn}, thank you for visiting ${s.name}!`;
    const contact = c.demo ? chip('', 'Sample guest') : `<a class="btn ghost sm" href="tel:+91${esc(g.phone)}">${icon('phone', 'sm')}Call</a>
      <a class="btn ghost sm" href="https://wa.me/91${esc(g.phone)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${icon('chat', 'sm')}WhatsApp</a>
      <button class="icon-b" data-ccopy="${esc(g.phone)}" aria-label="Copy the number" title="Copy the number">${icon('copy', 'sm')}</button>`;
    const adj = (c.stampAdj || []).slice(-3).reverse();
    const stamp = st ? `<div class="cd-stamp"><div class="cd-st-h"><div class="grow"><b>${cd.stamps} of ${cd.goal} stamps</b>
        <small>${cd.ready ? `<span class="rw">${plural(cd.ready, 'reward')} ready</span>` : `${plural(cd.goal - cd.stamps, 'more stamp')} for a reward`} · ${cd.earned} earned in all · ${plural(cd.used, 'reward')} used${cd.pending ? ` · ${plural(cd.pending, 'stamp')} waiting for payment` : ''}${cd.expires ? ` · part-filled card clears ${esc(D.dateShort(cd.expires))}` : ''}</small></div>
        <button class="btn ghost sm" data-cadj="-1" ${cd.stamps ? '' : 'disabled'}>${icon('minus', 'sm')}Take one off</button><button class="btn sm" data-cadj="1">${icon('plus', 'sm')}Add a stamp</button></div>
      <div class="st-grid" style="--cols:${Math.min(10, cd.goal)}">${Array.from({ length: cd.goal }, (_, i) => `<span class="${i < cd.stamps ? 'on' : i === cd.goal - 1 ? 'gift' : ''}">${i < cd.stamps ? icon('cup', 'sm') : i === cd.goal - 1 ? icon('gift', 'sm') : i + 1}</span>`).join('')}</div>
      ${adj.length ? `<p class="cd-adj">${adj.map((a) => `${a.n > 0 ? 'Added' : 'Took off'} ${plural(Math.abs(a.n), 'stamp')} on ${esc(D.dateShort(a.at))}${a.note ? `: ${esc(a.note)}` : ''}`).join(' · ')}</p>` : ''}</div>` : '';
    const list = g.orders.slice().sort((a, b) => b.createdAt - a.createdAt);
    return `<div class="cd-top"><span class="avatar">${esc(UI.initials(g.name)) || icon('user')}</span><div class="grow"><h3>${esc(g.name || 'Guest')}</h3>
        <p>${esc(D.fmtPhone(g.phone))}${g.since ? ` · guest since ${esc(monthYear(g.since))}` : ''}${bdayText(c.bday) ? ` · birthday ${esc(bdayText(c.bday))}` : ''}</p>
        <div class="cd-chips">${segChips(g, 5)}${c.pin ? chip('', `${icon('phone', 'sm')}Has the app`) : ''}</div></div><div class="cd-contact">${contact}</div></div>
      ${c.note ? `<div class="banner info">${icon('info')}<span>${esc(c.note)}</span></div>` : ''}
      <div class="cd-stats"><div><small>Visits</small><b>${g.n}</b></div><div><small>Spent</small><b class="money">${D.money(g.v)}</b></div><div><small>Average bill</small><b class="money">${avgBill(g)}</b></div><div><small>Last visit</small><b>${g.last ? esc(daysAgo(g.last)) : '–'}</b></div></div>
      ${stamp}
      <div class="cd-cols"><div><h3 class="sheet-sub">Favourite dishes</h3>${fav.length ? `<ul class="cd-list">${fav.map(([n, q]) => `<li><span class="grow">${esc(n)}</span><b>${q}×</b></li>`).join('')}</ul>` : '<p class="muted">No orders yet.</p>'}</div>
        <div><h3 class="sheet-sub">Habits</h3>${paidL.length ? `<ul class="cd-list"><li><span class="grow">Usually comes</span><b>${when}</b></li><li><span class="grow">Takeaway</span><b>${Math.round((part((o) => o.type === 'takeaway') / paidL.length) * 100)}% of orders</b></li><li><span class="grow">Usually pays by</span><b>${esc(pays[0][1] ? pays[0][0] : '–')}</b></li></ul>` : '<p class="muted">No orders yet.</p>'}</div></div>
      <h3 class="sheet-sub">Orders <small>${plural(list.length, 'order')}</small></h3>
      ${list.length ? `<div class="cd-orders">${list.slice(0, 12).map((o) => `<button class="cd-o" data-bill="${esc(o.id)}"><span class="grow"><b>${esc(D.dateShort(o.createdAt))}, ${esc(D.time12(o.createdAt))} · ${esc(whereOf(o))}</b><small>${esc((o.items || []).map((l) => `${l.qty}× ${l.name}`).join(', ')).slice(0, 80)}</small></span>
        ${st && o.stamps && paid(o) ? `<span class="cd-st" title="${plural(o.stamps, 'stamp')}">${icon('stamp', 'sm')}${o.stamps}</span>` : ''}${o.stampUse ? `<span class="cd-st rw" title="Reward used">${icon('gift', 'sm')}</span>` : ''}<b class="money">${D.money(o.total)}</b>${stChip(o)}</button>`).join('')}</div>${list.length > 12 ? `<p class="faint">The latest 12. Search the phone number under Bills for the rest.</p>` : ''}` : '<p class="muted">No orders yet. Stamps and visits appear here after their first bill.</p>'}`;
  }
  // a short reason for a manual stamp; resolves to null when cancelled
  function askNote(title, ph, ok) {
    return new Promise((res) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; res(v); } };
      const m = modal({
        title, onClose: () => finish(null),
        body: `<label class="field"><span>Reason <small class="faint">optional</small></span><input class="in" maxlength="60" data-an placeholder="${esc(ph)}" autocomplete="off" autofocus></label>`,
        actions: [{ label: 'Cancel', cls: 'ghost' }, { label: ok, cls: '', onClick: (api) => finish($('[data-an]', api.el).value.trim()) }],
      });
      m.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-an]')) { e.preventDefault(); finish(e.target.value.trim()); m.close(); } });
    });
  }
  async function stampAdjust(g, n) {
    const note = await askNote(n > 0 ? `Add a stamp for ${g.name || 'this guest'}?` : `Take a stamp off for ${g.name || 'this guest'}?`, n > 0 ? 'For example: missed on a bill' : 'For example: added by mistake', n > 0 ? 'Add stamp' : 'Take it off');
    if (note === null) return;
    try {
      const cur = (await D.api.getCustomer(g.phone)) || { phone: g.phone, name: g.name || '', pin: '', createdAt: Date.now(), last: 0 };
      await D.api.putCustomer(Object.assign({}, cur, { stampAdj: (cur.stampAdj || []).concat([{ at: Date.now(), n, note }]) }));
      toast(n > 0 ? `Stamp added for ${g.name || 'the guest'}` : 'Stamp taken off');
    } catch (e) { /* handled globally */ }
  }
  async function saveProfile(phone, f) {
    const el = f.elements, name = el.name.value.trim().replace(/\s+/g, ' ').slice(0, 40), d = el.bd.value, mo = el.bm.value, note = el.note.value.trim().replace(/\s+/g, ' ').slice(0, 120);
    if (!!d !== !!mo) return toast('Pick both the day and the month of the birthday', 'warn');
    try {
      const cur = (await D.api.getCustomer(phone)) || { phone, pin: '', createdAt: Date.now(), last: 0 };
      await D.api.putCustomer(Object.assign({}, cur, { name, bday: d && mo ? `${mo}-${d}` : '', note }));
      toast('Profile saved');
    } catch (e) { /* handled globally */ }
  }
  function addGuest() {
    modal({
      title: 'Add a guest',
      body: `<form data-gform novalidate><label class="field"><span>Name</span><input class="in" name="name" maxlength="40" autocomplete="off" autofocus></label>
        <label class="field"><span>Mobile number</span><input class="in" name="phone" type="tel" inputmode="numeric" maxlength="14" autocomplete="off" placeholder="98765 43210"></label>
        <p class="faint" style="margin:0">Stamps and bills follow this number. If the guest signs in on the customer app with it later, everything carries over.</p></form>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Add guest', cls: '', onClick: async (api) => {
        const f = $('[data-gform]', api.el).elements, phone = D.cleanPhone(f.phone.value), name = f.name.value.trim().replace(/\s+/g, ' ').slice(0, 40);
        if (!name) { toast('Enter the guest’s name', 'warn'); return false; }
        if (!phone) { toast('Enter a 10-digit mobile number', 'warn'); return false; }
        try {
          const cur = await D.api.getCustomer(phone);
          if (cur) toast(`${cur.name || 'This number'} is already a guest`, 'info');
          else { await D.api.putCustomer({ phone, name, pin: '', createdAt: Date.now(), last: 0 }); toast(`${name} added`); }
        } catch (e) { return false; }
        setTimeout(() => custDialog(phone), 120);
      } }],
    });
  }
  function exportGuests() {
    const rows = custRows(guests());
    UI.download(`guests-${D.dayKey(Date.now())}.csv`, csv([['Name', 'Phone', 'Visits', 'Spent', 'Average bill', 'Last visit', 'Guest since', 'Stamps', 'Rewards ready', 'Rewards used', 'Birthday', 'Preferences', 'Has the app'],
      ...rows.map((g) => { const c = g.c || {}; return [g.name, g.phone, g.n, (g.v / 100).toFixed(2), g.n ? (g.v / g.n / 100).toFixed(2) : '', g.last ? D.dayKey(g.last) : '', g.since ? D.dayKey(g.since) : '', g.card.stamps, g.card.ready, g.card.used, bdayText(c.bday), c.note || '', c.pin ? 'Yes' : 'No']; })]), 'text/csv');
  }
  // the stamp card rule and what it costs, for Setup
  function stampPreview(st) {
    if (st.stamps === false) return `${icon('info', 'sm')}<span>The stamp card is off. Guests see no stamps and bills earn none.</span>`;
    const min = Number(st.stampMin) || 0, goal = D.stampGoal(st), val = Number(st.stampValue) || 0, spend = min * goal;
    return `${icon('stamp', 'sm')}<span><b>${esc(D.stampRule(st))}</b> Fill all ${goal} for ${esc(st.stampReward ? lcFirst(st.stampReward) : `${D.rupees(val)} off the bill`)}.${spend && val ? ` A guest spends at least ${D.rupees(spend)} to earn a ${D.rupees(val)} reward: about ${String(Math.round((val / spend) * 1000) / 10)}% back.` : ''}</span>`;
  }
  function setupStampLive() {
    const fm = $('[data-sform]', root), box = fm && $('[data-stprev]', fm); if (!box) return;
    const e = fm.elements;
    box.innerHTML = stampPreview({ stamps: e.stamps.checked, stampMin: e.stampMin.value, stampMax: e.stampMax.value, stampGoal: e.stampGoal.value, stampValue: e.stampValue.value, stampReward: e.stampReward.value.trim() });
  }

  async function resetPin(phone) {
    const c = (S().customers || []).find((x) => x.phone === phone); if (!c) return;
    if (!(await confirmBox(`Reset the PIN for ${c.name || D.fmtPhone(phone)}? Their next sign-in sets a new PIN. Points and orders stay.`, { title: 'Reset this PIN?', ok: 'Reset PIN' }))) return;
    try { await D.api.putCustomer(Object.assign({}, c, { pin: '' })); toast('PIN reset. The guest picks a new one at their next sign-in.'); } catch (e) { /* handled globally */ }
  }

  /* ---------------- reports ---------------- */
  function reports() {
    const r = rangeOf(rf.range), list = S().orders.filter((o) => inRange(o, r)), good = list.filter(sales);
    const gross = sumBy(good, (o) => o.total), taxable = sumBy(good, (o) => o.taxable), gst = sumBy(good, (o) => o.cgst + o.sgst), disc = sumBy(good, (o) => o.disc || 0);
    const refunds = list.filter((o) => o.pay && o.pay.status === 'refunded'), cancelled = list.filter((o) => o.status === 'cancelled');
    const days = []; for (let t = D.startOfDay(r[0] || (good.length ? good[good.length - 1].createdAt : Date.now())); t < r[1]; t += 864e5) days.push(t);
    const byDay = days.slice(-62).map((t) => { const l = good.filter((o) => o.createdAt >= t && o.createdAt < t + 864e5); return { t, l, v: sumBy(l, (o) => o.total) }; });
    const items = {}; for (const o of good) for (const l of o.items || []) { const k = l.id; items[k] = items[k] || { name: l.name, q: 0, v: 0, cat: (X().menuById[l.id] || {}).category || 'Other' }; items[k].q += l.qty; items[k].v += Math.round(l.price * 100) * l.qty; }
    const itemRows = Object.entries(items).sort((a, b) => b[1].v - a[1].v);
    const mmx = isMgr() ? D.menuMatrix(itemRows.map(([id, it]) => { const d = X().menuById[id]; return { id, name: it.name, qty: it.q, sales: it.v, cost: d ? D.foodCost(d, X().stockById) : 0 }; })) : null;
    const catSum = {}; for (const [, it] of itemRows) catSum[it.cat] = (catSum[it.cat] || 0) + it.v;
    const itemTot = sumBy(itemRows, ([, it]) => it.v) || 1;
    let cogs = 0; for (const [id, it] of itemRows) { const d = X().menuById[id]; if (d) cogs += D.foodCost(d, X().stockById) * it.q; }
    const paidL = good.filter(paid);
    const payParts = ['upi', 'card', 'cash'].map((k) => ({ l: PAY[k], c: C[k], v: sumBy(paidL.filter((o) => o.pay.method === k), (o) => o.total) }));
    const unpaid = sumBy(good.filter((o) => !paid(o)), (o) => o.total);
    const bySrc = ['counter', 'table', 'online'].map((k) => ({ l: { counter: 'Counter', table: 'Table QR', online: 'Online app' }[k], v: sumBy(good.filter((o) => srcKey(o) === k), (o) => o.total) }));
    const sp = D.spend(S().expenses, r[0], r[1]), profit = taxable - Math.round(cogs) - sp.running;
    const spBox = `<div class="s-box"><h2>Expenses <small>${sp.n ? plural(sp.n, 'entry', 'entries') : 'From the day close'}</small></h2>${sp.n ? `${hbars(sp.byCat.map(([k, v]) => ({ l: D.expCat(k), v })), (r2) => D.money(r2.v))}
      <div class="kv" style="margin-top:12px"><div><span>Running costs</span><b class="money">${D.money(sp.running)}</b></div><div><span>Ingredients bought</span><b class="money">${D.money(sp.stock)}</b></div><div><span>Total spent</span><b class="money">${D.money(sp.total)}</b></div></div>
      <button class="btn ghost sm" data-a="excsv" style="margin-top:12px">${icon('download', 'sm')}Expenses CSV</button>` : '<p class="muted">Record what you spend in Day close to see running costs and an estimated profit here.</p>'}</div>`;
    return head('Reports', 'Sales, GST, food cost and expenses for the period. Cancelled and refunded bills are left out of sales.', `<button class="btn ghost sm" data-a="gstcsv">${icon('download', 'sm')}GST summary CSV</button><button class="btn ghost sm" data-a="itemcsv">${icon('download', 'sm')}Item sales CSV</button>`) +
      `<div class="s-filters"><div class="pills">${[['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'This month']].map(([k, l]) => `<button class="pill" data-rr="${k}" aria-pressed="${rf.range === k}">${l}</button>`).join('')}</div></div>
      <div class="kpis k6"><div class="kpi"><small>Gross sales</small><b class="money">${D.money(gross)}</b><span>${plural(good.length, 'bill')}</span></div>
        <div class="kpi"><small>Net sales, before GST</small><b class="money">${D.money(taxable)}</b><span>${disc ? `${D.money(disc)} in discounts and points` : 'No discounts'}</span></div>
        <div class="kpi"><small>GST collected</small><b class="money">${D.money(gst)}</b><span>CGST ${D.money(sumBy(good, (o) => o.cgst))}, SGST ${D.money(sumBy(good, (o) => o.sgst))}</span></div>
        <div class="kpi"><small>Food cost estimate</small><b class="money">${D.money(Math.round(cogs / 100) * 100)}</b><span>${taxable ? Math.round((cogs / taxable) * 100) + '% of net sales, from recipes' : 'From recipes'}</span></div>
        <div class="kpi"><small>Running costs</small><b class="money">${D.money(sp.running)}</b><span>${sp.n ? 'Rent, wages, gas and the rest' : 'Add expenses in Day close'}</span></div>
        <div class="kpi"><small>Estimated profit</small><b class="money${profit < 0 ? ' bad' : ''}">${D.money(Math.round(profit / 100) * 100)}</b><span>Net sales, less food cost and running costs</span></div></div>
      ${good.length ? `<div class="dash"><div class="col">
        <div class="s-box"><h2>Daily sales <small>GST included</small></h2>${columns(byDay.map((d) => ({ l: D.dateShort(d.t), v: d.v, tip: `<b>${D.money(d.v)}</b> on ${D.dateShort(d.t)}, ${d.l.length} bills` })), { label: 'Daily sales', fmtAxis: (v) => D.compact(v), maxLabels: 8, min: 10000 })}</div>
        <div class="s-box"><h2>Item sales</h2><div class="s-table flat scroll"><table class="tbl"><thead><tr><th>Dish</th><th class="r">Qty</th><th class="r">Sales</th><th class="r">Share</th></tr></thead><tbody>
          ${itemRows.map(([, it]) => `<tr><td>${esc(it.name)}</td><td class="r num">${it.q}</td><td class="r money">${D.money(it.v)}</td><td class="r num">${Math.round((it.v / itemTot) * 100)}%</td></tr>`).join('')}</tbody></table></div></div>
        ${mmx && mmx.n >= 4 ? menuEngBox(mmx) : ''}
        <div class="s-box"><h2>GST summary <small>For GSTR-1 and GSTR-3B, SAC ${esc(set().sac || '996331')}</small></h2><div class="s-table flat scroll"><table class="tbl"><thead><tr><th>Date</th><th class="r">Bills</th><th class="r">Taxable</th><th class="r">CGST</th><th class="r">SGST</th><th class="r">Total</th></tr></thead><tbody>
          ${byDay.filter((d) => d.l.length).reverse().map((d) => `<tr><td>${D.dateShort(d.t)}</td><td class="r num">${d.l.length}</td><td class="r money">${D.money(sumBy(d.l, (o) => o.taxable), true)}</td><td class="r money">${D.money(sumBy(d.l, (o) => o.cgst), true)}</td><td class="r money">${D.money(sumBy(d.l, (o) => o.sgst), true)}</td><td class="r money">${D.money(sumBy(d.l, (o) => o.total), true)}</td></tr>`).join('')}
          <tr class="tot"><td><b>Total</b></td><td class="r num"><b>${good.length}</b></td><td class="r money"><b>${D.money(taxable, true)}</b></td><td class="r money"><b>${D.money(sumBy(good, (o) => o.cgst), true)}</b></td><td class="r money"><b>${D.money(sumBy(good, (o) => o.sgst), true)}</b></td><td class="r money"><b>${D.money(gross, true)}</b></td></tr></tbody></table></div></div>
      </div><div class="col">
        <div class="s-box"><h2>By category</h2>${hbars(Object.entries(catSum).sort((a, b) => b[1] - a[1]).map(([l, v]) => ({ l, v })), (r2) => D.money(r2.v))}</div>
        <div class="s-box"><h2>Where orders came from</h2>${hbars(bySrc, (r2) => D.money(r2.v))}</div>
        <div class="s-box"><h2>By payment <small>Paid bills</small></h2>${sumBy(payParts, (p) => p.v) ? split(payParts) : '<p class="muted">No paid bills in this period.</p>'}${unpaid ? `<p class="muted" style="margin-top:10px">${D.money(unpaid)} not yet paid.</p>` : ''}</div>
        ${spBox}
        <div class="s-box"><h2>Adjustments</h2><div class="kv"><div><span>Cancelled orders</span><b class="num">${cancelled.length}</b></div><div><span>Refunds</span><b class="money">${D.money(sumBy(refunds, (o) => o.total))}</b></div><div><span>Discounts and points</span><b class="money">${D.money(disc)}</b></div></div></div>
      </div></div>` : `<div class="s-box">${emptyBox('chart', 'No sales in this period', 'Pick a longer period, or add sample sales in Setup.')}</div>${sp.n ? `<div class="dash" style="margin-top:16px"><div class="col"></div><div class="col">${spBox}</div></div>` : ''}`}`;
  }
  function exportGST() {
    const r = rangeOf(rf.range), good = S().orders.filter((o) => inRange(o, r) && sales(o));
    const by = {}; for (const o of good) { const k = D.dayKey(o.createdAt); by[k] = by[k] || { n: 0, t: 0, c: 0, s: 0, g: 0 }; by[k].n++; by[k].t += o.taxable; by[k].c += o.cgst; by[k].s += o.sgst; by[k].g += o.total; }
    const rows = [['Date', 'Bills', 'Taxable value', 'CGST', 'SGST', 'Total', 'SAC', 'GST rate']];
    for (const k of Object.keys(by).sort()) rows.push([k, by[k].n, (by[k].t / 100).toFixed(2), (by[k].c / 100).toFixed(2), (by[k].s / 100).toFixed(2), (by[k].g / 100).toFixed(2), set().sac || '996331', set().gstRate + '%']);
    UI.download(`gst-summary-${rf.range}-${D.dayKey(Date.now())}.csv`, csv(rows), 'text/csv');
  }
  function exportItems() {
    const r = rangeOf(rf.range), good = S().orders.filter((o) => inRange(o, r) && sales(o)), items = {};
    for (const o of good) for (const l of o.items || []) { items[l.name] = items[l.name] || [0, 0]; items[l.name][0] += l.qty; items[l.name][1] += Math.round(l.price * 100) * l.qty; }
    const rows = [['Dish', 'Quantity', 'Sales before GST']]; for (const [k, v] of Object.entries(items).sort((a, b) => b[1][1] - a[1][1])) rows.push([k, v[0], (v[1] / 100).toFixed(2)]);
    UI.download(`item-sales-${rf.range}-${D.dayKey(Date.now())}.csv`, csv(rows), 'text/csv');
  }

  /* ---------------- tables and QR codes ---------------- */
  function portalBase() { const s = set(); if (s.portalUrl) return s.portalUrl.replace(/#.*$/, ''); return location.href.replace(/#.*$/, ''); }
  // the links a branch's QR codes open: the main branch keeps the plain #table-N and #order, other branches add @branch
  const atBr = () => (curBranch && curBranch !== D.MAIN ? `@${curBranch}` : '');
  function tables() {
    const s = set(), n = s.tables || 12, base = portalBase(), at = atBr();
    return head('Tables &amp; QR', `Print a QR card for each table${s.multi ? ` at ${esc(s.branchName)}` : ''}. Guests scan it to open the menu with their table${s.multi ? ' and branch' : ''} already set. The online app QR opens online ordering, for takeaway or delivery.`, `<button class="btn" data-a="qrsheet">${icon('download')}Printable QR sheet</button>`) +
      `<div class="s-box tq-set"><div class="grid2" style="grid-template-columns:170px 1fr"><label class="field"><span>Number of tables</span><input class="in" inputmode="numeric" value="${n}" data-tn></label>
        <label class="field"><span>Menu link the QR codes open</span><input class="in" value="${esc(s.portalUrl || '')}" placeholder="${esc(base)}" data-tu><small class="faint">Leave empty to use this page’s link. If you host the menu on your own website, paste its address here.</small></label></div>
        <div><button class="btn sm" data-a="tsave">Save</button></div></div>
      <div class="qrgrid"><div class="qrcard hero"><b>Online ordering app</b><div class="qr">${QR.svg(`${base}#order${at}`, { margin: 1, dark: '#1C1A17', label: 'QR code for the online ordering app' })}</div><span class="faint">For the counter, the window, bags and social media. Opens takeaway ordering${s.multi ? ` from ${esc(s.branchName)}` : ''}.</span><a class="btn xs ghost" href="#order${esc(at)}">Open the app</a></div>
      ${Array.from({ length: n }, (_, i) => { const url = `${base}#table-${i + 1}${at}`; return `<div class="qrcard"><b>Table ${i + 1}</b><div class="qr">${QR.svg(url, { margin: 1, dark: '#1C1A17', label: `QR code for table ${i + 1}` })}</div><span class="faint">Scan to see dishes in 3D and order</span><a class="btn xs ghost" href="#table-${i + 1}${esc(at)}">Open as Table ${i + 1}</a></div>`; }).join('')}</div>`;
  }
  function qrSheet() {
    const s = set(), n = s.tables || 12, base = portalBase(), at = atBr(), where = s.multi ? `${s.name} · ${s.branchName}` : s.name;
    const card = (title, sub, url) => `<div class="c"><div class="t">${esc(where)}</div><div class="q">${QR.svg(url, { margin: 1, dark: '#1C1A17' })}</div><div class="n">${esc(title)}</div><div class="s">${esc(sub)}</div></div>`;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(where)} table QR codes</title><style>@page{size:A4;margin:12mm}body{font-family:system-ui,sans-serif;margin:0;color:#1C1A17}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm}.c{border:1.5px solid #C8B398;border-radius:4mm;padding:6mm;text-align:center;break-inside:avoid;background:#fff}.t{font-family:Georgia,serif;color:#8B7152;font-size:14pt}.q svg{width:42mm;height:42mm}.n{font-size:20pt;font-weight:700}.s{font-size:9pt;color:#6F6A64}</style></head><body><div class="g">
      ${Array.from({ length: n }, (_, i) => card(`Table ${i + 1}`, 'Scan to see today’s dishes in 3D and order from your table', `${base}#table-${i + 1}${at}`)).join('')}${card('Order online', 'Scan to order takeaway or delivery and follow your token', `${base}#order${at}`)}</div></body></html>`;
    UI.download(`table-qr-codes${at ? `-${curBranch}` : ''}.html`, html, 'text/html');
  }

  /* ---------------- setup: the café for the owner, the branch for its managers ---------------- */
  function setup() {
    const s = set(), own = isOwner(), multi = s.multi;
    const warnG = !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s.gstin || '') || /AAAAA0000A/.test(s.gstin || ''), warnF = !/^\d{14}$/.test(s.fssai || '') || /^0+$/.test(s.fssai || '');
    const demo = G().orders.filter((o) => o.demo).length;
    const f = (k, l, extra = '') => `<label class="field"><span>${l}</span><input class="in" name="${k}" value="${esc(s[k] == null ? '' : s[k])}" ${extra}></label>`;
    const sw = (k, l, on) => `<label class="row-sw"><span>${l}</span><span class="switch"><input type="checkbox" name="${k}" ${on ? 'checked' : ''}></span></label>`;
    const where = multi ? ` for ${esc(s.branchName)}` : '';
    return head('Setup', own ? `${multi ? `${esc(s.branchName)}’s address, licence, payments, hours and delivery, and the settings every branch shares. ` : ''}Café details print on every bill. Changes reach the customer app straight away.` : `${esc(s.branchName)}: the details on its bills, its payments, hours and delivery. The menu, prices and loyalty are set by the owner.`, `<button class="btn" data-a="ssave">${icon('check')}Save changes</button>`) +
      (warnG && own || warnF ? `<div class="banner warn">${icon('alert')}<span>Add your real ${warnG && own ? 'GSTIN' : ''}${warnG && own && warnF ? ' and ' : ''}${warnF ? `14-digit FSSAI licence number${where}` : ''}. ${warnF ? 'FSSAI requires the licence number on every bill, and each branch has its own. ' : ''}The current values are placeholders.</span></div>` : '') +
      `<form class="setup" data-sform novalidate>
        <div class="s-box"><h2>${own ? 'Café' : 'Branch'}${multi && own ? ` <small>Name and tagline are shared; address and phone are ${esc(s.branchName)}’s</small>` : ''}</h2>${own ? f('name', 'Café name', 'maxlength="40"') + f('tagline', 'Tagline') : `<p class="muted" style="margin-top:0">${esc(s.name)} · ${esc(s.branchName)}</p>`}${f('address', 'Address on bills')}${f('phone', 'Phone')}</div>
        <div class="s-box"><h2>Tax and licences</h2>${own ? f('gstin', 'GSTIN', 'maxlength="15" style="text-transform:uppercase"') : ''}${f('fssai', `FSSAI licence number${where}`, 'inputmode="numeric" maxlength="14"')}
          ${own ? `<div class="grid2"><label class="field"><span>GST rate</span><select class="in" name="gstRate"><option value="5" ${+s.gstRate === 5 ? 'selected' : ''}>5%, standalone café</option><option value="18" ${+s.gstRate === 18 ? 'selected' : ''}>18%, inside a premium hotel</option></select></label>${f('sac', 'SAC code')}</div>
          ${sw('taxInclusive', 'Menu prices already include GST', s.taxInclusive)}` : ''}
          <small class="faint">${own ? 'Standalone cafés charge 5% GST without input tax credit. A service charge can’t be added to bills automatically, so this software never adds one.' : 'The licence number prints on every bill from this branch.'}</small></div>
        <div class="s-box"><h2>Payments${where}</h2>${f('upiId', 'UPI ID for payments', 'placeholder="yourcafe@okaxis"')}${f('upiName', 'Name shown in UPI apps')}
          <small class="faint">Guests pay to this UPI ID from the QR on their bill. Card payments in the customer app run in test mode until a payment gateway such as Razorpay is connected on your own website.</small></div>
        <div class="s-box"><h2>Orders and the queue</h2><div class="grid2">${own ? f('prefix', multi ? 'Branch code (starts its invoice numbers)' : 'Order ID prefix', 'maxlength="4" style="text-transform:uppercase"') : ''}${f('tables', 'Tables', 'inputmode="numeric"')}</div>
          ${sw('takeaway', 'Accept online takeaway orders', s.takeaway !== false)}
          <div class="grid2"><label class="field"><span>Opens at</span><input class="in" type="time" name="opensAt" value="${esc(s.opensAt || '')}"></label><label class="field"><span>Closes at</span><input class="in" type="time" name="closesAt" value="${esc(s.closesAt || '')}"></label></div>
          <div class="field"><span>Closed on</span><div class="days" role="group" aria-label="Closed on">${D.WEEKDAYS.map((w, i) => `<label class="day"><input type="checkbox" name="closedOn" value="${i}" ${(s.closedOn || []).map(Number).includes(i) ? 'checked' : ''}><span>${w.slice(0, 3)}</span></label>`).join('')}</div></div>
          <small class="faint">Online takeaway orders come in only while you are open. Leave both times empty to take them all day; a closing time after midnight works too. Table orders and counter billing always work.</small>
          ${own ? `${sw('timeMenus', 'Serve dishes only in their set hours', s.timeMenus !== false)}
          ${f('waitAlert', 'Turn a ticket in the kitchen red after (minutes)', 'inputmode="numeric" maxlength="3"')}` : ''}</div>
        ${own ? `<div class="s-box"><h2>Order flow <small>Counter, kitchen and waiters</small></h2>
          <label class="field"><span>Orders from table QR codes and the online app</span><select class="in" name="acceptMode"><option value="counter" ${s.acceptMode !== 'auto' ? 'selected' : ''}>Wait for the counter to accept them</option><option value="auto" ${s.acceptMode === 'auto' ? 'selected' : ''}>Go straight to the kitchen</option></select></label>
          <div class="grid2">${f('acceptAfter', 'Accept by itself after (minutes)', 'inputmode="numeric" maxlength="2" placeholder="0 for never"')}${f('passAlert', 'Alert the waiters again after (minutes at the pass)', 'inputmode="numeric" maxlength="2"')}</div>
          ${sw('waiterDirect', 'Orders taken by waiters go straight to the kitchen', s.waiterDirect !== false)}
          <small class="faint">Accepting tells the guest their order is confirmed and starts the kitchen’s timer; the counter’s screen rings every 30 seconds until someone does. Bills made at the counter always go straight to the kitchen. When the kitchen presses Ready, every waiter’s phone rings, and the first to tap Pick up takes it.</small></div>` : ''}
        <div class="s-box"><h2>Delivery${where}</h2>${sw('delivery', 'Deliver online orders', s.delivery !== false)}
          <div class="grid2">${f('deliveryFee', 'Delivery charge (₹)', 'inputmode="numeric"')}${f('deliveryFree', 'Free delivery from (₹ of dishes)', 'inputmode="numeric" placeholder="0 always charges"')}</div>
          <div class="grid2">${f('deliveryMin', 'Smallest order for delivery (₹)', 'inputmode="numeric"')}${f('deliveryKm', 'Deliver within (km)', 'inputmode="decimal" placeholder="0 for no limit"')}</div>
          <div class="grid2">${f('lat', `${multi ? 'Branch' : 'Café'} latitude`, 'inputmode="decimal" placeholder="12.971600"')}${f('lng', `${multi ? 'Branch' : 'Café'} longitude`, 'inputmode="decimal" placeholder="77.594600"')}</div>
          <div class="row wrap"><button type="button" class="btn ghost sm" data-a="here">${icon('locate', 'sm')}Use this device’s location</button></div>
          <small class="faint">The delivery charge is billed with GST, like the food. With the location set, guests see how far away they are and orders beyond the distance can’t be placed; without it there is no limit.${multi ? ' Online guests are sent to the nearest branch that delivers to them.' : ''} Delivery follows the opening hours and the pause button on the orders page.</small></div>
        <div class="s-box"><h2>Delivery apps${where}</h2>${f('zomatoUrl', 'Your Zomato page', 'type="url" placeholder="https://www.zomato.com/your-city/your-cafe"')}${f('swiggyUrl', 'Your Swiggy page', 'type="url" placeholder="https://www.swiggy.com/restaurants/your-cafe"')}
          <small class="faint">Online guests get a button for each app, for anyone who prefers to order there. Paste the link to the café’s page; leave one empty to hide its button.</small></div>
        ${own ? `<div class="s-box"><h2>Team and approvals <small>Every branch</small></h2><div class="grid2">${f('ownerName', 'Your name, as the owner', 'maxlength="40" placeholder="Owner"')}${f('pin', 'Owner PIN', 'inputmode="numeric" maxlength="4"')}</div>
          <div class="grid2">${f('discMax', 'Largest discount counter staff give alone (%)', 'inputmode="numeric"')}${f('poApprove', 'Purchase orders above this wait for a manager (₹)', 'inputmode="numeric"')}</div>
          <small class="faint">Counter staff need a manager’s PIN to cancel an order, refund a bill or give a bigger discount. Add people and their own PINs on the Team page.</small></div>
        <div class="s-box"><h2>Stamp card <small>Every branch</small></h2>${sw('stamps', 'Give guests a stamp card', s.stamps !== false)}
          <div class="grid2">${f('stampMin', 'Bill amount for 1 stamp (₹)', 'inputmode="numeric" placeholder="0 for every order"')}${f('stampMax', 'Most stamps on one bill', 'inputmode="numeric"')}</div>
          <div class="grid2">${f('stampGoal', 'Stamps for a reward', 'inputmode="numeric"')}${f('stampValue', 'Reward value (₹ off the bill)', 'inputmode="numeric"')}</div>
          ${f('stampReward', 'The reward, as guests see it', 'maxlength="60" placeholder="A free coffee or dessert, up to ₹150"')}
          ${f('stampDays', 'Clear a part-filled card after this many days without a visit', 'inputmode="numeric" placeholder="0 keeps stamps for ever"')}
          <div class="st-prev" data-stprev>${stampPreview(s)}</div>
          <small class="faint">Stamps count from paid bills with the guest’s phone number at any branch, so cancelled and refunded orders never earn. Stamps already given stay when you change the amount; a new goal applies to every card at once.</small></div>
        <div class="s-box"><h2>Points for guests <small>Optional, alongside the stamp card</small></h2>${sw('loyalty', 'Give points on every paid order', s.loyalty !== false)}
          <div class="grid2">${f('earnPer', 'Rupees paid for 1 point', 'inputmode="numeric"')}${f('minRedeem', 'Points needed before they can be used', 'inputmode="numeric"')}</div>
          <small class="faint">1 point = ₹1 off. Points pay up to half the item total. They are counted from paid orders, so cancelled and refunded orders never earn.</small></div>
        <div class="s-box"><h2>Data</h2><p class="muted">${S().mode === 'cloud' ? 'Orders, menu and stock are shared live between every device that opens this page while signed in to Claude.' : 'Data is saved in this browser. To share orders between phones and the counter, connect a shared database or open this page inside Claude.'}</p>
          <div class="row wrap"><button type="button" class="btn ghost sm" data-a="sample">${icon('chart', 'sm')}Add sample sales</button>${demo ? `<button type="button" class="btn ghost sm" data-a="unsample">${icon('trash', 'sm')}Remove ${demo} sample sales</button>` : ''}
          <button type="button" class="btn ghost sm" data-a="seed">${icon('refresh', 'sm')}${S().menu.length ? 'Reset menu and stock' : 'Load starter menu'}</button><button type="button" class="btn ghost sm" data-a="export">${icon('download', 'sm')}Export all data</button></div></div>` : ''}
      </form>`;
  }
  async function saveSetup() {
    const fm = $('[data-sform]', root); if (!fm) return;
    const has = (n) => !!fm.elements[n];
    const v = (n) => (fm.elements[n].type === 'checkbox' ? fm.elements[n].checked : fm.elements[n].value.trim());
    const int = (n, lo, hi, def) => Math.max(lo, Math.min(hi, parseInt(v(n), 10) || def));
    const num = (n, lo, hi, def) => { const x = parseInt(v(n), 10); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : def; };
    const coord = (n, max) => { const t = v(n); if (t === '') return null; const x = parseFloat(t); return Number.isFinite(x) && Math.abs(x) <= max ? Math.round(x * 1e6) / 1e6 : null; };
    const patch = {}, put = (k, fn) => { if (has(k)) patch[k] = fn(); };
    put('name', () => v('name')); put('tagline', () => v('tagline')); put('address', () => v('address')); put('phone', () => v('phone'));
    put('gstin', () => v('gstin').toUpperCase()); put('fssai', () => v('fssai')); put('gstRate', () => +v('gstRate')); put('sac', () => v('sac')); put('taxInclusive', () => v('taxInclusive'));
    put('upiId', () => v('upiId')); put('upiName', () => v('upiName'));
    put('prefix', () => v('prefix').toUpperCase().replace(/[^A-Z]/g, '') || 'VC'); put('tables', () => int('tables', 1, 99, 12)); put('timeMenus', () => v('timeMenus')); put('pin', () => v('pin'));
    put('takeaway', () => v('takeaway')); put('waitAlert', () => int('waitAlert', 1, 120, 15)); put('loyalty', () => v('loyalty')); put('earnPer', () => int('earnPer', 1, 10000, 20)); put('minRedeem', () => int('minRedeem', 0, 100000, 50));
    put('stamps', () => v('stamps')); put('stampMin', () => num('stampMin', 0, 100000, 200)); put('stampMax', () => num('stampMax', 1, 20, 1)); put('stampGoal', () => num('stampGoal', 2, 50, 8));
    put('stampValue', () => num('stampValue', 1, 100000, 150)); put('stampReward', () => v('stampReward').replace(/\s+/g, ' ').slice(0, 60)); put('stampDays', () => num('stampDays', 0, 3650, 0));
    put('opensAt', () => v('opensAt')); put('closesAt', () => v('closesAt'));
    if (fm.querySelector('[name=closedOn]')) patch.closedOn = Array.from(fm.querySelectorAll('[name=closedOn]:checked')).map((x) => +x.value);
    put('delivery', () => v('delivery')); put('deliveryFee', () => num('deliveryFee', 0, 10000, 40)); put('deliveryFree', () => num('deliveryFree', 0, 100000, 0)); put('deliveryMin', () => num('deliveryMin', 0, 100000, 0));
    put('deliveryKm', () => Math.max(0, Math.min(100, Math.round((parseFloat(v('deliveryKm')) || 0) * 10) / 10))); put('lat', () => coord('lat', 90)); put('lng', () => coord('lng', 180));
    put('zomatoUrl', () => v('zomatoUrl')); put('swiggyUrl', () => v('swiggyUrl'));
    put('acceptMode', () => (v('acceptMode') === 'auto' ? 'auto' : 'counter')); put('acceptAfter', () => num('acceptAfter', 0, 60, 0)); put('passAlert', () => num('passAlert', 1, 30, 2)); put('waiterDirect', () => v('waiterDirect'));
    put('discMax', () => num('discMax', 0, 100, 10)); put('poApprove', () => num('poApprove', 0, 10000000, 5000)); put('ownerName', () => v('ownerName').replace(/\s+/g, ' ').slice(0, 40));
    if ((patch.lat == null) !== (patch.lng == null)) return toast('Enter both the latitude and the longitude, or leave both empty', 'warn');
    for (const k of ['zomatoUrl', 'swiggyUrl']) if (patch[k] && !/^https:\/\/[^\s]+\.[^\s]+$/i.test(patch[k])) return toast(`The ${k === 'zomatoUrl' ? 'Zomato' : 'Swiggy'} link should start with https://`, 'warn');
    if (!patch.opensAt !== !patch.closesAt) return toast('Set both the opening and the closing time, or leave both empty', 'warn');
    if (patch.closedOn && patch.closedOn.length === 7) return toast('Leave at least one day open', 'warn');
    if (has('name') && !patch.name) return toast('Enter the café name', 'warn');
    if (has('pin') && !/^\d{4}$/.test(patch.pin)) return toast('The owner PIN needs 4 digits', 'warn');
    if (has('pin') && (G().staff || []).some((x) => x.active !== false && x.pin === D.staffHash(patch.pin))) return toast('Someone on the team already uses that PIN. Pick another.', 'warn');
    if (has('prefix') && !D.codeOk(patch.prefix)) return toast('The code needs 2 to 4 letters', 'warn');
    const clash = has('prefix') && D.branches().find((b) => b.id !== curBranch && D.eff(b.id).prefix === patch.prefix);
    if (clash) return toast(`${clash.name} already uses ${patch.prefix}. Each branch needs its own code, so invoice numbers never repeat.`, 'warn');
    if (patch.upiId && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(patch.upiId)) return toast('That UPI ID doesn’t look right, for example yourcafe@okaxis', 'warn');
    if (patch.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(patch.gstin)) return toast('A GSTIN has 15 characters, for example 29ABCDE1234F1Z5', 'warn');
    if (patch.fssai && !/^\d{14}$/.test(patch.fssai)) return toast('The FSSAI number has 14 digits', 'warn');
    const before = set(), changed = Object.keys(patch).filter((k) => JSON.stringify(patch[k]) !== JSON.stringify(before[k]) && k !== 'pin');
    try {
      await D.setBranchSettings(curBranch, patch);
      if (changed.length || patch.pin !== before.pin) audit('setup', `Changed ${changed.length ? changed.slice(0, 6).join(', ') + (changed.length > 6 ? ` and ${changed.length - 6} more` : '') : ''}${patch.pin !== before.pin && has('pin') ? `${changed.length ? ' and ' : ''}the owner PIN` : ''}${before.multi ? ` at ${before.branchName}` : ''}`);
      toast('Settings saved');
    } catch (e) { /* handled globally */ }
  }

  /* ---------------- all branches: sales, queues, stock and the day close at every branch in reach ---------------- */
  const ovf = { range: 'today' };
  const RANGES = [['today', 'Today'], ['yesterday', 'Yesterday'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'This month']];
  // the same stretch one period earlier, to compare with
  function prevRange(r, [a, b]) {
    const d = 864e5, n = { today: 1, yesterday: 1, '7d': 7, '30d': 30 }[r];
    if (n) return [a - n * d, b - n * d];
    const s = new Date(a), p = new Date(s.getFullYear(), s.getMonth() - 1, 1).getTime();
    return [p, Math.min(a, p + (b - a))];
  }
  const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null);
  const delta = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
  const deltaTag = (d) => (d == null ? '' : `<small class="${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : ''}${d}%</small>`);
  const wageOf = (id) => { const p = (G().staff || []).find((x) => x.id === id); return p ? Math.max(0, Number(p.wage) || 0) : 0; };
  // hours on shift at some branches between two times, and what they cost at each person's pay per hour
  function labour(ids, [a, b]) {
    const want = new Set(ids); let hrs = 0, cost = 0;
    for (const x of G().shifts || []) { if (!want.has(D.bOf(x))) continue; const h = D.shiftHours([x], a, b); hrs += h; cost += Math.round(h * wageOf(x.staff) * 100); }
    return { hrs: Math.round(hrs * 10) / 10, cost };
  }
  // one branch's figures for a period
  function branchStats(id, r, pr) {
    const v = D.view(id), dv = D.derived(id), sod = D.startOfDay();
    const good = v.orders.filter((o) => inRange(o, r) && sales(o)), was = sumBy(v.orders.filter((o) => inRange(o, pr) && sales(o)), (o) => o.total);
    let cogs = 0; for (const o of good) for (const l of o.items || []) { const d = dv.menuById[l.id]; if (d) cogs += D.foodCost(d, dv.stockById) * l.qty; }
    const yk = D.dayKey(sod - 1), yb = D.dayBounds(yk), closes = (v.closes || []).slice().sort((x, y) => (x.day < y.day ? 1 : -1)), stock = Object.values(dv.stockMap);
    return {
      id, b: D.branchById(id) || { id, name: id }, n: good.length, gross: sumBy(good, (o) => o.total), net: sumBy(good, (o) => o.taxable), was, cogs: Math.round(cogs), lab: labour([id], r),
      q: v.orders.filter((o) => o.status === 'new' || o.status === 'preparing').length, due: sumBy(v.orders.filter((o) => inQueue(o) && owing(o)), (o) => o.total),
      out: stock.filter((s) => s.state === 'out').length, low: stock.filter((s) => s.state === 'low').length, fb: D.feedback(v.orders, sod - 6 * 864e5),
      open: v.orders.some((o) => o.createdAt >= yb[0] && o.createdAt < yb[1] && sales(o)) && !closes.some((c) => c.day === yk), last: closes[0] || null,
      shift: D.onShift(G().shifts).filter((x) => D.bOf(x) === id).length, wait: (G().purchases || []).filter((p) => p.status === 'waiting' && D.bOf(p) === id).length,
    };
  }
  // switch to a branch and open one of its pages
  function openBranch(id, p) {
    if (!scope().includes(id)) return;
    if (id !== curBranch) { curBranch = id; posPay = null; posDone = null; kReset(); rememberBranch(id); }
    const to = allowed(p || 'today') ? p || 'today' : landing();
    if (to === page) render(); else location.hash = href(to).slice(1);
  }
  function overview() {
    const sc = scope(), r = rangeOf(ovf.range), pr = prevRange(ovf.range, r), rows = sc.map((id) => branchStats(id, r, pr)), sod = D.startOfDay();
    const tot = (f) => sumBy(rows, f), gross = tot((x) => x.gross), was = tot((x) => x.was), net = tot((x) => x.net), n = tot((x) => x.n), cogs = tot((x) => x.cogs);
    const lab = { hrs: Math.round(tot((x) => x.lab.hrs) * 10) / 10, cost: tot((x) => x.lab.cost) }, fc = pct(cogs, net), lp = pct(lab.cost, net), dg = delta(gross, was);
    const vs = { today: 'vs this time yesterday', yesterday: 'vs the day before', '7d': 'vs the 7 days before', '30d': 'vs the 30 days before', month: 'vs last month so far' }[ovf.range];
    const regName = role() === 'region' ? D.regionName(me.region) : '';
    const avg = (g, k) => D.money(k ? Math.round(g / k / 100) * 100 : 0);
    const kpis = `<div class="kpis k6">
      <div class="kpi"><small>Sales</small><b class="money">${D.money(gross)}</b><span class="${dg == null ? '' : dg >= 0 ? 'up' : 'down'}">${dg == null ? 'Nothing to compare with' : `${dg >= 0 ? '+' : ''}${dg}% ${vs}`}</span></div>
      <div class="kpi"><small>Bills</small><b>${n}</b><span>Average ${avg(gross, n)}</span></div>
      <div class="kpi"><small>Food cost</small><b>${fc == null ? '–' : fc + '%'}</b><span>Of net sales, from recipes</span></div>
      <div class="kpi"><small>Labour</small><b>${lab.cost && lp != null ? lp + '%' : lab.hrs ? `${lab.hrs} h` : '–'}</b><span>${lab.cost ? `${D.money(lab.cost, false)} for ${lab.hrs} hours` : lab.hrs ? 'Add pay per hour on the Team page' : 'From clock-ins'}</span></div>
      <div class="kpi"><small>In the kitchen now</small><b>${tot((x) => x.q)}</b><span>${plural(tot((x) => x.shift), 'person', 'people')} on shift</span></div>
      <div class="kpi"><small>To collect</small><b class="money">${D.money(tot((x) => x.due))}</b><span>Unpaid bills in the queues</span></div></div>`;
    const regs = D.regions().filter((g) => rows.some((x) => x.b.region === g.id)), loose = rows.filter((x) => !regs.some((g) => g.id === x.b.region));
    const groups = regs.length ? [...regs.map((g) => ({ name: g.name, list: rows.filter((x) => x.b.region === g.id) })), ...(loose.length ? [{ name: 'No region', list: loose }] : [])] : [{ name: '', list: rows }];
    const attnOf = (x) => [x.out ? chip('bad', `${x.out} out`) : '', x.low ? chip('warn', `${x.low} low`) : '', x.open ? chip('warn', 'Yesterday open') : '', x.wait ? chip('info', `${x.wait} to approve`) : ''].filter(Boolean).join(' ') || chip('ok', 'All good');
    const line = (x) => { const f = pct(x.cogs, x.net), l = pct(x.lab.cost, x.net); return `<tr class="${x.b.active === false ? 'dim' : ''}${x.id === curBranch ? ' here' : ''}">
        <td><button class="ov-b" data-obr="${esc(x.id)}"><b>${esc(x.b.name)}</b><small>${esc(D.eff(x.id).prefix || '')}${x.b.active === false ? ' · switched off' : ''}</small></button></td>
        <td class="r"><b class="money">${D.money(x.gross)}</b>${deltaTag(delta(x.gross, x.was))}</td><td class="r num">${x.n}</td><td class="r money">${avg(x.gross, x.n)}</td>
        <td class="r num">${f == null ? '–' : f + '%'}</td><td class="r num">${x.lab.cost && l != null ? l + '%' : x.lab.hrs ? x.lab.hrs + ' h' : '–'}</td>
        <td class="r num">${x.q}${x.shift ? `<small>${x.shift} on shift</small>` : ''}</td><td>${attnOf(x)}</td>
        <td class="r">${x.fb.n ? `<span class="ov-star">${icon('star', 'fill')}${x.fb.avg.toFixed(1)}</span>` : '–'}</td>
        <td class="r"><button class="btn xs ghost" data-obr="${esc(x.id)}">Open</button></td></tr>`; };
    const sub = (g) => { const gs = sumBy(g.list, (x) => x.gross), gn = sumBy(g.list, (x) => x.n); return `<tr class="ov-g"><td><b>${esc(g.name)}</b><small>${plural(g.list.length, 'branch', 'branches')}</small></td><td class="r"><b class="money">${D.money(gs)}</b>${deltaTag(delta(gs, sumBy(g.list, (x) => x.was)))}</td><td class="r num"><b>${gn}</b></td><td class="r money">${avg(gs, gn)}</td><td colspan="6"></td></tr>`; };
    const table = `<div class="s-table"><table class="tbl ov"><thead><tr><th>Branch</th><th class="r">Sales</th><th class="r">Bills</th><th class="r">Average</th><th class="r">Food cost</th><th class="r">Labour</th><th class="r">Kitchen now</th><th>Attention</th><th class="r">Rating, 7 days</th><th></th></tr></thead><tbody>
      ${groups.map((g) => (g.name ? sub(g) : '') + g.list.map(line).join('')).join('')}
      ${groups.length > 1 || !groups[0].name ? `<tr class="tot"><td><b>Total</b></td><td class="r"><b class="money">${D.money(gross)}</b>${deltaTag(dg)}</td><td class="r num"><b>${n}</b></td><td class="r money">${avg(gross, n)}</td><td class="r num">${fc == null ? '–' : fc + '%'}</td><td class="r num">${lab.cost && lp != null ? lp + '%' : '–'}</td><td colspan="4"></td></tr>` : ''}</tbody></table></div>`;
    const days = []; for (let k = 13; k >= 0; k--) { const a = sod - k * 864e5, b = a + 864e5; const v = sumBy(sc, (id) => sumBy(D.view(id).orders.filter((o) => o.createdAt >= a && o.createdAt < b && sales(o)), (o) => o.total)); days.push({ l: k === 0 ? 'Today' : D.dateShort(a), v, tip: `<b>${D.money(v)}</b> on ${D.dateShort(a)}` }); }
    const attn = [], go = (x, p, ic, cls, t, s) => attn.push(`<button data-obr="${esc(x.id)}" data-op="${p}"><span class="at-ic ${cls}">${icon(ic)}</span><span class="grow"><b>${esc(x.b.name)}: ${esc(t)}</b><small>${esc(s)}</small></span></button>`);
    for (const x of rows) {
      if (x.open) go(x, 'close', 'wallet', 'warn', 'yesterday is not closed', 'Count the cash and print the day report');
      if (x.last && x.last.diff < 0 && x.last.day >= D.dayKey(sod - 2 * 864e5)) go(x, 'close', 'cash', 'bad', `cash short by ${D.money(-x.last.diff, true)}`, `Counted on ${x.last.day}`);
      if (x.out) go(x, 'stock', 'box', 'bad', `${plural(x.out, 'ingredient')} out`, 'Dishes that need them stop selling');
      if (x.wait) go(x, 'buy', 'truck', 'info', `${plural(x.wait, 'purchase order')} to approve`, 'Above the approval limit');
      if (x.fb.n >= 3 && x.fb.avg < 3.5) go(x, 'today', 'star', 'bad', `guests rate it ${x.fb.avg.toFixed(1)} of 5`, `${plural(x.fb.n, 'rating')} in the last 7 days`);
    }
    return head('All branches', `${regName ? `${esc(regName)} region · ` : ''}${plural(sc.length, 'branch', 'branches')}. Open a branch to work in it; the branch picker at the top switches too.`) +
      `<div class="s-filters"><div class="pills">${RANGES.map(([k, l]) => `<button class="pill" data-ovr="${k}" aria-pressed="${ovf.range === k}">${l}</button>`).join('')}</div></div>${kpis}${table}
      <div class="dash" style="margin-top:16px"><div class="col"><div class="s-box"><h2>Last 14 days <small>${sc.length > 1 ? 'Every branch, ' : ''}GST included</small></h2>${columns(days, { label: 'Daily sales, last 14 days', fmtAxis: (v) => D.compact(v), maxLabels: 7, min: 10000 })}</div>
        <div class="s-box"><h2>Sales by branch</h2>${gross ? hbars(rows.map((x) => ({ l: x.b.name, v: x.gross })).sort((a, b) => b.v - a.v), (q) => D.money(q.v)) : '<p class="muted">No sales in this period.</p>'}</div></div>
      <div class="col"><div class="s-box"><h2>Needs attention</h2>${attn.length ? `<div class="attn">${attn.join('')}</div>` : '<p class="muted">Nothing needs you right now.</p>'}</div></div></div>`;
  }

  /* ---------------- kitchen display: tickets by station; each dish bumped as it is made ---------------- */
  let kStation = 'all';
  try { kStation = localStorage.getItem('km.kds') || 'all'; } catch (e) { kStation = 'all'; }
  const lineSt = (l) => D.stationOf((X().menuById[l.id] || {}).category || '');
  const stationLines = (o) => (o.items || []).map((l, i) => ({ l, i })).filter(({ l }) => kStation === 'all' || lineSt(l) === kStation);
  const readyMsg = (o) => { const t = o.token ? `Token ${o.token}` : o.id, guest = hasApp(o); return o.type === 'delivery' ? `${t} is out for delivery.${guest ? ' The guest’s phone has been alerted.' : ''}` : guest ? `${t} is ready. The guest’s phone has been alerted.` : `${t} is ready. Call it out at the counter.`; };
  function kitchen() {
    // the kitchen cooks accepted orders only; orders still waiting for the counter show above, so nothing comes as a surprise
    const now = Date.now(), live = S().orders.filter((o) => o.status === 'preparing').sort((a, b) => D.stageSince(a) - D.stageSince(b));
    const waiting = S().orders.filter((o) => o.status === 'new' && now - o.createdAt < 3 * 36e5).sort((a, b) => a.createdAt - b.createdAt);
    const tickets = live.filter((o) => stationLines(o).length), stName = (D.STATIONS.find((s) => s[0] === kStation) || D.STATIONS[0])[1];
    const todo = {}; for (const o of tickets) { const p = o.prep || {}; for (const { l, i } of stationLines(o)) if (!p[i]) todo[l.name] = (todo[l.name] || 0) + l.qty; }
    const ad = Object.entries(todo).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    // the pass: ready orders waiting for a waiter (or the guest), and who is taking them
    const pass = S().orders.filter((o) => o.status === 'ready' && now - readyAt(o) < 3 * 36e5).sort((a, b) => readyAt(a) - readyAt(b));
    const cnt = (k) => live.filter((o) => (o.items || []).some((l) => k === 'all' || lineSt(l) === k)).length;
    return head('Kitchen', `Accepted orders, oldest first. Tap a dish when it is made; when every dish is done the ticket goes to Ready and the waiters and the guest are told. Timers run from the moment an order is accepted and turn red after ${esc(set().waitAlert || 15)} minutes.`,
        `<div class="seg" role="group" aria-label="Station">${D.STATIONS.map(([k, l]) => `<button data-kst="${k}" aria-pressed="${kStation === k}">${esc(l)}<small>${cnt(k)}</small></button>`).join('')}</div>`) +
      (waiting.length ? `<div class="kds-wait" role="note" aria-label="Waiting for the counter">${icon('clock', 'sm')}<span class="kds-all-h">Waiting for the counter</span>${waiting.map((o) => `<span class="kds-wt"><b>${esc(o.token || '–')}</b>${esc(whereOf(o))} · ${plural(sumBy(o.items || [], (l) => l.qty), 'dish', 'dishes')} · <span class="tm" data-since="${o.createdAt}" data-late="0">${UI.mmss(o.createdAt)}</span></span>`).join('')}</div>` : '') +
      (ad.length ? `<div class="kds-all" role="note" aria-label="Still to make"><span class="kds-all-h">${icon('chef', 'sm')}To make</span>${ad.map(([nm, q]) => `<span class="kds-ad"><b>${q}</b>${esc(nm)}</span>`).join('')}</div>` : '') +
      `<div class="kds">${tickets.length ? tickets.map(kdsCard).join('') : `<div class="s-box kds-none">${emptyBox('chef', kStation === 'all' ? 'No tickets' : `Nothing for ${stName}`, 'Orders appear here the moment they are accepted at the counter, billed at the counter or taken by a waiter, with a running timer.')}</div>`}</div>` +
      (pass.length ? `<div class="s-box kds-done"><h2>At the pass <small>Ready orders and who is taking them. Recall one sent too soon.</small></h2><div class="pass">${pass.map(passCard).join('')}</div></div>` : '');
  }
  // a ready order at the pass: how long it has waited, and the waiter taking it
  function passCard(o) {
    const ck = clockOf(o), dine = D.isDine(o), id = esc(o.id);
    const who = o.run ? `${icon('service', 'sm')}${esc(o.run.name || 'A waiter')} is taking it` : dine ? `${icon('clock', 'sm')}Waiting for a waiter` : o.type === 'delivery' ? `${icon('scooter', 'sm')}Out for delivery` : `${icon('takeaway', 'sm')}Waiting for the guest`;
    return `<div class="pass-c${o.run ? ' run' : ''}${flagOf(ck)}"><span class="pass-tok">${esc(o.token || '–')}</span><span class="grow"><b>${esc(whereOf(o))}</b><small class="pass-who">${who}</small></span>
      <span class="pass-t">${tmHtml(ck)}<small>${esc(ck.label)}</small></span><button class="btn xs ghost" data-krecall="${id}" title="Send back to the kitchen">Recall</button></div>`;
  }
  function kdsCard(o) {
    const ck = clockOf(o), flag = flagOf(ck), st = D.stages(o), acc = st.accepted;
    const p = o.prep || {}, lines = stationLines(o), others = (o.items || []).length - lines.length, done = lines.filter(({ i }) => p[i]).length, id = esc(o.id), note = prefOf(o.phone);
    const from = o.source === 'portal' ? (acc ? `${srcOf(o)} · accepted ${D.time12(acc.at)}${acc.by === 'auto' ? '' : acc.name ? ` by ${firstOf(acc.name)}` : ''}` : srcOf(o)) : `${srcOf(o)}${o.by ? ` · ${firstOf(o.by)}` : ''} · ${D.time12(o.createdAt)}`;
    // the button finishes the whole order when every other dish is done already
    const last = (o.items || []).every((l, i) => p[i] || lines.some((x) => x.i === i)), del = o.type === 'delivery';
    return `<article class="kds-t s-${o.status}${flag}" data-kt="${id}">
      <header class="kds-h"><span class="kds-tok"><small>Token</small><b>${esc(o.token || '–')}</b></span><span class="grow"><b>${esc(whereOf(o))}</b><small>${esc(from)}${o.pickupAt ? ` · pick up ${esc(D.time12(o.pickupAt))}` : ''}</small></span>${tmHtml(ck)}</header>
      ${note ? `<div class="kds-note">${icon('alert', 'sm')}<span>${esc(note)}</span></div>` : ''}
      <ul class="kds-ls">${lines.map(({ l, i }) => `<li><button class="kds-l${p[i] ? ' done' : ''}" data-kbump="${id}" data-ki="${i}" aria-pressed="${!!p[i]}"><b class="q">${l.qty}×</b><span class="grow"><span class="nm">${esc(l.name)}</span>${(l.ex || []).length ? `<small>+ ${esc(l.ex.map((x) => x.name).join(', '))}</small>` : ''}${l.note ? `<small class="note">${esc(l.note)}</small>` : ''}</span><span class="ck">${icon('check', 'sm')}</span></button></li>`).join('')}</ul>
      ${others ? `<p class="kds-more">${plural(others, 'more dish', 'more dishes')} at other stations</p>` : ''}
      <footer class="kds-f"><span class="kds-prog grow">${done} of ${lines.length} done</span><button class="btn sm" data-kdone="${id}">${icon(last ? (del ? 'scooter' : 'bell') : 'check', 'sm')}${last ? (del ? 'Send out' : 'Ready') : 'Done here'}</button></footer>
    </article>`;
  }
  // dishes made (or tapped again to undo); the last one sends the ticket to Ready, which alerts the guest
  async function kSet(id, idxs, on) {
    const o = S().orders.find((x) => x.id === id); if (!o || o.status !== 'preparing') return;
    const now = Date.now(), p = Object.assign({}, o.prep || {});
    for (const i of idxs) { if (on) p[i] = p[i] || now; else delete p[i]; }
    const all = (o.items || []).every((l, i) => p[i]), log = [...(o.log || [])]; let to = o.status;
    if (all) { to = 'ready'; log.push(step('ready', { at: now })); }
    try { await D.api.patchOrder(id, Object.assign({ prep: p }, to !== o.status ? { status: to, log } : {})); } catch (e) { return; }
    if (to === 'ready') toast(readyMsg(o), 'ok', 3600);
  }
  const kBump = (id, i) => { const o = S().orders.find((x) => x.id === id); if (o) kSet(id, [i], !(o.prep || {})[i]); };
  const kDone = (id) => { const o = S().orders.find((x) => x.id === id); if (o) kSet(id, stationLines(o).map((x) => x.i), true); };
  async function kRecall(id) {
    const o = S().orders.find((x) => x.id === id); if (!o || o.status !== 'ready') return;
    // back in the kitchen, and the waiter taking it lets go; untick the dishes to make again
    try { await D.api.patchOrder(id, { status: 'preparing', run: null, log: [...(o.log || []), step('preparing', { recall: true })] }); } catch (e) { return; }
    audit('kitchen', `Recalled token ${o.token || o.id} to the kitchen`);
    toast(`Token ${o.token || id} is back in the kitchen`, 'info', 2600);
  }

  /* ---------------- waiter: ready orders to serve, calls from tables, the tables, and orders taken at the table ---------------- */
  // To serve (ready orders, calls, what is cooking), Tables (each table's state), New order (taken at the table)
  const wf = { tab: 'serve', mine: false, review: false, q: '', cat: 'All' };
  try { wf.mine = localStorage.getItem('km.w.mine') === '1'; } catch (e) { /* ignore */ }
  // the order a waiter is taking: kept for the browser tab, so a reload or a call away doesn't lose it
  const wo = { table: 0, lines: [], name: '' };
  try { const w0 = JSON.parse(sessionStorage.getItem('km.worder') || 'null'); if (w0 && Array.isArray(w0.lines)) Object.assign(wo, { table: +w0.table || 0, lines: w0.lines, name: String(w0.name || '') }); } catch (e) { /* ignore */ }
  const saveWo = () => { try { sessionStorage.setItem('km.worder', JSON.stringify(wo)); } catch (e) { /* ignore */ } };
  // the tables of the waiter signed in ("1-6, 9" on their account); none means every table
  const myTables = () => { const p = me && (G().staff || []).find((x) => x.id === me.id); return D.tableList(p && p.tables); };
  const tableCount = () => Math.max(1, Math.min(99, parseInt(set().tables, 10) || 12));
  const forMe = (t) => { const m = myTables(); return !wf.mine || !m.length || m.includes(Number(t)); };
  const nowOrders = () => S().orders.filter((o) => o.status !== 'cancelled' && Date.now() - o.createdAt < 12 * 36e5);
  // a table's live orders: not served yet, or served and still to pay
  const tableOrders = (n) => nowOrders().filter((o) => D.isDine(o) && Number(o.table) === n && (['new', 'preparing', 'ready'].includes(o.status) || (o.status === 'served' && owing(o))));
  function tableState(n) {
    const l = tableOrders(n), calls = D.openCalls(S().calls).filter((c) => Number(c.table) === n);
    const has = (f) => l.filter(f);
    let k = 'free', label = 'Free', since = 0;
    const rd = has((o) => o.status === 'ready' && !o.run), run = has((o) => o.status === 'ready' && o.run), ck = has((o) => o.status === 'preparing'), wt = has((o) => o.status === 'new'), due = has((o) => o.status === 'served');
    if (rd.length) { k = 'ready'; label = 'Ready'; since = Math.min(...rd.map(D.stageSince)); }
    else if (run.length) { k = 'carrying'; label = firstOf(run[0].run.name) || 'On the way'; }
    else if (ck.length) { k = 'cooking'; label = 'Cooking'; since = Math.min(...ck.map(D.stageSince)); }
    else if (wt.length) { k = 'waiting'; label = 'To accept'; since = Math.min(...wt.map((o) => o.createdAt)); }
    else if (due.length) { k = 'eating'; label = `${D.money(sumBy(due, (o) => o.total))} due`; }
    return { k, label, since, calls, orders: l };
  }
  async function pickUp(id) {
    const o = S().orders.find((x) => x.id === id); if (!o || o.status !== 'ready') return;
    if (o.run && o.run.by !== me.id) { toast(`${firstOf(o.run.name) || 'Someone'} is taking it already`, 'info', 2400); return; }
    try { await D.api.patchOrder(id, { run: { by: me.id, name: me.name, at: Date.now() } }); } catch (e) { return; }
    toast(`Token ${o.token || id}: take it to ${whereOf(o)}`, 'ok', 2400);
  }
  async function letGo(id) {
    const o = S().orders.find((x) => x.id === id); if (!o || !o.run) return;
    try { await D.api.patchOrder(id, { run: null }); } catch (e) { return; }
    toast(`Token ${o.token || id} is back at the pass for someone else`, 'info', 2600);
  }
  async function serveIt(id) {
    const o = S().orders.find((x) => x.id === id); if (!o || o.status !== 'ready') return;
    const now = Date.now();
    try { await D.api.patchOrder(id, Object.assign({ status: 'served', log: [...(o.log || []), step('served', { at: now })] }, o.run ? {} : { run: { by: me.id, name: me.name, at: now } })); } catch (e) { return; }
    toast(`Token ${o.token || id} served at ${whereOf(o)}`, 'ok', 2200);
  }
  // a call from a table: "On my way" tells the other waiters someone has it; Done closes it
  async function callGo(id) {
    const c = (S().calls || []).find((x) => x.id === id); if (!c || c.status !== 'open') return;
    if (c.run && c.run.by !== me.id) { toast(`${firstOf(c.run.name) || 'Someone'} is on the way already`, 'info', 2400); return; }
    try { await D.api.patchCall(id, { run: { by: me.id, name: me.name, at: Date.now() } }); } catch (e) { return; }
    toast(`On your way to table ${c.table}`, 'ok', 1800);
  }
  async function keepAwake(on) {
    try {
      if (!on) { if (wakeLock) await wakeLock.release(); wakeLock = null; }
      else if ('wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { if (wakeLock && wakeLock.released) { wakeLock = null; updateWake(); } }); }
    } catch (e) { wakeLock = null; toast('This phone won’t keep the screen on from here. Turn off auto-lock in its settings instead.', 'warn', 4000); }
    updateWake();
  }
  const updateWake = () => { const b = $('[data-a=wake]', root); if (b) { b.setAttribute('aria-pressed', !!wakeLock); b.lastElementChild.textContent = wakeLock ? 'Screen stays on' : 'Keep screen on'; } };
  let wantAwake = false;
  // the browser lets go of the screen when the phone sleeps or the tab is hidden; take it again on return
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantAwake && !wakeLock && page === 'waiter') keepAwake(true); });

  function waiterPage() {
    const tabs = [['serve', 'To serve'], ['tables', 'Tables'], ['order', 'New order']], c = counts();
    const mt = myTables(), ask = UI.canNotify() && Notification.permission === 'default';
    const tools = `<div class="wr-tools">${mt.length ? `<button class="pill" data-wmine aria-pressed="${wf.mine}">My tables · ${esc(D.tablesText(mt))}</button>` : ''}
      ${'wakeLock' in navigator ? `<button class="pill" data-a="wake" aria-pressed="${!!wakeLock}">${icon('sound', 'sm')}<span>${wakeLock ? 'Screen stays on' : 'Keep screen on'}</span></button>` : ''}
      ${ask ? `<button class="pill" data-a="alerts">${icon('bell', 'sm')}Allow alerts</button>` : ''}</div>`;
    const seg = `<div class="seg full wr-seg" role="tablist" aria-label="Waiter">${tabs.map(([k, l]) => `<button role="tab" data-wtab="${k}" aria-selected="${wf.tab === k}" aria-pressed="${wf.tab === k}">${l}${k === 'serve' && c.pass ? `<small class="wr-n">${c.pass}</small>` : k === 'order' && wo.lines.length ? `<small class="wr-n">${wo.lines.reduce((a, l) => a + l.qty, 0)}</small>` : ''}</button>`).join('')}</div>`;
    const body = wf.tab === 'tables' ? waiterTables() : wf.tab === 'order' ? waiterOrder() : waiterServe();
    return `<div class="waiter">${head('Waiter', wf.tab === 'order' ? 'Take an order at the table. It goes to the kitchen and the counter at once, and the bill is paid at the counter.' : wf.tab === 'tables' ? 'Every table at a glance. Tap one for its orders, calls and bill.' : 'Every waiter is alerted when an order is ready. Tap Pick up so the others know you have it, then Served at the table.')}${seg}${wf.tab === 'order' ? '' : tools}${body}</div>`;
  }
  // a dish line on a waiter's card
  const wItems = (o) => `<ul class="wr-items">${(o.items || []).map((l) => `<li><b>${l.qty}×</b><span>${esc(l.name)}${(l.ex || []).length ? `<small>+ ${esc(l.ex.map((x) => x.name).join(', '))}</small>` : ''}${l.note ? `<small class="note">${esc(l.note)}</small>` : ''}</span></li>`).join('')}</ul>`;
  const wTno = (o) => `<span class="wr-tno"><small>${o.table ? 'Table' : 'Token'}</small><b>${esc(o.table || o.token || '–')}</b></span>`;
  function wCard(o) {
    const id = esc(o.id), ck = clockOf(o), st = D.stages(o), mineT = myTables().includes(Number(o.table)), myRun = o.run && o.run.by === me.id;
    const by = st.ready && st.ready.name ? ` · made by ${esc(firstOf(st.ready.name))}` : '';
    const acts = !o.run ? `<button class="btn ok" data-wpick="${id}">${icon('service', 'sm')}Pick up</button>`
      : myRun ? `<button class="btn ghost" data-wlet="${id}">Let go</button><button class="btn" data-wserve="${id}">${icon('check', 'sm')}Served</button>`
        : `<span class="wr-other">${icon('service', 'sm')}${esc(o.run.name || 'A waiter')} has it</span><button class="btn ghost sm" data-wserve="${id}">Served</button>`;
    return `<article class="wr-card${o.run ? ' run' : ''}${myRun ? ' me' : ''}${flagOf(ck)}" data-wo="${id}">
      <header>${wTno(o)}<span class="grow"><b>Token ${esc(o.token || '–')}${mineT ? ' <span class="chip ok">Your table</span>' : ''}</b><small>${esc(srcOf(o))}${by}</small></span><span class="wr-time">${tmHtml(ck)}<small>${esc(ck.label)}</small></span></header>
      ${wItems(o)}${prefOf(o.phone) ? `<p class="wr-pref">${icon('info', 'sm')}${esc(prefOf(o.phone))}</p>` : ''}<footer>${acts}</footer></article>`;
  }
  function wCall(c) {
    const id = esc(c.id), mineC = c.run && c.run.by === me.id;
    return `<div class="call-c wr-call ${esc(c.kind)}${c.run ? ' run' : ''}"><span class="call-ic">${callIc(c.kind)}</span><span class="grow"><b>${esc(callTxt(c))}</b><small>${c.run ? `${esc(mineC ? 'You are' : `${firstOf(c.run.name) || 'Someone'} is`)} on the way · ` : ''}waiting <span class="tm" data-since="${c.at}" data-late="${c.run ? 0 : CALL_LATE}">${UI.mmss(c.at)}</span></small></span>
      ${c.run ? '' : `<button class="btn sm ghost" data-wcallgo="${id}">On my way</button>`}<button class="btn sm ok" data-calldone="${id}">${icon('check', 'sm')}Done</button></div>`;
  }
  // a compact row for orders on their way to the pass
  function wRow(o) {
    const ck = clockOf(o), p = o.prep || {}, n = (o.items || []).length, made = (o.items || []).filter((l, i) => p[i]).length, st = D.stages(o);
    const sub = o.status === 'new' ? `Waiting for the counter to accept · ${o.source === 'waiter' ? `taken by ${esc(firstOf(o.by) || 'a waiter')}` : esc(srcOf(o))}` : `${made} of ${n} dishes made · ${st.accepted && st.accepted.by !== 'auto' && st.accepted.name && o.source === 'portal' ? `accepted by ${esc(firstOf(st.accepted.name))}` : esc(srcOf(o))}`;
    return `<div class="wr-row${flagOf(ck)}">${wTno(o)}<span class="grow"><b>Token ${esc(o.token || '–')} · ${esc(plural(sumBy(o.items || [], (l) => l.qty), 'dish', 'dishes'))}</b><small>${sub}</small></span><span class="wr-time">${tmHtml(ck)}<small>${esc(ck.label)}</small></span></div>`;
  }
  function waiterServe() {
    const all = nowOrders().filter((o) => D.isDine(o) && forMe(o.table)), calls = D.openCalls(S().calls).filter((c) => forMe(c.table));
    const mt = myTables(), mineFirst = (a, b) => (mt.includes(Number(b.table)) - mt.includes(Number(a.table))) || D.stageSince(a) - D.stageSince(b);
    const ready = all.filter((o) => o.status === 'ready' && !o.run).sort(mineFirst);
    const going = all.filter((o) => o.status === 'ready' && o.run).sort((a, b) => ((b.run.by === me.id) - (a.run.by === me.id)) || a.run.at - b.run.at);
    const cooking = all.filter((o) => o.status === 'preparing').sort((a, b) => D.stageSince(a) - D.stageSince(b));
    const waiting = all.filter((o) => o.status === 'new').sort((a, b) => a.createdAt - b.createdAt);
    const sec = (t, n, h) => `<section class="wr-sec"><h2>${t} <small>${n}</small></h2>${h}</section>`;
    if (!ready.length && !going.length && !calls.length && !cooking.length && !waiting.length) return `<div class="s-box">${emptyBox('service', 'Nothing to serve right now', `Ready orders and calls from tables appear here with a sound${wf.mine ? ' for your tables' : ''}. Keep this page open.`)}</div>`;
    return (calls.length ? sec('Calls from tables', calls.length, `<div class="calls wr-calls">${calls.map(wCall).join('')}</div>`) : '')
      + sec('Ready at the pass', ready.length, ready.length ? `<div class="wr-grid">${ready.map(wCard).join('')}</div>` : '<p class="wr-none">Nothing waiting at the pass.</p>')
      + (going.length ? sec('On the way to the table', going.length, `<div class="wr-grid">${going.map(wCard).join('')}</div>`) : '')
      + (cooking.length ? sec('In the kitchen', cooking.length, `<div class="wr-rows">${cooking.map(wRow).join('')}</div>`) : '')
      + (waiting.length ? sec('Waiting for the counter', waiting.length, `<div class="wr-rows">${waiting.map(wRow).join('')}</div>`) : '');
  }
  function waiterTables() {
    const n = tableCount(), mt = myTables(), keys = { free: 0, waiting: 0, cooking: 0, ready: 0, carrying: 0, eating: 0 };
    const tiles = Array.from({ length: n }, (_, i) => i + 1).filter(forMe).map((t) => {
      const s = tableState(t); keys[s.k] += 1;
      const call = s.calls[0];
      return `<button class="wr-tbl st-${s.k}${mt.includes(t) ? ' mine' : ''}" data-wtbl="${t}" aria-label="Table ${t}: ${esc(s.label)}${s.calls.length ? `, ${esc(callTxt(call))}` : ''}"><b>${t}</b><small>${esc(s.label)}${s.since ? ` · <span class="tm" data-since="${s.since}" data-late="0">${UI.mmss(s.since)}</span>` : ''}</small>${call ? `<i class="wr-tcall" title="${esc(callTxt(call))}">${callIc(call.kind)}</i>` : ''}</button>`;
    }).join('');
    const legend = [['ready', 'Ready'], ['carrying', 'On the way'], ['cooking', 'Cooking'], ['waiting', 'To accept'], ['eating', 'Eating or to pay'], ['free', 'Free']].map(([k, l]) => `<span class="wr-lg st-${k}"><i></i>${l} <b>${keys[k]}</b></span>`).join('');
    return `<div class="wr-legend">${legend}</div><div class="wr-tables">${tiles || '<p class="muted">No tables. Set how many under Setup.</p>'}</div>`;
  }
  // a table's orders, calls and bill
  function tableSheet(t) {
    let m = null;
    const draw = () => {
      if (!m) return;
      const s = tableState(t), due = s.orders.filter((o) => owing(o)), done = nowOrders().filter((o) => D.isDine(o) && Number(o.table) === t && o.status === 'served' && !owing(o) && Date.now() - o.createdAt < 4 * 36e5);
      $('.dialog-b', m.scrim).innerHTML = `${s.calls.map(wCall).join('')}
        ${s.orders.length ? s.orders.map((o) => `<div class="wr-ts">${wTno(Object.assign({}, o, { table: 0 }))}<span class="grow"><b>${stChip(o)} ${esc(D.money(o.total))} ${paid(o) ? chip('ok', 'Paid') : chip('bad', 'Not paid')}</b>${wItems(o)}${trail(o, true)}</span>
          <span class="wr-ts-a">${o.status === 'ready' && !o.run ? `<button class="btn sm ok" data-wpick="${esc(o.id)}">Pick up</button>` : ''}${o.status === 'ready' && o.run && o.run.by === me.id ? `<button class="btn sm" data-wserve="${esc(o.id)}">Served</button>` : ''}</span></div>`).join('') : `<p class="muted">No open orders at table ${t}.${done.length ? ` ${plural(done.length, 'order')} served and paid in the last 4 hours.` : ''}</p>`}
        ${due.length ? `<p class="wr-due">${icon('receipt', 'sm')}<span>To pay at the counter: <b class="money">${D.money(sumBy(due, (o) => o.total))}</b></span></p>` : ''}
        <div class="row wr-ts-f"><button class="btn" data-wneworder="${t}">${icon('plus', 'sm')}Add an order</button></div>`;
    };
    m = modal({ title: `Table ${t}`, cls: 'wr-sheet', foot: false, body: '', onClose: () => { tsDraw = null; } });
    m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-wpick],[data-wserve],[data-wcallgo],[data-calldone],[data-wneworder]'); if (b) { e.stopPropagation(); onClick({ target: b }); if (b.matches('[data-wneworder]')) m.close(); } });
    tsDraw = draw; draw();
  }
  let tsDraw = null;

  /* the waiter's order: pick a table, add dishes (with the same stock checks as the counter), review and send */
  const woCount = () => wo.lines.reduce((a, l) => a + l.qty, 0);
  function woItems() {
    const out = [];
    for (const l of wo.lines) {
      const d = X().menuById[l.id]; if (!d) continue;
      out.push({ id: d.id, name: d.name, price: D.lineUnit(d, l.ex), base: d.price, qty: l.qty, note: l.note || '', veg: d.veg, model: d.model, ex: D.pickExtras(d, l.ex).map((x) => ({ id: x.id, name: x.name, price: x.price })) });
    }
    return out;
  }
  const woBill = () => { const s = set(); return D.bill(woItems(), { rate: s.gstRate, incl: s.taxInclusive, disc: 0, fee: 0 }); };
  function woAdd(id, note = '', ex = []) {
    const d = X().menuById[id]; if (!d) return;
    const s = status(d); if (!s.ok) { toast(`${d.name}: ${s.label}`, 'warn'); return; }
    const reserve = D.consumption(wo.lines, X().menuById);
    if (!D.dishStatus(d, X().stockMap, set(), new Date(), reserve).ok) { toast(`Not enough stock for another ${d.name}`, 'warn'); return; }
    const out = D.pickExtras(d, ex).find((x) => !D.extraOk(x, X().stockMap, reserve)); if (out) { toast(`${out.name} has run out`, 'warn'); return; }
    const key = D.lineKey(id, note, ex), l = wo.lines.find((x) => x.key === key);
    if (l) l.qty += 1; else wo.lines.push({ key, id, qty: 1, note: String(note || '').trim(), ex: D.exIds(ex) });
    saveWo(); drawWo();
  }
  function woBump(key, n) {
    const l = wo.lines.find((x) => x.key === key); if (!l) return;
    if (n > 0) { woAdd(l.id, l.note, l.ex); return; }
    l.qty -= 1; if (l.qty <= 0) wo.lines = wo.lines.filter((x) => x !== l);
    saveWo(); drawWo();
  }
  // redraw the order without losing the search box's focus
  function drawWo() {
    const box = $('[data-wobox]', root); if (!box) { render(); return; }
    box.innerHTML = woInner();
    const seg = $(`[data-wtab=order]`, root); if (seg) seg.innerHTML = `New order${woCount() ? `<small class="wr-n">${woCount()}</small>` : ''}`;
  }
  function woDishes() {
    const ql = wf.q.trim().toLowerCase();
    return S().menu.filter((d) => d.active !== false && !D.isOut(d, curBranch) && (ql ? (d.name + ' ' + (d.tags || []).join(' ')).toLowerCase().includes(ql) : wf.cat === 'All' || d.category === wf.cat))
      .sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name));
  }
  function waiterOrder() {
    if (!wo.table) {
      const n = tableCount();
      return `<div class="s-box"><h2>Which table?</h2><div class="wr-tables pick">${Array.from({ length: n }, (_, i) => i + 1).filter(forMe).map((t) => { const s = tableState(t); return `<button class="wr-tbl st-${s.k}" data-wpickt="${t}"><b>${t}</b><small>${esc(s.label)}</small></button>`; }).join('')}</div></div>`;
    }
    const cats = ['All', ...new Set(S().menu.filter((d) => d.active !== false && !D.isOut(d, curBranch)).map((d) => d.category))];
    return `<div class="wr-order">
      <div class="wr-otop"><button class="pill wr-otable" data-wpickt="0">${icon('table', 'sm')}Table ${wo.table} · change</button>
        <label class="s-search">${icon('search')}<input type="search" data-wq value="${esc(wf.q)}" placeholder="Search dishes" aria-label="Search dishes"></label></div>
      <div class="wr-cats" role="group" aria-label="Category">${cats.map((c) => `<button class="chip-c" data-wcat="${esc(c)}" aria-pressed="${wf.cat === c && !wf.q.trim()}">${esc(c)}</button>`).join('')}</div>
      <div data-wobox>${woInner()}</div></div>`;
  }
  function woInner() {
    const qty = (id) => wo.lines.filter((l) => l.id === id).reduce((a, l) => a + l.qty, 0), n = woCount();
    if (wf.review && n) {
      const b = woBill(), direct = set().waiterDirect !== false;
      return `<div class="s-box wr-review"><h2>Table ${wo.table} <small>${plural(n, 'item')}</small></h2>
        <div class="wr-lines">${wo.lines.map((l) => { const d = X().menuById[l.id]; if (!d) return ''; const ex = D.pickExtras(d, l.ex); return `<div class="wr-line"><span class="grow"><b>${vmark(d.veg, D.isEgg(d))}${esc(d.name)}</b>${ex.length ? `<small>+ ${esc(ex.map((x) => x.name).join(', '))}</small>` : ''}${l.note ? `<small class="note">${esc(l.note)}</small>` : ''}<button class="lnk wr-edit" data-wedit="${esc(l.key)}">${d.extras && d.extras.length ? 'Add-ons and note' : 'Add a note'}</button></span>
          <span class="stepper"><button data-wdec="${esc(l.key)}" aria-label="One less ${esc(d.name)}">${icon('minus', 'sm')}</button><span>${l.qty}</span><button data-winc="${esc(l.key)}" aria-label="One more ${esc(d.name)}">${icon('plus', 'sm')}</button></span><span class="money">${D.money(Math.round(D.lineUnit(d, l.ex) * 100) * l.qty)}</span></div>`; }).join('')}</div>
        <label class="field"><span>Guest’s name <small>optional</small></span><input class="in" data-wname value="${esc(wo.name)}" maxlength="40" placeholder="For the kitchen ticket and the bill"></label>
        <div class="wr-sum"><span>Item total</span><b class="money">${D.money(b.sub)}</b><span>GST and round off</span><b class="money">${D.money(b.total - b.sub)}</b><span>Bill</span><b class="money big">${D.money(b.total)}</b></div>
        <div class="wr-go"><button class="btn ghost" data-wback>${icon('chevL', 'sm')}Add more</button><button class="btn ok" data-wsend>${icon('chef', 'sm')}${direct ? 'Send to the kitchen' : 'Send to the counter'}</button></div>
        <small class="faint">${direct ? 'It goes to the kitchen at once and shows at the counter, where the bill is paid.' : 'The counter accepts it, then it goes to the kitchen.'}</small></div>`;
    }
    const list = woDishes();
    return `<div class="wr-dishes">${list.length ? list.map((d) => { const s = status(d), q = qty(d.id); return `<div class="wr-dish${s.ok ? '' : ' off'}"><span class="wr-dimg">${Viewer.pic(d)}</span><span class="grow"><b>${vmark(d.veg, D.isEgg(d))}${esc(d.name)}</b><small><span class="money">${D.rupees(d.price)}</span>${s.ok ? (s.low ? ` · ${s.portions} left` : '') : ` · ${esc(s.short || s.label)}`}</small></span>
        ${q ? `<span class="stepper"><button data-wdecid="${esc(d.id)}" aria-label="One less ${esc(d.name)}">${icon('minus', 'sm')}</button><span>${q}</span><button data-wadd="${esc(d.id)}" aria-label="One more ${esc(d.name)}">${icon('plus', 'sm')}</button></span>` : `<button class="btn sm ghost" data-wadd="${esc(d.id)}" ${s.ok ? '' : 'aria-disabled="true"'}>${icon('plus', 'sm')}Add</button>`}</div>`; }).join('') : `<p class="muted">No dishes match.</p>`}</div>
      ${n ? `<div class="wr-bar"><span><b>${plural(n, 'item')}</b> · <span class="money">${D.money(woBill().total)}</span></span><button class="btn" data-wreview>Review order ${icon('chevR', 'sm')}</button></div>` : ''}`;
  }
  function woEdit(key) {
    const l = wo.lines.find((x) => x.key === key); if (!l) return;
    const d = X().menuById[l.id]; if (!d) return;
    modal({
      title: d.name, cls: 'wr-edit-dlg',
      body: `${(d.extras || []).length ? `<p class="dc-h">Add-ons</p><div class="dc-list">${d.extras.map((x) => `<label class="dc-r"><input type="checkbox" value="${esc(x.id)}" ${l.ex.includes(x.id) ? 'checked' : ''}><span>${esc(x.name)} <b class="money">+${D.rupees(x.price)}</b></span></label>`).join('')}</div>` : ''}
        <label class="field"><span>Note for the kitchen</span><input class="in" data-wlnote value="${esc(l.note)}" maxlength="80" placeholder="Less spicy, no onion…"></label>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Save', cls: '', onClick: (mm) => {
        const ex = $$('input[type=checkbox]:checked', mm.el).map((x) => x.value), note = $('[data-wlnote]', mm.el).value.trim().slice(0, 80);
        const out = D.pickExtras(d, ex).filter((x) => !l.ex.includes(x.id)).find((x) => !D.extraOk(x, X().stockMap, D.consumption(wo.lines, X().menuById)));
        if (out) { toast(`${out.name} has run out`, 'warn'); return false; }
        const key2 = D.lineKey(d.id, note, ex), other = wo.lines.find((x) => x.key === key2 && x !== l);
        if (other) { other.qty += l.qty; wo.lines = wo.lines.filter((x) => x !== l); } else Object.assign(l, { key: key2, note, ex: D.exIds(ex) });
        saveWo(); drawWo();
      } }],
    });
  }
  let woBusy = false;
  async function woSend() {
    if (woBusy || !wo.table || !wo.lines.length) return;
    const items = woItems(), s = set(); if (!items.length) return;
    // check the stock once more: someone may have sold the last portion meanwhile
    for (const l of wo.lines) { const d = X().menuById[l.id]; if (!d || !status(d).ok) { toast(`${d ? d.name : 'A dish'} is no longer available. Take it off the order.`, 'warn', 3600); return; } }
    woBusy = true;
    try {
      const b = woBill(), { no, token } = await D.api.nextNo(curBranch), now = Date.now(), ids = D.orderIds(no, s.prefix || 'VC', now), direct = s.waiterDirect !== false;
      const first = { s: 'new', at: now, by: me.id, name: me.name };
      const order = Object.assign({
        id: ids.id, no, inv: ids.inv, token, createdAt: now, table: wo.table, type: 'dine-in', source: 'waiter', customer: null, phone: null, custName: wo.name.trim().replace(/\s+/g, ' ').slice(0, 40),
        items, status: direct ? 'preparing' : 'new', log: direct ? [first, Object.assign({}, first, { s: 'preparing' })] : [first],
        use: D.consumption(wo.lines, X().menuById), pay: { method: 'counter', status: 'unpaid' }, note: '', branch: curBranch, by: me.name, byId: me.id,
      }, b);
      await D.api.putOrder(order);
      toast(`Token ${token} for table ${wo.table} ${direct ? 'is with the kitchen' : 'is waiting for the counter to accept'}`, 'ok', 3200);
      Object.assign(wo, { table: 0, lines: [], name: '' }); wf.review = false; wf.q = ''; wf.tab = 'serve'; saveWo();
      render();
    } catch (e) { toast('Could not send the order. Try again.', 'bad'); } finally { woBusy = false; }
  }

  /* ---------------- live orders: every order today, each step with its time and who did it ---------------- */
  const lf = { show: 'live' };
  function live() {
    const now = Date.now(), sod = D.startOfDay(now), today = S().orders.filter((o) => o.createdAt >= sod && !o.demo);
    const liveL = S().orders.filter((o) => ['new', 'preparing', 'ready'].includes(o.status) && now - o.createdAt < 12 * 36e5);
    const doneL = today.filter((o) => o.status === 'served' || o.status === 'cancelled');
    const list = lf.show === 'live' ? liveL.slice().sort((a, b) => a.createdAt - b.createdAt) : (lf.show === 'done' ? doneL : today).slice().sort((a, b) => b.createdAt - a.createdAt);
    const av = D.flowAverages(today), mm = (ms) => (ms == null ? '–' : UI.mmss(0, Math.max(1, ms)));
    const by = (k) => liveL.filter((o) => D.stageOf(o) === k).length;
    const canBill = allowed('orders') || allowed('bills');
    const cell = (e, prev, label) => (e ? `<b>${esc(D.time12(e.at))}</b><small>${e.by === 'auto' ? 'by itself' : esc(firstOf(e.name) || label || '')}${prev && e.at >= prev.at ? `${e.name || e.by === 'auto' || label ? ' · ' : ''}+${UI.mmss(prev.at, e.at)}` : ''}</small>` : '<span class="faint">–</span>');
    const row = (o) => {
      const st = D.stages(o), ck = clockOf(o), k = D.stageOf(o), dine = D.isDine(o);
      const nowCell = k === 'served' ? chip('', doneWord(o)) : k === 'cancelled' ? chip('bad', st.cancelled && st.cancelled.why ? 'Declined' : 'Cancelled') : `${chip({ waiting: 'new', kitchen: 'info', pass: 'ok', carrying: 'ok' }[k] || '', esc(k === 'carrying' ? `${firstOf(o.run.name) || 'A waiter'} has it` : { waiting: 'To accept', kitchen: 'In the kitchen', pass: dine ? 'At the pass' : o.type === 'delivery' ? 'Out for delivery' : 'To collect' }[k] || ''))} ${tmHtml(ck)}`;
      return `<tr class="lv-r${flagOf(ck)}${canBill ? ' click' : ''}"${canBill ? ` data-bill="${esc(o.id)}" tabindex="0"` : ''}>
        <td><div class="lv-tok"><b>${esc(o.token || '–')}</b><span><b>${esc(whereOf(o))}</b><small>${esc(srcOf(o))}</small></span></div></td>
        <td class="lv-items">${esc((o.items || []).map((l) => `${l.qty}× ${l.name}`).join(', '))}</td>
        <td>${cell(st.placed, null, o.source === 'portal' ? 'Guest' : '')}</td>
        <td>${o.source === 'portal' ? cell(st.accepted, st.placed) : '<span class="faint">Not needed</span>'}</td>
        <td>${cell(st.ready, st.accepted || st.placed)}</td>
        <td>${dine ? cell(st.picked, st.ready) : '<span class="faint">–</span>'}</td>
        <td>${cell(st.served, st.picked || st.ready)}</td>
        <td class="lv-now">${nowCell}</td></tr>`;
    };
    const kpi = (l, v, sub) => `<div class="kpi"><small>${l}</small><b>${v}</b><span>${sub}</span></div>`;
    return head('Live orders', 'Every order today, step by step: when it was placed, accepted, made, picked up and served, and who did each step. Everyone on the team sees the same board.',
        `<div class="seg" role="group" aria-label="Show">${[['live', 'Live', liveL.length], ['done', 'Done today', doneL.length], ['all', 'All today', today.length]].map(([k, l, n]) => `<button data-lf="${k}" aria-pressed="${lf.show === k}">${l}<small>${n}</small></button>`).join('')}</div>`) +
      `<div class="kpis k6 lv-k">${kpi('Live now', liveL.length, liveL.length ? `${by('waiting')} to accept · ${by('kitchen')} cooking · ${by('pass') + by('carrying')} ready` : 'Nothing open')}
        ${kpi('To accept', mm(av.accept), `Average of ${plural(av.n.accept, 'order')} from guests`)}${kpi('In the kitchen', mm(av.cook), `Accepted to ready, ${plural(av.n.cook, 'order')}`)}
        ${kpi('At the pass', mm(av.pass), `Ready to picked up, ${plural(av.n.pass, 'order')}`)}${kpi('To the table', mm(av.carry), `Picked up to served, ${plural(av.n.carry, 'order')}`)}
        ${kpi('Order to table', mm(av.total), `Placed to served at tables, to ready for takeaway`)}</div>` +
      (list.length ? `<div class="s-table"><table class="tbl live"><thead><tr><th>Token</th><th>Dishes</th><th>Placed</th><th>Accepted</th><th>Ready</th><th>Picked up</th><th>Served</th><th>Now</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>`
        : `<div class="s-box">${emptyBox('timer', lf.show === 'live' ? 'No open orders' : 'No orders yet today', 'Orders appear here the moment they are placed, with each step’s time and who did it.')}</div>`);
  }

  /* ---------------- purchasing: what to buy, purchase orders with approval, receiving, transfers and suppliers ---------------- */
  const pf = { tab: 'buy', st: 'open' };
  const bigU = (u) => (u === 'g' ? 'kg' : u === 'ml' ? 'L' : u), mulU = (u) => (u === 'g' || u === 'ml' ? 1000 : 1);
  const branchPOs = () => (G().purchases || []).filter((p) => D.bOf(p) === curBranch).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const poById = (id) => (G().purchases || []).find((x) => x.id === id) || null;
  const gotOf = (p, ing) => sumBy(p.recv || [], (r) => sumBy((r.lines || []).filter((x) => x.ing === ing), (x) => Number(x.qty) || 0));
  const leftOf = (p, l) => Math.max(0, (Number(l.qty) || 0) - gotOf(p, l.ing));
  const onOrder = (ing) => sumBy(branchPOs().filter(D.poOpen), (p) => sumBy((p.lines || []).filter((l) => l.ing === ing), (l) => leftOf(p, l)));
  const poName = (p) => `PO ${p.no || '–'}`;
  const PO_CHIP = { waiting: 'warn', approved: 'info', sent: 'new', partial: 'warn', received: 'ok', cancelled: 'bad' };
  const poChip = (p) => chip(PO_CHIP[p.status] || '', esc(p.status === 'received' && p.closedShort ? 'Closed short' : D.PO_STATES[p.status] || p.status));
  const recvValue = (p, from = 0) => sumBy((p.recv || []).filter((r) => r.at >= from), (r) => D.poTotal(r.lines));
  const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
  const supKey = (n) => String(n || '').trim().toLowerCase();
  // what to buy now: low and finished ingredients topped up to par, less what is already on order
  function toBuy() {
    return Object.values(X().stockMap).filter((s) => s.state === 'low' || s.state === 'out').map((s) => {
      const on = onOrder(s.id), need = Math.max(0, D.suggest(s) - on), pack = s.unit === 'g' || s.unit === 'ml' ? 500 : 1, qty = need > 0 ? Math.ceil(need / pack) * pack : 0;
      return Object.assign({}, s, { on, sug: qty, est: Math.round(qty * (Number(s.cost) || 0) * 100) });
    }).sort((a, b) => (a.state === b.state ? 0 : a.state === 'out' ? -1 : 1) || a.name.localeCompare(b.name));
  }
  function supGroups(list) {
    const by = new Map();
    for (const s of list) { const name = String(s.supplier || '').trim(), key = supKey(name); if (!by.has(key)) by.set(key, { key, name, items: [] }); by.get(key).items.push(s); }
    return [...by.values()].sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || a.name.localeCompare(b.name))
      .map((g) => Object.assign(g, { phone: D.supplierPhone(set(), g.name), house: /^in[\s-]?house$/i.test(g.name), est: sumBy(g.items, (s) => s.est) }));
  }
  const poLinesOf = (items) => items.filter((s) => s.sug > 0).map((s) => ({ ing: s.id, name: s.name, unit: s.unit, qty: s.sug, cost: Number(s.cost) || 0 }));
  function buyPage() {
    const list = toBuy(), need = list.filter((s) => s.sug > 0), all = branchPOs(), open = all.filter(D.poOpen), waiting = open.filter((p) => p.status === 'waiting');
    const got = sumBy(all, (p) => recvValue(p, monthStart())), lim = Math.max(0, Number(set().poApprove) || 0), here = set().multi ? ` at ${esc(set().branchName)}` : '';
    const tabs = [['buy', `To buy${need.length ? ` (${need.length})` : ''}`], ['po', `Purchase orders${open.length ? ` (${open.length})` : ''}`], ['move', 'Transfers'], ['sup', 'Suppliers']];
    const body = pf.tab === 'po' ? poTab(all) : pf.tab === 'move' ? moveTab() : pf.tab === 'sup' ? supTab() : buyTab(list);
    return head('Purchasing', `What is running low${here}, orders to suppliers, deliveries and transfers between branches. ${isMgr() ? 'Orders you raise are approved at once.' : `Orders above ${D.money(lim * 100)} wait for a manager’s approval.`}`, `<button class="btn" data-a="ponew">${icon('plus')}New purchase order</button>`) +
      `<div class="kpis"><div class="kpi"><small>To buy</small><b class="${need.length ? 'warn' : ''}">${need.length}</b><span>${need.length ? `About ${D.money(sumBy(need, (s) => s.est))}` : 'Nothing below its reorder level'}</span></div>
        <div class="kpi"><small>Open purchase orders</small><b>${open.length}</b><span>${D.money(sumBy(open, (p) => p.total || 0))} ordered</span></div>
        <div class="kpi"><small>Waiting for approval</small><b class="${waiting.length ? 'warn' : ''}">${waiting.length}</b><span>${waiting.length ? (isMgr() ? 'Approve them under Purchase orders' : 'A manager approves them') : 'None'}</span></div>
        <div class="kpi"><small>Received this month</small><b class="money">${D.money(got)}</b><span>At delivered prices</span></div></div>
      <div class="s-tabs"><div class="seg" role="tablist">${tabs.map(([k, l]) => `<button role="tab" data-btab="${k}" aria-pressed="${pf.tab === k}" aria-selected="${pf.tab === k}">${l}</button>`).join('')}</div></div>${body}`;
  }
  function buyTab(list) {
    if (!list.length) return `<div class="s-box">${emptyBox('check', 'Nothing to buy', 'Every ingredient is above its reorder level. Low stock shows up here by itself as orders use it up.')}</div>`;
    return `<p class="muted buy-note">Suggested quantities top each ingredient up to its par level${set().multi ? ' at this branch' : ''}, less what is already on order. Raise one purchase order per supplier and check the quantities before it goes.</p>
      <div class="s-table"><table class="tbl buy"><thead><tr><th>Ingredient</th><th>In stock</th><th class="r">Par</th><th class="r">On order</th><th class="r">To order</th><th class="r">Estimated cost</th></tr></thead><tbody>
      ${supGroups(list).map((g) => { const live = g.items.some((s) => s.sug > 0); return `<tr class="sup-h"><td colspan="6"><div class="sup-row"><span class="grow"><b>${esc(g.name || 'No supplier set')}</b><small>${g.house ? 'Made in-house' : g.phone ? `WhatsApp ${esc(D.fmtPhone(g.phone))}` : g.name ? 'No WhatsApp number saved' : 'Set a supplier on these ingredients to group them'} · ${D.money(g.est)}</small></span>
        ${live && !g.house ? `<button class="btn xs" data-poraise="${esc(g.key)}">${icon('truck', 'sm')}Raise purchase order</button>` : ''}${g.name && !g.house ? `<button class="btn xs ghost" data-supnum="${esc(g.name)}">${g.phone ? 'Change number' : 'Add number'}</button>` : ''}</div></td></tr>
        ${g.items.map((s) => `<tr class="${s.sug ? '' : 'dim'}"><td><b>${esc(s.name)}</b></td><td>${s.state === 'out' ? chip('bad', 'Out') : chip('warn', 'Low')} <span class="num">${fmtQty(Math.max(0, s.qty), s.unit)}</span></td><td class="r num">${fmtQty(D.parOf(s), s.unit)}</td><td class="r num">${s.on ? fmtQty(s.on, s.unit) : '–'}</td><td class="r num">${s.sug ? fmtQty(s.sug, s.unit) : chip('info', 'On order')}</td><td class="r money">${s.sug ? D.money(s.est) : '–'}</td></tr>`).join('')}`; }).join('')}
      </tbody></table></div>`;
  }
  function poTab(all) {
    const f = pf.st, has = (p, k) => (k === 'open' ? D.poOpen(p) : k === 'all' ? true : p.status === k), list = all.filter((p) => has(p, f));
    return `<div class="s-filters"><div class="pills">${[['open', 'Open'], ['received', 'Received'], ['cancelled', 'Cancelled'], ['all', 'All']].map(([k, l]) => `<button class="pill" data-pofil="${k}" aria-pressed="${f === k}">${l} <small>${all.filter((p) => has(p, k)).length}</small></button>`).join('')}</div></div>
      ${list.length ? `<div class="s-table"><table class="tbl po"><thead><tr><th>Order</th><th>Supplier</th><th>Raised</th><th class="r">Value</th><th>Status</th><th></th></tr></thead><tbody>${list.slice(0, 150).map((p) => `<tr>
        <td><button class="lnk" data-poview="${esc(p.id)}"><b>${esc(poName(p))}</b></button><br><span class="faint">${plural((p.lines || []).length, 'item')}</span></td>
        <td>${esc(p.supplier || 'No supplier')}</td><td>${esc(D.dateShort(p.createdAt))}, ${esc(D.time12(p.createdAt))}<br><span class="faint">${esc(p.by || '')}</span></td>
        <td class="r money">${D.money(p.total || 0)}</td><td>${poChip(p)}</td><td><div class="row po-acts">${poActs(p)}</div></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="s-box">${emptyBox('truck', f === 'open' ? 'No open purchase orders' : 'No purchase orders here', 'Raise one from To buy, or with New purchase order.')}</div>`}`;
  }
  const poWa = (p) => D.waOrder(set().name + (set().multi ? `, ${set().branchName}` : ''), (p.lines || []).filter((l) => leftOf(p, l) > 0).map((l) => `${l.name}: ${fmtQty(leftOf(p, l), l.unit)}`), p.phone || D.supplierPhone(set(), p.supplier), { ref: poName(p), note: p.note });
  function poActs(p, big) {
    const id = esc(p.id), a = [], s = p.status, sz = big ? 'sm' : 'xs', live = s === 'approved' || s === 'sent' || s === 'partial';
    if (s === 'waiting') a.push(isMgr() ? `<button class="btn ${sz} ok" data-poap="${id}">${icon('check', 'sm')}Approve</button><button class="btn ${sz} ghost" data-porej="${id}">Reject</button>` : '<span class="faint">Waiting for a manager</span>');
    if (live) a.push(`<a class="btn ${sz} ${s === 'approved' ? 'ok' : 'ghost'} wa" href="${esc(poWa(p).url)}" target="_blank" rel="noopener" data-posend="${id}">${icon('chat', 'sm')}${s === 'approved' ? 'Send on WhatsApp' : 'WhatsApp again'}</a>`);
    if (s === 'approved') a.push(`<button class="btn ${sz} ghost" data-posent="${id}">Mark as sent</button>`);
    if (live) a.push(`<button class="btn ${sz}" data-porecv="${id}">${icon('box', 'sm')}Receive</button>`);
    if (D.poOpen(p) && (isMgr() || p.byId === (me && me.id))) a.push(`<button class="icon-b danger" data-pocan="${id}" aria-label="${s === 'partial' ? 'Close' : 'Cancel'} ${esc(poName(p))}" title="${s === 'partial' ? 'Close the order, nothing more to come' : 'Cancel the order'}">${icon(s === 'partial' ? 'check' : 'trash', 'sm')}</button>`);
    return a.join('');
  }
  function poAct(el) {
    const d = el.dataset;
    if (d.poap) return poApprove(d.poap, true);
    if (d.porej) return poApprove(d.porej, false);
    if (d.posend || d.posent) return poSent(d.posend || d.posent);
    if (d.porecv) return poReceive(d.porecv);
    if (d.pocan) return poCancel(d.pocan);
  }
  async function poSave(p, text) {
    try { await D.api.putPurchase(p); } catch (e) { return false; }
    if (text) audit('purchase', text);
    return true;
  }
  async function poApprove(id, ok) {
    const p = poById(id); if (!p || p.status !== 'waiting' || !isMgr()) return;
    if (!ok && !(await confirmBox(`Reject ${poName(p)} to ${p.supplier || 'the supplier'}? Nothing is ordered.`, { title: 'Reject this order?', ok: 'Reject', danger: true }))) return;
    const now = Date.now();
    if (await poSave(Object.assign({}, p, ok ? { status: 'approved', approvedBy: me.name, approvedAt: now } : { status: 'cancelled', cancelledBy: me.name, cancelledAt: now, why: 'Rejected' }), `${ok ? 'Approved' : 'Rejected'} ${poName(p)} to ${p.supplier || 'a supplier'}, ${D.money(p.total || 0, true)}`)) toast(ok ? `${poName(p)} approved. Send it to the supplier.` : `${poName(p)} rejected`, ok ? 'ok' : 'info');
  }
  async function poSent(id) {
    const p = poById(id); if (!p || p.status !== 'approved') return;
    if (await poSave(Object.assign({}, p, { status: 'sent', sentAt: Date.now(), sentBy: me.name }), `Sent ${poName(p)} to ${p.supplier || 'the supplier'}`)) toast(`${poName(p)} marked as sent`, 'ok', 2000);
  }
  async function poCancel(id) {
    const p = poById(id); if (!p || !D.poOpen(p)) return;
    if (p.status === 'partial') {
      if (!(await confirmBox(`Close ${poName(p)}? What arrived stays in stock and nothing more is expected from ${p.supplier || 'the supplier'}.`, { title: 'Close this order?', ok: 'Close order', cancel: 'Keep it open' }))) return;
      if (await poSave(Object.assign({}, p, { status: 'received', closedShort: true, closedBy: me.name, closedAt: Date.now() }), `Closed ${poName(p)} short`)) toast(`${poName(p)} closed`);
      return;
    }
    if (!(await confirmBox(`Cancel ${poName(p)}${p.supplier ? ` to ${p.supplier}` : ''}?${p.status === 'sent' ? ' Let the supplier know too.' : ''}`, { title: 'Cancel this purchase order?', ok: 'Cancel order', cancel: 'Keep it', danger: true }))) return;
    if (await poSave(Object.assign({}, p, { status: 'cancelled', cancelledBy: me.name, cancelledAt: Date.now() }), `Cancelled ${poName(p)}`)) toast(`${poName(p)} cancelled`);
  }
  // a new purchase order: the supplier, lines with quantity and price, and an optional note
  function poEditor(sup, lines) {
    const rows = (lines || []).map((l) => Object.assign({}, l));
    const ings = Object.values(X().stockMap).sort((a, b) => a.name.localeCompare(b.name));
    const sups = [...new Set([...G().stock.map((s) => String(s.supplier || '').trim()), ...(Array.isArray(set().suppliers) ? set().suppliers : []).map((x) => String(x.name || '').trim())].filter((n) => n && !/^in[\s-]?house$/i.test(n)))].sort();
    const lineHtml = () => (rows.length ? `<div class="po-ls">${rows.map((l, k) => `<div class="po-l"><span class="grow"><b>${esc(l.name)}</b><small>${l.qty > 0 ? esc(fmtQty(l.qty, l.unit)) : 'No quantity'}</small></span>
        <label><span>Quantity, ${esc(bigU(l.unit))}</span><input class="in sm" inputmode="decimal" data-poq="${k}" value="${+(l.qty / mulU(l.unit)).toFixed(3)}"></label>
        <label><span>₹ per ${esc(bigU(l.unit))}</span><input class="in sm" inputmode="decimal" data-poc="${k}" value="${+((Number(l.cost) || 0) * mulU(l.unit)).toFixed(2)}"></label>
        <button type="button" class="icon-b" data-podel="${k}" aria-label="Remove ${esc(l.name)}">${icon('x', 'sm')}</button></div>`).join('')}</div>` : '<p class="muted">Add the ingredients to order below.</p>');
    const totHtml = () => { const t = D.poTotal(rows), wait = D.poNeedsOk(t, role(), set()); return `<span class="grow">Total</span><b class="money">${D.money(t, true)}</b>${wait ? `<small class="po-wait">${icon('shield', 'sm')}Above ${D.money(Math.max(0, Number(set().poApprove) || 0) * 100)}, so a manager approves it before it goes</small>` : ''}`; };
    const m = modal({
      title: 'New purchase order', wide: true, cls: 'po-dialog',
      body: `<div class="grid2"><label class="field"><span>Supplier</span><input class="in" data-posup list="po-sups" value="${esc(sup || '')}" placeholder="Supplier name" maxlength="60"><datalist id="po-sups">${sups.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
        <label class="field"><span>Note for the supplier <small>optional</small></span><input class="in" data-ponote maxlength="120" placeholder="Deliver before 10 am"></label></div>
        <div data-polines>${lineHtml()}</div>
        <label class="field"><span>Add an ingredient</span><select class="in" data-poadd><option value="">Pick an ingredient…</option>${ings.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.state === 'low' || s.state === 'out' ? ` (${s.state})` : ''}</option>`).join('')}</select></label>
        <div class="po-tot" data-potot>${totHtml()}</div>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Raise order', cls: '', onClick: async (mm) => {
        const supplier = $('[data-posup]', mm.el).value.trim().replace(/\s+/g, ' ').slice(0, 60), note = $('[data-ponote]', mm.el).value.trim().slice(0, 120), ls = rows.filter((l) => l.qty > 0);
        if (!ls.length) { toast('Add at least one ingredient with a quantity', 'warn'); return false; }
        if (!supplier) { toast('Enter the supplier', 'warn'); return false; }
        const total = D.poTotal(ls), wait = D.poNeedsOk(total, role(), set()), now = Date.now();
        const p = { id: D.rid('po_'), no: Math.max(0, ...branchPOs().map((x) => x.no || 0)) + 1, branch: curBranch, supplier, phone: D.supplierPhone(set(), supplier), note, lines: ls.map((l) => ({ ing: l.ing, name: l.name, unit: l.unit, qty: l.qty, cost: l.cost })), total, status: wait ? 'waiting' : 'approved', createdAt: now, by: me.name, byId: me.id };
        if (!wait && isMgr()) Object.assign(p, { approvedBy: me.name, approvedAt: now });
        if (!(await poSave(p, `Raised ${poName(p)} to ${supplier}, ${D.money(total, true)}${wait ? ', waiting for approval' : ''}`))) return false;
        toast(wait ? `${poName(p)} is waiting for a manager’s approval` : `${poName(p)} raised. Send it to ${supplier} on WhatsApp.`, wait ? 'info' : 'ok', 3600);
        pf.tab = 'po'; pf.st = 'open';
        if (page === 'buy') render(); else location.hash = 'staff-buy';
      } }],
    });
    const redraw = () => { $('[data-polines]', m.el).innerHTML = lineHtml(); $('[data-potot]', m.el).innerHTML = totHtml(); };
    m.el.addEventListener('input', (e) => {
      const t = e.target;
      if (t.matches('[data-poq]')) { const l = rows[+t.dataset.poq]; l.qty = Math.max(0, Math.round((parseFloat(t.value) || 0) * mulU(l.unit) * 1000) / 1000); const s = t.closest('.po-l').querySelector('small'); if (s) s.textContent = l.qty > 0 ? fmtQty(l.qty, l.unit) : 'No quantity'; }
      else if (t.matches('[data-poc]')) { const l = rows[+t.dataset.poc]; l.cost = Math.max(0, (parseFloat(t.value) || 0) / mulU(l.unit)); }
      else return;
      $('[data-potot]', m.el).innerHTML = totHtml();
    });
    m.el.addEventListener('change', (e) => {
      const t = e.target; if (!t.matches('[data-poadd]') || !t.value) return;
      const s = X().stockMap[t.value]; t.value = ''; if (!s) return;
      if (rows.some((l) => l.ing === s.id)) { toast(`${s.name} is already on the order`, 'info', 1800); return; }
      rows.push({ ing: s.id, name: s.name, unit: s.unit, qty: D.suggest(s) || (mulU(s.unit) > 1 ? 500 : 1), cost: Number(s.cost) || 0 }); redraw();
    });
    m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-podel]'); if (b) { rows.splice(+b.dataset.podel, 1); redraw(); } });
  }
  function raiseFor(key) {
    const g = supGroups(toBuy()).find((x) => x.key === key);
    if (g) poEditor(g.name, poLinesOf(g.items));
  }
  function poView(id) {
    const p = poById(id); if (!p) return;
    const steps = [[p.createdAt, `Raised by ${p.by || 'staff'}`], p.approvedAt ? [p.approvedAt, `Approved by ${p.approvedBy}`] : null, p.sentAt ? [p.sentAt, `Sent to the supplier by ${p.sentBy || 'staff'}`] : null,
      ...(p.recv || []).map((r) => [r.at, `Received by ${r.by || 'staff'}${r.ref ? `, bill ${r.ref}` : ''}: ${D.money(D.poTotal(r.lines), true)}`]), p.closedAt ? [p.closedAt, `Closed short by ${p.closedBy || 'staff'}`] : null,
      p.cancelledAt ? [p.cancelledAt, `${p.why || 'Cancelled'} by ${p.cancelledBy || 'staff'}`] : null].filter(Boolean).sort((a, b) => a[0] - b[0]);
    const m = modal({
      title: `${poName(p)} · ${p.supplier || 'No supplier'}`, wide: true,
      body: `<div class="row po-top">${poChip(p)}${p.note ? `<span class="muted">Note: ${esc(p.note)}</span>` : ''}</div>
        <div class="s-table dl"><table class="tbl"><thead><tr><th>Ingredient</th><th class="r">Ordered</th><th class="r">Received</th><th class="r">Price ordered</th><th class="r">Value</th></tr></thead><tbody>
        ${(p.lines || []).map((l) => { const got = gotOf(p, l.ing); return `<tr><td>${esc(l.name)}</td><td class="r num">${fmtQty(l.qty, l.unit)}</td><td class="r num">${got ? fmtQty(got, l.unit) : '–'}</td><td class="r money">${D.money(Math.round((Number(l.cost) || 0) * mulU(l.unit) * 100), true)} per ${esc(bigU(l.unit))}</td><td class="r money">${D.money(Math.round(l.qty * (Number(l.cost) || 0) * 100), true)}</td></tr>`; }).join('')}
        <tr class="tot"><td colspan="4"><b>Total</b></td><td class="r money"><b>${D.money(p.total || 0, true)}</b></td></tr></tbody></table></div>
        <ol class="po-steps">${steps.map(([t, s]) => `<li><span class="faint">${esc(D.dateShort(t))}, ${esc(D.time12(t))}</span><span>${esc(s)}</span></li>`).join('')}</ol>
        <div class="row po-acts">${poActs(p, true)}</div>`,
      actions: [{ label: 'Close', cls: 'ghost' }],
    });
    m.el.addEventListener('click', (e) => { const t = e.target.closest('[data-poap],[data-porej],[data-posend],[data-posent],[data-porecv],[data-pocan]'); if (!t) return; setTimeout(() => m.close(), 0); poAct(t); });
  }
  // a delivery against an order: what came and at what price, flagged when the price moved more than 10%
  function poReceive(id) {
    const p = poById(id); if (!p || !['approved', 'sent', 'partial'].includes(p.status)) return;
    const ls = (p.lines || []).map((l) => Object.assign({}, l, { left: leftOf(p, l) })).filter((l) => l.left > 0);
    if (!ls.length) return;
    const val = (sel, el) => parseFloat($(sel, el).value);
    const m = modal({
      title: `Receive ${poName(p)}${p.supplier ? ` from ${p.supplier}` : ''}`, wide: true, cls: 'recv-dialog',
      body: `<p class="muted" style="margin-top:0">Check what arrived against the order. Enter 0 for anything that didn’t come. A price more than 10% away from the order is flagged.</p>
        <div class="s-table dl"><table class="tbl recv"><thead><tr><th>Ingredient</th><th>Received</th><th>Price</th><th class="r">Check</th></tr></thead><tbody>${ls.map((l, k) => `<tr>
          <td><b>${esc(l.name)}</b><br><span class="faint">Ordered ${fmtQty(l.qty, l.unit)}${l.left < l.qty ? `, ${fmtQty(l.left, l.unit)} still to come` : ''}</span></td>
          <td><span class="in-u"><input class="in sm" inputmode="decimal" data-rq="${k}" value="${+(l.left / mulU(l.unit)).toFixed(3)}" aria-label="${esc(l.name)} received in ${esc(bigU(l.unit))}"><small>${esc(bigU(l.unit))}</small></span></td>
          <td><span class="in-u"><small>₹</small><input class="in sm" inputmode="decimal" data-rc="${k}" value="${+((Number(l.cost) || 0) * mulU(l.unit)).toFixed(2)}" aria-label="${esc(l.name)} price per ${esc(bigU(l.unit))}"><small>per ${esc(bigU(l.unit))}</small></span></td>
          <td class="r" data-rv="${k}"></td></tr>`).join('')}</tbody></table></div>
        <div class="grid2"><label class="field"><span>Supplier’s bill number</span><input class="in" data-rref maxlength="40"></label><label class="field"><span>Paid</span><select class="in" data-rpaid><option value="">Not yet, on credit</option>${Object.entries(D.EXP_PAY).map(([x, l]) => `<option value="${x}">${esc(l)}</option>`).join('')}</select></label></div>
        <label class="row-sw"><span>Nothing more is coming on this order</span><span class="switch"><input type="checkbox" data-rshort></span></label>
        <div class="po-tot" data-rtot></div>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Add to stock', cls: '', onClick: async (mm) => {
        const now = Date.now(), got = [];
        ls.forEach((l, k) => { const q = Math.max(0, Math.round((val(`[data-rq="${k}"]`, mm.el) || 0) * mulU(l.unit) * 1000) / 1000), c = val(`[data-rc="${k}"]`, mm.el); if (q > 0) got.push({ ing: l.ing, name: l.name, unit: l.unit, qty: q, cost: c >= 0 ? c / mulU(l.unit) : Number(l.cost) || 0, was: Number(l.cost) || 0 }); });
        if (!got.length) { toast('Enter what arrived', 'warn'); return false; }
        const ref = $('[data-rref]', mm.el).value.trim().slice(0, 40), paidBy = $('[data-rpaid]', mm.el).value, short = $('[data-rshort]', mm.el).checked;
        try {
          for (const x of got) {
            await D.startTracking(curBranch, x.ing, now);
            await mv({ at: now, ing: x.ing, type: 'purchase', qty: x.qty, cost: x.cost, note: [poName(p), p.supplier, ref ? `bill ${ref}` : ''].filter(Boolean).join(', '), po: p.id });
            const cur = X().stockById[x.ing]; if (cur && Math.abs((Number(cur.cost) || 0) - x.cost) > 1e-9) await D.putIngredient(curBranch, x.ing, { cost: x.cost });
          }
          const after = Object.assign({}, p, { recv: (p.recv || []).concat([{ at: now, by: me.name, ref, lines: got.map(({ ing, qty, cost }) => ({ ing, qty, cost })) }]) });
          const done = short || (after.lines || []).every((l) => leftOf(after, l) <= 1e-9), value = D.poTotal(got), off = got.filter((x) => Math.abs(D.priceGap(x.was, x.cost)) > 0.1);
          await D.api.putPurchase(Object.assign(after, { status: done ? 'received' : 'partial' }, done && short && (after.lines || []).some((l) => leftOf(after, l) > 1e-9) ? { closedShort: true } : {}));
          if (paidBy && value > 0) await D.api.putExpenses([D.cleanExpense({ at: now, amount: value, cat: 'ingredients', method: paidBy, note: `${poName(p)}${p.supplier ? ` from ${p.supplier}` : ''}${ref ? `, bill ${ref}` : ''}`, branch: curBranch })]);
          audit('purchase', `Received ${poName(p)}${p.supplier ? ` from ${p.supplier}` : ''}: ${D.money(value, true)}${off.length ? `. Price changed on ${off.map((x) => x.name).join(', ')}` : ''}`);
          toast(`${plural(got.length, 'item')} added to stock${paidBy && value > 0 ? ` and ${D.money(value, true)} to expenses` : ''}`, 'ok', 3600);
        } catch (e) { return false; }
      } }],
    });
    const check = () => {
      let t = 0;
      ls.forEach((l, k) => {
        const q = (val(`[data-rq="${k}"]`, m.el) || 0) * mulU(l.unit), c = (val(`[data-rc="${k}"]`, m.el) || 0) / mulU(l.unit), gap = D.priceGap(l.cost, c);
        t += Math.round(q * c * 100);
        $(`[data-rv="${k}"]`, m.el).innerHTML = q <= 0 ? chip('bad', 'Not delivered') : Math.abs(gap) > 0.1 ? chip('warn', `${gap > 0 ? '+' : ''}${Math.round(gap * 100)}% on price`) : q + 1e-9 < l.left ? chip('warn', 'Short') : q > l.left + 1e-9 ? chip('info', 'More than ordered') : chip('ok', 'As ordered');
      });
      $('[data-rtot]', m.el).innerHTML = `<span class="grow">Value received</span><b class="money">${D.money(t, true)}</b>`;
    };
    m.el.addEventListener('input', check); check();
  }
  function moveTab() {
    const others = D.liveBranches().filter((b) => b.id !== curBranch), list = S().ledger.filter((e) => e.type === 'transfer').slice().sort((a, b) => b.at - a.at).slice(0, 80);
    return `<div class="row wrap mv-top"><span class="muted grow">Send stock to another branch when one runs short. It leaves this branch’s stock and arrives in theirs at once; both see it under Movements.</span>${others.length ? `<button class="btn sm" data-a="xfer">${icon('swap', 'sm')}Send stock to a branch</button>` : ''}</div>
      ${!others.length ? `<div class="s-box">${emptyBox('swap', 'Only one branch', 'Transfers move stock between branches. The owner adds branches on the Branches page.')}</div>`
      : list.length ? `<div class="s-table"><table class="tbl"><thead><tr><th>When</th><th>Ingredient</th><th>Where</th><th class="r">Quantity</th><th>By</th></tr></thead><tbody>${list.map((e) => { const s = X().stockById[e.ing]; return `<tr><td>${esc(D.dateShort(e.at))}, ${esc(D.time12(e.at))}</td><td>${esc(s ? s.name : e.ing)}</td><td>${e.qty < 0 ? chip('warn', esc(e.note || 'Sent')) : chip('ok', esc(e.note || 'Received'))}</td><td class="r num">${e.qty > 0 ? '+' : ''}${s ? fmtQty(e.qty, s.unit) : esc(e.qty)}</td><td class="muted">${esc(e.by || '')}</td></tr>`; }).join('')}</tbody></table></div>`
      : `<div class="s-box">${emptyBox('swap', 'No transfers yet', 'Stock sent to or received from other branches shows here.')}</div>`}`;
  }
  function transferDialog() {
    const others = D.liveBranches().filter((b) => b.id !== curBranch), ings = Object.values(X().stockMap).filter((s) => s.qty > 0 && s.state !== 'new').sort((a, b) => a.name.localeCompare(b.name));
    if (!others.length) return;
    if (!ings.length) { toast('This branch has no counted stock to send', 'warn'); return; }
    const unitOf = (el) => { const s = X().stockMap[$('[data-xi]', el).value]; return s ? bigU(s.unit) : ''; };
    const m = modal({
      title: 'Send stock to a branch',
      body: `<label class="field"><span>Ingredient</span><select class="in" data-xi>${ings.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}, ${esc(fmtQty(s.qty, s.unit))} here</option>`).join('')}</select></label>
        <div class="grid2"><label class="field"><span>Quantity, <span data-xu>${esc(bigU(ings[0].unit))}</span></span><input class="in" inputmode="decimal" data-xq autofocus></label>
        <label class="field"><span>To</span><select class="in" data-xb>${others.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label></div>
        <label class="field"><span>Note <small>optional</small></span><input class="in" data-xn maxlength="80" placeholder="For the weekend rush"></label>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Send', cls: '', onClick: async (mm) => {
        const s = X().stockMap[$('[data-xi]', mm.el).value], to = $('[data-xb]', mm.el).value, tb = D.branchById(to);
        if (!s || !tb) return false;
        const q = Math.round((parseFloat($('[data-xq]', mm.el).value) || 0) * mulU(s.unit) * 1000) / 1000;
        if (!(q > 0)) { toast('Enter a quantity', 'warn'); return false; }
        if (q > s.qty + 1e-9) { toast(`Only ${fmtQty(s.qty, s.unit)} of ${s.name} is here`, 'warn'); return false; }
        const now = Date.now(), note = $('[data-xn]', mm.el).value.trim().slice(0, 80), xid = D.rid('tr_');
        try {
          await mv({ at: now, ing: s.id, type: 'transfer', qty: -q, cost: Number(s.cost) || 0, note: `To ${tb.name}${note ? `: ${note}` : ''}`, xfer: xid });
          await D.startTracking(to, s.id, now);
          await D.api.addLedger({ id: D.rid('mv_'), branch: to, by: me.name, at: now, ing: s.id, type: 'transfer', qty: q, cost: Number(s.cost) || 0, note: `From ${set().branchName || 'Main branch'}${note ? `: ${note}` : ''}`, xfer: xid });
        } catch (e) { return false; }
        audit('transfer', `Sent ${fmtQty(q, s.unit)} of ${s.name} to ${tb.name}`);
        toast(`${fmtQty(q, s.unit)} of ${s.name} sent to ${tb.name}`);
      } }],
    });
    m.el.addEventListener('change', (e) => { if (e.target.matches('[data-xi]')) $('[data-xu]', m.el).textContent = unitOf(m.el); });
  }
  function supTab() {
    const names = new Map(), add = (n) => { const k = supKey(n); if (k && !/^in[\s-]?house$/i.test(k) && !names.has(k)) names.set(k, String(n).trim()); };
    for (const s of G().stock) add(s.supplier);
    for (const x of Array.isArray(set().suppliers) ? set().suppliers : []) add(x.name);
    for (const p of branchPOs()) add(p.supplier);
    const ms = monthStart(), rows = [...names.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([k, n]) => {
      const ings = G().stock.filter((s) => supKey(s.supplier) === k), ps = branchPOs().filter((p) => supKey(p.supplier) === k);
      const last = ps.flatMap((p) => p.recv || []).sort((a, b) => b.at - a.at)[0];
      return { n, phone: D.supplierPhone(set(), n), ings, open: ps.filter(D.poOpen).length, month: sumBy(ps, (p) => recvValue(p, ms)), last };
    });
    if (!rows.length) return `<div class="s-box">${emptyBox('truck', 'No suppliers yet', 'Set a supplier on each ingredient in Stock; they gather here with their WhatsApp numbers.')}</div>`;
    return `<p class="muted buy-note">Suppliers come from the ingredients in Stock. Save a WhatsApp number once and purchase orders open a chat with them.</p>
      <div class="s-table"><table class="tbl"><thead><tr><th>Supplier</th><th>WhatsApp</th><th>Supplies</th><th class="r">Open orders</th><th class="r">Received this month</th><th>Last delivery</th><th></th></tr></thead><tbody>${rows.map((r) => `<tr><td><b>${esc(r.n)}</b></td>
      <td>${r.phone ? esc(D.fmtPhone(r.phone)) : '<span class="faint">Not saved</span>'}</td><td class="used">${esc(r.ings.map((s) => s.name).join(', ') || '–')}</td><td class="r num">${r.open || '–'}</td><td class="r money">${r.month ? D.money(r.month) : '–'}</td><td>${r.last ? esc(D.dateShort(r.last.at)) : '–'}</td>
      <td><div class="row po-acts"><button class="btn xs ghost" data-supnum="${esc(r.n)}">${r.phone ? 'Change number' : 'Add number'}</button><button class="btn xs" data-ponewsup="${esc(r.n)}">${icon('plus', 'sm')}Order</button></div></td></tr>`).join('')}</tbody></table></div>`;
  }

  /* ---------------- team: who signs in, their role and branch, shifts, hours and labour cost ---------------- */
  const tf = { show: 'active' };
  const ROLE_CHIP = { owner: 'gold', region: 'info', manager: 'new', cashier: '', kitchen: 'warn', waiter: 'info', purchase: 'ok' };
  // the roles a person may give: the owner any; a region manager branch managers and staff; a branch manager counter, kitchen, waiters and purchasing staff
  const canGive = () => (isOwner() ? D.ROLES.map((r) => r[0]) : role() === 'region' ? ['manager', 'cashier', 'kitchen', 'waiter', 'purchase'] : role() === 'manager' ? ['cashier', 'kitchen', 'waiter', 'purchase'] : []);
  function canEdit(p) {
    if (!p || !me) return false;
    if (isOwner()) return true;
    if (p.id === me.id || !canGive().includes(p.role)) return false;
    return !!p.branch && scope().includes(p.branch);
  }
  const seesP = (p) => isOwner() || p.id === (me && me.id) || (p.branch ? scope().includes(p.branch) : !!p.region && role() === 'region' && p.region === me.region);
  const whereP = (p) => (p.role === 'owner' ? 'Every branch' : p.branch ? (D.branchById(p.branch) || { name: 'A closed branch' }).name + (p.role === 'waiter' && D.tableList(p.tables).length ? ` · tables ${D.tablesText(D.tableList(p.tables))}` : '') : p.region ? `${D.regionName(p.region) || 'A'} region` : p.role === 'purchase' ? 'Every branch' : 'No branch');
  const hrsFmt = (h) => `${Math.round(h * 10) / 10} h`;
  function team() {
    const now = Date.now(), wk = D.startOfDay(now) - 6 * 864e5, sc = scope(), all = (G().staff || []).filter(seesP);
    const order = (p) => D.ROLES.findIndex((r) => r[0] === p.role);
    const people = all.filter((p) => (tf.show === 'off' ? p.active === false : p.active !== false)).sort((a, b) => order(a) - order(b) || String(a.name).localeCompare(String(b.name)));
    const shifts = (G().shifts || []).filter((x) => sc.includes(D.bOf(x))), open = D.onShift(shifts, now);
    const hrs = {}; for (const x of shifts) if (D.shiftEnd(x, now) > wk) hrs[x.staff] = (hrs[x.staff] || 0) + D.shiftHours([x], wk, now + 1, now);
    const lab = labour(sc, [wk, now + 1]), net = sumBy(sc, (id) => sumBy(D.view(id).orders.filter((o) => o.createdAt >= wk && sales(o)), (o) => o.taxable)), lp = pct(lab.cost, net);
    const offN = all.filter((p) => p.active === false).length, give = canGive();
    const shiftCell = (id) => { const sh = open.find((x) => x.staff === id); return sh ? `<span class="on-dot" aria-hidden="true"></span>Since ${esc(D.time12(sh.in))}` : '<span class="faint">Off</span>'; };
    const who = (name, sub) => `<div class="t-who"><span class="s-av" aria-hidden="true">${esc(initials(name))}</span><span><b>${esc(name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></div>`;
    const row = (p) => { const sh = open.find((x) => x.staff === p.id), ed = canEdit(p); return `<tr class="${p.active === false ? 'dim' : ''}">
        <td>${who(p.name, p.phone ? D.fmtPhone(p.phone) : '')}</td><td>${chip(ROLE_CHIP[p.role] || '', esc(D.roleName(p.role)))}</td><td>${esc(whereP(p))}</td><td>${shiftCell(p.id)}</td>
        <td class="r num">${hrs[p.id] ? hrsFmt(hrs[p.id]) : '–'}</td><td class="r money">${Number(p.wage) > 0 ? `₹${D.NUM.format(p.wage)} an hour` : '–'}</td>
        <td class="r"><div class="row po-acts">${sh && ed ? `<button class="btn xs ghost" data-tout="${esc(sh.id)}">Clock out</button>` : ''}${ed ? `<button class="btn xs ghost" data-tedit="${esc(p.id)}">${icon('edit', 'sm')}Edit</button>` : ''}</div></td></tr>`; };
    const st = G().settings, oname = String(st.ownerName || '').trim() || 'Owner';
    const ownerRow = isOwner() && tf.show !== 'off' ? `<tr><td>${who(oname, 'PIN in Setup')}</td><td>${chip('gold', 'Owner')}</td><td>Every branch</td><td>${shiftCell('owner')}</td><td class="r num">${hrs.owner ? hrsFmt(hrs.owner) : '–'}</td><td class="r">–</td><td class="r"><a class="btn xs ghost" href="#staff-setup">Setup</a></td></tr>` : '';
    const recent = shifts.filter((x) => D.shiftEnd(x, now) > wk).sort((a, b) => b.in - a.in).slice(0, 40), multi = set().multi && sc.length > 1;
    return head('Team', `Everyone signs in with their own 4-digit PIN, so bills, discounts and cancellations show who did them. ${give.length ? `You can add ${give.length === D.ROLES.length ? 'anyone, in any role' : D.ROLES.filter((r) => give.includes(r[0])).map((r) => lcFirst(r[1])).join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : ''}`, give.length ? `<button class="btn" data-a="tnew">${icon('plus')}Add person</button>` : '') +
      `<div class="kpis"><div class="kpi"><small>People</small><b>${all.filter((p) => p.active !== false).length + (isOwner() ? 1 : 0)}</b><span>${offN ? `${offN} switched off` : 'All active'}</span></div>
        <div class="kpi"><small>On shift now</small><b>${open.length}</b><span>${open.length ? esc(open.slice(0, 3).map((x) => firstName(x.name)).join(', ')) + (open.length > 3 ? ` and ${open.length - 3} more` : '') : 'Nobody clocked in'}</span></div>
        <div class="kpi"><small>Hours, last 7 days</small><b>${lab.hrs}</b><span>From clocking in and out</span></div>
        <div class="kpi"><small>Labour cost, last 7 days</small><b class="money">${lab.cost ? D.money(lab.cost, false) : '–'}</b><span>${lab.cost && lp != null ? `${lp}% of net sales` : 'Add pay per hour to see it'}</span></div></div>
      <div class="s-filters"><div class="pills"><button class="pill" data-tshow="active" aria-pressed="${tf.show !== 'off'}">Active</button><button class="pill" data-tshow="off" aria-pressed="${tf.show === 'off'}">Switched off <small>${offN}</small></button></div></div>
      <div class="s-table"><table class="tbl team"><thead><tr><th>Person</th><th>Role</th><th>Works at</th><th>On shift</th><th class="r">Hours, 7 days</th><th class="r">Pay</th><th></th></tr></thead><tbody>
        ${ownerRow}${people.map(row).join('') || (tf.show === 'off' ? '<tr><td colspan="7"><p class="muted">Nobody is switched off.</p></td></tr>' : `<tr><td colspan="7">${emptyBox('badge', 'Nobody added yet', 'Add the people who work here, each with their own role and PIN.')}</td></tr>`)}</tbody></table></div>
      <div class="dash" style="margin-top:16px"><div class="col"><div class="s-box"><h2>Shifts <small>Last 7 days</small></h2>${recent.length ? `<div class="s-table flat scroll"><table class="tbl"><thead><tr><th>Person</th>${multi ? '<th>Branch</th>' : ''}<th>In</th><th>Out</th><th class="r">Hours</th></tr></thead><tbody>${recent.map((x) => `<tr><td>${esc(x.name || '')}</td>${multi ? `<td>${esc((D.branchById(D.bOf(x)) || {}).name || '')}</td>` : ''}<td>${esc(D.dateShort(x.in))}, ${esc(D.time12(x.in))}</td><td>${x.out ? esc(D.time12(x.out)) + (x.outBy ? ` <span class="faint">by ${esc(x.outBy)}</span>` : '') : chip('ok', 'On shift')}</td><td class="r num">${hrsFmt(D.shiftHours([x], 0, now + 1, now))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No shifts yet. People clock in and out with their PIN, from the lock screen or the menu.</p>'}</div></div>
      <div class="col"><div class="s-box"><h2>Roles <small>What each one opens</small></h2><div class="roles">${D.ROLES.map(([k, n, d]) => `<div class="role-r">${chip(ROLE_CHIP[k] || '', esc(n))}<span>${esc(d)}</span></div>`).join('')}</div></div></div></div>`;
  }
  const WEAK = ['0123', '1234', '2345', '3456', '4567', '5678', '6789', '9876', '8765', '7654', '6543', '5432', '4321', '3210'];
  function personEditor(id) {
    const p = id ? (G().staff || []).find((x) => x.id === id) : null, give = canGive();
    if (p ? !canEdit(p) : !give.length) return;
    const brs = D.branches().filter((b) => (isOwner() || scope().includes(b.id)) && (b.active !== false || (p && p.branch === b.id)));
    const regs = isOwner() ? D.regions() : [], cur = p ? p.role : give.includes('cashier') ? 'cashier' : give[0];
    const pick = p ? p.branch || '' : curBranch;
    const m = modal({
      title: p ? `Edit ${p.name}` : 'Add a person', cls: 'person-dialog',
      body: `<div class="grid2"><label class="field"><span>Name</span><input class="in" data-tn value="${esc(p ? p.name : '')}" maxlength="40" autofocus></label>
        <label class="field"><span>Role</span><select class="in" data-trole>${give.map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(D.roleName(k))}</option>`).join('')}</select></label></div>
        <p class="muted t-rnote" data-trnote></p>
        <div class="grid2"><label class="field" data-tbw><span>Branch</span><select class="in" data-tbr>${isOwner() ? `<option value="" data-any ${pick === '' ? 'selected' : ''}>Every branch</option>` : ''}${brs.map((b) => `<option value="${esc(b.id)}" ${pick === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
        <label class="field" data-trw><span>Region</span><select class="in" data-treg>${regs.length ? regs.map((r) => `<option value="${esc(r.id)}" ${p && p.region === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('') : '<option value="">Add a region on the Branches page first</option>'}</select></label>
        <label class="field"><span>Mobile number <small>optional</small></span><input class="in" type="tel" inputmode="tel" data-tph value="${esc(p && p.phone ? D.fmtPhone(p.phone) : '')}" placeholder="98765 43210"></label></div>
        <label class="field" data-ttw><span>Their tables <small>optional, like 1-6, 9. Every waiter still hears every ready order; theirs show first.</small></span><input class="in" data-ttab value="${esc(p && p.tables ? D.tablesText(D.tableList(p.tables)) : '')}" placeholder="1-6, 9" maxlength="60"></label>
        <div class="grid2"><label class="field"><span>${p ? 'New PIN <small>leave empty to keep it</small>' : 'PIN <small>4 digits, their own</small>'}</span><input class="in" inputmode="numeric" maxlength="4" autocomplete="off" data-tpin></label>
        <label class="field"><span>Pay per hour (₹) <small>optional, for labour cost</small></span><input class="in" inputmode="decimal" data-twage value="${p && Number(p.wage) > 0 ? esc(p.wage) : ''}"></label></div>
        <small class="faint">PINs are kept only as a fingerprint, never as digits, and no two people share one, so the activity log always shows who did what.</small>`,
      actions: [...(p ? [{ label: p.active === false ? 'Switch on' : 'Switch off', cls: p.active === false ? 'ghost' : 'ghost danger', onClick: async () => {
        const on = p.active === false;
        if (on && p.pin && (p.pin === D.staffHash(String(G().settings.pin || '1234')) || (G().staff || []).some((x) => x.id !== p.id && x.active !== false && x.pin === p.pin))) { toast('Someone else uses this PIN now. Give them a new PIN first.', 'warn', 3600); return false; }
        if (!on && !(await confirmBox(`Switch off ${p.name}’s account? They can’t sign in until it is switched on again. Their bills and history stay.`, { title: 'Switch off this account?', ok: 'Switch off', danger: true }))) return false;
        try { await D.api.putStaff(Object.assign({}, p, { active: on })); } catch (e) { return false; }
        audit('team', `${on ? 'Switched on' : 'Switched off'} ${p.name}’s account`);
        toast(on ? `${p.name} can sign in again` : `${p.name} is switched off`);
      } }] : []), { label: 'Cancel', cls: 'ghost' }, { label: p ? 'Save' : 'Add person', cls: '', onClick: async (mm) => {
        const name = $('[data-tn]', mm.el).value.trim().replace(/\s+/g, ' ').slice(0, 40), r = $('[data-trole]', mm.el).value, pin = $('[data-tpin]', mm.el).value.trim(), raw = $('[data-tph]', mm.el).value.trim(), ph = raw ? D.cleanPhone(raw) : '';
        const wage = Math.max(0, Math.round((parseFloat($('[data-twage]', mm.el).value) || 0) * 100) / 100), reg = r === 'region' ? $('[data-treg]', mm.el).value : '';
        let br = r === 'owner' || r === 'region' ? '' : $('[data-tbr]', mm.el).value;
        if (!name) { toast('Enter their name', 'warn'); return false; }
        if (!give.includes(r)) return false;
        if (r === 'region' && !reg) { toast('Add a region on the Branches page first', 'warn'); return false; }
        if (r !== 'purchase' && r !== 'owner' && r !== 'region' && !br) { toast('Pick their branch', 'warn'); return false; }
        if (!br && r === 'purchase' && !isOwner()) br = curBranch;
        if (raw && !ph) { toast('Enter a 10-digit mobile number, or leave it empty', 'warn'); return false; }
        if (!p && !pin) { toast('Give them a 4-digit PIN', 'warn'); return false; }
        if (pin && !/^\d{4}$/.test(pin)) { toast('The PIN needs 4 digits', 'warn'); return false; }
        if (pin && (/^(\d)\1{3}$/.test(pin) || WEAK.includes(pin))) { toast('Pick a PIN that is harder to guess', 'warn'); return false; }
        if (pin && D.pinTaken(pin, p ? p.id : '')) { toast('Someone already uses that PIN. Pick another.', 'warn'); return false; }
        const tabs = r === 'waiter' ? D.tablesText(D.tableList($('[data-ttab]', mm.el).value)) : '';
        if (r === 'waiter' && $('[data-ttab]', mm.el).value.trim() && !tabs) { toast('Write their tables as numbers, like 1-6, 9', 'warn'); return false; }
        const rec = Object.assign({}, p || { id: D.rid('st_'), createdAt: Date.now(), addedBy: me.name, active: true }, { name, role: r, branch: br, region: reg, phone: ph, wage, tables: tabs });
        if (pin) rec.pin = D.staffHash(pin);
        try { await D.api.putStaff(rec); } catch (e) { return false; }
        audit('team', p ? `Changed ${name}’s account${p.role !== r ? `: ${D.roleName(p.role)} to ${D.roleName(r)}` : ''}${(p.branch || '') !== br || (p.region || '') !== reg ? `, now ${whereP(rec)}` : ''}${pin ? ', new PIN' : ''}` : `Added ${name} as ${D.roleName(r)}, ${whereP(rec)}`);
        toast(p ? `${name} saved` : `${name} can sign in with their PIN now`, 'ok', 3200);
      } }],
    });
    const sync = () => {
      const r = $('[data-trole]', m.el).value, sel = $('[data-tbr]', m.el), any = $('[data-any]', m.el);
      $('[data-tbw]', m.el).hidden = r === 'owner' || r === 'region';
      $('[data-trw]', m.el).hidden = r !== 'region';
      $('[data-ttw]', m.el).hidden = r !== 'waiter';
      if (any) { any.hidden = r !== 'purchase'; any.disabled = r !== 'purchase'; if (r !== 'purchase' && sel.value === '') sel.value = brs.some((b) => b.id === curBranch) ? curBranch : (brs[0] || {}).id || ''; }
      $('[data-trnote]', m.el).textContent = (D.ROLES.find((x) => x[0] === r) || [])[2] || '';
    };
    m.el.addEventListener('change', (e) => { if (e.target.matches('[data-trole]')) sync(); });
    sync();
  }
  // a manager ends a shift someone forgot to clock out of
  async function endShift(id) {
    const x = (G().shifts || []).find((s) => s.id === id); if (!x || x.out) return;
    const p = (G().staff || []).find((s) => s.id === x.staff);
    if (p && !canEdit(p)) return;
    if (!(await confirmBox(`Clock ${x.name || 'this person'} out now? They clocked in at ${D.time12(x.in)}${D.startOfDay(x.in) < D.startOfDay() ? ` on ${D.dateShort(x.in)}` : ''}.`, { title: 'Clock out?', ok: 'Clock out' }))) return;
    const now = Date.now();
    try { await D.api.putShift(Object.assign({}, x, { out: now, outBy: me.name })); } catch (e) { return; }
    audit('clock', `Clocked ${x.name || 'someone'} out after ${hrsText(now - x.in)}`);
    toast(`${x.name || 'They'} clocked out`);
  }

  /* ---------------- branches and regions (the owner) ---------------- */
  function branchesPage() {
    const sod = D.startOfDay(), list = D.branches(), regs = D.regions();
    const card = (b) => {
      const e = D.eff(b.id), td = D.view(b.id).orders.filter((o) => o.createdAt >= sod && sales(o)), people = (G().staff || []).filter((p) => p.active !== false && p.branch === b.id).length;
      const badF = !/^\d{14}$/.test(e.fssai || '') || /^0+$/.test(e.fssai || ''), dupF = !badF && list.some((x) => x.id !== b.id && D.eff(x.id).fssai === e.fssai);
      return `<article class="br-card${b.active === false ? ' off' : ''}${b.id === curBranch ? ' here' : ''}">
        <header><span class="br-code">${esc(e.prefix || '–')}</span><span class="grow"><b>${esc(b.name)}</b><small>${b.region ? esc(D.regionName(b.region) || 'Region') : 'No region'}${b.id === D.MAIN ? ' · main branch' : ''}${b.active === false ? ' · switched off' : ''}</small></span></header>
        <div class="kv"><div><span>Sales today</span><b class="money">${D.money(sumBy(td, (o) => o.total))}</b></div><div><span>Bills today</span><b class="num">${td.length}</b></div><div><span>Team</span><b class="num">${people}</b></div><div><span>Tables</span><b class="num">${esc(e.tables || 12)}</b></div></div>
        <p class="br-addr">${icon('pin', 'sm')}<span>${esc(e.address || 'No address yet')}${e.phone ? ` · ${esc(e.phone)}` : ''}</span></p>
        ${badF || dupF ? `<p class="br-warn">${icon('alert', 'sm')}<span>${badF ? 'Add this branch’s 14-digit FSSAI licence number.' : 'Another branch has the same FSSAI number. Each premises needs its own licence.'}</span></p>` : ''}
        <footer><button class="btn xs ghost" data-bedit="${esc(b.id)}">${icon('edit', 'sm')}Edit</button>${b.active !== false ? `<button class="btn xs ghost" data-obr="${esc(b.id)}" data-op="tables">${icon('qr', 'sm')}QR codes</button><button class="btn xs" data-obr="${esc(b.id)}">Open</button>` : ''}</footer></article>`;
    };
    const groups = regs.length ? [...regs.map((r) => ({ name: r.name, list: list.filter((b) => b.region === r.id) })), { name: 'No region', list: list.filter((b) => !regs.some((r) => r.id === b.region)) }].filter((g) => g.list.length) : [{ name: '', list }];
    return head('Branches', 'Each branch has its own orders and tokens, invoice series, FSSAI licence, stock counts, cash drawer, team and table QR codes. The menu, prices, GST rate and stamp card are shared.', `<button class="btn ghost" data-a="regions">${icon('grid', 'sm')}Regions</button><button class="btn" data-a="bnew">${icon('plus')}Add branch</button>`) +
      groups.map((g) => `${g.name ? `<h2 class="br-g">${esc(g.name)} <small>${plural(g.list.length, 'branch', 'branches')}</small></h2>` : ''}<div class="br-grid">${g.list.map(card).join('')}</div>`).join('') +
      `<p class="muted br-foot">${icon('info', 'sm')}<span>Invoice numbers run per branch and financial year, like ${esc(D.eff(curBranch).prefix || 'VC')}/${esc(D.fy())}/1001, which keeps them within GST’s 16 characters. A switched-off branch keeps its bills and reports, but takes no orders and nobody signs in there.</span></p>`;
  }
  function branchEditor(id) {
    const b = id ? D.branchById(id) : null, e = id ? D.eff(id) : null, main = id === D.MAIN, regs = D.regions();
    if (id && !b) return;
    const f = (k, l, val, extra = '') => `<label class="field"><span>${l}</span><input class="in" data-bf="${k}" value="${esc(val == null ? '' : val)}" ${extra}></label>`;
    const ownG = !!b && (main ? true : Object.prototype.hasOwnProperty.call(D.rawBranch(id), 'gstin'));
    const m = modal({
      title: b ? `Edit ${b.name}` : 'Add a branch', wide: true, cls: 'branch-dialog',
      body: `<div class="grid2">${f('name', 'Branch name', b ? b.name : '', 'maxlength="40" placeholder="Indiranagar" autofocus')}${f('prefix', 'Branch code <small>starts its invoice numbers</small>', e ? e.prefix : '', 'maxlength="4" style="text-transform:uppercase" placeholder="IN"')}</div>
        <div class="grid2"><label class="field"><span>Region</span><select class="in" data-bf="region"><option value="">No region</option>${regs.map((r) => `<option value="${esc(r.id)}" ${b && b.region === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>${f('tables', 'Tables', e ? e.tables || 12 : 12, 'inputmode="numeric" maxlength="2"')}</div>
        ${f('address', 'Address on bills', e ? e.address : '', 'maxlength="160"')}
        <div class="grid2">${f('phone', 'Phone', e ? e.phone : '', 'maxlength="24"')}${f('fssai', 'FSSAI licence number <small>this premises</small>', e ? e.fssai : '', 'inputmode="numeric" maxlength="14"')}</div>
        <div class="grid2">${f('gstin', main ? 'GSTIN' : 'GSTIN <small>empty uses the café’s</small>', ownG ? e.gstin : '', 'maxlength="15" style="text-transform:uppercase"')}<span></span></div>
        <div class="grid2">${f('lat', 'Latitude', e && e.lat != null ? e.lat : '', 'inputmode="decimal" placeholder="12.971600"')}${f('lng', 'Longitude', e && e.lng != null ? e.lng : '', 'inputmode="decimal" placeholder="77.594600"')}</div>
        <div class="row wrap"><button type="button" class="btn ghost sm" data-bhere>${icon('locate', 'sm')}Use this device’s location</button></div>
        ${b && !main ? `<label class="row-sw"><span>Branch is open<small>Switched off, it keeps its bills and reports but takes no orders and nobody signs in there</small></span><span class="switch"><input type="checkbox" data-bf="active" ${b.active !== false ? 'checked' : ''}></span></label>` : ''}
        <small class="faint">${b ? 'Opening hours, delivery, UPI and the Zomato and Swiggy links are in Setup while this branch is picked.' : 'A new branch starts with the main branch’s hours, delivery charges and UPI ID; change them in Setup once it is picked. Its stock starts uncounted: count it or record the first delivery.'} The location sends online guests to their nearest branch.</small>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: b ? 'Save' : 'Add branch', cls: '', onClick: async (mm) => {
        const v = (k) => { const el = $(`[data-bf="${k}"]`, mm.el); return !el ? undefined : el.type === 'checkbox' ? el.checked : el.value.trim(); };
        const name = String(v('name')).replace(/\s+/g, ' ').slice(0, 40), code = String(v('prefix')).toUpperCase().replace(/[^A-Z]/g, ''), fssai = v('fssai'), gstin = String(v('gstin')).toUpperCase(), tables = Math.max(1, Math.min(99, parseInt(v('tables'), 10) || 12));
        const la = v('lat') === '' ? null : parseFloat(v('lat')), ln = v('lng') === '' ? null : parseFloat(v('lng')), region = v('region') || '';
        if (!name) { toast('Enter the branch name', 'warn'); return false; }
        if (D.branches().some((x) => x.id !== id && String(x.name).trim().toLowerCase() === name.toLowerCase())) { toast('Another branch has that name', 'warn'); return false; }
        if (!D.codeOk(code)) { toast('The branch code needs 2 to 4 letters, for example IN', 'warn'); return false; }
        const clash = D.branches().find((x) => x.id !== id && D.eff(x.id).prefix === code);
        if (clash) { toast(`${clash.name} already uses ${code}. Each branch needs its own code, so invoice numbers never repeat.`, 'warn'); return false; }
        if (fssai && !/^\d{14}$/.test(fssai)) { toast('The FSSAI number has 14 digits', 'warn'); return false; }
        if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) { toast('A GSTIN has 15 characters, for example 29ABCDE1234F1Z5', 'warn'); return false; }
        if ((la == null) !== (ln == null) || (la != null && !(Math.abs(la) <= 90 && Math.abs(ln) <= 180))) { toast('Enter both the latitude and the longitude, or leave both empty', 'warn'); return false; }
        const place = { prefix: code, address: v('address'), phone: v('phone'), fssai, tables, lat: la == null ? null : Math.round(la * 1e6) / 1e6, lng: ln == null ? null : Math.round(ln * 1e6) / 1e6 };
        try {
          if (!b) {
            const base = slug(name).slice(0, 24) || 'branch'; let bid = base, k = 2;
            while (bid === D.MAIN || D.branchById(bid) || (G().branches || []).some((x) => x.id === bid)) bid = `${base.slice(0, 21)}-${k++}`;
            const rec = Object.assign({ id: bid, name, region, active: true, createdAt: Date.now() }, place, gstin ? { gstin } : {});
            await D.api.putBranch(rec);
            audit('branch', `Added the branch ${name} (${code})`);
            toast(`${name} added. Pick it at the top to set its hours, delivery and team.`, 'ok', 4200);
            return;
          }
          if (main) {
            await D.api.putBranch(Object.assign(D.rawBranch(D.MAIN), { name, region }));
            await D.setBranchSettings(D.MAIN, Object.assign(place, gstin ? { gstin } : {}));
          } else {
            const rec = Object.assign(D.rawBranch(id), { name, region, active: v('active') !== false }, place);
            if (gstin) rec.gstin = gstin; else delete rec.gstin;
            await D.api.putBranch(rec);
          }
        } catch (err) { return false; }
        audit('branch', `Changed the branch ${name}${b.active !== false && v('active') === false ? ' and switched it off' : ''}`);
        toast(`${name} saved`);
      } }],
    });
    m.el.addEventListener('click', (ev) => {
      if (!ev.target.closest('[data-bhere]')) return;
      if (!navigator.geolocation || window.isSecureContext === false) { toast('This browser can’t share its location here. Type the latitude and longitude.', 'warn', 4000); return; }
      toast('Finding this device’s location…', 'info', 2500);
      navigator.geolocation.getCurrentPosition((pos2) => { $('[data-bf="lat"]', m.el).value = pos2.coords.latitude.toFixed(6); $('[data-bf="lng"]', m.el).value = pos2.coords.longitude.toFixed(6); toast('Location filled in. Save to keep it.', 'ok', 3000); },
        (err) => toast(err && err.code === 1 ? 'Location is blocked for this site. Type the numbers instead.' : 'Couldn’t get the location. Type the numbers instead.', 'warn', 4000), { enableHighAccuracy: true, timeout: 15000 });
    });
  }
  function regionsDialog() {
    const list = D.regions().map((r) => Object.assign({}, r));
    const used = (rid) => D.branches().some((b) => b.region === rid) || (G().staff || []).some((p) => p.active !== false && p.region === rid);
    const draw = () => (list.length ? list.map((r, k) => `<div class="rg-r"><input class="in" data-rgi="${k}" value="${esc(r.name)}" maxlength="40" aria-label="Region name"><span class="faint">${plural(D.branches().filter((b) => b.region === r.id).length, 'branch', 'branches')}</span><button type="button" class="icon-b" data-rgdel="${k}" aria-label="Remove ${esc(r.name)}">${icon('trash', 'sm')}</button></div>`).join('') : '<p class="muted">No regions yet.</p>');
    const m = modal({
      title: 'Regions', cls: 'regions-dialog',
      body: `<p class="muted" style="margin-top:0">Group branches into regions, such as a city. A region manager sees every branch in their region.</p><div class="rg-list" data-rgl>${draw()}</div>
        <div class="row rg-add"><input class="in grow" data-rgn maxlength="40" placeholder="New region, for example Bengaluru" aria-label="New region"><button type="button" class="btn sm" data-rgadd>${icon('plus', 'sm')}Add</button></div>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: 'Save', cls: '', onClick: async () => {
        const pend = $('[data-rgn]', m.el).value.trim(); if (pend) list.push({ id: D.rid('rg_'), name: pend });
        const clean = list.map((r) => ({ id: r.id, name: String(r.name || '').trim().replace(/\s+/g, ' ').slice(0, 40) }));
        if (clean.some((r) => !r.name)) { toast('Give every region a name', 'warn'); return false; }
        if (new Set(clean.map((r) => r.name.toLowerCase())).size !== clean.length) { toast('Two regions have the same name', 'warn'); return false; }
        try { await D.api.setSettings({ regions: clean }); } catch (e) { return false; }
        audit('branch', `Saved the regions: ${clean.map((r) => r.name).join(', ') || 'none'}`);
        toast('Regions saved');
      } }],
    });
    const box = $('[data-rgl]', m.el);
    const add = () => { const i = $('[data-rgn]', m.el), n = i.value.trim(); if (!n) return; list.push({ id: D.rid('rg_'), name: n }); i.value = ''; box.innerHTML = draw(); i.focus(); };
    m.el.addEventListener('input', (e) => { const t = e.target; if (t.matches('[data-rgi]')) list[+t.dataset.rgi].name = t.value; });
    m.el.addEventListener('click', (e) => {
      if (e.target.closest('[data-rgadd]')) { add(); return; }
      const d = e.target.closest('[data-rgdel]'); if (!d) return;
      const r = list[+d.dataset.rgdel];
      if (used(r.id)) { toast(`${r.name} still has branches or a region manager. Move them first.`, 'warn', 3600); return; }
      list.splice(+d.dataset.rgdel, 1); box.innerHTML = draw();
    });
    m.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-rgn]')) { e.preventDefault(); add(); } });
  }

  /* ---------------- activity: who did what, where and when ---------------- */
  const af = { kind: 'all', range: '7d', who: '', q: '' };
  const AKINDS = [['all', 'Everything'], ['money', 'Money'], ['login', 'Sign-ins and shifts'], ['menu', 'Menu and kitchen'], ['stock', 'Stock and purchasing'], ['team', 'Team and branches'], ['setup', 'Setup and day close']];
  const AGROUP = { cancel: 'money', refund: 'money', discount: 'money', login: 'login', clock: 'login', menu: 'menu', out: 'menu', kitchen: 'menu', stock: 'stock', purchase: 'stock', transfer: 'stock', team: 'team', branch: 'team', setup: 'setup', close: 'setup', expense: 'setup' };
  const ACHIP = { money: 'bad', login: 'info', menu: 'new', stock: 'warn', team: 'gold', setup: '' };
  const ANAME = { cancel: 'Cancelled', refund: 'Refund', discount: 'Discount', login: 'Sign-in', clock: 'Shift', menu: 'Menu', out: 'In or out of stock', kitchen: 'Kitchen', stock: 'Stock', purchase: 'Purchasing', transfer: 'Transfer', team: 'Team', branch: 'Branches', setup: 'Setup', close: 'Day close', expense: 'Expense' };
  function auditList() {
    const r = rangeOf(af.range), sc = new Set(scope()), ql = af.q.trim().toLowerCase();
    const base = (G().audit || []).filter((x) => x.at >= r[0] && x.at < r[1] && sc.has(D.bOf(x))).sort((a, b) => b.at - a.at);
    return { base, list: base.filter((x) => (af.kind === 'all' || AGROUP[x.kind] === af.kind) && (!af.who || x.by === af.who) && (!ql || `${x.name} ${x.text}`.toLowerCase().includes(ql))) };
  }
  function activity() {
    const { base, list } = auditList(), multi = set().multi && scope().length > 1;
    const people = [...new Map(base.map((x) => [x.by, x.name])).entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
    const cnt = (k) => base.filter((x) => k === 'all' || AGROUP[x.kind] === k).length;
    return head('Activity', 'Who did what and when: sign-ins and shifts, cancellations, refunds and discounts, menu and price changes, stock, purchasing, the team and setup.', `<button class="btn ghost sm" data-a="aucsv">${icon('download', 'sm')}Download CSV</button>`) +
      `<div class="s-filters"><label class="s-search">${icon('search')}<input type="search" placeholder="Search the activity" value="${esc(af.q)}" data-aq aria-label="Search the activity"></label>
        <label class="s-sort"><span>Person</span><select class="in sm" data-awho aria-label="Person"><option value="">Everyone</option>${people.map(([pid, n]) => `<option value="${esc(pid)}" ${af.who === pid ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <div class="pills">${[['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days']].map(([k, l]) => `<button class="pill" data-arange="${k}" aria-pressed="${af.range === k}">${l}</button>`).join('')}</div></div>
      <div class="s-filters"><div class="pills">${AKINDS.map(([k, l]) => `<button class="pill" data-akind="${k}" aria-pressed="${af.kind === k}">${esc(l)} <small>${cnt(k)}</small></button>`).join('')}</div></div>
      ${list.length ? `<div class="s-table"><table class="tbl act"><thead><tr><th>When</th><th>Who</th>${multi ? '<th>Branch</th>' : ''}<th>What</th><th>Details</th></tr></thead><tbody>${list.slice(0, 300).map((x) => `<tr><td class="nowrap">${esc(D.dateShort(x.at))}, ${esc(D.time12(x.at))}</td><td><b>${esc(x.name || '')}</b><br><span class="faint">${esc(D.roleName(x.role))}</span></td>${multi ? `<td>${esc((D.branchById(D.bOf(x)) || {}).name || '')}</td>` : ''}<td>${chip(ACHIP[AGROUP[x.kind]] || '', esc(ANAME[x.kind] || x.kind))}</td><td>${esc(x.text || '')}</td></tr>`).join('')}</tbody></table></div>${list.length > 300 ? `<p class="muted">Showing the newest 300 of ${list.length}. The CSV has all of them.</p>` : ''}`
      : `<div class="s-box">${emptyBox('list', 'Nothing here', base.length ? 'Nothing matches these filters.' : 'Sign-ins, cancellations, refunds, discounts and changes appear here as people work.')}</div>`}`;
  }
  function exportAudit() {
    const rows = [['Date', 'Time', 'Person', 'Role', 'Branch', 'Type', 'Details']].concat(auditList().list.map((x) => [D.dayKey(x.at), D.time12(x.at), x.name || '', D.roleName(x.role), (D.branchById(D.bOf(x)) || {}).name || '', ANAME[x.kind] || x.kind, x.text || '']));
    UI.download(`activity-${af.range}-${D.dayKey(Date.now())}.csv`, csv(rows), 'text/csv');
  }

  /* ---------------- menu engineering (in Reports) ---------------- */
  const MMCHIP = { star: 'ok', plowhorse: 'info', puzzle: 'warn', dog: 'bad' };
  function menuEngBox(mm) {
    const quad = (k) => { const l = mm.rows.filter((r) => r.cls === k); return `<div class="mm-q mm-${k}"><b>${esc(D.MM[k][0])}s <span>${l.length}</span></b><small>${esc(D.MM[k][1])}</small><p>${l.length ? esc(l.slice(0, 5).map((r) => r.name).join(', ')) + (l.length > 5 ? ` and ${l.length - 5} more` : '') : '<span class="faint">None</span>'}</p></div>`; };
    return `<div class="s-box"><h2>Menu engineering <small>Popularity and margin of ${plural(mm.n, 'dish', 'dishes')} sold</small></h2>
      <div class="mm-grid">${['star', 'plowhorse', 'puzzle', 'dog'].map(quad).join('')}</div>
      <p class="muted mm-how">Popular means at least ${(mm.popBar * 100).toFixed(1)}% of dishes sold, 70% of an equal share. Profitable means it earns at least ${D.money(Math.round(mm.cmBar), true)} over its food cost, the average across dishes sold.</p>
      <div class="s-table flat scroll"><table class="tbl"><thead><tr><th>Dish</th><th class="r">Sold</th><th class="r">Share</th><th class="r">Margin each</th><th class="r">Margin in total</th><th>Class</th></tr></thead><tbody>
      ${mm.rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="r num">${r.qty}</td><td class="r num">${(r.mix * 100).toFixed(1)}%</td><td class="r money">${D.money(Math.round(r.cm), true)}</td><td class="r money">${D.money(Math.round(r.cmTot))}</td><td>${chip(MMCHIP[r.cls], esc(D.MM[r.cls][0]))}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  /* ---------------- actions ---------------- */
  async function act(a) {
    if (a === 'lock') { unlocked = false; me = null; navOpen = false; posDiscBy = null; kReset(); try { sessionStorage.removeItem('km.staff'); } catch (e) { /* ignore */ } if (custUnwatch) { custUnwatch(); custUnwatch = null; custAdapter = null; } UI.closeAll(); render(); }
    if (a === 'clock' && me) clockToggle(me);
    if (a === 'nav') { navOpen = !navOpen; const el = $('.sapp', root); if (el) el.classList.toggle('nav-open', navOpen); }
    if (a === 'sound') { soundOn = !soundOn; try { localStorage.setItem('km.staff.sound', soundOn ? '1' : '0'); } catch (e) { /* ignore */ } if (soundOn) { UI.unlockAudio(); UI.chime('new'); } const b = $('[data-a=sound]', root); if (b) { b.setAttribute('aria-pressed', soundOn); b.innerHTML = icon(soundOn ? 'sound' : 'mute', 'sm'); b.title = soundOn ? 'Order sounds on' : 'Order sounds off'; } toast(soundOn ? 'Order sounds on' : 'Order sounds off', 'info', 1600); }
    if (a === 'takeaway') { const on = set().takeaway === false; try { await D.setBranchSettings(curBranch, { takeaway: on }); audit('setup', on ? 'Turned online orders back on' : 'Paused online orders'); toast(on ? 'Online takeaway and delivery orders are on' : 'Online takeaway and delivery orders are paused. Table orders still come in.', on ? 'ok' : 'warn'); } catch (e) { /* handled globally */ } }
    if (a === 'here') {
      const fm = $('[data-sform]', root); if (!fm) return;
      if (!navigator.geolocation || window.isSecureContext === false) return toast('This browser can’t share its location here. Type the café’s latitude and longitude.', 'warn', 4000);
      toast('Finding this device’s location…', 'info', 2500);
      navigator.geolocation.getCurrentPosition((p) => { fm.elements.lat.value = p.coords.latitude.toFixed(6); fm.elements.lng.value = p.coords.longitude.toFixed(6); toast(`Location filled in${p.coords.accuracy ? `, within about ${Math.round(p.coords.accuracy)} m` : ''}. Save to keep it.`, 'ok', 4000); },
        (e) => toast(e && e.code === 1 ? 'Location is blocked for this site. Allow it in the browser, or type the numbers.' : 'Couldn’t get the location. Type the numbers instead.', 'warn', 4000), { enableHighAccuracy: true, timeout: 15000 });
    }
    if (a === 'alerts') { const r = await UI.askNotify(); toast(r === 'granted' ? 'Desktop alerts are on for new orders' : 'Alerts are blocked. Allow notifications for this site in the browser settings.', r === 'granted' ? 'ok' : 'warn', 3600); render(); }
    if (a === 'stock') stockDrawer();
    if (a === 'wake') { wantAwake = !wakeLock; keepAwake(wantAwake); }
    if (a === 'jump') { const t = $('[data-ticket]', root); if (t) t.scrollIntoView({ behavior: UI.reduceMotion() ? 'auto' : 'smooth', block: 'start' }); }
    if (a === 'pclear') {
      const was = snapBill();
      Object.assign(pos, BLANK(), { table: pos.table }); posPay = null; savePos(); refreshPos();
      toast('Bill cleared', 'info', 5000, { label: 'Undo', onClick: () => {
        if (pos.lines.length) { saveHeld([was, ...heldBills()]); refreshPos(); toast('The cleared bill is on hold above the new one', 'info', 3000); return; }
        loadBill(was); savePos(); refreshPos();
      } });
    }
    if (a === 'phold') posHold();
    if (a === 'pback') { posPay = null; refreshPos(); }
    if (a === 'pconfirm') posConfirm();
    if (a === 'pnext') { posDone = null; refreshPos(); }
    if (a === 'plast') { const cu = posCustomer(); if (cu) { pos.addr = lastAddr(cu.phone); savePos(); refreshPos(); } }
    if (a === 'ccsv') exportGuests();
    if (a === 'cnew') addGuest();
    if (a === 'bcsv') exportBills();
    if (a === 'gstcsv') exportGST();
    if (a === 'itemcsv') exportItems();
    if (a === 'excsv') exportExpenses();
    if (a === 'exnew') expenseDialog(page === 'close' ? kDay() : todayKey());
    if (a === 'zprint') zPrint(kDay());
    if (a === 'kclose') closeDay();
    if (a === 'kedit') { const c = closeOf(kDay()); if (c) Object.assign(kf, { edit: true, notes: Object.assign({}, c.notes || {}), coins: c.coins ? rs(c.coins) : '', keep: rs(c.keep), float: rs(c.float), note: c.note || '' }); render(); }
    if (a === 'kcancel') { kReset(); render(); }
    if (a === 'dnew') dishEditor(null);
    if (a === 'snew') ingredientEditor(null);
    if (a === 'qrsheet') qrSheet();
    if (a === 'tsave') { const n = parseInt($('[data-tn]', root).value, 10), ui = $('[data-tu]', root); await D.setBranchSettings(curBranch, Object.assign({ tables: Math.max(1, Math.min(99, n || 12)) }, ui ? { portalUrl: ui.value.trim() } : {})); toast('Saved'); }
    if (a === 'ssave') saveSetup();
    if (a === 'ponew') poEditor('', []);
    if (a === 'xfer') transferDialog();
    if (a === 'tnew') personEditor(null);
    if (a === 'bnew' && isOwner()) branchEditor(null);
    if (a === 'regions' && isOwner()) regionsDialog();
    if (a === 'aucsv') exportAudit();
    if (a === 'buycopy' || a === 'buycsv') {
      const list = buyList(Object.values(X().stockMap)).map((s) => [s.name, fmtQty(s.sug, s.unit), s.supplier || '', (s.est / 100).toFixed(2)]);
      if (a === 'buycopy') UI.copy(`Purchase list, ${D.dateShort(Date.now())}\n` + list.map((r) => `${r[0]}: ${r[1]} (${r[2]})`).join('\n'));
      else UI.download(`purchase-list-${D.dayKey(Date.now())}.csv`, csv([['Ingredient', 'Quantity', 'Supplier', 'Estimated cost'], ...list]), 'text/csv');
    }
    if (a === 'sample') {
      const ok = await confirmBox('Add about six weeks of sample sales and sample guests so the dashboard, reports and customers have data? They are marked as samples, do not touch stock, and can be removed here later.', { title: 'Add sample sales?', ok: 'Add sample sales', cancel: 'Not now' });
      if (!ok) return;
      // every live branch gets its own sample sales, in its own invoice series; later branches are a little quieter
      const menuNow = G().menu.length ? G().menu : D.defaultMenu(), list = [], tops = [];
      D.liveBranches().forEach((b, i) => {
        const mine = G().orders.filter((o) => D.bOf(o) === b.id), start = Math.max(1000, ...mine.map((o) => o.no || 0));
        const l = D.sampleOrders(menuNow, D.eff(b.id), start, 40, i * 97, i ? Math.max(0.45, 0.85 - i * 0.12) : 1);
        list.push(...l); tops.push([b.id, start + l.length]);
      });
      toast(`Adding ${list.length} sample sales…`, 'ok', 2000);
      try {
        await D.api.putOrders(list, (i, n) => toast(`Added ${i} of ${n}…`, 'ok', 1200));
        if (S().mode === 'cloud') for (const [id, no] of tops) await D.api.adapter.db.doc(id === D.MAIN ? 'meta/counter' : 'meta/counter-' + id).set({ no, at: Date.now() });
        const have = new Set((S().customers || []).map((c) => c.phone));
        for (const g of D.sampleGuests(list)) if (!have.has(g.phone)) await D.api.putCustomer(g);
        await D.api.putExpenses(D.sampleExpenses(40));
        toast(`${list.length} sample sales added`);
      } catch (e) { toast('Could not add all sample sales', 'bad'); }
    }
    if (a === 'unsample') {
      const ids = G().orders.filter((o) => o.demo).map((o) => o.id), ph = (S().customers || []).filter((c) => c.demo).map((c) => c.phone), ex = (G().expenses || []).filter((x) => x.demo).map((x) => x.id);
      if (await confirmBox(`Remove ${ids.length} sample sales${ph.length ? `, ${ph.length} sample guests` : ''}${ex.length ? ` and ${ex.length} sample expenses` : ''}? Real orders, guests and expenses stay.`, { title: 'Remove sample sales?', ok: 'Remove', danger: true })) {
        toast('Removing…', 'ok', 1500); await D.api.delOrders(ids, (i, n) => toast(`Removed ${i} of ${n}…`, 'ok', 1200)); if (ph.length) await D.api.delCustomers(ph); if (ex.length) await D.api.delExpenses(ex); toast('Sample sales removed');
      }
    }
    if (a === 'seed') {
      if (S().menu.length && !(await confirmBox('Replace the menu and stock with the starter set? Orders and bills stay.', { title: 'Reset menu and stock?', ok: 'Reset', danger: true }))) return;
      toast('Loading the starter menu…', 'ok', 1500);
      try { await D.api.seed(); toast('Starter menu and stock loaded'); } catch (e) { toast('Could not load the starter menu', 'bad'); }
    }
    if (a === 'export') { const g = G(); UI.download(`cafe-data-${D.dayKey(Date.now())}.json`, JSON.stringify({ settings: g.settings, branches: g.branches, menu: g.menu, stock: g.stock, branchStock: g.bstock, ledger: g.ledger, orders: g.orders, expenses: g.expenses, closes: g.closes, purchases: g.purchases, shifts: g.shifts, activity: g.audit, team: (g.staff || []).map((x) => Object.assign({}, x, { pin: x.pin ? 'set' : '' })), customers: (g.customers || []).map((c) => Object.assign({}, c, { pin: c.pin ? 'set' : '' })) }, null, 1), 'application/json'); }
  }
  function onClick(e) {
    const t = e.target;
    if (!audioOk) { UI.unlockAudio(); audioOk = true; }
    if (!unlocked) { const p = t.closest('[data-pin]'); if (p) pinPress(p.dataset.pin); else if (t.closest('[data-clockmode]')) { clockMode = !clockMode; pinBuf = ''; lockScreen(); } return; }
    const g = (sel) => t.closest(sel);
    let el;
    if ((el = g('[data-a]'))) return act(el.dataset.a);
    if ((el = g('[data-obr]'))) return openBranch(el.dataset.obr, el.dataset.op);
    if ((el = g('[data-ovr]'))) { ovf.range = el.dataset.ovr; return render(); }
    if ((el = g('[data-kst]'))) { kStation = el.dataset.kst; try { localStorage.setItem('km.kds', kStation); } catch (er) { /* ignore */ } return render(); }
    if ((el = g('[data-accept]'))) return accept(el.dataset.accept);
    if ((el = g('[data-decline]'))) return decline(el.dataset.decline);
    if ((el = g('[data-wtab]'))) { wf.tab = el.dataset.wtab; wf.review = false; return render(); }
    if ((el = g('[data-wmine]'))) { wf.mine = !wf.mine; try { localStorage.setItem('km.w.mine', wf.mine ? '1' : '0'); } catch (er) { /* ignore */ } return render(); }
    if ((el = g('[data-wpick]'))) return pickUp(el.dataset.wpick);
    if ((el = g('[data-wlet]'))) return letGo(el.dataset.wlet);
    if ((el = g('[data-wserve]'))) return serveIt(el.dataset.wserve);
    if ((el = g('[data-wcallgo]'))) return callGo(el.dataset.wcallgo);
    if ((el = g('[data-wtbl]'))) return tableSheet(+el.dataset.wtbl);
    if ((el = g('[data-wneworder]'))) { wo.table = +el.dataset.wneworder; wf.tab = 'order'; wf.review = false; saveWo(); return render(); }
    if ((el = g('[data-wpickt]'))) { wo.table = +el.dataset.wpickt; wf.review = false; saveWo(); return render(); }
    if ((el = g('[data-wadd]'))) { if (el.getAttribute('aria-disabled') === 'true') { const d = X().menuById[el.dataset.wadd], s0 = d && status(d); if (s0) toast(`${d.name}: ${s0.label}`, 'warn'); return; } return woAdd(el.dataset.wadd); }
    if ((el = g('[data-wdecid]'))) { const l = wo.lines.filter((x) => x.id === el.dataset.wdecid).pop(); if (l) woBump(l.key, -1); return; }
    if ((el = g('[data-winc]'))) return woBump(el.dataset.winc, 1);
    if ((el = g('[data-wdec]'))) return woBump(el.dataset.wdec, -1);
    if ((el = g('[data-wedit]'))) return woEdit(el.dataset.wedit);
    if ((el = g('[data-wcat]'))) { wf.cat = el.dataset.wcat; wf.q = ''; wf.review = false; const i = $('[data-wq]', root); if (i) i.value = ''; $$('[data-wcat]', root).forEach((b) => b.setAttribute('aria-pressed', b === el)); return drawWo(); }
    if ((el = g('[data-wreview]'))) { wf.review = true; drawWo(); const b = $('[data-wobox]', root); if (b) b.scrollIntoView({ block: 'start', behavior: UI.reduceMotion() ? 'auto' : 'smooth' }); return; }
    if ((el = g('[data-wback]'))) { wf.review = false; return drawWo(); }
    if ((el = g('[data-wsend]'))) return woSend();
    if ((el = g('[data-lf]'))) { lf.show = el.dataset.lf; return render(); }
    if ((el = g('[data-kbump]'))) return kBump(el.dataset.kbump, +el.dataset.ki);
    if ((el = g('[data-kdone]'))) return kDone(el.dataset.kdone);
    if ((el = g('[data-krecall]'))) return kRecall(el.dataset.krecall);
    if ((el = g('[data-btab]'))) { pf.tab = el.dataset.btab; return render(); }
    if ((el = g('[data-pofil]'))) { pf.st = el.dataset.pofil; return render(); }
    if ((el = g('[data-poraise]'))) return raiseFor(el.dataset.poraise);
    if ((el = g('[data-ponewsup]'))) { const n = el.dataset.ponewsup; return poEditor(n, poLinesOf(toBuy().filter((x) => supKey(x.supplier) === supKey(n)))); }
    if ((el = g('[data-poview]'))) return poView(el.dataset.poview);
    if ((el = g('[data-poap],[data-porej],[data-posend],[data-posent],[data-porecv],[data-pocan]'))) return poAct(el);
    if ((el = g('[data-tedit]'))) return personEditor(el.dataset.tedit);
    if ((el = g('[data-tout]'))) return endShift(el.dataset.tout);
    if ((el = g('[data-tshow]'))) { tf.show = el.dataset.tshow; return render(); }
    if ((el = g('[data-bedit]'))) return isOwner() && branchEditor(el.dataset.bedit);
    if ((el = g('[data-akind]'))) { af.kind = el.dataset.akind; return render(); }
    if ((el = g('[data-arange]'))) { af.range = el.dataset.arange; return render(); }
    if ((el = g('[data-next]'))) return advance(el.dataset.next, el.dataset.to);
    if ((el = g('[data-collect]'))) return collect(el.dataset.collect);
    if ((el = g('[data-cancel]'))) return cancelOrder(el.dataset.cancel);
    if ((el = g('[data-kot]'))) { const o = S().orders.find((x) => x.id === el.dataset.kot); if (o) kot(o); return; }
    if ((el = g('[data-calldone]'))) return callDone(el.dataset.calldone);
    if ((el = g('[data-kday]'))) { setKDay(el.dataset.kday); kJump = true; if (page === 'close') { kJump = false; render(); window.scrollTo(0, 0); } return; }
    if ((el = g('[data-exdel]'))) return delExpense(el.dataset.exdel);
    if ((el = g('[data-supcopy]'))) { const gr = groupOf(el.dataset.supcopy); if (gr) UI.copy(gr.wa.text); return; }
    if ((el = g('[data-supnum]'))) return supplierNumber(el.dataset.supnum);
    if ((el = g('[data-bill]'))) return billDialog(el.dataset.bill);
    if ((el = g('[data-qf]'))) { qf.src = el.dataset.qf; return render(); }
    if ((el = g('[data-padd]'))) {
      if (el.getAttribute('aria-disabled') === 'true') { const d = X().menuById[el.dataset.padd], s = d && status(d); if (s) toast(`${d.name}: ${s.label}`, 'warn'); return; }
      return posAdd(el.dataset.padd);
    }
    if ((el = g('[data-pinc]'))) return posBump(el.dataset.pinc, 1);
    if ((el = g('[data-pdec]'))) return posBump(el.dataset.pdec, -1);
    if ((el = g('[data-pedit]'))) return lineEditor(el.dataset.pedit);
    if ((el = g('[data-pt]'))) { pos.type = el.dataset.pt; savePos(); return refreshPos(); }
    if ((el = g('[data-pdm]'))) { pos.discMode = el.dataset.pdm; savePos(); return refreshPos(); }
    if ((el = g('[data-pc]'))) { pos.cat = el.dataset.pc; pos.q = ''; const i = $('[data-pq]', root); if (i) i.value = ''; $$('[data-pc]', root).forEach((b) => b.setAttribute('aria-pressed', b === el)); return refreshPos(); }
    if ((el = g('[data-pay]'))) return posCharge(el.dataset.pay);
    if ((el = g('[data-ppm]'))) { if (posPay) { posPay.method = el.dataset.ppm; refreshPos(); focusPay(); } return; }
    if ((el = g('[data-pquick]'))) { if (posPay) { posPay.recv = String(+el.dataset.pquick / 100); refreshPos(); } return; }
    if ((el = g('[data-presume]'))) return posResume(el.dataset.presume);
    if ((el = g('[data-pdrop]'))) return posDrop(el.dataset.pdrop);
    if ((el = g('[data-pdo]'))) { if (posDone) { const o = S().orders.find((x) => x.id === posDone.id) || posDone.o; if (el.dataset.pdo === 'bill') printBill(o); else kot(o); } return; }
    if ((el = g('[data-br]'))) { bf.range = el.dataset.br; return render(); }
    if ((el = g('[data-bs]'))) { bf.status = el.dataset.bs; return render(); }
    if ((el = g('[data-bsrc]'))) { bf.src = el.dataset.bsrc; return render(); }
    if ((el = g('[data-mc]'))) { mf.cat = el.dataset.mc; return render(); }
    if ((el = g('[data-dedit]'))) return dishEditor(el.dataset.dedit);
    if ((el = g('[data-st]'))) { sf.tab = el.dataset.st; return render(); }
    if ((el = g('[data-sbuy]'))) return stockDialog('buy', el.dataset.sbuy, +el.dataset.sugg || 0);
    if ((el = g('[data-swaste]'))) return stockDialog('waste', el.dataset.swaste);
    if ((el = g('[data-scount]'))) return stockDialog('count', el.dataset.scount);
    if ((el = g('[data-sedit]'))) return ingredientEditor(el.dataset.sedit);
    if ((el = g('[data-rr]'))) { rf.range = el.dataset.rr; return render(); }
    if ((el = g('[data-cpin]'))) return resetPin(el.dataset.cpin);
    if ((el = g('[data-cust]'))) return custDialog(el.dataset.cust);
    if ((el = g('[data-cseg]'))) { cf.seg = el.dataset.cseg; return render(); }
    if (navOpen && g('.s-rail a')) navOpen = false;
  }
  let typingTimer = 0;
  function redrawKeepingSearch(attr) {
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => { render(); const i = $(`[${attr}]`, root); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 220);
  }
  function onInput(e) {
    const t = e.target;
    if (t.matches('[data-pq]')) { pos.q = t.value; posHiId = ''; const g = $('[data-tiles]', root); if (g) g.innerHTML = tilesHtml(); $$('[data-pc]', root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.pc === pos.cat && !pos.q.trim())); return; }
    if (t.matches('[data-pdisc]')) { pos.disc = t.value; savePos(); refreshTotals(); return; }
    if (t.matches('[data-wq]')) { wf.q = t.value; wf.review = false; $$('[data-wcat]', root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.wcat === wf.cat && !wf.q.trim())); return drawWo(); }
    if (t.matches('[data-wname]')) { wo.name = t.value; saveWo(); return; }
    if (t.matches('[data-pname]')) { pos.name = t.value; savePos(); return; }
    if (t.matches('[data-paddr]')) { const had = !!pos.addr.trim(); pos.addr = t.value; savePos(); if (had !== !!pos.addr.trim() && posCustomer()) refreshPos(); return; }
    if (t.matches('[data-precv]')) { if (posPay) { posPay.recv = t.value; const c = $('[data-pchange]', root), a = posBill().total, r = recvOf(a); if (c) { c.innerHTML = changeHtml(r, a); c.classList.toggle('short', r < a); } } return; }
    if (t.matches('[data-puref]')) { if (posPay) posPay.uref = t.value; return; }
    if (t.matches('[data-pl4]')) { if (posPay) posPay.l4 = t.value; return; }
    if (t.matches('[data-pphone]')) { const before = !!posCustomer(); pos.phone = t.value; if (!D.cleanPhone(pos.phone)) { pos.usePts = false; pos.useRew = false; } savePos(); if (before !== !!posCustomer()) refreshPos(); return; }
    if (t.closest('[data-sform]') && /^stamp/.test(t.name || '')) return setupStampLive();
    if (t.matches('[data-bq]')) { bf.q = t.value; return redrawKeepingSearch('data-bq'); }
    if (t.matches('[data-mq]')) { mf.q = t.value; return redrawKeepingSearch('data-mq'); }
    if (t.matches('[data-sq]')) { sf.q = t.value; return redrawKeepingSearch('data-sq'); }
    if (t.matches('[data-cq]')) { cf.q = t.value; return redrawKeepingSearch('data-cq'); }
    if (t.matches('[data-aq]')) { af.q = t.value; return redrawKeepingSearch('data-aq'); }
    if (t.matches('[data-knote]')) { kf.notes[t.dataset.knote] = t.value; return refreshClose(); }
    if (t.matches('[data-kcoins]')) { kf.coins = t.value; return refreshClose(); }
    if (t.matches('[data-kkeep]')) { kf.keep = t.value; return refreshClose(); }
    if (t.matches('[data-kfloat]')) { kf.float = t.value.trim() === '' ? '0' : t.value; return refreshClose(); }
    if (t.matches('[data-kmemo]')) { kf.note = t.value; }
  }
  function onChange(e) {
    const t = e.target;
    if (t.matches('[data-branch]')) { pickBranch(t.value); return; }
    if (t.matches('[data-ptable]')) { pos.table = t.value; savePos(); }
    if (t.matches('[data-ppts]')) { pos.usePts = t.checked; savePos(); refreshPos(); }
    if (t.matches('[data-prew]')) { pos.useRew = t.checked; savePos(); refreshPos(); }
    if (t.matches('[data-csort]')) { cf.sort = t.value; render(); }
    if (t.matches('[data-awho]')) { af.who = t.value; render(); }
    if (t.matches('[data-kdate]')) { if (/^\d{4}-\d{2}-\d{2}$/.test(t.value)) { setKDay(t.value > todayKey() ? todayKey() : t.value); t.blur(); render(); } }
    if (t.closest('[data-sform]') && t.name === 'stamps') setupStampLive();
    if (t.matches('[data-dact]') && isOwner()) { const d = X().menuById[t.dataset.dact]; if (d) D.api.patchDish(d.id, { active: t.checked }).then(() => { audit('menu', `${d.name} ${t.checked ? 'back on the menu' : 'taken off the menu'}`); toast(`${d.name} ${t.checked ? 'is on the menu' : 'is hidden from the menu'}`); }); }
    if (t.matches('[data-dsold]')) setSoldOut(t.dataset.dsold, !t.checked);
  }
  // keyboard: PIN digits on the lock screen; / to search; Enter adds the first match; Ctrl+Enter takes cash
  function onKey(e) {
    if (!root || !document.body.classList.contains('s-mode')) return;
    if (!unlocked) {
      if (UI.isOpen()) return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); pinPress(e.key); } else if (e.key === 'Backspace') { e.preventDefault(); pinPress('del'); }
      return;
    }
    if (UI.isOpen()) return;
    const t = e.target, typing = t && t.matches && t.matches('input,textarea,select');
    if (e.key === '/' && !typing) { const s = $('[data-pq],[data-bq],[data-mq],[data-sq],[data-cq],[data-aq]', root); if (s) { e.preventDefault(); s.focus(); s.select(); } return; }
    if (e.key === 'Enter' && t && t.matches && t.matches('tr[data-bill]')) { billDialog(t.dataset.bill); return; }
    if (e.key === 'Enter' && t && t.matches && t.matches('tr[data-cust]')) { custDialog(t.dataset.cust); return; }
    if (e.key === 'Enter' && t && t.matches && t.matches('tr[data-kday]')) { setKDay(t.dataset.kday); render(); return; }
    if (page !== 'pos') return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (posPay) posConfirm(); else posCharge('cash'); return; }
    const inSearch = !!(t && t.matches && t.matches('[data-pq]'));
    if (inSearch && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); posMove(e.key === 'ArrowDown' ? 1 : -1); return; }
    if (inSearch && e.key === 'Enter') { e.preventDefault(); posEnter(t); return; }
    if (inSearch && e.key === 'Escape' && (pos.q || posHiId)) { e.preventDefault(); pos.q = ''; t.value = ''; posHiId = ''; refreshPos(); return; }
    if (posPay && e.key === 'Escape') { e.preventDefault(); posPay = null; refreshPos(); return; }
    if (posPay && e.key === 'Enter' && t && t.matches && t.matches('[data-precv],[data-puref],[data-pl4]')) { e.preventDefault(); posConfirm(); return; }
    if (posDone && e.key === 'Escape' && !typing) { posDone = null; refreshPos(); }
  }
  document.addEventListener('keydown', onKey);

  /* ---------------- alerts: new orders, UPI claims ---------------- */
  const itemsLine = (o) => (o.items || []).map((l) => `${l.qty}× ${l.name}`).join(', ');
  const goTo = (p) => (page === p || !allowed(p) ? null : { label: 'View', onClick: () => { location.hash = href(p).slice(1); } });
  // the counter: an order from the app or a table waits to be accepted
  function newOrderAlert(o) {
    const t = `New order · token ${o.token || ''} · ${whereOf(o)}`;
    toast(`${t} · ${D.money(o.total)}${o.source === 'waiter' && o.by ? ` · from ${firstOf(o.by)}` : ''}`, 'info', 6000, goTo('orders'));
    if (soundOn) UI.chime('new');
    UI.sysNotify(t, `${itemsLine(o)}. Accept it to send it to the kitchen.`, 'order-' + o.id);
    UI.flashTitle(t);
  }
  // the kitchen: an accepted order (or one billed at the counter or taken by a waiter) to cook, or one sent back
  function kitchenAlert(o, recall) {
    const t = recall ? `Recalled · token ${o.token || ''} · ${whereOf(o)}` : `New ticket · token ${o.token || ''} · ${whereOf(o)}`;
    toast(t, recall ? 'warn' : 'info', 6000, goTo('kitchen'));
    if (soundOn) UI.chime('new');
    UI.sysNotify(t, itemsLine(o), 'kot-' + o.id);
    UI.flashTitle(t);
  }
  // the waiters: a ready dine-in order at the pass. Every waiter hears it; the table's own waiter is told it is theirs.
  function readyAlert(o, again) {
    const mine = myTables().includes(Number(o.table)), t = `${again ? 'Still at the pass' : 'Ready'} · token ${o.token || ''} · ${whereOf(o)}`;
    toast(`${t}${mine ? ' · your table' : ''}`, again ? 'warn' : 'ok', 8000, o.run ? null : { label: 'Pick up', onClick: () => pickUp(o.id) });
    if (soundOn) UI.chime('ready');
    UI.vibrate([180, 90, 180]);
    UI.sysNotify(t, `${itemsLine(o)}. Pick it up from the pass.`, 'ready-' + o.id);
    UI.flashTitle(t);
  }
  // the counter: a takeaway order is ready to hand over
  function handOverAlert(o) {
    const t = o.type === 'delivery' ? `Token ${o.token || ''} is out for delivery` : `Token ${o.token || ''} is ready to hand over`;
    toast(t, 'ok', 5000, goTo('orders'));
    if (soundOn) UI.chime('ready');
  }
  function callAlert(c) {
    const t = callTxt(c), w = devMode() === 'waiter', mine = myTables().includes(Number(c.table));
    toast(`${t}${w && mine ? ' · your table' : ''}`, 'warn', 9000, w ? { label: 'On my way', onClick: () => callGo(c.id) } : goTo('orders'));
    if (soundOn) UI.chime('new');
    UI.vibrate([120, 60, 120]);
    UI.sysNotify(t, w ? 'Tap On my way so the others know you have it.' : 'Press Done on the Orders screen once someone is on the way.', 'call-' + c.id);
    UI.flashTitle(t);
  }
  /* who hears what: the counter hears orders waiting to be accepted, takeaway orders ready to hand over, payment claims
     and calls; the kitchen hears every order it should start (accepted, billed at the counter, taken by a waiter) and
     recalls; waiters hear ready dine-in orders and calls. A device on the kitchen or waiter page hears what that page does. */
  function watch() {
    const list = G().orders;
    if (!primed) { if (G().ready && (G().mode !== 'cloud' || G().synced)) { for (const o of list) { seen.add(o.id); payWas.set(o.id, o.pay && o.pay.status); stWas.set(o.id, o.status); runWas.set(o.id, (o.run && o.run.by) || ''); } for (const c of G().calls) seenCalls.add(c.id); primed = true; } return; }
    const here = unlocked && document.body.classList.contains('s-mode'), mine = (x) => D.bOf(x) === curBranch, mode = here ? devMode() : '', now = Date.now();
    for (const o of list) {
      const ps = o.pay && o.pay.status, was = seen.has(o.id) ? stWas.get(o.id) : null;
      seen.add(o.id); stWas.set(o.id, o.status);
      // two waiters pressed Pick up at once and the other one's tap landed last: say who has it now
      const rb = (o.run && o.run.by) || '', rw = runWas.get(o.id);
      runWas.set(o.id, rb);
      if (rw && me && rw === me.id && rb && rb !== me.id && o.status === 'ready' && here && mine(o)) toast(`${firstOf(o.run.name) || 'Someone else'} is taking token ${o.token || o.id}`, 'info', 4000);
      if (was !== o.status && here && mine(o) && now - D.stageSince(o) < 5 * 60000) {
        if (o.status === 'new' && was == null && mode === 'counter') newOrderAlert(o);
        else if (o.status === 'preparing' && mode === 'kitchen') kitchenAlert(o, was === 'ready');
        else if (o.status === 'ready' && was && D.isDine(o) && mode === 'waiter') readyAlert(o);
        else if (o.status === 'ready' && was && !D.isDine(o) && mode === 'counter') handOverAlert(o);
      }
      if (!payWas.has(o.id)) { payWas.set(o.id, ps); continue; }
      if (payWas.get(o.id) !== ps) {
        payWas.set(o.id, ps);
        if (here && mine(o) && allowed('orders') && ps === 'pending' && o.pay.claimed) { toast(`Token ${o.token || o.id} says they paid ${D.money(o.total)} by UPI. Confirm it.`, 'info', 7000, { label: 'Confirm', onClick: () => collect(o.id) }); if (soundOn) UI.chime('new'); }
      }
    }
    for (const c of D.openCalls(G().calls)) {
      if (seenCalls.has(c.id)) continue;
      seenCalls.add(c.id);
      if (here && mine(c) && (allowed('orders') || devMode() === 'waiter') && Date.now() - c.at < 5 * 60000) callAlert(c);
    }
  }

  /* ---------------- public ---------------- */
  function mount(el) { root = el; }
  function show(p) {
    p = ALIAS[p] || p;
    const was = page;
    page = PAGES.some(([k]) => k === p) ? p : 'orders';
    if (unlocked && !allowed(page)) { page = page === 'overview' && allowed('today') ? 'today' : landing(); try { history.replaceState(null, '', href(page)); } catch (e) { /* ignore */ } }
    if (page === 'close' && was !== 'close' && !kJump) setKDay(todayKey());
    kJump = false;
    navOpen = false;
    document.body.classList.add('s-mode');
    root.onclick = onClick; root.oninput = onInput; root.onchange = onChange; root.onkeydown = null; root.onsubmit = (e) => e.preventDefault();
    render();
    clearInterval(ticker); ticker = setInterval(tick, 1000);
  }
  function onData() {
    if (!root || !document.body.classList.contains('s-mode')) return;
    if (drawer) drawer.draw();
    if (cdlg) cdlg.draw();
    if (tsDraw) tsDraw();
    if (!unlocked) return;
    if (page === 'pos' && $('.pos', root)) { refreshPos(); updateShell(); return; }
    const a = document.activeElement;
    if (a && root.contains(a) && a.matches('input,select,textarea')) { updateShell(); return; }
    render();
  }
  function leave() { clearInterval(ticker); document.body.classList.remove('s-mode'); }
  return { mount, show, onData, leave, watch };
})();
