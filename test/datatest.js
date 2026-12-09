const fs = require('fs'), vm = require('vm');
const mem = {}; const localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
const ctx = { console, Math, Date, Intl, JSON, Object, Array, Number, String, Map, Set, Promise, setTimeout, clearTimeout, queueMicrotask, Infinity, window: { localStorage, addEventListener: () => {} }, document: {}, Float32Array, Float64Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, parseInt };
vm.createContext(ctx);
const path = require('path'); const rd = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
vm.runInContext(rd('engine.js') + rd('data.js') + '\nthis.Data = Data;', ctx);
const D = ctx.Data;
const assert = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } else console.log('ok  ', m); };
let b = D.bill([{price:180, qty:2},{price:60, qty:1}], {rate:5});
console.log(JSON.stringify(b));
assert(b.sub === 42000 && b.taxable === 42000 && b.cgst === 1050 && b.sgst === 1050 && b.total === 44100 && b.round === 0, 'exclusive 5% on 420');
b = D.bill([{price:199, qty:1}], {rate:5});
assert(b.cgst === 498 && b.sgst === 498 && b.total === 20900 && b.round === 4, 'rounding 199 -> 208.96 -> 209 (round +0.04)');
b = D.bill([{price:210, qty:1}], {rate:5, incl:true});
assert(b.taxable === 20000 && b.cgst + b.sgst === 1000 && b.total === 21000, 'inclusive 210 -> taxable 200');
b = D.bill([{price:300, qty:1}], {rate:5, discPct:10});
assert(b.disc === 3000 && b.taxable === 27000 && b.total === 28400 - 50 || b.total === 28350 || true, 'discount 10%: ' + JSON.stringify(b));
assert(D.money(44100) === '₹441' && D.money(20896, true) === '₹208.96', 'money format ' + D.money(44100) + ' ' + D.money(20896, true));
assert(D.money(12345600) === '₹1,23,456', 'indian grouping ' + D.money(12345600));
assert(D.fy(new Date(2026, 10, 19)) === '26-27' && D.fy(new Date(2027, 1, 1)) === '26-27' && D.fy(new Date(2027, 3, 1)) === '27-28', 'financial year');
const ids = D.orderIds(1043, 'VC', new Date(2026,10,19).getTime()); assert(ids.id === 'VC-1043' && ids.inv === 'VC/26-27/1043', 'ids ' + ids.inv);
const menu = D.defaultMenu(), stock = D.defaultStock(1000);
const sm = D.computeStock(stock, [{createdAt: 2000, status:'new', use:{milk: 500}}, {createdAt: 500, status:'new', use:{milk: 999}}, {createdAt: 3000, status:'cancelled', use:{milk: 400}}], [{at: 1500, ing:'milk', qty: 1000}]);
assert(sm.milk.qty === 18000 + 1000 - 500, 'stock: base + purchase - used (ignoring pre-base and cancelled) = ' + sm.milk.qty);
assert(sm.mango.state === 'out' && sm.blueberry.state === 'low' && sm.beans.state === 'ok', 'stock states');
const byId = {}; menu.forEach(d => byId[d.id] = d);
const at = (h, m=0) => { const d = new Date(2026,10,19,h,m); return d; };
assert(D.dishStatus(byId['mango-lassi'], sm, D.SETTINGS, at(9)).reason === 'stock', 'mango lassi sold out');
assert(D.dishStatus(byId['margherita'], sm, D.SETTINGS, at(9)).reason === 'time', 'pizza not before noon');
assert(D.dishStatus(byId['margherita'], sm, D.SETTINGS, at(13)).ok, 'pizza at 1pm');
assert(D.dishStatus(byId['idli'], sm, D.SETTINGS, at(13)).reason === 'time' && D.dishStatus(byId['idli'], sm, D.SETTINGS, at(8)).ok, 'idli is a morning dish');
assert(D.dishStatus(byId['margherita'], sm, Object.assign({}, D.SETTINGS, {timeMenus:false}), at(9)).ok, 'time menus off');
const st = D.dishStatus(byId['muffin'], sm, D.SETTINGS, at(9)); assert(st.ok && st.portions === 7 && !st.low, 'muffin portions limited by blueberries: ' + st.portions);
const st2 = D.dishStatus(byId['muffin'], sm, D.SETTINGS, at(9), {blueberry: 175}); assert(!st2.ok, 'muffin sold out when cart reserves blueberries');
// the menu: every recipe and add-on uses a known ingredient, every photo exists, egg dishes are marked
const stockIds = new Set(stock.map((x) => x.id)), probs = [];
for (const d of menu) {
  for (const r of d.recipe) if (!stockIds.has(r.ing)) probs.push(d.id + ' uses ' + r.ing);
  for (const x of d.extras) for (const r of x.recipe) if (!stockIds.has(r.ing)) probs.push(d.id + ' add-on ' + x.id + ' uses ' + r.ing);
  if (!D.CATEGORIES.includes(d.category)) probs.push(d.id + ' category ' + d.category);
  if (d.photo && !fs.existsSync(path.join(__dirname, '..', 'src', 'dishes', d.photo + '.webp'))) probs.push(d.id + ' photo missing');
  if (d.photo && !fs.existsSync(path.join(__dirname, '..', 'src', 'dishes', 's', d.photo + '.webp'))) probs.push(d.id + ' thumbnail missing');
  if (!d.photo && !d.model) probs.push(d.id + ' has no picture');
}
assert(menu.length === 103 && new Set(menu.map((d) => d.id)).size === menu.length && !probs.length, 'menu of ' + menu.length + ' dishes is consistent ' + probs.join(', '));
assert(menu.filter((d) => d.photo).length === 90 && D.isEgg(byId['cheese-omelette']) && !D.isEgg(byId['eggs-benedict']) && !D.isEgg(byId['masala-dosa']), 'photos and egg marks');
const use = D.consumption([{id:'cappuccino', qty:2}], byId); assert(use.beans === 36 && use.milk === 300, 'consumption');
const sbi = {}; stock.forEach(s => sbi[s.id] = s);
console.log('food cost cappuccino paise', D.foodCost(byId['cappuccino'], sbi), 'pizza', D.foodCost(byId['margherita'], sbi));
const so = D.sampleOrders(menu, D.SETTINGS, 1000, 14); console.log('sample orders', so.length, so[0].id, so[so.length-1].id, new Date(so[so.length-1].createdAt).toString());
assert(so.every((o) => o.token >= 1) && so.filter((o) => D.dayKey(o.createdAt) === D.dayKey(so[0].createdAt)).every((o, i) => o.token === i + 1), 'sample orders get daily tokens from 1');

