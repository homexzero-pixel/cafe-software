'use strict';
/* Customer app for phones, tablets and the web: home, menu, dish page with 3D and a VR view, cart with the GST bill,
   one-time PIN sign-in, tokens with live timers, ready and payment alerts, bills in the app, points, saved dishes, install. */
const Cust = (() => {
  const { $, $$, esc, icon, vmark, toast, modal } = UI;
  const D = Data;
  const CK = 'km.cart.v3', IDK = 'km.cid', MEK = 'km.me', SVK = 'km.saved', IHK = 'km.install.hide', RSK = 'km.recent', MDK = 'km.mode.asked';
  let root = null, view = 'home', cat = 'All', q = '', vegOnly = false, sortBy = 'menu', payMethod = 'counter';
  // type: dine-in, takeaway or delivery; addr: the delivery address on this device
  let cart = { lines: [], table: null, tableAt: 0, scan: null, type: 'takeaway', pickup: 0, usePts: true, useReward: false, addr: null };
  let meAdj = []; // stamps the staff added or took off by hand, from the guest's account
  let signStay = false; // the sign-in sheet was opened from the cart or the account page
  let me = null, saved = [], phoneOrders = [], unwatch = null, openSheet = null, ticker = 0, installEvt = null, lastView = '', lastLayout = '';
  let recent = [], searchFrom = ''; // recent searches on this device; the page the search screen was opened from
  const lastSeen = {};

  /* ---------- this device: cart, account, saved dishes ---------- */
  const readJSON = (k, def) => { try { const v = JSON.parse(D.safeLS.get(k) || 'null'); return v == null ? def : v; } catch (e) { return def; } };
  const c0 = readJSON(CK, null); if (c0 && Array.isArray(c0.lines)) cart = Object.assign(cart, c0);
  me = readJSON(MEK, null); if (!me || !D.cleanPhone(me.phone)) me = null;
  saved = readJSON(SVK, []); if (!Array.isArray(saved)) saved = [];
  recent = readJSON(RSK, []); if (!Array.isArray(recent)) recent = [];
  function remember(t) {
    t = String(t || '').trim().replace(/\s+/g, ' ').slice(0, 40); if (t.length < 2) return;
    recent = [t, ...recent.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 6); D.safeLS.set(RSK, JSON.stringify(recent));
  }
  function forget(t) { recent = t == null ? [] : recent.filter((x) => x !== t); D.safeLS.set(RSK, JSON.stringify(recent)); }
  const saveCart = () => D.safeLS.set(CK, JSON.stringify(cart));
  const saveMe = () => (me ? D.safeLS.set(MEK, JSON.stringify(me)) : D.safeLS.del(MEK));
  const saveSaved = () => D.safeLS.set(SVK, JSON.stringify(saved));
  let deviceId = D.safeLS.get(IDK);
  if (!deviceId) { deviceId = D.rid('c_'); D.safeLS.set(IDK, deviceId); }
  const who = () => D.state.uid || deviceId;

  /* ---------- helpers ---------- */
  // the branch this guest orders from: from the table's QR code, the online app's link or their own choice.
  // A branch that is switched off, or not loaded yet, reads as the main branch; the choice itself is kept.
  const B = () => { const b = cart.branch && D.branchById(cart.branch); return b && b.active !== false ? b.id : D.MAIN; };
  // the branch's menu, stock, calls and settings; the guest's own orders come from every branch
  const S = () => D.view(B()), X = () => D.derived(B()), set = () => D.eff(B());
  const multi = () => D.liveBranches().length > 1;
  const brName = (id) => { const b = D.branchById(id || D.MAIN); return b ? b.name || '' : ''; };
  const mq = (w) => !!(window.matchMedia && window.matchMedia(`(min-width: ${w}px)`).matches);
  const layout = () => (mq(1024) ? 'wide' : mq(720) ? 'tab' : 'phone');
  const status = (d) => D.dishStatus(d, X().stockMap, set(), new Date());
  const shown = () => S().menu.filter(D.visible);
  const cats = () => { const out = []; for (const d of shown()) if (!out.includes(d.category)) out.push(d.category); return out; };
  const qty = (id) => cart.lines.reduce((s, l) => s + (l.id === id ? l.qty : 0), 0);
  const count = () => cart.lines.reduce((s, l) => s + l.qty, 0);
  const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  const items = (o) => (o.items || []).reduce((s, l) => s + l.qty, 0);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
  const when = (t) => (D.startOfDay() === D.startOfDay(t) ? `Today ${D.time12(t)}` : `${D.dateShort(t)}, ${D.time12(t)}`);
  const whereOf = (o) => { const w = o.type === 'delivery' ? 'Delivery' : o.table ? `Table ${o.table}` : 'Takeaway'; return multi() ? `${brName(D.bOf(o))} · ${w}` : w; };
  // delivery: offered by the café; the address in a few words
  const delOn = () => set().delivery !== false;
  const addrShort = (a) => (a && (a.flat || a.line) ? [a.flat, a.line].filter(Boolean).join(', ') : '');
  const doneWord = (o) => (o.type === 'takeaway' ? 'Collected' : o.type === 'delivery' ? 'Delivered' : 'Served');
  const whereLabel = () => (cart.type === 'dine-in' ? (cart.table ? `Table ${cart.table} · Dine-in` : 'Dine-in · choose your table')
    : cart.type === 'delivery' ? `Delivery · ${addrShort(cart.addr) || 'add your address'}` : 'Takeaway · order ahead');
  const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
  // the café's name set as a wordmark with an italic word after it, and the greeting under it
  const wordmark = (acc, tag = 'h1') => `<${tag} class="wm"><span>${esc(set().name)}</span>${acc ? ` <em>${esc(acc)}</em>` : ''}</${tag}>`;
  const hello = () => `${me && me.name ? `Hi, ${esc(firstName(me.name))}.` : `${greeting()}.`} <em>What are you craving today?</em>`;
  const emptyBox = (ic, h, p, extra = '') => `<div class="empty"><span class="empty-ic">${icon(ic)}</span><h2>${esc(h)}</h2>${p ? `<p>${esc(p)}</p>` : ''}${extra}</div>`;
  const loading = () => `<div class="empty"><span class="empty-ic spin">${icon('cup')}</span><h2>Loading the menu</h2></div>`;
  const noMatch = () => emptyBox('search', 'No dishes match', 'Try another word or clear the filters.', '<button class="btn ghost sm" data-act="clear">Clear filters</button>');

  function cartLines() {
    const out = [];
    for (const l of cart.lines) {
      const d = X().menuById[l.id]; if (!d) continue;
      const ex = D.pickExtras(d, l.ex);
      out.push({ key: l.key, id: d.id, name: d.name, price: D.lineUnit(d, l.ex), base: d.price, qty: l.qty, note: l.note || '', veg: d.veg, model: d.model, ex: ex.map((x) => ({ id: x.id, name: x.name, price: x.price })) });
    }
    return out;
  }
  const reserve = () => D.consumption(cart.lines, X().menuById);
  // a signed-in guest's orders: the live window plus the per-phone subscription (complete history, for points)
  function phoneList() {
    if (!me) return [];
    const m = new Map();
    for (const o of D.state.orders) if (o.phone === me.phone) m.set(o.id, o);
    for (const o of phoneOrders) m.set(o.id, o);
    return [...m.values()];
  }
  function myOrders() {
    const m = new Map(), id = who();
    for (const o of D.state.orders) if (o.customer === id || o.customer === deviceId) m.set(o.id, o);
    for (const o of phoneList()) m.set(o.id, o);
    return [...m.values()].sort((a, b) => b.createdAt - a.createdAt);
  }
  const pts = () => (me ? D.points(me.phone, phoneList(), set()) : { balance: 0, earned: 0, used: 0, pending: 0 });
  const stc = () => (me ? D.card(me.phone, phoneList(), set(), meAdj) : null);
  // the number by the guest's initials: stamps on the card, else loyalty points
  const starCount = () => { if (!me) return null; const s = set(); return D.stampOn(s) ? stc().stamps : s.loyalty !== false ? pts().balance : null; };
  const starLabel = (n) => (D.stampOn(set()) ? plural(n, 'stamp') : plural(n, 'point'));
  function cartBill() {
    const lines = cartLines(), s = set();
    const sub = lines.reduce((a, l) => a + Math.round(l.price * 100) * l.qty, 0);
    const redeem = me && cart.usePts ? D.redeemable(pts().balance, sub, s) : 0;
    const c = me && cart.useReward && D.stampOn(s) ? stc() : null, rew = c && c.ready > 0 ? D.rewardOff(sub - redeem * 100, s) : 0;
    const del = cart.type === 'delivery' && delOn(), fee = del && sub > 0 ? D.deliveryFee(sub, s) : 0;
    const b = D.bill(lines, { rate: s.gstRate, incl: s.taxInclusive, disc: redeem * 100 + rew, fee });
    b.redeem = redeem; b.stampOff = rew; b.stampUse = rew ? 1 : 0; b.freeDel = del && !fee;
    return b;
  }
  const paidish = (o) => !!o.pay && (o.pay.status === 'paid' || o.pay.status === 'refunded');
  const isActive = (o) => o.status !== 'cancelled' && Date.now() - o.createdAt < 12 * 36e5 && (o.status !== 'served' || !paidish(o));
  const readyAt = (o) => { const l = (o.log || []).find((x) => x.s === 'ready'); return l ? l.at : 0; };
  const untilOf = (o) => readyAt(o) || (o.status === 'served' || o.status === 'cancelled' ? ((o.log || []).slice(-1)[0] || {}).at || 0 : 0);
  // the timer waits while the café accepts the order, then runs from the moment it was accepted until it is ready
  const startOf = (o) => { const a = D.stages(o).accepted; return a ? a.at : o.createdAt; };
  function timer(o, cls = 'since') { const u = untilOf(o), t = o.status === 'new' ? o.createdAt : startOf(o); return `<span class="${cls}" data-since="${t}"${u ? ` data-until="${u}"` : ''}>${UI.mmss(t, u || undefined)}</span>`; }
  const runner = (o) => (o.status === 'ready' && o.run && D.isDine(o) ? String(o.run.name || '').trim().split(/\s+/)[0] : '');
  function stText(o) {
    const p = o.pay || {};
    if (o.status === 'cancelled') return ['bad', o.why ? 'Declined' : 'Cancelled'];
    if (o.status === 'ready') return ['ok', o.type === 'takeaway' ? 'Ready to collect' : o.type === 'delivery' ? 'On the way' : runner(o) ? 'Coming to you' : 'Ready'];
    if (o.status === 'served') return paidish(o) || p.status === 'pending' ? ['', doneWord(o)] : ['warn', o.type === 'delivery' ? 'Payment due' : 'Pay at the counter'];
    if (o.status === 'preparing') return ['info', 'Preparing'];
    return ['new', 'Waiting to be accepted'];
  }
  function msgOf(o) {
    const p = o.pay || {}, done = p.status === 'paid', ta = o.type === 'takeaway';
    if (o.status === 'cancelled') return `${o.why ? `The café couldn’t take this order: ${o.why.replace(/[.!]+$/, '')}.` : 'This order was cancelled.'} ${p.status === 'refunded' ? 'Your payment will be returned.' : 'Please ask the staff if you need help.'}`;
    if (o.status === 'new') return 'Your order has reached the café. Once the counter accepts it, the kitchen starts on it and the timer starts.';
    if (runner(o)) return `${runner(o)} is bringing it to your table.${done ? '' : ' Pay at the counter before you leave.'}`;
    if (p.status === 'refunded') return 'This order was refunded.';
    if (p.status === 'pending' && o.status !== 'ready') return 'Your UPI payment is being confirmed by the staff.';
    if (o.type === 'delivery') {
      if (o.status === 'new' || o.status === 'preparing') return done ? 'We’ll let you know when it’s on the way.' : 'We’ll let you know when it’s on the way. Pay with cash or UPI when it arrives.';
      if (o.status === 'ready') return done ? 'It’s on the way to you.' : `It’s on the way to you. Please keep ${D.money(o.total)} ready, in cash or UPI.`;
      return done ? 'Delivered and paid. Thank you! Your bill is in this order.' : 'Please pay for your order. Your bill appears here as soon as it’s paid.';
    }
    if (o.status === 'new' || o.status === 'preparing') return ta ? (done ? 'We’ll let you know the moment it’s ready to collect.' : 'We’ll let you know when it’s ready. Pay at the counter when you collect it.') : (done ? `We’ll bring it to Table ${o.table}.` : `We’ll bring it to Table ${o.table}. Pay at the counter before you leave.`);
    if (o.status === 'ready') return ta ? (done ? `It’s ready. Show token ${o.token} at the counter to collect it.` : `It’s ready. Show token ${o.token} at the counter, pay and collect it.`) : (done ? 'It’s ready and on its way to your table.' : 'It’s ready and on its way to your table. Pay at the counter before you leave.');
    if (!done) return 'Please pay at the counter. Your bill appears here as soon as it’s paid.';
    return 'Paid. Thank you! Your bill is in this order.';
  }
  const payText = (o) => { const p = o.pay || {}; return p.method === 'card' ? `Paid by card${p.last4 ? ' ending ' + p.last4 : ''}` : p.method === 'upi' ? 'Paid by UPI' : p.method === 'cash' ? 'Paid in cash' : 'Paid'; };

  /* ---------- cart, with stock checks ---------- */
  function add(d, n = 1, note = '', ex = []) {
    if (!d) return false;
    const s = status(d);
    if (n > 0 && !s.ok) { toast(`${d.name}: ${s.label}`, 'warn'); return false; }
    const key = D.lineKey(d.id, note, ex);
    let l = cart.lines.find((x) => x.key === key);
    if (n > 0) {
      const r = reserve();
      if (!D.dishStatus(d, X().stockMap, set(), new Date(), r).ok) { toast(`Only ${qty(d.id)} ${d.name} left right now`, 'warn'); return false; }
      for (const x of D.pickExtras(d, ex)) if (!D.extraOk(x, X().stockMap, r)) { toast(`${x.name} has run out`, 'warn'); return false; }
      if (!l) { l = { key, id: d.id, qty: 0, note: String(note || '').trim(), ex: D.exIds(ex) }; cart.lines.push(l); }
    } else if (!l) l = cart.lines.slice().reverse().find((x) => x.id === d.id);
    if (!l) return false;
    l.qty += n;
    if (l.qty <= 0) cart.lines = cart.lines.filter((x) => x !== l);
    saveCart(); refresh();
    return true;
  }
  function bumpLine(key, n) {
    const l = cart.lines.find((x) => x.key === key); if (!l) return;
    if (n > 0) { add(X().menuById[l.id], 1, l.note, l.ex); return; }
    l.qty += n; if (l.qty <= 0) cart.lines = cart.lines.filter((x) => x !== l);
    saveCart(); refresh();
  }
  function toggleSaved(id) {
    const on = !saved.includes(id);
    saved = on ? [...saved, id] : saved.filter((x) => x !== id);
    saveSaved(); refresh();
    toast(on ? 'Saved for next time' : 'Removed from saved', 'ok', 1400);
  }

  /* ---------- pieces ---------- */
  const stepper = (id, n, cls = '') => `<div class="stepper ${cls}" role="group" aria-label="Quantity"><button data-dec="${esc(id)}" aria-label="One less">${icon('minus', 'sm')}</button><span>${n}</span><button data-inc="${esc(id)}" aria-label="One more">${icon('plus', 'sm')}</button></div>`;
  function card(d) {
    const s = status(d), n = qty(d.id), best = (d.tags || []).includes('Bestseller'), fav = saved.includes(d.id), offer = d.was > d.price;
    const act = !s.ok ? `<span class="pc-off">${esc(s.short || s.label)}</span>` : n ? stepper(d.id, n, 'sm') : `<button class="pc-add" data-inc="${esc(d.id)}" aria-label="Add ${esc(d.name)}">${icon('plus')}</button>`;
    return `<article class="pc${s.ok ? '' : ' off'}">
      <button class="pc-img" data-open="${esc(d.id)}" aria-label="${esc(d.name)}, see details">${Viewer.pic(d)}
        ${best ? `<span class="pc-badge">${icon('star', 'fill')}Bestseller</span>` : offer ? `<span class="pc-badge offer">${Math.round((1 - d.price / d.was) * 100)}% off</span>` : ''}</button>
      <button class="pc-fav" data-fav="${esc(d.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Remove' : 'Save'} ${esc(d.name)}">${icon('heart', fav ? 'fill' : '')}</button>
      <div class="pc-b"><button class="pc-n" data-open="${esc(d.id)}" tabindex="-1">${vmark(d.veg, D.isEgg(d))}<span>${esc(d.name)}</span></button>
        <div class="pc-s">${esc(d.inside || (d.size ? `${d.size} · ${d.category}` : d.category))}</div>
        <div class="pc-f"><span class="pc-p">${D.rupees(d.price)}${offer ? `<s>${D.rupees(d.was)}</s>` : ''}</span>${act}</div>
        ${s.ok && s.low ? `<span class="pc-low">Only ${s.portions} left</span>` : ''}</div>
    </article>`;
  }
  function mrow(d) {
    const s = status(d), n = qty(d.id), offer = d.was > d.price;
    const act = !s.ok ? `<span class="pc-off">${esc(s.short || s.label)}</span>` : n ? stepper(d.id, n, 'sm') : `<button class="btn sm add-o" data-inc="${esc(d.id)}" aria-label="Add ${esc(d.name)}">${icon('plus', 'sm')}Add</button>`;
    const tags = (d.tags || []).map((t) => `<span class="tagc ${t === 'Bestseller' ? 'best' : ''}">${t === 'Bestseller' ? icon('star', 'fill sm') : ''}${esc(t)}</span>`).join('');
    return `<article class="mrow${s.ok ? '' : ' off'}">
      <button class="mrow-img" data-open="${esc(d.id)}" aria-label="${esc(d.name)}, see details">${Viewer.pic(d)}</button>
      <div class="mrow-b"><button class="mrow-n" data-open="${esc(d.id)}" tabindex="-1">${vmark(d.veg, D.isEgg(d))}<span>${esc(d.name)}</span></button>
        <p>${esc(d.desc || '')}</p>
        <div class="mrow-m">${d.kcal ? `<span>${d.kcal} kcal</span>` : ''}${d.prep ? `<span>${d.prep} min</span>` : ''}${tags}</div>
        <div class="mrow-f"><span class="pc-p">${D.rupees(d.price)}${offer ? `<s>${D.rupees(d.was)}</s>` : ''}</span>${act}</div>
        ${s.ok && s.low ? `<span class="pc-low">Only ${s.portions} left</span>` : ''}</div>
    </article>`;
  }
  // category chips: grey text pills, the chosen one black
  const chips = (cls = '') => `<div class="chips ${cls}" role="toolbar" aria-label="Categories">${['All', ...cats()].map((c) => `<button class="chip-c" data-cat="${esc(c)}" aria-pressed="${cat === c && !q.trim()}">${esc(c)}</button>`).join('')}</div>`;
  function filtered() {
    const ql = q.trim().toLowerCase();
    const list = shown().filter((d) => (ql || cat === 'All' || d.category === cat) && (!vegOnly || d.veg)
      && (!ql || `${d.name} ${d.desc} ${d.category} ${(d.tags || []).join(' ')} ${d.inside || ''}`.toLowerCase().includes(ql)));
    if (sortBy === 'low') list.sort((a, b) => a.price - b.price);
    else if (sortBy === 'high') list.sort((a, b) => b.price - a.price);
    else if (sortBy === 'fast') list.sort((a, b) => (a.prep || 99) - (b.prep || 99));
    const ok = (d) => (status(d).ok ? 0 : 1);
    return list.sort((a, b) => ok(a) - ok(b)); // stable sort: available dishes first, chosen order kept
  }
  const acctBtn = (cls = '') => (me ? `<button class="c-avatar ${cls}" data-act="account" aria-label="Your account">${esc(UI.initials(me.name)) || icon('user')}</button>`
    : `<button class="c-signin ${cls}" data-act="signin">${icon('user', 'sm')}Sign in</button>`);
  // takeaway paused or closed comes first; a guest who was just at a table gets a one-tap switch to dine-in
  function modeNote() {
    if (cart.type === 'dine-in') return '';
    const s = set(), near = cart.table && Date.now() - (cart.tableAt || 0) < 3 * 36e5, dine = near ? '<button class="btn xs" data-act="dinein">Dine-in</button>' : '';
    const what = cart.type === 'delivery' ? 'Delivery' : 'Takeaway';
    if (cart.type === 'delivery' && !delOn()) return `<div class="mode-note warn">${icon('info')}<span class="grow">We are not delivering right now. You can order takeaway instead.</span><button class="btn xs" data-act="mode">Change</button></div>`;
    if (s.takeaway === false) return `<div class="mode-note warn">${icon('info')}<span class="grow">${what} orders are paused right now. You can still order at a table.</span>${dine}</div>`;
    if (!D.openState(s).open) return `<div class="mode-note warn">${icon('clock')}<span class="grow">${esc(D.openLabel(s))}. ${what} orders open again then.</span>${dine}</div>`;
    if (near) return `<div class="mode-note">${icon('table')}<span class="grow">At Table ${esc(cart.table)}? Order to your table instead.</span>${dine}</div>`;
    return '';
  }
  // calling staff needs the guest at the table: its QR code scanned in the last four hours, or an order of theirs there in progress
  const atTable = () => cart.type === 'dine-in' && !!cart.table && ((cart.scan && cart.scan.table === cart.table && D.bOf(cart.scan) === B() && Date.now() - cart.scan.at < 4 * 36e5)
    || myOrders().some((o) => isActive(o) && o.table === cart.table && D.bOf(o) === B()));
  const tableCalls = () => D.openCalls(S().calls).filter((c) => c.table === cart.table);
  const callIc = (k) => icon(k === 'bill' ? 'receipt' : k === 'water' ? 'water' : 'service');
  const callBtn = (cls) => { if (!atTable()) return ''; const n = tableCalls().length; return `<button class="${cls} c-call" data-act="call" aria-label="${n ? 'Staff are on the way. See your requests' : `Call staff to Table ${esc(cart.table)}`}">${icon('service', 'sm')}<span>${n ? 'On the way' : 'Call staff'}</span>${n ? '<i class="nd"></i>' : ''}</button>`; };
  // ratings: the newest finished order from the last two days that has none yet
  const finished = (o) => o.status !== 'cancelled' && (o.status === 'served' || (o.pay && o.pay.status === 'paid'));
  const toRate = () => myOrders().filter((o) => !o.rating && finished(o) && Date.now() - o.createdAt < 2 * 864e5).sort((a, b) => b.createdAt - a.createdAt)[0] || null;
  const starRow = (o) => `<div class="stars" role="group" aria-label="Rate this order">${[1, 2, 3, 4, 5].map((k) => `<button type="button" data-rate="${esc(o.id)}:${k}" aria-label="${k} star${k > 1 ? 's' : ''}">${icon('star')}</button>`).join('')}</div>`;
  const rated = (o) => `<span class="rated" role="img" aria-label="Rated ${o.rating.stars} out of 5">${[1, 2, 3, 4, 5].map((k) => icon('star', k <= o.rating.stars ? 'fill' : '')).join('')}</span>`;
  const rateCard = (o, title) => `<div class="rate-card"><span class="grow"><b>${esc(title)}</b><small>${esc(whereOf(o))} · ${esc(when(o.createdAt))}</small></span>${starRow(o)}</div>`;
  const isStandalone = () => !!((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true);
  const installState = () => (isStandalone() ? 'installed' : installEvt ? 'prompt' : UI.inClaude() ? 'preview'
    : /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : 'manual');
  function installCard() {
    if (installState() === 'installed' || D.safeLS.get(IHK)) return '';
    return `<div class="install-card"><span class="mark">${icon('cup')}</span><span class="grow"><b>Get the ${esc(set().name)} app</b><small>Order ahead and follow your token live.</small></span><button class="btn sm" data-act="install">${icon('install', 'sm')}Install</button><button class="x" data-act="hide-install" aria-label="Hide">${icon('x', 'sm')}</button></div>`;
  }
  function activeStrip() {
    const act = myOrders().filter(isActive);
    if (!act.length) return '';
    return `<div class="actives">${act.slice(0, 3).map(activeO).join('')}</div>`;
  }
  const activeO = (o) => { const [k, t] = stText(o); return `<button class="active-o ${k}" data-order="${esc(o.id)}"><span class="tok"><small>Token</small><b>${esc(o.token || '–')}</b></span><span class="grow"><b>${esc(t)}</b><small>${esc(whereOf(o))} · ${plural(items(o), 'item')} · ${D.money(o.total)}</small></span>${timer(o)}</button>`; };

  /* ---------- views ---------- */
  // the guest's initials, with their stamps (or points) under them like the reference's star count
  const meBtn = (cls = '') => { const n = starCount(); return `<button class="c-me ${cls}" data-act="account" aria-label="Your account${n != null ? `, ${starLabel(n)}` : ''}"><span class="c-avatar">${esc(UI.initials(me.name)) || icon('user')}</span>${n != null ? `<small class="c-star">${icon('star', 'fill')}${n}</small>` : ''}</button>`; };
  /* home, after the reference coffee app: a warm hero with the guest, the order type, orders and a call button,
     a banner and the search pill; category chips with a photo, then a row of dishes for every category */
  const HERO = ['overnight-oats', 'mousse', 'yogurt-bowl']; // three glasses on a board, like the reference's drinks
  // the dishes for the home and the search: the vegetarian filter and the sort applied, available dishes first
  function pool() {
    const list = shown().filter((d) => !vegOnly || d.veg);
    if (sortBy === 'low') list.sort((a, b) => a.price - b.price);
    else if (sortBy === 'high') list.sort((a, b) => b.price - a.price);
    else if (sortBy === 'fast') list.sort((a, b) => (a.prep || 99) - (b.prep || 99));
    const ok = (d) => (status(d).ok ? 0 : 1);
    return list.sort((a, b) => ok(a) - ok(b));
  }
  const best = (d) => (d.tags || []).includes('Bestseller');
  const hay = (d) => `${d.name} ${d.desc} ${d.category} ${(d.tags || []).join(' ')} ${d.inside || ''}${best(d) ? ' best seller' : ''}${d.was > d.price ? ' offer deal' : ''}`.toLowerCase();
  // every word typed has to appear in the dish's name, details, category or labels
  function findIn(text) { const words = String(text).toLowerCase().split(/\s+/).filter(Boolean); return pool().filter((d) => { const h = hay(d); return words.every((w) => h.includes(w)); }); }
  const pctOff = (d) => Math.round((1 - d.price / d.was) * 100);
  // a dish card: the photo on a white tile with a badge and the heart, then the name, size, price and a round plus
  function hcard(d) {
    const s = status(d), n = qty(d.id), fav = saved.includes(d.id), offer = d.was > d.price;
    const act = !s.ok ? `<span class="hc-off">${esc(s.short || s.label)}</span>` : n ? stepper(d.id, n, 'hc-step') : `<button class="hc-add" data-inc="${esc(d.id)}" aria-label="Add ${esc(d.name)}">${icon('plus')}</button>`;
    return `<article class="hc${s.ok ? '' : ' off'}">
      <div class="hc-box"><button class="hc-img" data-open="${esc(d.id)}" aria-label="${esc(d.name)}, see details">${Viewer.pic(d)}</button>
        ${best(d) ? '<span class="hc-badge best">Best seller</span>' : offer ? `<span class="hc-badge deal">${pctOff(d)}% off</span>` : ''}
        <button class="hc-fav" data-fav="${esc(d.id)}" aria-pressed="${fav}" aria-label="${fav ? 'Remove' : 'Save'} ${esc(d.name)}">${icon('heart', fav ? 'fill' : '')}</button></div>
      <button class="hc-n" data-open="${esc(d.id)}" tabindex="-1">${vmark(d.veg, D.isEgg(d))}<span>${esc(d.name)}</span></button>
      <div class="hc-s">${esc(d.size || d.category)}${s.ok && s.low ? ` · <b>Only ${s.portions} left</b>` : ''}</div>
      <div class="hc-f"><span class="hc-p"><b>${D.rupees(d.price)}</b>${offer ? `<s>${D.rupees(d.was)}</s>` : ''}</span>${act}</div>
    </article>`;
  }
  // a titled row of cards that scrolls sideways; "See all" opens the whole list
  const hsec = (title, list, see, key) => `<section class="h-sec"><div class="h-sec-h"><h2>${esc(title)}</h2>${see ? `<button class="h-see" ${see}>See all</button>` : ''}</div>
      <div class="h-row" data-hs="${esc(key || title)}">${list.map(hcard).join('')}</div></section>`;
  const homeCats = (list) => cats().filter((c) => list.some((d) => d.category === c));
  // category chips with a small photo of a dish from each; tapping the chosen one again shows every category
  function catChips() {
    const list = pool();
    return `<div class="h-cats" role="toolbar" aria-label="Categories" data-hs="cats">${homeCats(list).map((c) => {
      const ds = list.filter((d) => d.category === c), d = ds.find((x) => x.photo && best(x)) || ds.find((x) => x.photo) || ds[0];
      return `<button class="h-cat" data-cat="${esc(c)}" aria-pressed="${cat === c}"><span class="h-cat-i">${d ? Viewer.pic(d) : ''}</span><span>${esc(c)}</span></button>`;
    }).join('')}</div>`;
  }
  function homeList() {
    const list = pool();
    if (!list.length) return noMatch();
    if (cat !== 'All' && list.some((d) => d.category === cat)) {
      const ds = list.filter((d) => d.category === cat);
      return `<section class="h-sec"><div class="h-sec-h"><h2>${esc(cat)}</h2><button class="h-see" data-cat="All">All dishes</button></div><div class="h-grid">${ds.map(hcard).join('')}</div></section>`;
    }
    const groups = {};
    for (const d of list) (groups[d.category] = groups[d.category] || []).push(d);
    return homeCats(list).map((c) => hsec(c, groups[c].slice(0, 10), groups[c].length > 1 ? `data-cat="${esc(c)}"` : '', 'row-' + c)).join('');
  }
  // the order type, short, for the line over the guest's name
  const modeText = () => (cart.type === 'dine-in' ? (cart.table ? `Table ${cart.table}` : 'Dine-in') : cart.type === 'delivery' ? 'Delivery' : 'Takeaway');
  const callNo = () => String(set().phone || '').replace(/[^\d+]/g, '');
  // the hero's top row, as in the reference: the guest's picture, a greeting over their name, then orders and a call button
  function homeHead() {
    const dot = myOrders().some(isActive) || !!(me && D.stampOn(set()) && stc().ready);
    const av = me ? `<button class="h-av" data-act="account" aria-label="Your account">${esc(UI.initials(me.name)) || icon('user')}</button>`
      : `<button class="h-av out" data-act="signin" aria-label="Sign in">${icon('user')}</button>`;
    const call = atTable() ? `<button class="h-btn" data-act="call" aria-label="${tableCalls().length ? 'Staff are on the way. See your requests' : `Call staff to Table ${esc(cart.table)}`}" title="Call staff">${icon('phone')}${tableCalls().length ? '<i class="h-dot"></i>' : ''}</button>`
      : callNo() ? `<a class="h-btn" href="tel:${esc(callNo())}" aria-label="Call ${esc(set().name)}" title="Call us">${icon('phone')}</a>` : '';
    return `<header class="h-head">${av}
      <div class="h-who"><button class="h-mode" data-act="mode" aria-label="Order type: ${esc(whereLabel())}. Change"><span>${esc(multi() ? brName(B()) : greeting())} · ${esc(modeText())}</span>${icon('chevD', 'sm')}</button>
        <b class="h-name"><span>${esc(me ? me.name : set().name)}</span>${me ? `<i class="h-tick" title="Signed in">${icon('check')}</i>` : ''}</b></div>
      <a class="h-btn" href="#orders" aria-label="Your orders${dot ? ', something new' : ''}" title="Your orders">${icon('bell')}${dot ? '<i class="h-dot"></i>' : ''}</a>${call}
    </header>`;
  }
  function heroDishes() {
    const vis = shown().filter((d) => d.photo), pick = HERO.map((id) => vis.find((d) => d.id === id)).filter(Boolean);
    for (const d of vis) { if (pick.length >= 3) break; if (!pick.includes(d)) pick.push(d); }
    return pick;
  }
  // the banner: the café's line over three dishes on a board, then the stamp card and today's offer when there are any
  function heroBanner() {
    const s = set(), slides = [];
    slides.push(`<div class="h-slide"><span class="h-art">${heroDishes().map((d, i) => `<span class="h-dish d${i + 1}">${Viewer.pic(d, true)}</span>`).join('')}<i class="h-board"></i></span>
      <span class="h-copy"><span class="h-slogan"><span>Savour</span><em>the</em><span>moment</span></span></span></div>`);
    if (D.stampOn(s)) {
      const c = stc(), goal = c ? c.goal : D.stampGoal(s);
      const cap = !c ? `${D.stampRule(s)} Sign in to start your card.` : c.ready ? `Your reward is ready: ${lcFirst(s.stampReward || 'money off your order')}. Use it in your cart.`
        : `${c.stamps} of ${goal}. ${plural(goal - c.stamps, 'more stamp')} for ${s.stampReward ? lcFirst(s.stampReward) : 'a reward'}.`;
      slides.push(`<button class="h-slide" data-act="${me ? 'account' : 'signin'}"><span class="h-art"><span class="h-card">${stampDots(c ? (c.ready ? goal : c.stamps) : 0, goal, 'hero')}</span></span>
        <span class="h-copy"><span class="h-slogan"><span>Collect</span><em>your</em><span>stamps</span></span><small>${esc(cap)}</small></span></button>`);
    } else if (s.loyalty !== false) {
      slides.push(`<button class="h-slide" data-act="${me ? 'account' : 'signin'}"><span class="h-art"><span class="h-card pts"><b>${me ? pts().balance : '₹1'}</b><small>${me ? 'points' : 'off per point'}</small></span></span>
        <span class="h-copy"><span class="h-slogan"><span>Earn</span><em>your</em><span>points</span></span><small>1 point for every ₹${esc(s.earnPer)} you pay. ${me ? 'Use them for money off.' : 'Sign in with your phone.'}</small></span></button>`);
    }
    const deal = shown().find((d) => d.was > d.price && d.photo && status(d).ok);
    if (deal) {
      slides.push(`<button class="h-slide" data-open="${esc(deal.id)}"><span class="h-art"><span class="h-dish solo">${Viewer.pic(deal, true)}</span></span>
        <span class="h-copy"><span class="h-slogan"><span>Deal</span><em>of the</em><span>day</span></span><small>${esc(deal.name)} for ${D.rupees(deal.price)}, usually ${D.rupees(deal.was)}</small></span></button>`);
    }
    return `<div class="h-banner"><div class="h-slides" data-hs="hero">${slides.join('')}</div>${slides.length > 1 ? `<div class="h-dots" aria-hidden="true">${slides.map((x, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>` : ''}</div>`;
  }
  // the search pill suggests a dish people order a lot
  const searchHint = () => { const d = shown().find(best) || shown()[0]; return d ? `Search for ${d.name}…` : 'Search the menu'; };
  function homeView() {
    return `<div class="h-top">${homeHead()}${heroBanner()}</div>
      <div class="h-search"><button class="h-sb" data-act="search">${icon('search')}<span>${esc(searchHint())}</span></button><button class="h-filter" data-act="filter" aria-label="Filters" title="Filters"${vegOnly || sortBy !== 'menu' ? ' data-on="1"' : ''}>${icon('sliders')}</button></div>
      <div class="h-body">${modeNote()}${activeStrip()}${installCard()}${catChips()}<div id="c-list">${listHtml()}</div></div>`;
  }
  // the search screen: the field and Cancel, recent searches, then best sellers and offers; results as you type
  function searchView() {
    return `<div class="sx"><div class="sx-top"><label class="sx-in">${icon('search')}<input type="search" placeholder="Search..." value="${esc(q)}" data-in="q" aria-label="Search the menu" enterkeyhint="search" autocomplete="off"></label><button class="sx-cancel" data-act="search-cancel">Cancel</button></div>
      <div id="c-list" class="sx-body">${listHtml()}</div></div>`;
  }
  function searchList() {
    const t = q.trim();
    if (t) {
      const res = findIn(t);
      if (!res.length) return emptyBox('search', 'No dishes match', `Nothing on the menu matches “${t}”. Try another word.`);
      return `<div class="h-sec-h sx-res"><h2>${plural(res.length, 'dish', 'dishes')}</h2></div><div class="h-grid">${res.map(hcard).join('')}</div>`;
    }
    const rec = recent.length ? `<div class="sx-h"><h2>Recent searches</h2><button class="sx-clear" data-act="recent-clear">Clear all</button></div>
      <ul class="sx-rec">${recent.map((r) => `<li><button class="sx-r" data-recent="${esc(r)}">${icon('history')}<span>${esc(r)}</span></button><button class="sx-x" data-recent-x="${esc(r)}" aria-label="Remove ${esc(r)}">${icon('x')}</button></li>`).join('')}</ul>` : '';
    const list = pool(), top = list.filter(best), deals = list.filter((d) => d.was > d.price);
    const first = homeCats(list)[0], firstList = first ? list.filter((d) => d.category === first) : [];
    return rec + (top.length ? hsec('Best sellers', top, 'data-find="best seller"', 'sx-best') : '') + (deals.length ? hsec('On offer', deals, 'data-find="offer"', 'sx-deal') : '')
      + (!top.length && !deals.length && first ? hsec(first, firstList.slice(0, 10), `data-find="${esc(first)}"`, 'sx-first') : '');
  }
  function listHtml() {
    if (!S().ready) return loading();
    if (!shown().length) return emptyBox('utensils', 'The menu is being set up', 'Please ask the staff, or check back in a minute.');
    if (view === 'search') return searchList();
    if (view === 'menu' && layout() === 'phone') {
      const list = filtered();
      if (!list.length) return noMatch();
      const groups = {};
      for (const d of list) (groups[d.category] = groups[d.category] || []).push(d);
      return cats().filter((c) => groups[c]).map((c) => `<section class="msec"><div class="sec-h"><h2>${esc(c)}</h2><span>${groups[c].filter((d) => status(d).ok).length} of ${groups[c].length} available</span></div><div class="mlist">${groups[c].map(mrow).join('')}</div></section>`).join('');
    }
    return homeList();
  }
  function menuView() {
    return `<header class="c-ph">${wordmark('Menu')}${me ? meBtn('sm') : acctBtn('sm')}</header>
      <div class="menu-tools"><div class="row"><label class="c-search light">${icon('search')}<input type="search" placeholder="Search the menu" value="${esc(q)}" data-in="q" aria-label="Search the menu" enterkeyhint="search"></label>
        <button class="vchip" data-act="veg" aria-pressed="${vegOnly}">${vmark(true)}Veg</button></div>${chips()}</div>
      <div class="c-wrap">${modeNote()}<div id="c-list">${listHtml()}</div></div>`;
  }
  function savedView() {
    const list = shown().filter((d) => saved.includes(d.id));
    return `${pageHead('Saved dishes', layout() === 'phone')}<div class="c-wrap">${list.length ? `<div class="pgrid">${list.map(card).join('')}</div>`
      : emptyBox('heart', 'Nothing saved yet', 'Tap the heart on a dish to keep it here for next time.', '<a class="btn" href="#home">Browse the menu</a>')}</div>`;
  }
  const pageHead = (t, back) => `<header class="c-ph">${back ? `<a class="c-back" href="#home" aria-label="Back to the menu">${icon('back')}</a>` : ''}<h1>${esc(t)}</h1></header>`;

  /* tablet and desktop: the menu panel, the order panel and a glass dock of round buttons */
  function rail(v) {
    const act = myOrders().some(isActive), n = starCount(), on = (k) => (v === k ? ' on' : '');
    const btn = (k, ic, l, extra = '') => `<a class="r-btn${on(k)}" href="#${k}" aria-label="${l}" title="${l}" ${v === k ? 'aria-current="page"' : ''}>${icon(ic, v === k && k === 'home' ? 'fill' : '')}${extra}</a>`;
    const you = me ? `<a class="r-me${on('account')}" href="#account" aria-label="Your account${n != null ? `, ${starLabel(n)}` : ''}" title="Your account" ${v === 'account' ? 'aria-current="page"' : ''}><span class="c-avatar">${esc(UI.initials(me.name)) || icon('user')}</span>${n != null ? `<small class="c-star">${icon('star', 'fill')}${n}</small>` : ''}</a>`
      : `<button class="r-me" data-act="signin" aria-label="Sign in" title="Sign in"><span class="r-btn">${icon('user')}</span><small>Sign in</small></button>`;
    return `<aside class="c-rail" aria-label="${esc(set().name)}">
      <a class="r-brand" href="#home" aria-label="${esc(set().name)}, menu" title="${esc(set().name)}"><span class="mark">${icon('cup')}</span></a>
      <nav class="r-dock" aria-label="Your account">${btn('orders', 'bell', 'Your orders', act ? '<i class="nd"></i>' : '')}${you}${btn('saved', 'heart', 'Saved dishes')}${installState() !== 'installed' ? `<button class="r-btn" data-act="install" aria-label="Install the app" title="Install the app">${icon('install')}</button>` : ''}${btn('home', 'home', 'Menu')}</nav>
    </aside>`;
  }
  // what this order earns, for the grey band under the bill; a guest who is not signed in taps it to sign in
  function earnLine(b) {
    const s = set(), parts = []; let gap = '';
    if (D.stampOn(s)) { const n = D.stampsFor(b.total, s), g = D.stampGap(b.total, s); if (n) parts.push(plural(n, 'stamp')); else if (g) gap = `Add ${D.money(g)} more to earn a stamp`; }
    if (s.loyalty !== false) { const e = D.earnFor(b.total, s); if (e) parts.push(plural(e, 'point')); }
    if (!parts.length) return gap ? { text: gap } : null;
    return me ? { text: `You’ll earn ${parts.join(' and ')}` } : { text: `Sign in to earn ${parts.join(' and ')}`, signin: true };
  }
  const whereShort = () => (cart.type === 'dine-in' ? (cart.table ? `Table ${cart.table} · Dine-in` : 'Dine-in · choose your table')
    : cart.type === 'delivery' ? `Delivery · ${addrShort(cart.addr) || 'add your address'}` : `Takeaway · ${+cart.pickup ? `pick up in ${cart.pickup} min` : 'pick up when ready'}`);
  const modeIc = () => (cart.type === 'dine-in' ? 'dine' : cart.type === 'delivery' ? 'scooter' : 'takeaway');
  // the order panel: the order on a paper receipt, the bill card with payment, and what the order earns under it
  function panel() {
    const lines = cartLines(), act = myOrders().filter(isActive);
    const head = `<div class="op-h"><div class="grow"><h2>${lines.length ? 'Current order' : 'Your order'}</h2><button class="op-where" data-act="mode" aria-label="Order type: ${esc(whereShort())}. Change">${icon(modeIc(), 'sm')}<span>${esc(whereShort())}</span>${icon('chevD', 'sm')}</button></div>${lines.length ? `<span class="op-n">${plural(count(), 'item')}</span><button class="btn xs ghost" data-act="clear-cart">Clear</button>` : ''}</div>`;
    if (!lines.length) return `${head}${act.length ? `<div class="op-act">${act.map(activeO).join('')}</div>` : ''}<div class="op-empty"><span class="op-ill">${icon('bag')}</span><b>No dishes yet</b><span>Tap a dish to add it to your order.</span></div>`;
    const p = cartParts(), e = earnLine(cartBill());
    const foot = !e ? '' : e.signin ? `<button class="op-earn" data-act="signin">${icon('star', 'fill sm')}<span>${esc(e.text)}</span>${icon('chevR', 'sm')}</button>` : `<p class="op-earn">${icon('star', 'fill sm')}<span>${esc(e.text)}</span></p>`;
    return `${head}
      <div class="op-paper"><div class="op-rh">${wordmark(set().tagline || '', 'b')}<small>${esc(D.dateLong(Date.now()))}</small></div><div class="op-lines clines">${p.list}</div></div>
      <div class="op-bottom"><div class="op-card">${p.loyal}${p.bill}</div>${foot}</div>`;
  }

  /* cart: shared by the phone page and the tablet order panel */
  function cline(l) {
    const d = X().menuById[l.id], s = d ? status(d) : { ok: false, label: 'No longer on the menu' };
    return `<div class="cline">
      <span class="cl-img">${Viewer.pic(d || l)}</span>
      <div class="cl-b"><div class="cl-n">${vmark(l.veg, D.isEgg(d))}<span>${esc(l.name)}</span></div>
        ${l.ex.length ? `<div class="cl-x">${esc(l.ex.map((x) => x.name).join(', '))}</div>` : ''}
        ${!s.ok ? `<div class="cl-bad">${esc(s.label)}. Remove it to continue.</div>` : ''}
        <button class="cl-note" data-note="${esc(l.key)}">${l.note ? `${icon('edit', 'sm')}${esc(l.note)}` : `${icon('plus', 'sm')}Note for the kitchen`}</button>
        <div class="cl-f"><b class="money">${D.money(Math.round(l.price * 100) * l.qty)}</b><div class="stepper sm"><button data-ldec="${esc(l.key)}" aria-label="One less">${icon('minus', 'sm')}</button><span>${l.qty}</span><button data-linc="${esc(l.key)}" aria-label="One more">${icon('plus', 'sm')}</button></div></div></div></div>`;
  }
  const lcFirst = (t) => String(t).charAt(0).toLowerCase() + String(t).slice(1);
  // columns for a card of n stamps: one row up to 6, else two or more even rows
  const stCols = (n) => (n <= 6 ? n : Math.ceil(n / Math.ceil(n / 6)));
  const stampDots = (n, goal, cls = '') => `<span class="st-dots ${cls}" style="--cols:${stCols(goal)}" aria-hidden="true">${Array.from({ length: goal }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
  // the stamp card in the cart: the reward switch, what this order earns, and how much more earns a stamp
  function stampRow(b) {
    const s = set(); if (!D.stampOn(s)) return '';
    const earn = D.stampsFor(b.total, s), gap = D.stampGap(b.total, s);
    const more = gap ? `Add ${D.money(gap)} more to earn ${earn ? 'another' : 'a'} stamp` : '';
    if (!me) return `<button class="pts-row st-row" data-act="signin">${icon('stamp')}<span class="grow"><b>${earn ? `This order earns ${plural(earn, 'stamp')}` : 'Collect stamps on your orders'}</b><small>${more ? `${more}. ` : ''}Sign in with your phone number to keep your card.</small></span>${icon('chevR', 'sm')}</button>`;
    const c = stc(); let out = '';
    if (c.ready) out += `<label class="pts-row st-row rew">${icon('gift')}<span class="grow"><b>Use your reward, up to ${D.rupees(s.stampValue)} off</b><small>${esc(s.stampReward || 'Your stamp card is full')}${c.ready > 1 ? ` · ${c.ready} rewards ready` : ''}</small></span><span class="switch"><input type="checkbox" data-usereward ${cart.useReward ? 'checked' : ''} aria-label="Use your reward"></span></label>`;
    const after = c.stamps + earn;
    const sub = earn ? (after >= c.goal ? 'That fills your card. The reward is yours once you pay.' : `${after} of ${c.goal} on your card once you pay.`) + (more ? ` ${more}.` : '') : `You have ${c.stamps} of ${c.goal} stamps.`;
    out += `<div class="pts-row st-row">${icon('stamp')}<span class="grow"><b>${earn ? `This order earns ${plural(earn, 'stamp')}` : esc(more || 'No stamp on this order')}</b><small>${esc(sub)}</small></span>${stampDots(Math.min(c.goal, after), c.goal, 'sm')}</div>`;
    return out;
  }
  function pointsRow(b) {
    const s = set(); if (s.loyalty === false) return '';
    const earn = D.earnFor(b.total, s);
    if (!me) return `<button class="pts-row" data-act="signin">${icon('ticket')}<span class="grow"><b>Earn ${earn} point${earn === 1 ? '' : 's'} on this order</b><small>Sign in with your phone number</small></span>${icon('chevR', 'sm')}</button>`;
    const p = pts(), can = D.redeemable(p.balance, b.sub, s);
    if (!can) return `<div class="pts-row">${icon('ticket')}<span class="grow"><b>You have ${p.balance} point${p.balance === 1 ? '' : 's'}</b><small>${p.balance < (s.minRedeem || 0) ? `Use them from ${esc(s.minRedeem)} points.` : 'Points pay up to half the item total.'} This order earns ${earn}.</small></span></div>`;
    return `<label class="pts-row">${icon('ticket')}<span class="grow"><b>Use ${can} points, save ${D.rupees(can)}</b><small>You have ${p.balance}. This order earns ${earn} more.</small></span><span class="switch"><input type="checkbox" data-usepts ${cart.usePts ? 'checked' : ''} aria-label="Use points"></span></label>`;
  }
  const sumRows = (b) => `<div><span>Item total</span><span>${D.money(b.sub, true)}</span></div>
    ${D.discParts(b).map(([t, v]) => `<div class="good"><span>${esc(t)}</span><span>−${D.money(v, true)}</span></div>`).join('')}
    ${b.fee ? `<div><span>Delivery charge</span><span>${D.money(b.fee, true)}</span></div>` : b.freeDel ? '<div class="good"><span>Delivery</span><span>Free</span></div>' : ''}
    ${b.incl ? `<div class="sub"><span>Includes GST ${b.rate}%</span><span>${D.money(b.cgst + b.sgst, true)}</span></div>` : `<div class="sub"><span>CGST ${b.rate / 2}%</span><span>${D.money(b.cgst, true)}</span></div><div class="sub"><span>SGST ${b.rate / 2}%</span><span>${D.money(b.sgst, true)}</span></div>`}
    ${b.round ? `<div class="sub"><span>Round off</span><span>${b.round > 0 ? '+' : '−'}${D.money(Math.abs(b.round), true)}</span></div>` : ''}
    <div class="tot"><span>To pay</span><span>${D.money(b.total)}</span></div>`;
  const PAYNOTE = { counter: 'Pay with cash, UPI or card at the counter when your order is ready.', upi: 'Pay now with any UPI app. The staff confirm it.', card: 'Card payments run in test mode for now.', delivery: 'Pay with cash or UPI when your order arrives.' };
  const pm = (k, ic, t) => `<button class="pm" role="radio" aria-checked="${payMethod === k}" data-pm="${k}">${icon(ic)}<span>${t}</span></button>`;
  const fmtKm = (km) => `${km < 10 ? Math.max(0.1, Math.round(km * 10) / 10).toFixed(1) : Math.round(km)} km`;
  // the line under the delivery address: how far, the charge and when it is free
  function delLine(b, r) {
    const s = set(), free = Number(s.deliveryFree) || 0, parts = [];
    if (r && r.km != null) parts.push(`About ${fmtKm(r.km)} away`);
    parts.push(b.fee ? `Delivery ${D.money(b.fee)}${free ? `, free from ${D.rupees(free)}` : ''}` : 'Free delivery');
    return parts.join(' · ');
  }
  // the café's pages on the delivery apps, for guests who prefer them
  function platformLinks(cls = '') {
    const s = set(), list = [['zomatoUrl', 'Zomato', 'zo'], ['swiggyUrl', 'Swiggy', 'sw']].filter(([k]) => /^https?:\/\//i.test(String(s[k] || '').trim()));
    if (!list.length) return '';
    return `<div class="plat ${cls}"><span class="plat-t">Or order on a delivery app</span><div class="plat-row">${list.map(([k, n, c]) => `<a class="plat-b ${c}" href="${esc(String(s[k]).trim())}" target="_blank" rel="noopener"><i></i>${n}${icon('ext', 'sm')}</a>`).join('')}</div></div>`;
  }
  function cartParts() {
    const lines = cartLines(), b = cartBill(), s = set();
    const bad = lines.filter((l) => { const d = X().menuById[l.id]; return !d || !status(d).ok; }).length;
    const online = cart.type !== 'dine-in', del = cart.type === 'delivery', what = del ? 'Delivery' : 'Takeaway';
    const closed = online && s.takeaway !== false && !D.openState(s).open, paused = (s.takeaway === false && online) || closed;
    const noDel = del && !delOn(), r = del ? D.reach(s, cart.addr) : null, far = !!(r && !r.ok);
    const min = del ? D.deliveryMin(s) : 0, short = del && b.sub < min;
    const top = `<div class="seg full" role="group" aria-label="Order type"><button data-type="dine-in" aria-pressed="${cart.type === 'dine-in'}">${icon('dine', 'sm')}Dine-in</button><button data-type="takeaway" aria-pressed="${cart.type === 'takeaway'}">${icon('takeaway', 'sm')}Takeaway</button>${delOn() || del ? `<button data-type="delivery" aria-pressed="${del}">${icon('scooter', 'sm')}Delivery</button>` : ''}</div>
      ${multi() ? `<button class="where-row" data-act="branch">${icon('store')}<span class="grow"><b>${esc(brName(B()))}</b><small>${esc(shortAddr(s.address) || 'Your order goes to this branch')}</small></span><span class="link">Change</span></button>` : ''}
      ${cart.type === 'dine-in' ? `<button class="where-row" data-act="table">${icon('table')}<span class="grow"><b>${cart.table ? `Table ${esc(cart.table)}` : 'Choose your table'}</b><small>We bring the order to your table</small></span><span class="link">Change</span></button>`
        : del ? `<button class="where-row" data-act="addr">${icon('pin')}<span class="grow"><b>${D.addrOk(cart.addr) ? esc(addrShort(cart.addr)) : 'Add your delivery address'}</b><small>${esc(delLine(b, r))}</small></span><span class="link">${D.addrOk(cart.addr) ? 'Change' : 'Add'}</span></button>${far ? platformLinks('in-cart') : ''}`
        : `<label class="where-row">${icon('clock')}<span class="grow"><b>Pick up at the counter</b><small>We alert you when it’s ready</small></span><select class="in sm" data-pickup aria-label="Pick-up time">${[0, 15, 30, 45, 60].map((m) => `<option value="${m}" ${+cart.pickup === m ? 'selected' : ''}>${m ? `In ${m} min` : 'When ready'}</option>`).join('')}</select></label>`}`;
    const loyal = `${stampRow(b)}${pointsRow(b)}`, bill = `<div class="sum">${sumRows(b)}</div>
      <p class="fine">${b.incl ? 'Prices include GST.' : `GST ${b.rate}% is added to menu prices.`} No service charge is added.</p>
      <div class="paym${del ? ' del' : ''}" role="radiogroup" aria-label="Payment">${del ? pm('counter', 'cash', 'On delivery') : pm('counter', 'store', 'At counter')}${pm('upi', 'upi', 'UPI')}${pm('card', 'card', 'Card')}</div>
      <p class="fine pay-note">${PAYNOTE[del && payMethod === 'counter' ? 'delivery' : payMethod]}</p>
      ${paused ? `<p class="cl-bad">${closed ? `${esc(D.openLabel(s))}. ${what} orders open again then.` : `${what} orders are paused right now.`}</p>` : ''}
      ${noDel ? '<p class="cl-bad">We are not delivering right now. Choose takeaway instead.</p>' : ''}
      ${short && !noDel ? `<p class="cl-bad">Delivery starts at ${D.money(min)} of dishes. Add ${D.money(min - b.sub)} more.</p>` : ''}
      ${far && !noDel ? `<p class="cl-bad">You are about ${fmtKm(r.km)} away. We deliver within ${fmtKm(r.max)}.</p>${(() => { const alt = deliversTo(cart.addr); return alt ? `<button class="btn sm ghost block" data-brp="${esc(alt.id)}">${icon('store', 'sm')}Order from ${esc(alt.name)}, it delivers to you</button>` : ''; })()}` : ''}
      <button class="btn lg block place" data-act="place" ${bad || paused || noDel || short || far ? 'disabled' : ''}>${bad ? 'Remove unavailable dishes' : `<span>Place order</span><b>${D.money(b.total)}</b>`}</button>`;
    return { top, list: lines.map(cline).join(''), loyal, bill, bottom: loyal + bill };
  }
  function cartView() {
    const head = pageHead('Your cart', true);
    if (!cartLines().length) return `${head}<div class="c-wrap">${activeStrip()}${emptyBox('bag', 'Your cart is empty', 'Add something tasty from the menu.', '<a class="btn" href="#home">Browse the menu</a>')}</div>`;
    const p = cartParts();
    return `${head}<div class="c-wrap cartpage">${p.top}<div class="clines">${p.list}</div><a class="addmore" href="#${layout() === 'phone' ? 'menu' : 'home'}">${icon('plus', 'sm')}Add more dishes</a>${p.bottom}</div>`;
  }

  /* orders and tracking */
  const STEPS = [['new', 'Placed'], ['preparing', 'Accepted'], ['ready', 'Ready'], ['served', 'Done']];
  function trackCard(o, inSheet) {
    const [k, t] = stText(o);
    const idx = o.status === 'cancelled' ? -1 : Math.max(0, STEPS.findIndex((s) => s[0] === o.status));
    const label = (s) => (s[0] === 'served' ? doneWord(o) : s[0] === 'ready' && o.type === 'delivery' ? 'On the way' : s[1]);
    const running = !untilOf(o);
    return `<article class="track ${k}"${inSheet ? '' : ` data-order="${esc(o.id)}" role="button" tabindex="0" aria-label="Order ${esc(o.id)}, token ${esc(o.token || '')}"`}>
      <div class="tk">
        <div class="tk-num"><small>Token</small><b>${esc(o.token || '–')}</b></div>
        <div class="tk-st"><span class="st-pill ${k}">${esc(t)}</span><div class="tk-time">${icon('timer', 'sm')}${timer(o, 'tk-clock')}<small>${o.status === 'cancelled' ? '' : o.status === 'new' ? 'waiting' : running ? 'since accepted' : 'to prepare'}</small></div><small class="tk-where">${esc(whereOf(o))} · ${esc(o.id)}</small></div>
      </div>
      ${o.status === 'cancelled' ? '' : `<ol class="steps">${STEPS.map((s, i) => `<li class="${i < idx || (i === idx && o.status === 'served') ? 'done' : i === idx ? 'now' : ''}"><i></i><span>${label(s)}</span></li>`).join('')}</ol>`}
      <p class="tk-msg">${esc(msgOf(o))}</p>
    </article>`;
  }
  function orow(o) {
    const [k, t] = stText(o);
    return `<button class="orow" data-order="${esc(o.id)}"><span class="orow-l"><b>${esc(o.id)}${o.token ? ` · Token ${esc(o.token)}` : ''}</b><small>${esc(when(o.createdAt))} · ${esc(whereOf(o))} · ${plural(items(o), 'item')}</small>${o.rating ? rated(o) : ''}</span><span class="orow-r"><b class="money">${D.money(o.total)}</b><span class="st-pill ${k}">${esc(t)}</span></span></button>`;
  }
  function ordersView() {
    const list = myOrders(), act = list.filter(isActive), past = list.filter((o) => !isActive(o)), r = toRate();
    return `${pageHead('Your orders', layout() === 'phone')}<div class="c-wrap">
      ${act.length ? `<h2 class="sec-t">In progress</h2><div class="tracks">${act.map((o) => trackCard(o, false)).join('')}</div>` : ''}
      ${atTable() ? `<button class="nudge" data-act="call">${icon('service')}<span class="grow"><b>${tableCalls().length ? 'Staff are on the way' : `Need anything at Table ${esc(cart.table)}?`}</b><small>Call a server, ask for the bill or for water</small></span>${icon('chevR', 'sm')}</button>` : ''}
      ${r ? rateCard(r, `How was token ${r.token || r.id}?`) : ''}
      ${past.length ? `<h2 class="sec-t">Past orders</h2><div class="olist">${past.slice(0, 40).map(orow).join('')}</div>` : ''}
      ${list.length ? '' : emptyBox('receipt', 'No orders yet', 'Your token, live status and bills show up here after you order.', '<a class="btn" href="#home">Browse the menu</a>')}
      ${me ? '' : `<button class="nudge" data-act="signin">${icon('user')}<span class="grow"><b>Sign in to see your orders on any phone</b><small>${D.stampOn(set()) ? 'And collect a stamp on your orders' : 'And earn points on every order'}</small></span>${icon('chevR', 'sm')}</button>`}
    </div>`;
  }

  /* account */
  const signinFields = () => `
    <label class="field"><span>Your name</span><input class="in" name="name" autocomplete="name" maxlength="40" placeholder="Only needed the first time"></label>
    <label class="field"><span>Mobile number</span><span class="in-pre"><b>+91</b><input class="in" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" placeholder="98765 43210"></span></label>
    <label class="field"><span>4-digit PIN</span><input class="in pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="4" placeholder="••••"></label>
    <p class="field-err" data-err role="alert"></p>
    <button class="btn lg block" type="submit">Continue</button>
    <p class="fine">New here? This creates your account with that PIN. Next time, use the same number and PIN. You won’t be asked for the PIN again on this phone.</p>`;
  const notifyState = () => (!UI.canNotify() ? 'unsupported' : Notification.permission);
  function accountRows() {
    const inst = installState(), ns = notifyState();
    const row = (attrs, ic, t, sub) => { const tag = attrs.startsWith('href') ? 'a' : 'button'; return `<${tag} class="rowlink" ${attrs}>${icon(ic)}<span class="grow"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span>${icon('chevR', 'sm')}</${tag}>`; };
    return `<div class="rows">
      ${row('href="#orders"', 'receipt', 'Your orders', 'Tokens, live status and bills')}
      ${row('href="#saved"', 'heart', 'Saved dishes', saved.length ? plural(saved.length, 'dish', 'dishes') : 'Tap the heart on any dish')}
      ${multi() ? row('data-act="branch"', 'store', 'Branch', esc(`${brName(B())}${set().address ? ` · ${shortAddr(set().address)}` : ''}`)) : ''}
      ${row('data-act="mode"', modeIc(), 'Order type', esc(whereLabel()))}
      ${inst !== 'installed' ? row('data-act="install"', 'install', 'Install the app', 'Order ahead from your home screen') : ''}
      ${ns !== 'unsupported' ? row('data-act="notify"', 'bell', 'Order alerts', ns === 'granted' ? 'On for this phone' : ns === 'denied' ? 'Blocked in your browser settings' : 'Get an alert when your order is ready') : ''}
      ${row('data-act="about"', 'store', 'About the café', esc(set().address))}
    </div>`;
  }
  function stampCard() {
    const s = set(); if (!D.stampOn(s) || !me) return '';
    const c = stc(), left = c.goal - c.stamps;
    return `<div class="st-card"><div class="st-top"><div class="grow"><small>Your stamp card</small><b>${c.stamps} <span>of ${c.goal}</span></b>
        <span class="st-sum">${c.ready ? `${plural(c.ready, 'reward')} ready. Turn it on in your cart.` : `${plural(left, 'more stamp')} for your reward`}${c.pending ? ` · ${plural(c.pending, 'stamp')} after payment` : ''}</span></div><span class="st-ic">${icon(c.ready ? 'gift' : 'stamp')}</span></div>
      <div class="st-grid" style="--cols:${stCols(c.goal)}" role="img" aria-label="${c.stamps} of ${c.goal} stamps">${Array.from({ length: c.goal }, (_, i) => `<span class="${i < c.stamps ? 'on' : i === c.goal - 1 ? 'gift' : ''}">${i < c.stamps ? icon('cup', 'sm') : i === c.goal - 1 ? icon('gift', 'sm') : i + 1}</span>`).join('')}</div>
      <p>${esc(D.stampRule(s))} Fill all ${c.goal} for ${esc(s.stampReward ? lcFirst(s.stampReward) : `${D.rupees(s.stampValue)} off`)}.${c.expires ? ` Visit before ${esc(D.dateShort(c.expires))} to keep your stamps.` : ''}</p></div>`;
  }
  function accountView() {
    const s = set(), back = layout() === 'phone', staff = '<p class="staff-link"><a href="#staff">Café staff sign-in</a></p>';
    if (!me) {
      return `${pageHead('Account', back)}<div class="c-wrap acc"><div class="acc-hero"><span class="mark lg">${icon('cup')}</span><h2>Sign in to ${esc(s.name)}</h2><p>Order ahead for takeaway, follow your token live, keep every bill and ${D.stampOn(s) ? 'collect stamps for rewards' : 'earn points'}.</p>
        <form class="signin" data-signin novalidate>${signinFields()}</form></div>${accountRows()}${staff}</div>`;
    }
    const p = pts();
    return `${pageHead('Account', back)}<div class="c-wrap acc">
      <div class="acc-card"><span class="avatar">${esc(UI.initials(me.name)) || icon('user')}</span><span class="grow"><b>${esc(me.name || 'Guest')}</b><small>${esc(D.fmtPhone(me.phone))}</small></span><button class="btn xs ghost" data-act="signout">${icon('logout', 'sm')}Sign out</button></div>
      ${stampCard()}
      ${s.loyalty !== false ? `<div class="pts-card"><div class="grow"><small>Your points</small><b>${p.balance}</b><span>${p.balance ? `Worth ${D.rupees(p.balance)} off` : 'Start earning today'}${p.pending ? ` · ${p.pending} more after payment` : ''}</span></div><span class="pts-ic">${icon('ticket')}</span><p>1 point for every ₹${esc(s.earnPer)} you pay. Use ${esc(s.minRedeem)} or more to save on an order.</p></div>` : ''}
      ${accountRows()}${staff}</div>`;
  }

  /* ---------- render ---------- */
  function bnav(v) {
    const n = count(), act = myOrders().some(isActive);
    const it = (k, ic, l, extra = '') => `<a href="#${k}" class="${v === k ? 'on' : ''}" ${v === k ? 'aria-current="page"' : ''}>${icon(ic, v === k && k === 'home' ? 'fill' : '')}<span>${l}</span>${extra}</a>`;
    return `<nav class="c-bnav" aria-label="Main">${it('home', 'home', 'Home')}${it('menu', 'explore', 'Menu')}${it('cart', 'bag', 'Cart', n ? `<b class="nb">${n}</b>` : '')}${it('orders', 'receipt', 'Orders', act ? '<i class="nd"></i>' : '')}${it('account', 'user', me ? 'Account' : 'Sign in')}</nav>`;
  }
  function cartbar(v, L) {
    const n = count();
    if (!n || L === 'wide' || (L === 'phone' && !['home', 'menu', 'saved', 'search'].includes(v)) || (L === 'tab' && v === 'cart')) return '';
    const b = cartBill();
    return `<a class="c-cartbar" href="#cart"><span class="cb-n">${n}</span><span class="grow"><b>View cart</b><small>${D.money(b.sub)}${b.incl ? ', GST included' : ' plus GST'}</small></span>${icon('arrowR')}</a>`;
  }
  function render(keep) {
    if (!root) return;
    const L = layout();
    let v = view;
    if (L === 'wide' && v === 'cart') v = 'home';
    if (L !== 'phone' && v === 'menu') v = 'home';
    const y = window.scrollY, same = keep || (v === lastView && L === lastLayout);
    lastView = v; lastLayout = L;
    const views = { home: homeView, menu: menuView, cart: cartView, orders: ordersView, account: accountView, saved: savedView, search: searchView };
    const body = (views[v] || views.home)();
    const hs = {}; for (const el of $$('[data-hs]', root)) hs[el.dataset.hs] = el.scrollLeft;
    root.innerHTML = `<div class="capp ${L}" data-view="${v}"><div class="c-main">${body}</div>${L === 'wide' ? `<aside class="c-order${view === 'cart' ? ' focus' : ''}" aria-label="Your order">${panel()}</aside>` : ''}${L === 'phone' ? '' : rail(v)}${cartbar(v, L)}${L === 'phone' ? bnav(v) : ''}</div>`;
    if (same) for (const el of $$('[data-hs]', root)) if (hs[el.dataset.hs]) el.scrollLeft = hs[el.dataset.hs];
    heroDots();
    window.scrollTo(0, same ? y : 0);
  }
  // the banner's dots follow the slide in view
  function heroDots() {
    const sl = $('.h-slides', root), dots = $$('.h-dots i', root); if (!sl || !dots.length) return;
    const i = Math.round(sl.scrollLeft / Math.max(1, sl.clientWidth));
    dots.forEach((d, k) => d.classList.toggle('on', k === i));
  }
  // keep typing smooth: while the search box has focus only the list and counters change
  function refresh() {
    if (!root || !document.body.classList.contains('c-mode')) return;
    const a = document.activeElement;
    if (a && root.contains(a) && a.matches('[data-in=q]')) {
      const list = $('#c-list', root); if (list) { const hs = {}; for (const el of $$('[data-hs]', list)) hs[el.dataset.hs] = el.scrollLeft; list.innerHTML = listHtml(); for (const el of $$('[data-hs]', list)) if (hs[el.dataset.hs]) el.scrollLeft = hs[el.dataset.hs]; }
      const op = $('.c-order', root); if (op) op.innerHTML = panel();
      const nav = $('.c-bnav', root); if (nav) nav.outerHTML = bnav(lastView);
      const cb = $('.c-cartbar', root), nb = cartbar(lastView, lastLayout);
      if (cb) cb.outerHTML = nb || ''; else if (nb) $('.capp', root).insertAdjacentHTML('beforeend', nb);
      return;
    }
    render(true);
  }

  /* ---------- sheets ---------- */
  const sheetish = () => layout() === 'phone';
  function dishSheet(id) {
    const d = X().menuById[id]; if (!d || !D.visible(d)) return;
    let n = 1, note = '', ex = [], view = d.photo ? 'photo' : '3d';
    const m = modal({
      title: d.name, cls: 'dish-sheet', sheet: sheetish(), wide: !sheetish(), back: true, bare: true, foot: '',
      body: `<div class="ds"><div class="ds-stage" data-view="${view}">
          ${d.photo ? `<img class="ds-photo" src="${esc(Viewer.photoSrc(d.photo, true))}" alt="${esc(d.name)}">` : ''}
          ${d.model ? `<div class="stage" data-stage="detail" role="img" aria-label="${esc(d.name)} in 3D"></div>` : ''}
          <button class="ds-fav" data-dfav aria-label="Save this dish"></button>
          ${d.model ? `<div class="ds-tools">${d.photo ? `<div class="seg ds-seg" role="group" aria-label="Picture"><button data-view="photo" aria-pressed="true">${icon('image', 'sm')}Photo</button><button data-view="3d" aria-pressed="false">${icon('rotate', 'sm')}3D</button></div>` : `<span class="ds-hint">${icon('rotate', 'sm')}Drag to turn</span>`}<button class="btn sm vrbtn" data-vr>${icon('vr', 'sm')}View in VR</button></div>` : ''}</div>
        <div class="ds-info" data-info></div></div>`,
      onClose: () => { if (openSheet === m) openSheet = null; if (VR.isOpen()) VR.close(); if (d.model) Viewer.unmount($('[data-stage=detail]', m.el)); },
    });
    openSheet = m;
    // dishes with a photo open on the photo; 3D (when the dish has a model) is one tap away
    const mount3d = () => { if (!d.model || view !== '3d') return; const c = Viewer.mount($('[data-stage=detail]', m.el), Viewer.studio({ key: d.model, fit: 0.92, el: 0.5, table: true })); if (!c) $('.ds-stage', m.el).classList.add('no3d'); };
    const setView = (v) => {
      view = v; const st = $('.ds-stage', m.el); st.dataset.view = v;
      $$('[data-view]', st).forEach((b) => b.matches('button') && b.setAttribute('aria-pressed', b.dataset.view === v));
      if (v === '3d') mount3d(); else Viewer.unmount($('[data-stage=detail]', m.el));
    };
    const foot = () => {
      const s = status(d), unit = D.lineUnit(d, ex);
      m.foot.innerHTML = s.ok ? `<div class="stepper lg"><button data-sdec aria-label="One less">${icon('minus')}</button><span>${n}</span><button data-sinc aria-label="One more">${icon('plus')}</button></div><button class="btn lg grow add-to" data-sadd><span>Add to cart</span><b>${D.money(Math.round(unit * 100) * n)}</b></button>`
        : '<button class="btn ghost block" data-sclose>Close</button>';
    };
    const draw = () => {
      const s = status(d), fav = saved.includes(d.id), offer = d.was > d.price, r = reserve();
      const facts = [d.kcal ? ['flame', `${d.kcal} kcal`] : null, d.prep ? ['clock', `${d.prep} min`] : null, d.size ? ['cup', d.size] : null, d.from && d.to ? ['timer', `${D.hm(d.from)} to ${D.hm(d.to)}`] : null].filter(Boolean);
      $('[data-info]', m.el).innerHTML = `
        <div class="ds-head"><div class="grow"><div class="ds-cat">${vmark(d.veg, D.isEgg(d))}<span>${d.veg ? 'Vegetarian' : D.isEgg(d) ? 'Contains egg' : 'Non-vegetarian'} · ${esc(d.category)}</span></div><h2 class="ds-name">${esc(d.name)}</h2></div>
          <div class="ds-price">${D.rupees(d.price)}${offer ? `<s>${D.rupees(d.was)}</s>` : ''}</div></div>
        ${(d.tags || []).length ? `<div class="ds-tags">${d.tags.map((t) => `<span class="tagc ${t === 'Bestseller' ? 'best' : ''}">${t === 'Bestseller' ? icon('star', 'fill sm') : ''}${esc(t)}</span>`).join('')}</div>` : ''}
        ${facts.length ? `<div class="ds-facts">${facts.map(([ic, t]) => `<span>${icon(ic, 'sm')}${esc(t)}</span>`).join('')}</div>` : ''}
        ${d.desc ? `<p class="ds-desc">${esc(d.desc)}</p>` : ''}
        ${d.inside ? `<div class="ds-sec"><h3>What’s inside</h3><p>${esc(d.inside)}</p></div>` : ''}
        <div class="ds-sec"><h3>Allergens</h3>${(d.allergens || []).length ? `<div class="ds-alg">${d.allergens.map((a) => `<span>${esc(a)}</span>`).join('')}</div>` : '<p>None of the common allergens. Ask the staff if you have a severe allergy.</p>'}</div>
        ${!s.ok ? `<div class="banner warn">${icon(s.reason === 'time' ? 'clock' : 'alert')}<span>${esc(s.label)}.${s.reason === 'stock' ? ' The kitchen has run out for today.' : ''}</span></div>` : s.low ? `<p class="ds-low">${icon('flame', 'sm')}Only ${s.portions} left today</p>` : ''}
        ${s.ok && (d.extras || []).length ? `<div class="ds-sec"><h3>Add-ons</h3><div class="ds-ex">${d.extras.map((x) => { const okx = D.extraOk(x, X().stockMap, r); return `<label class="exrow${okx ? '' : ' off'}"><input type="checkbox" data-ex="${esc(x.id)}" ${ex.includes(x.id) ? 'checked' : ''} ${okx ? '' : 'disabled'}><span class="grow">${esc(x.name)}${okx ? '' : ' <small>Out of stock</small>'}</span><span class="money">${x.price ? '+' + D.rupees(x.price) : 'Free'}</span></label>`; }).join('')}</div></div>` : ''}
        ${s.ok ? `<div class="ds-sec"><h3>Note for the kitchen</h3><input class="in" maxlength="80" placeholder="Less sugar, no onion, extra hot" data-dnote value="${esc(note)}" aria-label="Note for the kitchen"></div>` : ''}`;
      const fb = $('[data-dfav]', m.el); fb.setAttribute('aria-pressed', fav); fb.innerHTML = icon('heart', fav ? 'fill' : '');
      foot();
    };
    draw();
    m.refresh = () => { const a = document.activeElement; if (a && a.matches && a.matches('[data-dnote]')) return; draw(); };
    m.el.addEventListener('input', (e) => { if (e.target.matches('[data-dnote]')) note = e.target.value; });
    m.el.addEventListener('change', (e) => { const x = e.target.closest('[data-ex]'); if (x) { ex = x.checked ? [...ex, x.dataset.ex] : ex.filter((k) => k !== x.dataset.ex); foot(); } });
    m.el.addEventListener('click', (e) => {
      const t = e.target;
      if (t.closest('[data-sinc]')) { n = Math.min(20, n + 1); foot(); }
      else if (t.closest('[data-sdec]')) { n = Math.max(1, n - 1); foot(); }
      else if (t.closest('[data-sadd]')) { let k = 0; for (let i = 0; i < n; i++) if (add(d, 1, note, ex)) k++; if (k) { toast(`${k} × ${d.name} added`); m.close(); } }
      else if (t.closest('[data-sclose]')) m.close();
      else if (t.closest('[data-dfav]')) { toggleSaved(d.id); draw(); }
      else if (t.closest('button[data-view]')) setView(t.closest('button[data-view]').dataset.view);
      else if (t.closest('[data-vr]')) openVR(d.id, () => { if (m.el.isConnected) mount3d(); });
    });
    setTimeout(mount3d, 40);
  }
  function openVR(startId, after) {
    VR.open({ dishes: shown().filter((x) => x.model), startId, status, getQty: qty, onAdd: (dd, k) => { if (add(dd, k) && k > 0) toast(`${dd.name} added`, 'ok', 1400); }, onClose: () => { if (after) after(); } });
  }
  // the delivery address in the order type sheet
  const delBox = () => { const a = cart.addr, ok = D.addrOk(a), r = D.reach(set(), a); return `<button class="where-row" data-addr>${icon('pin')}<span class="grow"><b>${ok ? esc(addrShort(a)) : 'Add your delivery address'}</b><small>${esc(ok ? delLine(cartBill(), r) : 'Detect your location or type it in')}</small></span><span class="link">${ok ? 'Change' : 'Add'}</span></button>${r.ok ? '' : `<p class="cl-bad">You are about ${fmtKm(r.km)} away. We deliver within ${fmtKm(r.max)}.</p>`}`; };
  /* ---------- branches: which one the order goes to ---------- */
  let here = null; // the phone's point from Find the nearest branch, for this visit only
  const shortAddr = (a) => String(a || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 2).join(', ');
  const locate = () => new Promise((ok, no) => navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), no, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }));
  // the branches a guest can order from, nearest first once their point is known (found here, or the delivery address)
  function branchRows() {
    const pt = here || (D.hasPoint(cart.addr) ? cart.addr : null);
    const list = D.liveBranches().map((b) => { const s = D.eff(b.id); return { b, s, km: pt && D.hasPoint(s) ? D.distKm(s, pt) : null }; });
    if (pt) list.sort((x, y) => (x.km == null) - (y.km == null) || (x.km || 0) - (y.km || 0));
    return list;
  }
  function branchBox() {
    const online = cart.type !== 'dine-in';
    return `<div class="cb-list" role="radiogroup" aria-label="Branch">${branchRows().map(({ b, s, km }) => {
      const st = online ? (s.takeaway === false ? 'Online orders paused' : D.openLabel(s)) : '', sub = [shortAddr(s.address), st].filter(Boolean).join(' · ');
      return `<button type="button" class="cb-o" role="radio" data-brp="${esc(b.id)}" aria-checked="${b.id === B()}">${icon('store')}<span class="grow"><b>${esc(b.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>${km != null ? `<span class="cb-km">${esc(fmtKm(km))}</span>` : ''}<i class="cb-tick">${icon('check', 'sm')}</i></button>`;
    }).join('')}</div>
    <button type="button" class="loc-btn" data-nearest>${icon('locate')}<span class="grow"><b>Find the nearest branch</b><small data-nst role="status">${here ? 'Sorted by distance from you' : 'Uses your phone’s location once'}</small></span></button>`;
  }
  // order from another branch: the menu, stock, hours and delivery follow it. A table number belongs to its branch, so it is forgotten.
  function pickBranch(id) {
    const b = D.branchById(id);
    if (!b || b.active === false || b.id === B()) return false;
    cart.branch = b.id; cart.table = null; cart.tableAt = 0;
    saveCart(); refresh();
    return true;
  }
  // the nearest other branch that delivers to a point, for when this one is too far
  function deliversTo(p) {
    if (!multi() || !D.hasPoint(p)) return null;
    let best = null;
    for (const b of D.liveBranches()) {
      const s = D.eff(b.id);
      if (b.id === B() || s.delivery === false || s.takeaway === false || !D.hasPoint(s) || !D.reach(s, p).ok) continue;
      const km = D.distKm(s, p); if (!best || km < best.km) best = { b, km };
    }
    return best ? best.b : null;
  }
  function modeSheet() {
    const mc = (k, ic, t, sub) => `<button class="mode-c" data-mt="${k}" aria-pressed="${cart.type === k}">${icon(ic, 'lg')}<b>${t}</b><small>${sub}</small></button>`;
    // the tables, delivery and delivery apps are the branch's own, so choosing another branch draws the sheet again
    const body = () => {
      const n = set().tables || 12, dOn = delOn() || cart.type === 'delivery';
      return `<div class="mode-cards${dOn ? ' three' : ''}">${mc('dine-in', 'dine', 'Dine-in', 'We bring it to your table')}${mc('takeaway', 'takeaway', 'Takeaway', 'Collect it at the counter')}${dOn ? mc('delivery', 'scooter', 'Delivery', 'We bring it to your door') : ''}</div>
        ${multi() ? `<div class="cb-sec"><h3 class="sheet-sub">Order from</h3><div data-brbox>${branchBox()}</div></div>` : ''}
        <div data-tables ${cart.type === 'dine-in' ? '' : 'hidden'}><h3 class="sheet-sub">Your table</h3><div class="tgrid">${Array.from({ length: n }, (_, i) => `<button data-t="${i + 1}" aria-pressed="${+cart.table === i + 1}">${i + 1}</button>`).join('')}</div><p class="fine">The number is on the QR card on your table.</p></div>
        <div data-pick ${cart.type === 'takeaway' ? '' : 'hidden'}><h3 class="sheet-sub">Pick up</h3><div class="pills">${[0, 15, 30, 45, 60].map((mm) => `<button class="pill" data-pk="${mm}" aria-pressed="${+cart.pickup === mm}">${mm ? `In ${mm} min` : 'When ready'}</button>`).join('')}</div><button class="btn block" data-done style="margin-top:18px">Done</button></div>
        <div data-del ${cart.type === 'delivery' ? '' : 'hidden'}><h3 class="sheet-sub">Deliver to</h3><div data-delbox>${delBox()}</div><button class="btn block" data-done style="margin-top:18px">Done</button></div>
        ${platformLinks('in-sheet')}`;
    };
    const m = modal({ title: 'How would you like your order?', sheet: sheetish(), back: true, foot: false, cls: 'mode-sheet', body: `<div data-msb>${body()}</div>` });
    const redraw = () => { const x = $('[data-msb]', m.el); if (x) x.innerHTML = body(); };
    const say = (txt) => { const st = $('[data-nst]', m.el); if (st) st.textContent = txt; };
    let finding = false;
    async function nearestBranch() {
      if (finding) return;
      if (!navigator.geolocation || window.isSecureContext === false) { say('This browser can’t share your location. Pick a branch above.'); return; }
      finding = true; say('Finding you…');
      try { here = await locate(); } catch (er) { finding = false; say(er && er.code === 1 ? 'Location is off for this site. Pick a branch above.' : 'Couldn’t find your location. Pick a branch above.'); return; }
      finding = false;
      const pts = D.liveBranches().map((b) => { const s = D.eff(b.id); return { id: b.id, name: b.name, lat: s.lat, lng: s.lng }; }), nb = D.nearest(pts, here);
      if (nb) pickBranch(nb.b.id);
      if (m.el.isConnected) { redraw(); say(nb ? `${nb.b.name} is the nearest, about ${fmtKm(nb.km)} away` : 'No branch has its location set yet. Pick one above.'); }
    }
    m.el.addEventListener('click', (e) => {
      const mt = e.target.closest('[data-mt]'), t = e.target.closest('[data-t]'), pk = e.target.closest('[data-pk]'), bp = e.target.closest('[data-brp]');
      if (bp) { if (pickBranch(bp.dataset.brp)) { redraw(); toast(`Ordering from ${brName(B())}`); } return; }
      if (e.target.closest('[data-nearest]')) { nearestBranch(); return; }
      if (e.target.closest('[data-addr]')) { addrSheet(() => { const bx = $('[data-delbox]', m.el); if (bx) bx.innerHTML = delBox(); }); return; }
      if (mt) {
        cart.type = mt.dataset.mt; saveCart(); $$('[data-mt]', m.el).forEach((b) => b.setAttribute('aria-pressed', b === mt));
        $('[data-tables]', m.el).hidden = cart.type !== 'dine-in'; $('[data-pick]', m.el).hidden = cart.type !== 'takeaway'; $('[data-del]', m.el).hidden = cart.type !== 'delivery';
        const bb = $('[data-brbox]', m.el); if (bb) bb.innerHTML = branchBox();
        if (cart.type === 'delivery') { const bx = $('[data-delbox]', m.el); if (bx) bx.innerHTML = delBox(); if (!D.addrOk(cart.addr)) addrSheet(() => { const b2 = $('[data-delbox]', m.el); if (b2) b2.innerHTML = delBox(); }); }
        refresh();
      }
      if (t) { cart.table = +t.dataset.t; cart.type = 'dine-in'; cart.tableAt = Date.now(); saveCart(); m.close(); refresh(); toast(`Ordering to Table ${cart.table}${multi() ? ` at ${brName(B())}` : ''}`); }
      if (pk) { cart.pickup = +pk.dataset.pk; saveCart(); $$('[data-pk]', m.el).forEach((b) => b.setAttribute('aria-pressed', b === pk)); refresh(); }
      if (e.target.closest('[data-done]')) m.close();
    });
  }
  // a street address from an OpenStreetMap reverse lookup
  function osmLine(j) {
    const a = (j && j.address) || {}, road = a.road || a.pedestrian || a.residential || '';
    const parts = [a.house_number && road ? `${a.house_number} ${road}` : road, a.neighbourhood || a.quarter || '', a.suburb || '', a.city || a.town || a.village || a.county || '', a.postcode || ''];
    const out = [...new Set(parts.map((x) => String(x).trim()).filter(Boolean))].join(', ');
    return out || (j && j.display_name ? String(j.display_name).split(',').slice(0, 5).map((x) => x.trim()).join(', ') : '');
  }
  function addrSheet(then) {
    const a = Object.assign({}, cart.addr || {}), s = set();
    if (!a.name && me) a.name = me.name || '';
    if (!a.phone && me) a.phone = me.phone;
    let pt = D.hasPoint(a) ? { lat: a.lat, lng: a.lng, acc: a.acc } : null, src = a.src || '', busy = false;
    const reachTxt = () => { const r = D.reach(s, pt); return r.km == null ? '' : r.ok ? `About ${fmtKm(r.km)} from us.` : `About ${fmtKm(r.km)} from us. We deliver within ${fmtKm(r.max)}.`; };
    const m = modal({
      title: 'Delivery address', sheet: sheetish(), back: true, foot: false, cls: 'addr-sheet',
      body: `<button type="button" class="loc-btn" data-locate>${icon('locate')}<span class="grow"><b>Detect my location</b><small data-locst role="status">${pt ? `Location saved${pt.acc ? `, within about ${esc(pt.acc)} m` : ''}` : 'Fills in the street for you'}</small></span>${icon('chevR', 'sm')}</button>
        <form class="addr-f" data-addrf novalidate>
          <label class="field"><span>House, flat or floor</span><input class="in" name="flat" maxlength="80" autocomplete="address-line1" placeholder="Flat 4B, 2nd floor, Rose Apartments" value="${esc(a.flat || '')}"></label>
          <label class="field"><span>Street and area</span><textarea class="in" name="line" rows="2" maxlength="160" autocomplete="street-address" placeholder="Street, area, city and PIN code">${esc(a.line || '')}</textarea></label>
          <label class="field"><span>Landmark (optional)</span><input class="in" name="landmark" maxlength="80" placeholder="Opposite the park gate" value="${esc(a.landmark || '')}"></label>
          <div class="field-2"><label class="field"><span>Your name</span><input class="in" name="name" maxlength="40" autocomplete="name" value="${esc(a.name || '')}"></label>
          <label class="field"><span>Mobile number</span><span class="in-pre"><b>+91</b><input class="in" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" placeholder="98765 43210" value="${esc(a.phone || '')}"></span></label></div>
          <p class="fine" data-reach>${esc(reachTxt())}</p>
          <p class="field-err" data-err role="alert"></p>
          <button class="btn lg block" type="submit">Save address</button>
          <p class="fine osm" data-osm ${src === 'osm' ? '' : 'hidden'}>Street from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors. Check it before you save.</p>
        </form>`,
    });
    const f = $('form', m.el), st = $('[data-locst]', m.el), lb = $('[data-locate]', m.el);
    const say = (t) => { st.textContent = t; };
    lb.addEventListener('click', async () => {
      if (busy) return;
      if (!navigator.geolocation) { say('This browser can’t share your location. Type the address below.'); return; }
      if (window.isSecureContext === false) { say('Location needs a secure (https) page. Type the address below.'); return; }
      busy = true; lb.classList.add('busy'); say('Finding you…');
      let pos = null;
      try { pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 })); }
      catch (e) { busy = false; lb.classList.remove('busy'); say(e && e.code === 1 ? 'Location is off for this site. Allow it in your browser, or type the address below.' : 'Couldn’t find your location. Type the address below.'); return; }
      pt = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: Math.round(pos.coords.accuracy || 0) };
      $('[data-reach]', m.el).textContent = reachTxt();
      say(`Found you${pt.acc ? `, within about ${pt.acc} m` : ''}. Looking up the street…`);
      try {
        const ctl = typeof AbortController === 'function' ? new AbortController() : null, tm = setTimeout(() => ctl && ctl.abort(), 9000);
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=en&lat=${pt.lat.toFixed(6)}&lon=${pt.lng.toFixed(6)}`, ctl ? { signal: ctl.signal } : {});
        clearTimeout(tm);
        const line = r.ok ? osmLine(await r.json()) : '';
        if (line) { f.line.value = line; src = 'osm'; $('[data-osm]', m.el).hidden = false; say(`Found you${pt.acc ? `, within about ${pt.acc} m` : ''}. Add your house or flat number.`); if (!f.flat.value) f.flat.focus(); }
        else say('Found you. Type the street below.');
      } catch (e) { say('Found you, but couldn’t look up the street. Type it below.'); }
      busy = false; lb.classList.remove('busy');
    });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = $('[data-err]', f), v = (k) => String(f[k].value || '').trim();
      $$('.in', f).forEach((i) => i.classList.remove('err'));
      const bad = (k, t) => { err.textContent = t; f[k].classList.add('err'); f[k].focus(); };
      if (!v('flat')) return bad('flat', 'Add your house, flat or floor.');
      if (v('line').length < 3) return bad('line', 'Add your street and area.');
      if (v('name').length < 2) return bad('name', 'Add the name to ask for at the door.');
      if (!D.cleanPhone(v('phone'))) return bad('phone', 'Enter a 10-digit mobile number, so the rider can call.');
      cart.addr = Object.assign(D.cleanAddr(Object.assign({ flat: v('flat'), line: v('line'), landmark: v('landmark'), name: v('name'), phone: v('phone') }, pt || {})), src ? { src } : {});
      saveCart(); m.close();
      const r = D.reach(s, cart.addr), alt = r.ok ? null : deliversTo(cart.addr);
      if (alt) { pickBranch(alt.id); toast(`${alt.name} delivers to you, so your order goes there`, 'ok', 5000); return; }
      refresh();
      if (!r.ok) toast(`You are about ${fmtKm(r.km)} away. We deliver within ${fmtKm(r.max)}.`, 'warn', 5000);
      else if (then) then();
    });
    setTimeout(() => { const i = f[a.flat ? 'line' : 'flat']; if (i && !a.flat) i.focus({ preventScroll: true }); }, 80);
  }
  function filterSheet() {
    const m = modal({
      title: 'Filters', sheet: sheetish(), back: true, cls: 'filter-sheet',
      body: `<label class="row-sw"><span>${vmark(true)}Vegetarian only</span><span class="switch"><input type="checkbox" data-fveg ${vegOnly ? 'checked' : ''} aria-label="Vegetarian only"></span></label>
        <h3 class="sheet-sub">Sort by</h3><div class="pills">${[['menu', 'Recommended'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['fast', 'Quickest to make']].map(([k, l]) => `<button class="pill" data-sort="${k}" aria-pressed="${sortBy === k}">${l}</button>`).join('')}</div>`,
      actions: [{ label: 'Reset', cls: 'ghost', onClick: () => { vegOnly = false; sortBy = 'menu'; refresh(); } }, { label: 'Show dishes', cls: '' }],
    });
    m.el.addEventListener('change', (e) => { if (e.target.matches('[data-fveg]')) { vegOnly = e.target.checked; refresh(); } });
    m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-sort]'); if (b) { sortBy = b.dataset.sort; $$('[data-sort]', m.el).forEach((x) => x.setAttribute('aria-pressed', x === b)); refresh(); } });
  }
  function noteSheet(key) {
    const l = cart.lines.find((x) => x.key === key); if (!l) return;
    const d = X().menuById[l.id];
    modal({
      title: 'Note for the kitchen', sheet: sheetish(), back: true,
      body: `<label class="field"><span>${esc(d ? d.name : '')}</span><input class="in" maxlength="80" value="${esc(l.note)}" autofocus placeholder="Less sugar, no onion, extra hot"></label>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, {
        label: 'Save note', cls: '', onClick: (mm) => {
          const v = $('input', mm.el).value.trim(), nk = D.lineKey(l.id, v, l.ex), other = cart.lines.find((x) => x.key === nk && x !== l);
          if (other) { other.qty += l.qty; cart.lines = cart.lines.filter((x) => x !== l); } else { l.note = v; l.key = nk; }
          saveCart(); refresh();
        },
      }],
    });
  }
  function signinSheet() {
    const m = modal({ title: 'Sign in', sheet: sheetish(), back: true, foot: false, cls: 'signin-sheet', body: `<p class="muted" style="margin-top:0">Your name, phone number and a 4-digit PIN. That’s it.</p><form class="signin" data-signin novalidate>${signinFields()}</form>` });
    $('form', m.el).addEventListener('submit', (e) => { e.preventDefault(); doSignIn(e.target); });
    setTimeout(() => { const i = $('[name=name]', m.el); if (i) i.focus({ preventScroll: true }); }, 80);
  }
  async function doSignIn(form) {
    const f = form.elements, err = $('[data-err]', form), btn = $('button[type=submit]', form);
    $$('.in', form).forEach((i) => i.classList.remove('err'));
    err.textContent = ''; btn.disabled = true; btn.textContent = 'Checking…';
    let r;
    try { r = await D.signIn({ name: f.name.value, phone: f.phone.value, pin: f.pin.value }); } catch (e) { r = { ok: false, error: 'Could not sign in. Check your connection and try again.' }; }
    btn.disabled = false; btn.textContent = 'Continue';
    if (!r.ok) { err.textContent = r.error; const el = r.field && f[r.field]; if (el) { el.classList.add('err'); el.focus(); } return; }
    me = { phone: r.customer.phone, name: r.customer.name || '' }; saveMe(); watchPhone();
    UI.unlockAudio();
    toast(r.created ? `Welcome, ${firstName(me.name)}. Your account is ready.` : `Welcome back${me.name ? ', ' + firstName(me.name) : ''}`);
    // signed-in guests continue in the online ordering app, takeaway by default; a sign-in from the cart or the
    // account page stays there, so a guest checking out keeps their order type and table
    if (signStay) { signStay = false; UI.closeAll(); refresh(); }
    else if (/^#order(@|$)/.test(location.hash)) { UI.closeAll(); show('home', { online: true }); } else location.hash = 'order';
  }
  function aboutSheet() {
    const s = set();
    modal({
      title: multi() ? `${s.name} · ${brName(B())}` : s.name, sheet: sheetish(), back: true, foot: false,
      body: `<div class="rows">
        <div class="rowlink">${icon('store')}<span class="grow"><b>Address</b><small>${esc(s.address)}</small></span></div>
        <a class="rowlink" href="tel:${esc(String(s.phone || '').replace(/[^\d+]/g, ''))}">${icon('phone')}<span class="grow"><b>Call us</b><small>${esc(s.phone)}</small></span>${icon('chevR', 'sm')}</a>
        <div class="rowlink">${icon('receipt')}<span class="grow"><b>GSTIN</b><small>${esc(s.gstin)}</small></span></div>
        <div class="rowlink">${icon('leaf')}<span class="grow"><b>FSSAI licence</b><small>${esc(s.fssai)}</small></span></div></div>
        <p class="fine">GST ${esc(s.gstRate)}% applies to food and drinks. We never add a service charge.</p>`,
    });
  }
  async function install() {
    const st = installState();
    if (st === 'prompt') {
      const e = installEvt; installEvt = null;
      try { e.prompt(); const r = await e.userChoice; if (r && r.outcome === 'accepted') toast('Installing the app'); } catch (er) { /* ignore */ }
      refresh(); return;
    }
    if (st === 'installed') { toast('The app is already installed'); return; }
    const steps = st === 'ios' ? [['share', 'Tap the Share button in Safari'], ['plus', 'Choose Add to Home Screen'], ['check', 'Tap Add. The app opens from your home screen.']]
      : st === 'preview' ? [['ext', 'Open the café’s web address in Chrome or Safari on your phone'], ['install', 'Tap Install app in the menu there']]
        : [['menu', 'Open your browser menu'], ['install', 'Choose Install app or Add to Home screen'], ['check', 'The app opens from your home screen']];
    modal({ title: 'Install the app', sheet: sheetish(), back: true, foot: false, body: `<div class="inst-head"><span class="mark lg">${icon('cup')}</span><div><b>${esc(set().name)}</b><small>Order ahead, follow your token and keep your bills</small></div></div><ol class="inst">${steps.map(([ic, t]) => `<li>${icon(ic)}<span>${esc(t)}</span></li>`).join('')}</ol>` });
  }

  /* ---------- placing orders and paying ---------- */
  async function createOrder(pay) {
    const s = set(), lines = cartLines(), b = cartBill(), br = B();
    const { no, token } = await D.api.nextNo(br);
    const now = Date.now(), ids = D.orderIds(no, s.prefix || 'VC', now), takeaway = cart.type === 'takeaway', addr = cart.type === 'delivery' ? D.cleanAddr(cart.addr) : null;
    const order = Object.assign({
      id: ids.id, no, inv: ids.inv, token, createdAt: now, table: cart.type === 'dine-in' ? cart.table : null, type: cart.type,
      source: 'portal', customer: who(), phone: me ? me.phone : addr ? addr.phone || null : null, custName: me ? me.name || '' : addr ? addr.name : '',
      items: lines.map((l) => ({ id: l.id, name: l.name, price: l.price, base: l.base, qty: l.qty, note: l.note, veg: l.veg, model: l.model, ex: l.ex })),
      // the counter accepts it, unless the café sends guests' orders straight to the kitchen
      status: D.autoAccept(s) ? 'preparing' : 'new', log: D.autoAccept(s) ? [{ s: 'new', at: now }, { s: 'preparing', at: now, by: 'auto', name: '' }] : [{ s: 'new', at: now }], use: D.consumption(cart.lines, X().menuById), pay, note: '',
      pickupAt: takeaway && +cart.pickup ? now + cart.pickup * 60000 : null, branch: br,
    }, b);
    if (addr) order.addr = addr;
    if (me) {
      order.earn = D.earnFor(b.total, s); order.stamps = D.stampsFor(b.total, s);
      if (b.stampUse) { order.stampUse = 1; order.stampOff = b.stampOff; }
    }
    await D.api.putOrder(order);
    cart.lines = []; cart.usePts = true; cart.useReward = false; saveCart();
    lastSeen[order.id] = order.status; lastSeen[order.id + ':pay'] = pay.status;
    return order;
  }
  function checkBeforePay() {
    const lines = cartLines();
    if (!lines.length) return false;
    if (cart.type === 'dine-in' && !cart.table) { toast('Choose your table first', 'warn'); modeSheet(); return false; }
    if (cart.type !== 'dine-in' && set().takeaway === false) { toast(`${cart.type === 'delivery' ? 'Delivery' : 'Takeaway'} orders are paused right now`, 'warn'); return false; }
    if (cart.type !== 'dine-in' && !D.openState(set()).open) { toast(D.openLabel(set()), 'warn'); return false; }
    if (cart.type === 'delivery') {
      if (!delOn()) { toast('We are not delivering right now', 'warn'); return false; }
      if (!D.addrOk(cart.addr)) { addrSheet(() => place()); return false; }
      const min = D.deliveryMin(set()); if (cartBill().sub < min) { toast(`Delivery starts at ${D.money(min)} of dishes`, 'warn'); return false; }
      const r = D.reach(set(), cart.addr);
      if (!r.ok) { const alt = deliversTo(cart.addr); if (alt) { pickBranch(alt.id); toast(`${alt.name} delivers to you, so your order now goes there. Check it and pay.`, 'ok', 5000); } else toast(`We deliver within ${fmtKm(r.max)}`, 'warn'); return false; }
    }
    for (const l of lines) { const st = status(X().menuById[l.id]); if (!st.ok) { toast(`${l.name}: ${st.label}`, 'warn'); refresh(); return false; } }
    const need = D.consumption(cart.lines, X().menuById), sm = X().stockMap;
    for (const ing in need) if (sm[ing] && sm[ing].state !== 'new' && sm[ing].qty < need[ing] - 1e-9) { toast('Some dishes just ran out. Please check your cart.', 'warn'); refresh(); return false; }
    return true;
  }
  async function place(btn) {
    if (!checkBeforePay()) return;
    UI.unlockAudio();
    const total = cartBill().total;
    if (payMethod === 'card') return cardSheet(total);
    if (payMethod === 'upi') return upiSheet(total);
    if (btn) { btn.disabled = true; btn.innerHTML = '<span>Placing your order…</span>'; }
    try { const o = await createOrder({ method: 'counter', status: 'unpaid' }); placed(o); }
    catch (e) { toast('Could not place the order. Check your connection and try again.', 'bad'); refresh(); }
  }
  function placed(o) {
    UI.closeAll();
    UI.vibrate(60);
    if (location.hash !== '#orders') location.hash = 'orders'; else { view = 'orders'; render(); }
    setTimeout(() => { if (view === 'orders' && document.body.classList.contains('c-mode')) orderSheet(o.id, true); }, 120);
  }
  const upiLink = (amount, ref, note) => { const s = set(); return `upi://pay?pa=${encodeURIComponent((s.upiId || '').trim().toLowerCase()).replace('%40', '@')}&pn=${encodeURIComponent(s.upiName || s.name)}&am=${(amount / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(ref)}`; };
  function upiSheet(total, existing) {
    const s = set(), ref = existing ? existing.id : (s.prefix || 'VC') + 'T' + Date.now().toString(36).toUpperCase().slice(-6);
    const link = upiLink(total, ref, existing ? `Order ${existing.id}` : `${s.name} order`);
    modal({
      title: `Pay ${D.money(total)} by UPI`, sheet: sheetish(), back: true,
      body: `<div class="upi-box"><div class="qr">${QR.svg(link, { margin: 1, dark: '#1C1A17' })}</div><b>Scan with any UPI app</b><span class="muted">Paying ${esc(s.upiName || s.name)}<br>UPI ID <b>${esc(s.upiId)}</b> · reference ${esc(ref)}</span>
          <a class="btn ghost" href="${esc(link)}">${icon('upi')}Open a UPI app on this phone</a></div>
        <p class="fine">After paying, tap “I’ve paid”. The staff confirm UPI payments before your bill is marked paid.</p>`,
      actions: existing ? [{ label: 'Close', cls: 'ghost' }, { label: 'I’ve paid', cls: '', onClick: async () => { await D.api.patchOrder(existing.id, { pay: Object.assign({}, existing.pay, { method: 'upi', status: 'pending', ref, claimed: true, claimedAt: Date.now() }) }); toast('Thanks. The staff will confirm your payment.'); } }]
        : [{ label: 'Pay at the counter instead', cls: 'ghost', onClick: async () => { try { const o = await createOrder({ method: 'counter', status: 'unpaid' }); placed(o); } catch (e) { toast('Could not place the order. Try again.', 'bad'); return false; } } },
          { label: 'I’ve paid', cls: '', onClick: async (mm) => { const b = mm.foot.lastChild; b.disabled = true; b.textContent = 'Placing your order…'; try { const o = await createOrder({ method: 'upi', status: 'pending', ref, claimed: true, claimedAt: Date.now() }); placed(o); } catch (e) { toast('Could not place the order. Try again.', 'bad'); b.disabled = false; b.textContent = 'I’ve paid'; return false; } } }],
    });
  }
  const luhn = (num) => { let s = 0, alt = false; for (let i = num.length - 1; i >= 0; i--) { let n = +num[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; };
  const brand = (n) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(n) ? 'Mastercard' : /^(60|65|81|82|508)/.test(n) ? 'RuPay' : /^3[47]/.test(n) ? 'Amex' : '');
  function cardSheet(total, existing) {
    const m = modal({
      title: `Pay ${D.money(total)} by card`, sheet: sheetish(), back: true,
      body: `<div class="testnote">${icon('info', 'sm')}<span>Test mode, no money moves. Use card 4111 1111 1111 1111 with any future expiry and CVV. Card numbers are never stored.</span></div>
        <form class="cardform" novalidate>
          <label class="field"><span>Card number <b data-brand></b></span><input class="in" inputmode="numeric" autocomplete="cc-number" placeholder="1234 5678 9012 3456" maxlength="23" data-cn autofocus></label>
          <div class="grid2"><label class="field"><span>Expiry</span><input class="in" inputmode="numeric" placeholder="MM/YY" maxlength="5" autocomplete="cc-exp" data-ce></label>
          <label class="field"><span>CVV</span><input class="in" inputmode="numeric" maxlength="4" placeholder="123" autocomplete="cc-csc" data-cv></label></div>
          <label class="field"><span>Name on card</span><input class="in" autocomplete="cc-name" data-cnm></label>
          <p class="field-err" data-err role="alert"></p>
        </form>`,
      actions: [{ label: 'Cancel', cls: 'ghost' }, { label: `Pay ${D.money(total)}`, cls: '', onClick: (mm) => payCard(mm, total, existing) }],
    });
    const cn = $('[data-cn]', m.el), ce = $('[data-ce]', m.el);
    cn.addEventListener('input', () => { const d = cn.value.replace(/\D/g, '').slice(0, 19); cn.value = d.replace(/(\d{4})(?=\d)/g, '$1 '); $('[data-brand]', m.el).textContent = brand(d); });
    ce.addEventListener('input', () => { let d = ce.value.replace(/\D/g, '').slice(0, 4); if (d.length >= 3) d = d.slice(0, 2) + '/' + d.slice(2); ce.value = d; });
    $('form', m.el).addEventListener('submit', (e) => e.preventDefault());
  }
  async function payCard(m, total, existing) {
    const num = $('[data-cn]', m.el).value.replace(/\D/g, ''), exp = $('[data-ce]', m.el).value, cvv = $('[data-cv]', m.el).value.replace(/\D/g, '');
    const err = $('[data-err]', m.el), fail = (msg, sel) => { err.textContent = msg; $$('.in', m.el).forEach((i) => i.classList.remove('err')); if (sel) $(sel, m.el).classList.add('err'); return false; };
    if (num.length < 13 || !luhn(num)) return fail('Check the card number.', '[data-cn]');
    const [mm, yy] = exp.split('/').map(Number), now = new Date();
    if (!mm || mm > 12 || yy == null || isNaN(yy) || new Date(2000 + yy, mm, 1) <= now) return fail('Check the expiry date.', '[data-ce]');
    if (cvv.length < 3) return fail('Enter the 3 or 4 digit CVV.', '[data-cv]');
    const btn = m.foot.lastChild; btn.disabled = true; btn.textContent = 'Processing…'; err.textContent = '';
    await new Promise((r) => setTimeout(r, 1100));
    if (num === '4000000000000002') { btn.disabled = false; btn.textContent = `Pay ${D.money(total)}`; return fail('The bank declined this card. Try another card or pay by UPI.'); }
    const pay = { method: 'card', status: 'paid', last4: num.slice(-4), brand: brand(num), ref: 'TEST' + Date.now().toString(36).toUpperCase().slice(-7), at: Date.now() };
    try {
      if (existing) { await D.api.patchOrder(existing.id, { pay }); toast('Payment received'); m.close(); return false; }
      const o = await createOrder(pay); placed(o);
    } catch (e) { btn.disabled = false; btn.textContent = `Pay ${D.money(total)}`; return fail('Could not save the order. Try again.'); }
    return false;
  }

  /* ---------- order detail, counter pass, alerts, bill ---------- */
  function notifyOffer() {
    if (notifyState() !== 'default') return '';
    return `<button class="nudge" data-o="notify">${icon('bell')}<span class="grow"><b>Alert me when it’s ready</b><small>We’ll buzz this phone while the app is open</small></span>${icon('chevR', 'sm')}</button>`;
  }
  function orderSheet(id, justPlaced) {
    const m = modal({ title: justPlaced ? 'Order placed' : 'Your order', cls: 'order-sheet', sheet: sheetish(), back: true, body: '<div data-od></div>', foot: '', onClose: () => { if (openSheet === m) openSheet = null; } });
    openSheet = m; m.orderId = id;
    const find = () => myOrders().find((x) => x.id === id) || D.state.orders.find((x) => x.id === id);
    const draw = () => {
      const o = find(), box = $('[data-od]', m.el);
      if (!o) { box.innerHTML = '<p class="muted">Saving your order…</p>'; m.foot.innerHTML = ''; return; }
      const p = o.pay || {}, done = p.status === 'paid';
      box.innerHTML = `${trackCard(o, true)}${o.status === 'cancelled' || o.status === 'served' ? '' : notifyOffer()}
        ${o.rating ? `<div class="rate-done">${rated(o)}<span>${o.rating.text ? `“${esc(o.rating.text)}”` : 'Thanks for rating this order.'}</span></div>` : finished(o) ? rateCard(o, 'How was it?') : ''}
        <h3 class="sheet-sub">${plural(items(o), 'item')}</h3>
        <div class="o-items">${(o.items || []).map((l) => `<div class="oi"><span class="oi-q">${l.qty}×</span><span class="grow"><b>${esc(l.name)}</b>${(l.ex || []).length ? `<small>${esc(l.ex.map((x) => x.name).join(', '))}</small>` : ''}${l.note ? `<small class="note">${esc(l.note)}</small>` : ''}</span><b class="money">${D.money(Math.round(l.price * 100) * l.qty)}</b></div>`).join('')}</div>
        ${done ? `<h3 class="sheet-sub">Your bill</h3>${Invoice.lines(o)}` : `<div class="sum">${sumRows(o)}</div><p class="fine">Your GST bill appears here once the order is paid.</p>`}
        <p class="fine">${esc(o.id)} · ${esc(when(o.createdAt))} · ${esc(whereOf(o))}${o.pickupAt ? ` · pick up around ${D.time12(o.pickupAt)}` : ''}${o.type === 'delivery' && o.addr ? ` · to ${esc(D.addrText(o.addr))}` : ''}</p>`;
      const unpaid = o.status !== 'cancelled' && (p.status === 'unpaid' || (p.status === 'pending' && !p.claimed));
      m.foot.innerHTML = `${o.type === 'delivery' ? '' : `<button class="btn ghost sm" data-o="counter">${icon('qr', 'sm')}Show at counter</button>`}
        ${done ? `<button class="btn ghost sm" data-o="bill">${icon('download', 'sm')}Bill</button>` : ''}
        <button class="btn ghost sm" data-o="again">${icon('refresh', 'sm')}Order again</button>
        ${unpaid ? `<button class="btn sm" data-o="pay">Pay now</button>` : ''}`;
    };
    draw(); m.refresh = draw;
    m.el.addEventListener('click', async (e) => {
      const rt = e.target.closest('[data-rate]'); if (rt) { const [rid, k] = rt.dataset.rate.split(':'); rateSheet(rid, +k); return; }
      const b = e.target.closest('[data-o]'); if (!b) return;
      const o = find(); if (!o) return;
      const a = b.dataset.o;
      if (a === 'counter') counterSheet(o);
      if (a === 'bill') UI.download(`${o.id}-bill.html`, Invoice.html(o), 'text/html');
      if (a === 'notify') { const r = await UI.askNotify(); toast(r === 'granted' ? 'Alerts are on for this phone' : 'Alerts are off. You can turn them on in your browser settings.', r === 'granted' ? 'ok' : 'warn'); draw(); }
      if (a === 'again') { let k = 0; for (const l of o.items || []) { const d = X().menuById[l.id]; if (d && D.visible(d)) for (let i = 0; i < l.qty; i++) if (add(d, 1, l.note || '', l.ex || [])) k++; } if (k) { m.close(); location.hash = 'cart'; } }
      if (a === 'pay') {
        const mm = modal({ title: `Pay ${D.money(o.total)}`, sheet: sheetish(), foot: false, body: `<div class="paym col">${pm('upi', 'upi', 'UPI')}${pm('card', 'card', 'Card (test mode)')}</div>` });
        mm.el.addEventListener('click', (ev) => { const x = ev.target.closest('[data-pm]'); if (!x) return; mm.close(); if (x.dataset.pm === 'upi') upiSheet(o.total, o); else cardSheet(o.total, o); });
      }
    });
  }
  function counterSheet(o) {
    const p = o.pay || {};
    modal({
      title: 'Show this at the counter', sheet: sheetish(), back: true, foot: false, cls: 'counter-sheet',
      body: `<div class="counter-show"><small>Token</small><div class="big-tok">${esc(o.token || '–')}</div><div class="qr">${QR.svg(o.id, { margin: 1, dark: '#1C1A17' })}</div>
        <b class="money">${D.money(o.total)}</b><span class="muted">${esc(o.id)} · ${esc(whereOf(o))} · ${plural(items(o), 'item')}</span>
        <span class="st-pill ${p.status === 'paid' ? 'ok' : 'warn'}">${p.status === 'paid' ? 'Paid' : p.status === 'pending' ? 'UPI to confirm' : 'To pay at the counter'}</span></div>`,
    });
  }
  function readyAlert(o) {
    modal({
      title: o.type === 'delivery' ? `Token ${o.token || ''} is on the way` : `Token ${o.token || ''} is ready`, cls: 'ready-alert',
      body: `<div class="ra"><span class="ra-ic">${icon('done')}</span><small>Token</small><div class="big-tok">${esc(o.token || '')}</div><h3>${o.type === 'takeaway' ? 'Your order is ready to collect' : o.type === 'delivery' ? 'Your order is on the way' : 'Your order is ready'}</h3><p>${esc(msgOf(o))}</p></div>`,
      actions: [{ label: 'View order', cls: 'ghost', onClick: () => { setTimeout(() => orderSheet(o.id), 30); } }, { label: 'OK', cls: '' }],
    });
  }
  function billSheet(o) {
    const m = modal({
      title: 'Payment received', cls: 'bill-sheet', sheet: sheetish(), back: true,
      body: `<div class="paid-head"><span class="ra-ic">${icon('done')}</span><div><b>Thank you!</b><small>${esc(payText(o))}${o.phone && o.stamps ? ` · ${plural(o.stamps, 'stamp')} added to your card` : ''}${o.phone && o.earn ? ` · ${o.earn} points earned` : ''}</small></div></div>${o.rating ? '' : rateCard(o, 'How was it?')}${Invoice.lines(o)}`,
      actions: [{ label: 'Download', icon: 'download', cls: 'ghost', close: false, onClick: () => { UI.download(`${o.id}-bill.html`, Invoice.html(o), 'text/html'); } }, { label: 'Done', cls: '' }],
    });
    m.el.addEventListener('click', (e) => { const rt = e.target.closest('[data-rate]'); if (!rt) return; const [rid, k] = rt.dataset.rate.split(':'); m.close(); rateSheet(rid, +k); });
  }
  // stars and an optional note on a finished order; staff see it on the bill and the Today page
  function rateSheet(id, n) {
    const o = myOrders().find((x) => x.id === id) || D.state.orders.find((x) => x.id === id);
    if (!o) return;
    let stars = Math.max(1, Math.min(5, n || 5));
    const starBtns = () => [1, 2, 3, 4, 5].map((k) => `<button type="button" role="radio" data-st="${k}" aria-checked="${k === stars}" aria-label="${k} star${k > 1 ? 's' : ''}">${icon('star', k <= stars ? 'fill' : '')}</button>`).join('');
    const m = modal({
      title: 'How was it?', cls: 'rate-sheet', sheet: sheetish(),
      body: `<p class="muted">Token ${esc(o.token || '–')} · ${esc(whereOf(o))} · ${esc(when(o.createdAt))}</p>
        <div class="stars lg" role="radiogroup" aria-label="Your rating" data-stars>${starBtns()}</div>
        <label class="field"><span>Anything to tell us? <small class="faint">Optional</small></span><textarea class="in" rows="3" maxlength="280" data-rtext placeholder="What you liked, or what we can do better"></textarea></label>`,
      actions: [{ label: 'Not now', cls: 'ghost' }, {
        label: 'Send', cls: '', onClick: async () => {
          try { await D.api.patchOrder(o.id, { rating: D.cleanRating(stars, $('[data-rtext]', m.el).value) }); toast('Thank you! The team reads every note.', 'ok'); } catch (e) { toast('Could not send it. Try again.', 'bad'); return false; }
        },
      }],
    });
    m.el.addEventListener('click', (e) => { const b = e.target.closest('[data-st]'); if (!b) return; stars = +b.dataset.st; $('[data-stars]', m.el).innerHTML = starBtns(); const f = $(`[data-st="${stars}"]`, m.el); if (f) f.focus(); });
  }
  // call a server, ask for the bill or for water; the counter sees it at once
  function callSheet() {
    if (!atTable()) { toast('Scan the QR code on your table to call staff', 'warn'); return; }
    const t = cart.table;
    const m = modal({ title: 'How can we help?', cls: 'call-sheet', sheet: sheetish(), back: true, foot: false, body: '<div data-cs></div>', onClose: () => { if (openSheet === m) openSheet = null; } });
    openSheet = m;
    const draw = () => {
      const open = D.openCalls(S().calls).filter((c) => c.table === t), box = $('[data-cs]', m.el);
      if (!box) return;
      box.innerHTML = `<p class="muted">Table ${esc(t)}. Tap what you need and someone comes over.</p>
        ${open.length ? `<div class="call-open">${open.map((c) => `<div class="call-o">${callIc(c.kind)}<span class="grow"><b>${esc((D.CALLS[c.kind] || D.CALLS.staff)[0])}</b><small>Asked ${esc(UI.ago(c.at))} ago. ${c.run && c.run.name ? `${esc(String(c.run.name).trim().split(/\s+/)[0])} is on the way.` : 'Someone is coming.'}</small></span><button class="btn xs ghost" data-ccancel="${esc(c.id)}">Cancel</button></div>`).join('')}</div>` : ''}
        <div class="call-opts">${Object.keys(D.CALLS).map((k) => `<button class="call-k" data-ckind="${k}" aria-pressed="${open.some((c) => c.kind === k)}">${callIc(k)}<b>${esc(D.CALLS[k][0])}</b></button>`).join('')}</div>`;
    };
    draw(); m.refresh = draw;
    m.el.addEventListener('click', async (e) => {
      const k = e.target.closest('[data-ckind]'), x = e.target.closest('[data-ccancel]');
      if (x) { try { await D.api.patchCall(x.dataset.ccancel, { status: 'cancelled', doneAt: Date.now() }); toast('Request cancelled'); } catch (er) { /* handled globally */ } draw(); refresh(); return; }
      if (!k) return;
      const kind = k.dataset.ckind;
      if (D.openCalls(S().calls).some((c) => c.table === t && c.kind === kind)) { toast('Already asked. Someone is on the way.', 'info'); return; }
      k.disabled = true;
      try {
        await D.api.putCall({ id: D.rid('call-'), table: t, kind, at: Date.now(), status: 'open', by: who(), branch: B() });
        toast(kind === 'bill' ? `We’ll bring the bill to Table ${t}` : kind === 'water' ? `Water is on the way to Table ${t}` : `A server is on the way to Table ${t}`, 'ok');
        m.close(); refresh();
      } catch (er) { k.disabled = false; toast('Could not reach the staff. Please wave to them.', 'bad'); }
    });
  }
  function onReady(o) {
    const title = o.type === 'delivery' ? `Token ${o.token || ''} is on the way` : `Token ${o.token || ''} is ready`;
    UI.chime('ready'); UI.vibrate([220, 90, 220, 90, 420]);
    UI.sysNotify(title, msgOf(o), 'ready-' + o.id);
    UI.flashTitle(title);
    if (openSheet && openSheet.orderId === o.id) { openSheet.refresh(); toast(title, 'ok', 5000); return; }
    readyAlert(o);
  }
  function onPaid(o) {
    UI.chime('new');
    UI.sysNotify('Payment received', `Your bill for ${o.id} is in the app.`, 'paid-' + o.id);
    if (openSheet && openSheet.orderId === o.id) { openSheet.refresh(); toast('Payment received. Your bill is ready.'); return; }
    billSheet(o);
  }
  // live alerts for this guest's orders: kitchen started, ready, paid (bill), served, cancelled
  // alert: false while another screen (the billing software) is open in this tab, so only remember the state
  function watchMine(alert) {
    for (const o of myOrders()) {
      const prev = lastSeen[o.id], prevPay = lastSeen[o.id + ':pay'], pay = o.pay && o.pay.status, run = runner(o);
      if (prev !== undefined && alert) {
        if (prev !== o.status) {
          if (o.status === 'ready') onReady(o);
          else if (o.status === 'preparing' && prev === 'new') { toast(`Token ${o.token}: your order is accepted. The kitchen is making it now.`, 'ok', 4200); UI.vibrate(90); UI.chime('new'); }
          else if (o.status === 'preparing') toast(`Token ${o.token}: the kitchen is preparing your order`, 'info', 3200);
          else if (o.status === 'served') toast(o.type === 'takeaway' ? 'Collected. Enjoy!' : o.type === 'delivery' ? 'Delivered. Enjoy!' : 'Served. Enjoy your meal!', 'ok', 3000);
          else if (o.status === 'cancelled') { toast(o.why ? `The café couldn’t take token ${o.token}: ${o.why}` : `Order ${o.id} was cancelled. Please ask the staff.`, 'warn', 6000); UI.vibrate(200); }
        } else if (run && lastSeen[o.id + ':run'] !== run) toast(`${run} is bringing token ${o.token} to your table`, 'ok', 3600);
        if (prevPay !== pay && pay === 'paid') onPaid(o);
      }
      lastSeen[o.id] = o.status; lastSeen[o.id + ':pay'] = pay; lastSeen[o.id + ':run'] = run;
    }
  }
  async function loadMe() {
    if (!me) { meAdj = []; return; }
    try { const c = await D.api.getCustomer(me.phone); meAdj = (c && c.stampAdj) || []; queueData(); } catch (e) { /* keep the last copy */ }
  }
  function watchPhone() {
    if (unwatch) { try { unwatch(); } catch (e) { /* ignore */ } unwatch = null; }
    phoneOrders = []; meAdj = [];
    if (!me || !S().ready) return;
    loadMe();
    try { unwatch = D.api.watchOrdersFor(me.phone, (list) => { phoneOrders = list || []; queueData(); }); } catch (e) { unwatch = null; }
  }
  let dataQueued = false;
  const queueData = () => { if (dataQueued) return; dataQueued = true; requestAnimationFrame(() => { dataQueued = false; onData(); }); };
  function startTicker() {
    clearInterval(ticker);
    ticker = setInterval(() => {
      if (!document.body.classList.contains('c-mode')) return;
      for (const el of $$('[data-since]')) el.textContent = UI.mmss(+el.dataset.since, +el.dataset.until || undefined);
    }, 1000);
  }

  /* ---------- events ---------- */
  function onClick(e) {
    const t = e.target, g = (s) => t.closest(s);
    let el;
    if (view === 'search' && q.trim() && g('[data-inc],[data-open]')) remember(q);
    if ((el = g('[data-inc]'))) { add(X().menuById[el.dataset.inc], 1); return; }
    if ((el = g('[data-brp]'))) { if (pickBranch(el.dataset.brp)) toast(`Ordering from ${brName(B())}`); return; }
    if ((el = g('[data-dec]'))) { add(X().menuById[el.dataset.dec], -1); return; }
    if ((el = g('[data-linc]'))) return bumpLine(el.dataset.linc, 1);
    if ((el = g('[data-ldec]'))) return bumpLine(el.dataset.ldec, -1);
    if ((el = g('[data-fav]'))) return toggleSaved(el.dataset.fav);
    if ((el = g('[data-open]'))) return dishSheet(el.dataset.open);
    if ((el = g('[data-rate]'))) { const [rid, k] = el.dataset.rate.split(':'); return rateSheet(rid, +k); }
    if ((el = g('[data-order]'))) return orderSheet(el.dataset.order);
    if ((el = g('[data-note]'))) return noteSheet(el.dataset.note);
    if ((el = g('[data-recent]'))) return setQuery(el.dataset.recent);
    if ((el = g('[data-recent-x]'))) { forget(el.dataset.recentX); return setQuery(q); }
    if ((el = g('[data-find]'))) return setQuery(el.dataset.find);
    if ((el = g('[data-cat]')) && view === 'home') {
      cat = el.dataset.cat === cat ? 'All' : el.dataset.cat;
      render(true);
      const ch = $('.h-cats', root); if (ch && cat !== 'All') window.scrollTo({ top: Math.max(0, ch.getBoundingClientRect().top + window.scrollY - 12), behavior: UI.reduceMotion() ? 'auto' : 'smooth' });
      return;
    }
    if ((el = g('[data-cat]'))) {
      cat = el.dataset.cat; q = '';
      if (view !== 'home' && view !== 'menu') { location.hash = 'home'; return; }
      render(true);
      const list = $('#c-list', root); if (list && layout() !== 'phone') window.scrollTo({ top: Math.max(0, list.getBoundingClientRect().top + window.scrollY - 90), behavior: UI.reduceMotion() ? 'auto' : 'smooth' });
      return;
    }
    if ((el = g('[data-type]'))) { cart.type = el.dataset.type; if (cart.type === 'dine-in') cart.tableAt = Date.now(); saveCart(); refresh(); if (cart.type === 'delivery' && !D.addrOk(cart.addr)) addrSheet(); return; }
    if ((el = g('[data-pm]')) && root.contains(el)) { payMethod = el.dataset.pm; refresh(); return; }
    if (!(el = g('[data-act]'))) return;
    const a = el.dataset.act;
    if (a === 'search') { searchFrom = location.hash || '#home'; location.hash = 'search'; }
    else if (a === 'search-cancel') leaveSearch();
    else if (a === 'recent-clear') { forget(); setQuery(q); }
    else if (a === 'mode' || a === 'table' || a === 'branch') modeSheet();
    else if (a === 'addr') addrSheet();
    else if (a === 'filter') filterSheet();
    else if (a === 'veg') { vegOnly = !vegOnly; refresh(); }
    else if (a === 'clear') { q = ''; cat = 'All'; vegOnly = false; sortBy = 'menu'; render(true); }
    else if (a === 'signin') { signStay = !!el.closest('.cartpage, .c-order, .acc') || ['#cart', '#orders', '#account'].includes(location.hash); signinSheet(); }
    else if (a === 'account') location.hash = 'account';
    else if (a === 'signout') { me = null; saveMe(); watchPhone(); toast('Signed out'); render(true); }
    else if (a === 'install') install();
    else if (a === 'hide-install') { D.safeLS.set(IHK, '1'); refresh(); }
    else if (a === 'notify') UI.askNotify().then((r) => { toast(r === 'granted' ? 'Order alerts are on for this phone' : r === 'denied' ? 'Alerts are blocked. Allow notifications for this site in your browser settings.' : 'Alerts are not available in this browser', r === 'granted' ? 'ok' : 'warn', 3600); refresh(); });
    else if (a === 'about') aboutSheet();
    else if (a === 'dinein') { cart.type = 'dine-in'; saveCart(); refresh(); toast(`Ordering to Table ${cart.table}`); }
    else if (a === 'clear-cart') { cart.lines = []; saveCart(); refresh(); }
    else if (a === 'place') place(el);
    else if (a === 'call') callSheet();
  }
  // the search field and the list under it change together; typing keeps the cursor where it is
  function setQuery(t) {
    q = String(t || '');
    const inp = $('[data-in=q]', root); if (inp && inp.value !== q) inp.value = q;
    const list = $('#c-list', root); if (list) list.innerHTML = listHtml();
  }
  function leaveSearch() {
    q = '';
    if (searchFrom) { searchFrom = ''; history.back(); } else location.replace('#home');
  }
  function onInput(e) {
    if (e.target.matches('[data-in=q]')) { q = e.target.value; const list = $('#c-list', root); if (list) list.innerHTML = listHtml(); $$('[data-cat]', root).forEach((b) => b.setAttribute('aria-pressed', b.dataset.cat === cat && !q.trim())); }
  }
  function onChange(e) {
    const t = e.target;
    if (t.matches('[data-pickup]')) { cart.pickup = +t.value; saveCart(); }
    if (t.matches('[data-usepts]')) { cart.usePts = t.checked; saveCart(); refresh(); }
    if (t.matches('[data-usereward]')) { cart.useReward = t.checked; saveCart(); refresh(); }
  }
  function onSubmit(e) { const f = e.target.closest('[data-signin]'); if (f) { e.preventDefault(); doSignIn(f); } }
  function onKey(e) {
    if (e.key === 'Enter' && e.target.matches('.sx [data-in=q]')) { e.preventDefault(); remember(q); e.target.blur(); return; }
    if (e.key === 'Escape' && view === 'search') { leaveSearch(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.track[data-order]')) { e.preventDefault(); orderSheet(e.target.dataset.order); }
  }
  function onScroll(e) { if (e.target && e.target.classList && e.target.classList.contains('h-slides')) heroDots(); }

  /* ---------- public ---------- */
  function mount(el) { root = el; }
  // opts.table: arrived from a table QR code; opts.online: the online ordering app (takeaway by default)
  function show(v, opts = {}) {
    document.body.classList.add('c-mode');
    root.onclick = onClick; root.oninput = onInput; root.onchange = onChange; root.onsubmit = onSubmit; root.onkeydown = onKey;
    if (!root.dataset.hsOn) { root.dataset.hsOn = '1'; root.addEventListener('scroll', onScroll, true); }
    // a table's QR code names its branch (the main branch when it names none); an online link may name one too
    if (opts.table) { const br = opts.branch || D.MAIN; cart.table = opts.table; cart.type = 'dine-in'; cart.tableAt = Date.now(); cart.branch = br; cart.scan = { table: opts.table, at: Date.now(), branch: br }; saveCart(); }
    else if (opts.online && opts.branch) { cart.branch = opts.branch; saveCart(); }
    if (opts.online && (cart.type === 'dine-in' || (cart.type === 'delivery' && !delOn()))) { cart.type = 'takeaway'; saveCart(); }
    if (VR.isOpen()) VR.close();
    const was = view;
    view = ['home', 'menu', 'cart', 'orders', 'account', 'saved', 'search'].includes(v) ? v : 'home';
    if (view !== 'search') { if (was === 'search') q = ''; searchFrom = view === was ? searchFrom : ''; }
    // stamps the staff added by hand live on the guest's account: fetch them again when the card is on screen
    if (me && (view === 'account' || view === 'cart' || view === 'home')) loadMe();
    render();
    if (opts.online && !D.safeLS.get(MDK)) { D.safeLS.set(MDK, '1'); setTimeout(() => { if (view === 'home' && document.body.classList.contains('c-mode') && !UI.isOpen()) modeSheet(); }, 400); }
    if (view === 'search' && was !== 'search') setTimeout(() => { const i = $('.sx [data-in=q]', root); if (i) i.focus({ preventScroll: true }); }, 60);
    startTicker();
  }
  function onData() {
    const here = !!root && root.isConnected && document.body.classList.contains('c-mode');
    watchMine(here);
    if (!here) return;
    refresh();
    if (openSheet && openSheet.refresh) openSheet.refresh();
    if (VR.isOpen()) VR.update({ dishes: shown() });
  }
  function leave() { if (VR.isOpen()) VR.close(); clearInterval(ticker); document.body.classList.remove('c-mode'); }
  // after the data layer is up: follow this guest's orders and remember what they look like now
  function ready() { watchPhone(); for (const o of myOrders()) { lastSeen[o.id] = o.status; lastSeen[o.id + ':pay'] = o.pay && o.pay.status; lastSeen[o.id + ':run'] = runner(o); } }
  function setInstall(e) { installEvt = e; if (document.body.classList.contains('c-mode')) refresh(); }
  if (window.matchMedia) for (const w of [720, 1024]) { const mql = window.matchMedia(`(min-width: ${w}px)`); const fn = () => { if (root && document.body.classList.contains('c-mode')) render(); }; if (mql.addEventListener) mql.addEventListener('change', fn); else if (mql.addListener) mql.addListener(fn); }
  return { mount, show, onData, leave, ready, setInstall, get view() { return view; }, get signedIn() { return !!me; } };
})();

/* Printable and downloadable GST invoice, shared by the customer app and the billing software */
const Invoice = (() => {
  const { esc } = UI;
  const r2 = (p) => (Number(p || 0) / 100).toFixed(2);
  function payLabel(o) {
    const p = o.pay || {};
    if (p.status === 'paid') return p.method === 'card' ? `Card ${p.brand || ''} xx${p.last4 || ''}`.replace(/\s+/g, ' ').trim() : p.method === 'upi' ? 'UPI' : p.method === 'cash' ? 'Cash' : 'Paid';
    return p.status === 'pending' ? 'UPI (confirming)' : p.status === 'refunded' ? 'Refunded' : 'Unpaid';
  }
  // a bill carries its own branch's address, phone, GSTIN and FSSAI licence, whichever page shows it
  function lines(o) {
    const D = Data, p = o.pay || {}, s = D.eff(D.bOf(o)), br = D.branches().length > 1 ? s.branchName : '';
    const cust = o.custName || o.phone ? `${esc(o.custName || 'Guest')}${o.phone ? ` (xx${esc(String(o.phone).slice(-4))})` : ''}` : '';
    return `<div class="receipt">
      <div class="c"><h3>${esc(s.name)}</h3>${s.tagline ? `<div class="tg">${esc(s.tagline)}</div>` : ''}<div class="small">${br ? `${esc(br)}<br>` : ''}${esc(s.address)}<br>${esc(s.phone)}</div>
      <div class="small">GSTIN ${esc(s.gstin)}<br>FSSAI Lic. No. ${esc(s.fssai)}</div></div>
      <div class="hr"></div><div class="c"><b>Tax invoice</b></div>
      <table><tbody><tr><td>Invoice</td><td class="r">${esc(o.inv || o.id)}</td></tr><tr><td>Order</td><td class="r">${esc(o.id)}</td></tr>
      ${o.token ? `<tr><td>Token</td><td class="r"><b>${esc(o.token)}</b></td></tr>` : ''}
      <tr><td>Date</td><td class="r">${new Date(o.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</td></tr>
      <tr><td>${o.type === 'takeaway' ? 'Takeaway' : o.type === 'delivery' ? 'Delivery' : 'Table'}</td><td class="r">${o.type === 'delivery' ? '' : esc(o.table || '-')}</td></tr>
      ${cust ? `<tr><td>Customer</td><td class="r">${cust}</td></tr>` : ''}
      ${o.type === 'delivery' && o.addr ? `<tr><td colspan="2" class="small">Deliver to ${esc(o.addr.name || o.custName || 'the guest')}: ${esc(D.addrText(o.addr))}</td></tr>` : ''}</tbody></table>
      <div class="hr"></div>
      <table><tbody>${(o.items || []).map((l) => `<tr><td>${esc(l.name)}${(l.ex || []).map((x) => `<br><span class="small">+ ${esc(x.name)}</span>`).join('')}<br><span class="small">${l.qty} x ${(+l.price).toFixed(2)}</span></td><td class="r">${r2(Math.round(l.price * 100) * l.qty)}</td></tr>`).join('')}</tbody></table>
      <div class="hr"></div>
      <table><tbody><tr><td>Sub total</td><td class="r">${r2(o.sub)}</td></tr>
      ${D.discParts(o).map(([t, v]) => `<tr><td>${esc(t)}</td><td class="r">-${r2(v)}</td></tr>`).join('')}
      ${o.fee ? `<tr><td>Delivery charge</td><td class="r">${r2(o.fee)}</td></tr>` : ''}
      <tr><td>Taxable value</td><td class="r">${r2(o.taxable)}</td></tr>
      <tr><td>CGST @${o.rate / 2}%</td><td class="r">${r2(o.cgst)}</td></tr><tr><td>SGST @${o.rate / 2}%</td><td class="r">${r2(o.sgst)}</td></tr>
      ${o.round ? `<tr><td>Round off</td><td class="r">${r2(o.round)}</td></tr>` : ''}
      <tr class="tot"><td>Total</td><td class="r">${D.money(o.total, true)}</td></tr></tbody></table>
      <div class="hr"></div>
      <table><tbody><tr><td>Payment</td><td class="r">${esc(payLabel(o))}</td></tr>
      ${o.phone && o.stamps && p.status === 'paid' ? `<tr><td>Stamps earned</td><td class="r">${esc(o.stamps)}</td></tr>` : ''}
      ${o.phone && o.earn && p.status === 'paid' ? `<tr><td>Points earned</td><td class="r">${esc(o.earn)}</td></tr>` : ''}</tbody></table>
      <div class="hr"></div>
      <div class="c small">SAC ${esc(s.sac || '996331')} Restaurant service<br>No service charge levied. Thank you!</div></div>`;
  }
  // a printable page in the bill's style: a bill, or the day-end report
  function doc(title, inner) {
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400..700&family=Archivo:wdth,wght@112,800&family=Instrument+Serif:ital@1&display=swap" rel="stylesheet"><style>
      body{margin:0;padding:24px;background:#EDEDEF;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif}
      .receipt{font-size:12.5px;line-height:1.5;background:#fff;color:#0B0B0C;max-width:320px;margin:0 auto;padding:18px 16px;border-radius:6px;font-variant-numeric:tabular-nums}
      .c{text-align:center}h3{font-family:Archivo,'Arial Black',sans-serif;font-weight:800;font-stretch:112%;font-size:21px;line-height:1.05;letter-spacing:-.02em;text-transform:uppercase;margin:0}.tg{font-family:'Instrument Serif',Georgia,serif;font-style:italic;font-size:18px;line-height:1.1;margin:0 0 4px}.hr{border-top:1.5px dotted #A1A1A6;margin:9px 0}
      table{width:100%;border-collapse:collapse}td{padding:1px 0;vertical-align:top}td.r{text-align:right;white-space:nowrap}.tot td{font-weight:700;font-size:14px}.small{font-size:11px;color:#6C6C70}
      @media print{body{background:#fff;padding:0}.receipt{max-width:none}}</style></head><body>${inner}</body></html>`;
  }
  const html = (o) => doc(`${o.id} bill`, lines(o));
  return { lines, html, doc, payLabel };
})();