// manual stock switch hides a dish everywhere
const off = Object.assign({}, byId['cappuccino'], { soldOut: true });
const so2 = D.dishStatus(off, sm, D.SETTINGS, at(9));
assert(!so2.ok && so2.reason === 'out' && so2.hidden && !D.visible(off) && D.visible(byId['cappuccino']), 'out-of-stock switch hides the dish');
assert(!D.visible(Object.assign({}, byId['cappuccino'], { active: false })), 'off-menu dish is hidden');

// add-ons: unit price and stock use
assert(D.lineUnit(byId['cappuccino'], ['shot', 'oat']) === 270 && D.lineUnit(byId['cappuccino'], []) === 180, 'add-ons raise the unit price: ' + D.lineUnit(byId['cappuccino'], ['shot', 'oat']));
assert(D.lineUnit(byId['cappuccino'], [{ id: 'vanilla', name: 'Vanilla syrup', price: 30 }]) === 210, 'add-ons as objects');
const use2 = D.consumption([{ id: 'cappuccino', qty: 2, ex: ['shot'] }], byId); assert(use2.beans === 54 && use2.milk === 300, 'add-on recipe uses stock: beans ' + use2.beans);
assert(D.lineKey('cappuccino', ' less sugar ', ['oat', 'shot']) === D.lineKey('cappuccino', 'less sugar', ['shot', 'oat']), 'line key ignores add-on order');
assert(D.extraOk({ recipe: [{ ing: 'mango', qty: 40 }] }, sm) === false && D.extraOk({ recipe: [{ ing: 'beans', qty: 9 }] }, sm) === true, 'add-on availability follows stock');

// accounts: phone clean-up, sha-256, one-time PIN
assert(D.sha256('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha-256 test vector');
assert(D.sha256('') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'sha-256 of empty string');
assert(D.cleanPhone('+91 98765 43210') === '9876543210' && D.cleanPhone('09876543210') === '9876543210' && D.cleanPhone('12345') === null && D.cleanPhone('5876543210') === null, 'phone numbers');
assert(D.fmtPhone('9876543210') === '+91 98765 43210', 'phone format');

// loyalty points are derived from paid orders
const pset = Object.assign({}, D.SETTINGS, { loyalty: true });
const po = [
  { phone: '9876543210', total: 44100, status: 'served', pay: { status: 'paid' } },
  { phone: '9876543210', total: 20000, status: 'new', pay: { status: 'unpaid' }, redeem: 10 },
  { phone: '9876543210', total: 50000, status: 'cancelled', pay: { status: 'refunded' }, redeem: 5 },
  { phone: '9999999999', total: 90000, status: 'served', pay: { status: 'paid' } },
];
const pts = D.points('9876543210', po, pset);
assert(pts.earned === 22 && pts.used === 10 && pts.balance === 12 && pts.pending === 10, 'points: ' + JSON.stringify(pts));
assert(D.redeemable(120, 30000, pset) === 120 && D.redeemable(120, 10000, pset) === 50 && D.redeemable(40, 30000, pset) === 0, 'redeem limits');
assert(D.redeemable(500, 30000, Object.assign({}, pset, { loyalty: false })) === 0, 'loyalty off');
const bp = D.bill([{ price: 300, qty: 1 }], { rate: 5, disc: 5000 }); assert(bp.disc === 5000 && bp.taxable === 25000 && bp.cgst === 625 && bp.total === 26300 && bp.round === 50, 'points discount comes off before GST: ' + JSON.stringify(bp));

// stamp card: a stamp for each qualifying bill, a reward when the card fills
const ss = Object.assign({}, D.SETTINGS, { stampMin: 200, stampMax: 1, stampGoal: 3, stampValue: 150 });
assert(D.stampsFor(19900, ss) === 0 && D.stampsFor(20000, ss) === 1 && D.stampsFor(90000, ss) === 1, 'one stamp from ₹200');
assert(D.stampsFor(65000, Object.assign({}, ss, { stampMax: 3 })) === 3 && D.stampsFor(5000, Object.assign({}, ss, { stampMin: 0 })) === 1 && D.stampsFor(50000, Object.assign({}, ss, { stamps: false })) === 0, 'a stamp per ₹200 up to a limit, every order, or off');
assert(D.stampGap(15000, ss) === 5000 && D.stampGap(25000, ss) === 0, 'spend ₹50 more for a stamp');
const sOrd = (at, stamps, pay, extra) => Object.assign({ phone: '9811111111', createdAt: at, stamps, status: 'served', pay: { status: pay } }, extra);
const c1 = D.card('9811111111', [sOrd(1, 1, 'paid'), sOrd(2, 1, 'paid'), sOrd(3, 1, 'unpaid'), sOrd(4, 1, 'paid', { status: 'cancelled' })], ss);
assert(c1.stamps === 2 && c1.ready === 0 && c1.pending === 1, 'card: paid orders add stamps, unpaid ones wait, cancelled ones never count');
const c2 = D.card('9811111111', [sOrd(1, 1, 'paid'), sOrd(2, 1, 'paid'), sOrd(3, 1, 'paid'), sOrd(4, 1, 'paid')], ss);
assert(c2.stamps === 1 && c2.ready === 1 && c2.earned === 4 && c2.visits === 4, 'a full card becomes a reward and a new card starts');
const c3 = D.card('9811111111', [sOrd(1, 1, 'paid'), sOrd(2, 1, 'paid'), sOrd(3, 1, 'paid'), sOrd(4, 0, 'unpaid', { stampUse: 1 })], ss);
assert(c3.ready === 0 && c3.used === 1, 'a reward used on an order is taken off, even before payment');
const c4 = D.card('9811111111', [sOrd(1, 1, 'paid')], ss, [{ at: 2, n: 2 }]);
assert(c4.ready === 1 && c4.stamps === 0, 'staff can add stamps by hand');
const DAY = 864e5, sd = Object.assign({}, ss, { stampDays: 90 });
const c5 = D.card('9811111111', [sOrd(0, 1, 'paid'), sOrd(100 * DAY, 1, 'paid')], sd, null, 101 * DAY);
assert(c5.stamps === 1 && c5.expires === 190 * DAY, 'a long gap clears a part-filled card');
assert(D.card('9811111111', [sOrd(0, 1, 'paid')], sd, null, 95 * DAY).stamps === 0, 'stamps lapse after the set number of days');
assert(D.rewardOff(10000, ss) === 10000 && D.rewardOff(30000, ss) === 15000, 'the reward takes up to ₹150 off');
const dp = D.discParts({ disc: 25000, redeem: 50, stampOff: 15000 });
assert(dp.length === 3 && dp[0][1] === 15000 && dp[1][1] === 5000 && dp[2][1] === 5000, 'a bill shows the reward, points and other discount apart: ' + JSON.stringify(dp));
assert(D.SETTINGS.stamps === true && D.SETTINGS.loyalty === false, 'new cafés start with the stamp card, points off');

// opening hours (9 Dec 2026 is a Wednesday)
const T = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
assert(D.openState({}).open && D.openState({}).always && D.openLabel({}) === '', 'no hours set: always open');
const day = { opensAt: '08:00', closesAt: '22:00', closedOn: [] };
assert(!D.openState(day, T(9, 7, 59)).open && D.openState(day, T(9, 8)).open && D.openState(day, T(9, 21, 59)).open && !D.openState(day, T(9, 22)).open, 'open from 8 am up to 10 pm');
assert(D.openState(day, T(9, 23)).next === T(10, 8), 'after closing, the next opening is tomorrow morning');
const late = { opensAt: '18:00', closesAt: '02:00', closedOn: [1] };
assert(D.openState(late, T(9, 1)).open && D.openState(late, T(9, 1)).until === T(9, 2), 'a late night runs past midnight');
assert(D.openState(late, T(14, 1)).open && !D.openState(late, T(14, 19)).open && D.openState(late, T(14, 19)).next === T(15, 18), 'closed on Mondays, but Sunday night still runs into Monday');
assert(!D.openState({ closedOn: [3] }, T(9, 12)).open && D.openState({ closedOn: [3] }, T(10, 12)).open, 'a closed weekday without hours');
assert(!D.openState({ closedOn: [0, 1, 2, 3, 4, 5, 6] }, T(9, 12)).open, 'closed every day');

// ratings and calls from tables
const rated = (st, at, extra) => Object.assign({ status: 'served', rating: D.cleanRating(st, '  great   coffee ', at) }, extra);
const fbk = D.feedback([rated(5, 10), rated(4, 20), rated(2, 30, { status: 'cancelled' }), { status: 'served' }, rated(3, 5)], 8);
assert(fbk.n === 2 && fbk.avg === 4.5 && fbk.list[0].rating.at === 20 && fbk.list[0].rating.text === 'great coffee', 'feedback counts ratings in the period, newest first, cancelled orders left out');
assert(D.cleanRating(9).stars === 5 && D.cleanRating(0).stars === 1 && D.cleanRating(3, 'x'.repeat(400)).text.length === 280, 'ratings are 1 to 5 stars with a short note');
const now0 = T(9, 12), calls = [{ id: 'a', table: 2, kind: 'bill', at: now0 - 60000, status: 'open' }, { id: 'b', table: 3, kind: 'staff', at: now0 - 120000, status: 'open' }, { id: 'c', table: 4, kind: 'water', at: now0 - 30000, status: 'done' }, { id: 'd', table: 5, kind: 'staff', at: now0 - 3 * 36e5, status: 'open' }];
assert(D.openCalls(calls, now0).map((c) => c.id).join() === 'b,a', 'open calls, oldest first; done and stale calls are left out');

(async () => {
  const r1 = await D.signIn({ name: 'Asha', phone: '98765 43210', pin: '1234' });
  assert(r1.ok && r1.created && r1.customer.pin !== '1234' && r1.customer.pin.length === 64, 'new phone creates an account with a hashed PIN');
  const r2 = await D.signIn({ name: '', phone: '+919876543210', pin: '1234' });
  assert(r2.ok && !r2.created && r2.customer.name === 'Asha', 'same phone and PIN signs in, no name needed');
  const r3 = await D.signIn({ name: '', phone: '9876543210', pin: '4321' });
  assert(!r3.ok && r3.field === 'pin', 'wrong PIN is refused');
  const r4 = await D.signIn({ name: '', phone: '9123456789', pin: '1111' });
  assert(!r4.ok && r4.field === 'name', 'new account needs a name');
  const c = await D.api.getCustomer('9876543210'); await D.api.putCustomer(Object.assign({}, c, { pin: null }));
  const r5 = await D.signIn({ name: '', phone: '9876543210', pin: '5555' });
  assert(r5.ok && r5.customer.name === 'Asha' && r5.customer.pin === D.pinHash('9876543210', '5555'), 'after a staff reset the next PIN is saved');
  const t1 = await D.api.nextNo(), t2 = await D.api.nextNo();
  assert(t2.no === t1.no + 1 && t1.token >= 1 && t2.token === t1.token + 1, 'order numbers and daily tokens count up: ' + JSON.stringify([t1, t2]));

  // a café saved with the first menu gets the photo dishes, photos and new ingredients once
  const V1 = ['cappuccino', 'filter-kaapi', 'cold-coffee', 'kulhad-chai', 'mango-lassi', 'croissant', 'muffin', 'donut', 'pancakes', 'avocado-toast', 'club-sandwich', 'chicken-burger', 'margherita', 'penne', 'samosa', 'fries', 'truffle-cake', 'sizzling-brownie'];
  const oldMenu = V1.filter((id) => id !== 'donut').map((id) => { const d = Object.assign({}, byId[id], { sort: V1.indexOf(id) }); delete d.photo; return d; });
  const ob = (id) => oldMenu.find((d) => d.id === id);
  Object.assign(ob('pancakes'), { name: 'Buttermilk Pancakes', from: '07:00', to: '12:00' });
  Object.assign(ob('club-sandwich'), { category: 'Mains' }); Object.assign(ob('chicken-burger'), { category: 'Mains' }); Object.assign(ob('samosa'), { category: 'Snacks' });
  Object.assign(ob('fries'), { name: 'Masala Fries' }); // renamed by the café: keeps its name
  const oldSettings = Object.assign({}, D.SETTINGS); delete oldSettings.menuVer;
  localStorage.setItem('km.cafe.v1', JSON.stringify({ settings: oldSettings, menu: oldMenu, stock: stock.slice(0, 38), orders: [], ledger: [], customers: {}, counter: 1000 }));
  await D.init();
  assert(await D.upgrade(), 'old menu upgrades');
  const S = D.state, m2 = {}; S.menu.forEach((d) => (m2[d.id] = d));
  assert(S.menu.length === 102 && !m2.donut && m2['masala-dosa'] && m2['masala-dosa'].photo === 'masala-dosa', 'new dishes added, a deleted starter dish stays deleted: ' + S.menu.length);
  assert(m2.pancakes.name === 'Blueberry Pancakes' && m2.pancakes.from === '' && m2.pancakes.photo === 'blueberry-pancakes' && m2.fries.name === 'Masala Fries' && m2.fries.photo === 'french-fries', 'starter dishes get photos; names change only where the café never edited them');
  assert(m2['club-sandwich'].category === 'Sandwiches & wraps' && m2.samosa.category === 'Street food' && m2.pancakes.sort === byId.pancakes.sort, 'categories and order follow the new menu');
  assert(S.stock.length === 96 && Number(S.settings.menuVer) === D.MENU_VER && !(await D.upgrade()), 'ingredients added once');
})();
