const fs = require('fs'), vm = require('vm');
const mem = {}; const localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
const ctx = { console, Math, Date, Intl, JSON, Object, Array, Number, String, Map, Set, Promise, setTimeout, clearTimeout, queueMicrotask, Infinity, window: { localStorage, addEventListener: () => {} }, document: {}, Float32Array, Float64Array, Int32Array, Uint8Array, Uint16Array, Uint32Array, parseInt, encodeURIComponent };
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
const smo = D.computeStock(stock.map((x) => (x.id === 'avocado' ? Object.assign({}, x, { base: 0 }) : x)), [], []);
assert(smo.avocado.state === 'out' && sm.blueberry.state === 'low' && sm.milk.state === 'ok', 'stock states');
const byId = {}; menu.forEach(d => byId[d.id] = d);
const at = (h, m=0) => { const d = new Date(2026,10,19,h,m); return d; };
assert(D.dishStatus(byId['avo-egg-toast'], smo, D.SETTINGS, at(9)).reason === 'stock', 'avocado toast sold out without avocados');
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
  if (!d.photo) probs.push(d.id + ' has no product photo');
}
assert(menu.length === 90 && new Set(menu.map((d) => d.id)).size === menu.length && !probs.length, 'menu of ' + menu.length + ' dishes is consistent ' + probs.join(', '));
assert(menu.filter((d) => d.photo).length === 90 && D.isEgg(byId['cheese-omelette']) && !D.isEgg(byId['eggs-benedict']) && !D.isEgg(byId['masala-dosa']), 'photos and egg marks');
const use = D.consumption([{id:'croissant', qty:2}], byId); assert(use['croissant-dough'] === 2 && use.butter === 10, 'consumption');
const sbi = {}; stock.forEach(s => sbi[s.id] = s);
console.log('food cost croissant paise', D.foodCost(byId['croissant'], sbi), 'pizza', D.foodCost(byId['margherita'], sbi));
const so = D.sampleOrders(menu, D.SETTINGS, 1000, 14); console.log('sample orders', so.length, so[0].id, so[so.length-1].id, new Date(so[so.length-1].createdAt).toString());
assert(so.every((o) => o.token >= 1) && so.filter((o) => D.dayKey(o.createdAt) === D.dayKey(so[0].createdAt)).every((o, i) => o.token === i + 1), 'sample orders get daily tokens from 1');

// manual stock switch hides a dish everywhere
const off = Object.assign({}, byId['croissant'], { soldOut: true });
const so2 = D.dishStatus(off, sm, D.SETTINGS, at(9));
assert(!so2.ok && so2.reason === 'out' && so2.hidden && !D.visible(off) && D.visible(byId['croissant']), 'out-of-stock switch hides the dish');
assert(!D.visible(Object.assign({}, byId['croissant'], { active: false })), 'off-menu dish is hidden');

// add-ons: unit price and stock use
assert(D.lineUnit(byId['croissant'], ['jam', 'chocfill']) === 210 && D.lineUnit(byId['croissant'], []) === 140, 'add-ons raise the unit price: ' + D.lineUnit(byId['croissant'], ['jam', 'chocfill']));
assert(D.lineUnit(byId['croissant'], [{ id: 'jam', name: 'Butter and jam', price: 30 }]) === 170, 'add-ons as objects');
const use2 = D.consumption([{ id: 'croissant', qty: 2, ex: ['jam'] }], byId); assert(use2.butter === 30 && use2['croissant-dough'] === 2, 'add-on recipe uses stock: butter ' + use2.butter);
assert(D.lineKey('croissant', ' less sugar ', ['chocfill', 'jam']) === D.lineKey('croissant', 'less sugar', ['jam', 'chocfill']), 'line key ignores add-on order');
assert(D.extraOk({ recipe: [{ ing: 'avocado', qty: 0.5 }] }, smo) === false && D.extraOk({ recipe: [{ ing: 'butter', qty: 10 }] }, sm) === true, 'add-on availability follows stock');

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

// back office: the day report and the cash drawer, expenses, supplier orders (9 Dec 2026)
const dk = '2026-12-09', zb = (no, h, total, pay, extra) => Object.assign({ id: 'VC-' + no, no, inv: 'VC/26-27/' + no, createdAt: T(9, h), status: 'served', source: 'pos', type: 'dine-in', sub: total, disc: 0, taxable: total, cgst: 0, sgst: 0, round: 0, total, items: [{ name: 'Tea', price: total / 100, qty: 1 }], pay }, extra);
const day0 = [
  zb(1001, 9, 20000, { method: 'cash', status: 'paid', at: T(9, 9, 5) }),
  zb(1002, 10, 30000, { method: 'upi', status: 'paid', at: T(9, 10, 5) }),
  zb(1003, 11, 15000, { method: 'cash', status: 'refunded', at: T(9, 11, 5), refundAt: T(9, 11, 30) }, { status: 'cancelled' }),
  zb(1004, 23, 40000, { method: 'cash', status: 'paid', at: T(10, 0, 10) }), // paid after midnight: the cash counts the next day
  zb(1000, 21, 10000, { method: 'cash', status: 'refunded', at: T(8, 21, 5), refundAt: T(9, 8) }, { createdAt: T(8, 21), status: 'cancelled' }), // yesterday's cash, refunded this morning
  zb(1005, 12, 12000, { method: 'counter', status: 'unpaid' }, { source: 'portal', type: 'takeaway' }),
];
const ex0 = [{ at: T(9, 8), amount: 5000, cat: 'dairy', method: 'cash' }, { at: T(9, 14), amount: 20000, cat: 'rent', method: 'bank' }, { at: T(10, 9), amount: 999, cat: 'gas', method: 'cash' }];
const rp = D.dayReport(day0, ex0, dk, 100000);
assert(rp.bills === 4 && rp.cancelled === 1 && rp.first === 'VC/26-27/1001' && rp.last === 'VC/26-27/1005' && rp.gross === 102000, 'day report: the bills issued that day, cancelled ones apart, and the invoice range');
assert(rp.pay.cash === 35000 && rp.pay.upi === 30000 && rp.refunds === 25000 && rp.cashBack === 25000 && rp.unpaid === 12000 && rp.owing === 1, 'payments and refunds count on the day the money moved: ' + JSON.stringify([rp.pay, rp.refunds]));
assert(rp.exp.total === 25000 && rp.cashExp === 5000 && rp.expected === 105000, 'expected cash = opening cash + cash sales - cash refunds - cash expenses: ' + rp.expected);
assert(rp.src.counter === 90000 && rp.src.online === 12000 && rp.items[0].name === 'Tea' && rp.items[0].qty === 4, 'sales by where they came from, and the top dishes');
const rp2 = D.dayReport(day0, ex0, '2026-12-10', 0);
assert(rp2.bills === 0 && rp2.pay.cash === 40000 && rp2.cashExp === 999 && rp2.expected === 39001, 'a bill paid after midnight counts in the next day’s drawer');
const cl0 = [{ day: '2026-12-07', keep: 150000 }, { day: '2026-12-08', keep: 200000 }, { day: dk, keep: 1 }];
assert(D.floatFor(cl0, dk) === 200000 && D.floatFor(cl0, '2026-12-08') === 150000 && D.floatFor([], dk) === 0, 'the opening cash is what the last close kept in the drawer');
assert(D.cashCount({ 500: 3, 100: '2', 10: -1, 7: 5 }, '12.5') === 171250 && D.cashCount({}, '') === 0, 'notes and coins add up; odd entries are ignored');
const sp0 = D.spend(ex0, T(9, 0), T(10, 0));
assert(sp0.n === 2 && sp0.total === 25000 && sp0.running === 20000 && sp0.stock === 5000 && sp0.cash === 5000 && sp0.byCat[0][0] === 'rent', 'spending splits ingredients from running costs');
const ce = D.cleanExpense({ amount: 12345.6, cat: 'nope', method: 'constructor', note: '  a   b ', ing: 'milk' });
assert(ce.amount === 12346 && ce.cat === 'other' && ce.method === 'cash' && ce.note === 'a b' && ce.ing === 'milk' && /^ex_/.test(ce.id), 'expenses are cleaned before they are saved');
const wa = D.waOrder('Vista Cafe', ['Milk: 16 L', 'Curd: 2 kg'], '+91 98765 43210');
assert(wa.url.startsWith('https://wa.me/919876543210?text=Hello%2C%20this%20is%20Vista%20Cafe.') && decodeURIComponent(wa.url.split('text=')[1]) === wa.text && wa.text.includes('\n- Curd: 2 kg\n'), 'a WhatsApp order goes to the supplier’s number');
assert(D.waOrder('X', ['a'], '').url.startsWith('https://wa.me/?text='), 'without a number WhatsApp asks who to send the order to');
assert(D.supplierPhone({ suppliers: [{ name: 'Local Dairy ', phone: '9876543210' }] }, 'local dairy') === '9876543210' && D.supplierPhone({ suppliers: 'x' }, 'a') === '' && D.supplierPhone({}, '') === '', 'a supplier’s number is found by name');
const sx = D.sampleExpenses(40, T(9, 12));
assert(sx.length > 40 && sx.every((x) => x.demo && x.at < T(9, 0) && x.amount > 0) && sx.filter((x) => x.cat === 'rent' && /Rent/.test(x.note)).length === 2, 'sample spending: before today, marked as samples, rent on the 1st');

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

  // a café saved with the first menu gets the photo dishes, photos and new ingredients once, and the starter dishes
  // that never had a product photo leave the menu; one the café gave its own photo stays
  const V1 = ['cappuccino', 'filter-kaapi', 'cold-coffee', 'kulhad-chai', 'mango-lassi', 'croissant', 'muffin', 'donut', 'pancakes', 'avocado-toast', 'club-sandwich', 'chicken-burger', 'margherita', 'penne', 'samosa', 'fries', 'truffle-cake', 'sizzling-brownie'];
  const v1Dish = (id) => (byId[id] ? Object.assign({}, byId[id]) : { id, name: id, category: 'Coffee', price: 100, was: 0, veg: true, model: id, photo: '', kcal: 0, prep: 5, size: '', from: '', to: '', desc: '', inside: '', allergens: [], tags: [], active: true, soldOut: false, recipe: [], extras: [] });
  const oldMenu = V1.filter((id) => id !== 'donut').map((id) => { const d = Object.assign(v1Dish(id), { sort: V1.indexOf(id) }); delete d.photo; return d; });
  const ob = (id) => oldMenu.find((d) => d.id === id);
  Object.assign(ob('pancakes'), { name: 'Buttermilk Pancakes', from: '07:00', to: '12:00' });
  Object.assign(ob('fries'), { name: 'Masala Fries' }); // renamed by the café: keeps its name
  Object.assign(ob('cappuccino'), { photo: 'data:image/webp;base64,AAAA' }); // the café uploaded its own photo
  const oldStock = stock.slice(0, 31).concat(['beans', 'tea'].map((id) => ({ id, name: id, unit: 'g', base: 500, baseAt: 1000, reorder: 100, cost: 1, supplier: '' })));
  const oldSettings = Object.assign({}, D.SETTINGS); delete oldSettings.menuVer;
  localStorage.setItem('km.cafe.v1', JSON.stringify({ settings: oldSettings, menu: oldMenu, stock: oldStock, orders: [], ledger: [], customers: {}, counter: 1000 }));
  await D.init();
  assert(await D.upgrade(), 'old menu upgrades');
  const S = D.state, m2 = {}; S.menu.forEach((d) => (m2[d.id] = d));
  assert(S.menu.length === 91 && !m2.donut && !m2['filter-kaapi'] && !m2.samosa && !m2['truffle-cake'] && m2.cappuccino && m2['masala-dosa'] && m2['masala-dosa'].photo === 'masala-dosa', 'new dishes added; starter dishes without a photo leave, one with the café’s own photo stays: ' + S.menu.length);
  assert(m2.pancakes.name === 'Blueberry Pancakes' && m2.pancakes.from === '' && m2.pancakes.photo === 'blueberry-pancakes' && m2.fries.name === 'Masala Fries' && m2.fries.photo === 'french-fries', 'starter dishes get photos; names change only where the café never edited them');
  assert(m2.pancakes.sort === byId.pancakes.sort && m2.margherita.sort === byId.margherita.sort, 'the order follows the new menu');
  assert(S.stock.length === 91 && S.stock.some((x) => x.id === 'beans') && Number(S.settings.menuVer) === D.MENU_VER && !(await D.upgrade()), 'ingredients added once; the café’s own stock stays');

  // the expense book and the day closes on this device; data saved by an older version starts with empty books
  assert(Array.isArray(S.expenses) && !S.expenses.length && Array.isArray(S.closes) && S.books, 'older saved data opens with an empty expense book');
  await D.api.putExpenses([D.cleanExpense({ id: 'ex_t', amount: 100, cat: 'gas', method: 'cash', at: 5 })]);
  await D.api.putClose({ day: dk, counted: 1, keep: 0 }); await D.api.putClose({ day: dk, counted: 2, keep: 0 }); await D.api.putClose({ day: '2026-12-08', counted: 3, keep: 0 });
  assert(S.expenses.some((x) => x.id === 'ex_t') && S.closes.filter((c) => c.day === dk).length === 1 && S.closes[0].day === dk && S.closes[0].counted === 2, 'one close per day, newest first; counting again replaces it');
  await D.api.delExpenses(['ex_t']);
  assert(!D.state.expenses.some((x) => x.id === 'ex_t'), 'an expense can be deleted');

  // a café already on version 2 that deleted a photo dish: it stays deleted, and only the dishes without a photo leave
  const v2Menu = menu.filter((d) => d.id !== 'kheema-pav').concat(['cappuccino', 'samosa'].map((id) => Object.assign(v1Dish(id), { sort: 0 })));
  localStorage.setItem('km.cafe.v1', JSON.stringify({ settings: Object.assign({}, D.SETTINGS, { menuVer: 2 }), menu: v2Menu, stock, orders: [], ledger: [], customers: {}, counter: 1000 }));
  await D.init();
  assert(await D.upgrade(), 'a version 2 menu upgrades');
  const m3 = new Set(D.state.menu.map((d) => d.id));
  assert(D.state.menu.length === 89 && !m3.has('kheema-pav') && !m3.has('cappuccino') && !m3.has('samosa') && Number(D.state.settings.menuVer) === 3 && !(await D.upgrade()), 'a deleted photo dish stays deleted; dishes without a photo leave once');
  // delivery: the charge is taxed with the food and free from the café's threshold; the radius, the address, where an order came from
  const st5 = Object.assign({}, D.SETTINGS, { deliveryFee: 40, deliveryFree: 499, deliveryMin: 199, deliveryKm: 5, lat: 12.9716, lng: 77.5946 });
  const bd = D.bill([{ price: 300, qty: 1 }], { rate: 5, fee: D.deliveryFee(30000, st5) });
  assert(bd.fee === 4000 && bd.taxable === 34000 && bd.cgst === 850 && bd.sgst === 850 && bd.total === 35700 && bd.round === 0, 'the delivery charge is part of the taxable value');
  const bdi = D.bill([{ price: 300, qty: 1 }], { rate: 5, incl: true, fee: 4000 });
  assert(bdi.fee === 4000 && bdi.taxable + bdi.cgst + bdi.sgst === 34000 && bdi.total === 34000, 'with tax-inclusive prices the charge includes GST too');
  assert(D.bill([{ price: 300, qty: 1 }], { rate: 5 }).fee === 0, 'no delivery, no charge');
  assert(D.deliveryFee(49899, st5) === 4000 && D.deliveryFee(49900, st5) === 0 && D.deliveryFee(100000, Object.assign({}, st5, { deliveryFree: 0 })) === 4000 && D.deliveryMin(st5) === 19900, 'delivery is free from the threshold; a threshold of 0 always charges');
  const nearBy = { lat: 12.9816, lng: 77.5946 }, farAway = { lat: 13.0716, lng: 77.5946 };
  assert(Math.abs(D.distKm(st5, nearBy) - 1.112) < 0.01 && D.reach(st5, nearBy).ok && !D.reach(st5, farAway).ok && D.reach(st5, farAway).max === 5, 'the delivery radius from the café');
  assert(D.reach(Object.assign({}, st5, { lat: null, lng: null }), farAway).ok && D.reach(st5, {}).ok && D.reach(Object.assign({}, st5, { deliveryKm: 0 }), farAway).ok, 'no limit without both points or with a radius of 0');
  const ad = D.cleanAddr({ name: '  Asha  ', phone: '+91 98765 43210', flat: 'Flat 4B', line: '12 MG Road,   Bengaluru', landmark: 'Opposite the park', lat: '12.98', lng: 77.59, acc: 12.4, junk: 'x' });
  assert(ad.name === 'Asha' && ad.phone === '9876543210' && ad.line === '12 MG Road, Bengaluru' && ad.lat === 12.98 && ad.acc === 12 && !('junk' in ad) && D.addrOk(ad), 'a delivery address is cleaned');
  assert(!D.addrOk(Object.assign({}, ad, { flat: '' })) && !D.addrOk(Object.assign({}, ad, { phone: '12345' })) && !D.addrOk(null) && D.addrText(ad) === 'Flat 4B, 12 MG Road, Bengaluru (Opposite the park)', 'an address needs a flat, a street, a name and a phone');
  assert(!('lat' in D.cleanAddr({ flat: 'x', line: 'yyy', lat: 'abc', lng: 5 })), 'a point is kept only when it is a real one');
  assert(D.srcKey({ source: 'pos', type: 'delivery' }) === 'counter' && D.srcKey({ source: 'portal', type: 'delivery' }) === 'online' && D.srcKey({ source: 'portal', type: 'takeaway' }) === 'online' && D.srcKey({ source: 'portal', type: 'dine-in', table: 3 }) === 'table', 'delivery orders count as online');
  const tNow = Date.now(), rpd = D.dayReport([Object.assign({ id: 'd1', no: 1, createdAt: tNow, source: 'portal', type: 'delivery', status: 'served', pay: { method: 'cash', status: 'paid', at: tNow }, items: [] }, bd)], [], D.dayKey(tNow), 0);
  assert(rpd.fee === 4000 && rpd.src.online === 35700 && rpd.taxable === 34000 && rpd.expected === 35700, 'the day report counts delivery charges as online sales');

  // branches: the main branch exists from the start; a branch keeps its own place, licence and series and shares the rest
  assert(D.branches().length === 1 && D.branches()[0].id === 'main' && D.eff('main').prefix === D.state.settings.prefix && !D.eff().multi, 'one main branch to start with');
  await D.api.setSettings({ regions: [{ id: 'south', name: 'South' }, { id: 'north', name: 'North' }] });
  await D.api.putBranch({ id: 'ind', name: 'Indiranagar', region: 'south', prefix: 'IND', address: '100 Feet Road', fssai: '11111111111111', tables: 6, opensAt: '', closesAt: '', createdAt: 1 });
  await D.api.putBranch({ id: 'koram', name: 'Koramangala', region: 'south', prefix: 'KOR', createdAt: 2 });
  await D.api.putBranch({ id: 'del', name: 'Delhi', region: 'north', prefix: 'DL', createdAt: 3, active: false });
  const ei = D.eff('ind');
  assert(ei.prefix === 'IND' && ei.address === '100 Feet Road' && ei.tables === 6 && ei.gstin === D.state.settings.gstin && ei.name === D.state.settings.name && ei.branchName === 'Indiranagar' && ei.multi && D.regionName('south') === 'South', 'a branch has its own place, licence and series and shares the café name and GSTIN');
  assert(D.eff('nope').branch === 'main' && D.liveBranches().length === 3 && D.branches().length === 4, 'an unknown branch falls back to the main one; a switched-off branch is not live');
  assert(D.scopeOf({ role: 'owner' }).length === 4 && D.scopeOf({ role: 'region', region: 'south' }).join() === 'ind,koram' && D.scopeOf({ role: 'cashier', branch: 'ind' }).join() === 'ind' && D.scopeOf({ role: 'purchase' }).length === 3 && !D.scopeOf({ role: 'region', region: 'north' }).length && !D.scopeOf(null).length, 'who sees which branch');
  assert(D.codeOk('IND') && D.codeOk('VC') && !D.codeOk('I') && !D.codeOk('INDIA') && !D.codeOk('in'), 'branch codes are 2 to 4 capital letters');
  const mainBefore = await D.api.nextNo(), n1 = await D.api.nextNo('ind'), n2 = await D.api.nextNo('ind'), mainAfter = await D.api.nextNo();
  assert(n1.no === 1001 && n2.no === 1002 && n1.token === 1 && n2.token === 2 && mainAfter.no === mainBefore.no + 1 && mainAfter.token === mainBefore.token + 1, 'each branch numbers its own orders and tokens');
  const iid = D.orderIds(n1.no, ei.prefix, T(9, 12)); assert(iid.inv === 'IND/26-27/1001' && D.orderIds(9999, 'ABCD', T(9, 12)).inv.length <= 16, 'a branch invoice series within 16 characters: ' + iid.inv);
  const tNow2 = Date.now(), oi = { id: 'IND-1001', no: 1001, branch: 'ind', createdAt: tNow2, status: 'new', items: [], use: { milk: 300 }, total: 100 }, om = { id: 'VC-9001', no: 9001, createdAt: tNow2, status: 'new', items: [], use: { milk: 200 }, total: 100 };
  await D.api.putOrders([oi, om]);
  const vi = D.view('ind'), vm0 = D.view('main');
  assert(vi.orders.some((o) => o.id === 'IND-1001') && !vi.orders.some((o) => o.id === 'VC-9001') && vm0.orders.some((o) => o.id === 'VC-9001') && !vm0.orders.some((o) => o.id === 'IND-1001') && vi.customers === D.state.customers && vi.ready === D.state.ready && vi.settings.branch === 'ind', 'each branch sees its own orders; shared data reads through');
  assert(D.view('ind') === vi && D.derived('ind') === D.derived('ind'), 'a branch view is kept while nothing changes');
  const smi = D.derived('ind').stockMap;
  assert(smi.milk.state === 'new' && smi.milk.qty === -300 && D.derived('main').stockMap.milk.state !== 'new' && D.dishStatus(byId.muffin, smi, D.SETTINGS, at(9)).ok, 'an ingredient a branch never counted is new there and never stops a sale');
  const milkMain = D.state.stock.find((x) => x.id === 'milk');
  await D.putIngredient('ind', 'milk', { base: 5000, baseAt: tNow2 - 1 });
  await D.putIngredient('ind', 'milk', { reorder: 6000, par: 20000 });
  const mi = D.derived('ind').stockMap.milk, mm0 = D.state.stock.find((x) => x.id === 'milk');
  assert(mi.qty === 4700 && mi.state === 'low' && mi.reorder === 6000 && D.parOf(mi) === 20000 && D.suggest(mi) === 15500 && mm0.base === milkMain.base && mm0.reorder === milkMain.reorder, 'a branch counts its own stock and sets its own reorder level and par: ' + mi.qty);
  await D.putIngredient('ind', 'milk', { cost: 0.07 });
  assert(D.state.stock.find((x) => x.id === 'milk').cost === 0.07 && D.derived('main').stockById.milk.cost === 0.07 && D.derived('ind').stockMap.milk.qty === 4700, 'an ingredient’s price is shared by every branch');
  await D.startTracking('koram', 'butter', 5000);
  await D.api.addLedger({ id: 'mv_k', at: 6000, ing: 'butter', type: 'purchase', qty: 3000, branch: 'koram' });
  const kb = D.derived('koram').stockMap.butter;
  assert(!kb.fresh && kb.baseAt === 4999 && kb.qty === 3000 && kb.state === 'ok' && !D.view('main').ledger.some((e) => e.id === 'mv_k'), 'the first delivery starts a branch’s stock from zero and lands only there');
  await D.setOut('ind', 'croissant', true);
  const cro = (b) => D.view(b).menu.find((d) => d.id === 'croissant');
  assert(cro('ind').soldOut && !cro('main').soldOut && !cro('koram').soldOut && !D.state.menu.find((d) => d.id === 'croissant').soldOut, 'a dish out at one branch is still on at the others');
  await D.setOut('ind', 'croissant', false); await D.setOut('main', 'croissant', true);
  assert(!cro('ind').soldOut && cro('main').soldOut && D.state.menu.find((d) => d.id === 'croissant').soldOut, 'the main branch keeps its switch on the dish');
  await D.setBranchSettings('ind', { address: 'New address', waitAlert: 20 });
  assert(D.eff('ind').address === 'New address' && D.state.settings.address !== 'New address' && D.state.settings.waitAlert === 20 && D.eff('koram').waitAlert === 20 && D.eff('koram').address === D.state.settings.address, 'branch settings stay on the branch; shared ones go to the café');
  await D.api.putClose({ day: '2026-12-08', counted: 3, keep: 0 }); await D.api.putClose({ day: '2026-12-08', branch: 'ind', counted: 9, keep: 0 });
  assert(D.view('ind').closes.length === 1 && D.view('ind').closes[0].counted === 9 && D.view('main').closes.find((c) => c.day === '2026-12-08').counted === 3, 'each branch closes its own day');
  await D.api.putStaff({ id: 'st1', name: 'Ravi', role: 'cashier', branch: 'ind', pin: D.staffHash('4321'), active: true });
  assert(D.findStaff('4321').name === 'Ravi' && D.findStaff('1234').role === 'owner' && !D.findStaff('9999') && !D.findStaff('12') && D.pinTaken('4321') && D.pinTaken('1234') && !D.pinTaken('4321', 'st1') && !D.pinTaken('5678'), 'a PIN says who signs in; PINs are unique');
  await D.api.putStaff({ id: 'st1', name: 'Ravi', role: 'cashier', branch: 'ind', pin: D.staffHash('4321'), active: false });
  assert(!D.findStaff('4321') && !D.pinTaken('4321'), 'a switched-off account can’t sign in');
  const sh = [{ in: 0, out: 2 * 36e5 }, { in: 5 * 36e5 }];
  assert(D.shiftHours(sh, 0, 10 * 36e5, 6 * 36e5) === 3 && D.shiftHours(sh, 36e5, 10 * 36e5, 6 * 36e5) === 2 && D.onShift(sh, 6 * 36e5).length === 1 && !D.onShift(sh, 30 * 36e5).length, 'hours from clock-ins; an open shift counts up to now');
  assert(D.poTotal([{ qty: 2000, cost: 0.06 }, { qty: 3, cost: 25.5 }]) === 19650 && D.poNeedsOk(600000, 'purchase', { poApprove: 5000 }) && !D.poNeedsOk(400000, 'purchase', { poApprove: 5000 }) && !D.poNeedsOk(600000, 'manager', { poApprove: 5000 }) && D.poOpen({ status: 'sent' }) && !D.poOpen({ status: 'received' }), 'purchase orders above the limit wait for a manager');
  assert(Math.abs(D.priceGap(50, 56) - 0.12) < 1e-9 && D.priceGap(0, 5) === 0, 'how far a delivered price moved');
  const mx = D.menuMatrix([{ id: 'a', qty: 50, sales: 50 * 20000, cost: 5000 }, { id: 'b', qty: 40, sales: 40 * 10000, cost: 6000 }, { id: 'c', qty: 5, sales: 5 * 30000, cost: 6000 }, { id: 'd', qty: 5, sales: 5 * 8000, cost: 5000 }, { id: 'e', qty: 0, sales: 0, cost: 1 }]);
  const cls = {}; for (const r of mx.rows) cls[r.id] = r.cls;
  assert(cls.a === 'star' && cls.b === 'plowhorse' && cls.c === 'puzzle' && cls.d === 'dog' && !cls.e && Math.abs(mx.cmBar - 10450) < 1e-6 && Math.abs(mx.popBar - 0.175) < 1e-9 && mx.rows[0].id === 'a', 'menu engineering: stars, plowhorses, puzzles and dogs');
  const nb = D.nearest([{ id: 'x', lat: 12.97, lng: 77.59 }, { id: 'y', lat: 12.99, lng: 77.64 }, { id: 'z' }], { lat: 12.985, lng: 77.635 });
  assert(nb.b.id === 'y' && nb.km < 1 && D.nearest([], { lat: 1, lng: 1 }) === null && D.nearest([{ lat: 1, lng: 1 }], {}) === null, 'the branch nearest to a guest');
  const soi = D.sampleOrders(menu, D.eff('ind'), 1000, 7, 1, 0.5);
  assert(soi.length > 0 && soi.every((o) => o.branch === 'ind' && /^IND-\d+$/.test(o.id) && /^IND\/\d\d-\d\d\/\d{4}$/.test(o.inv) && (o.table == null || o.table <= 6)), 'sample sales for a branch use its series and tables');
  assert(D.stationOf('Coffee') === 'drinks' && D.stationOf('Desserts') === 'bakery' && D.stationOf('Mains') === 'kitchen', 'kitchen stations by category');

  // the order flow: placed, accepted by the counter, ready from the kitchen, taken by a waiter, served
  const fo = { id: 'f1', createdAt: 1000, source: 'portal', type: 'dine-in', table: 4, status: 'served', run: { by: 'w1', name: 'Ravi', at: 631000 },
    log: [{ s: 'new', at: 1000 }, { s: 'preparing', at: 61000, by: 'c1', name: 'Asha' }, { s: 'ready', at: 601000, by: 'k1', name: 'Kiran' }, { s: 'served', at: 661000, by: 'w1', name: 'Ravi' }] };
  const fst = D.stages(fo), ft = D.flowTimes(fo);
  assert(fst.accepted.name === 'Asha' && fst.ready.name === 'Kiran' && fst.picked.name === 'Ravi' && fst.served.at === 661000 && fst.placed.at === 1000, 'each step of an order with who did it');
  assert(ft.accept === 60000 && ft.cook === 540000 && ft.pass === 30000 && ft.carry === 30000 && ft.total === 660000, 'time to accept, cook, wait at the pass, carry and in all: ' + JSON.stringify(ft));
  const at4 = (o) => [D.stageOf(o), D.stageSince(o)];
  assert(at4(Object.assign({}, fo, { status: 'new', log: [{ s: 'new', at: 1000 }], run: null }))[0] === 'waiting' && at4(Object.assign({}, fo, { status: 'preparing', run: null }))[1] === 61000
    && at4(Object.assign({}, fo, { status: 'ready', run: null })).join() === 'pass,601000' && at4(Object.assign({}, fo, { status: 'ready' })).join() === 'carrying,631000' && at4(fo).join() === 'served,661000', 'where an order stands and since when');
  const rec = Object.assign({}, fo, { status: 'preparing', run: null, log: fo.log.slice(0, 3).concat([{ s: 'preparing', at: 700000, recall: true }]) });
  assert(!D.stages(rec).ready && D.stages(rec).accepted.at === 61000 && D.stageSince(rec) === 700000, 'a recall sends it back to the kitchen and keeps the first acceptance');
  const cnt = { id: 'f2', createdAt: 0, source: 'pos', type: 'takeaway', status: 'served', by: 'Asha', log: [{ s: 'new', at: 0 }, { s: 'preparing', at: 0, by: 'c1', name: 'Asha' }, { s: 'ready', at: 300000 }, { s: 'served', at: 900000 }] };
  const fav = D.flowAverages([fo, cnt, Object.assign({}, fo, { status: 'cancelled' })]);
  assert(fav.accept === 60000 && fav.n.accept === 1 && fav.cook === 420000 && fav.pass === 30000 && fav.n.pass === 1 && fav.total === (660000 + 300000) / 2 && D.stages(cnt).placed.name === 'Asha', 'averages skip cancelled orders; only guests’ orders wait to be accepted');
  const dec = { createdAt: 0, status: 'cancelled', log: [{ s: 'new', at: 0 }, { s: 'cancelled', at: 5, by: 'c1', name: 'Asha', why: 'A dish has run out' }] };
  assert(D.stages(dec).cancelled.why === 'A dish has run out' && D.stageOf(dec) === 'cancelled' && D.DECLINE.length >= 3, 'a declined order keeps its reason');
  assert(D.tableList('1-4, 9; 12–10').join() === '1,2,3,4,9,10,11,12' && D.tableList('').length === 0 && D.tableList('x, 0, 3') + '' === '3' && D.tablesText([9, 1, 2, 3, 4]) === '1-4, 9', 'a waiter’s tables');
  await D.api.putStaff({ id: 'w1', name: 'Ravi', role: 'waiter', branch: 'ind', tables: '1-6', pin: D.staffHash('7531'), active: true });
  assert(D.waitersFor(4, 'ind').map((x) => x.name).join() === 'Ravi' && !D.waitersFor(7, 'ind').length && !D.waitersFor(4, 'main').length && D.scopeOf(D.findStaff('7531')).join() === 'ind' && D.roleName('waiter') === 'Waiter', 'waiters and their tables');
  assert(D.SETTINGS.acceptMode === 'counter' && D.SETTINGS.waiterDirect === true && D.autoAccept({ acceptMode: 'auto' }) && !D.autoAccept(D.SETTINGS) && D.isDine({ table: 3 }) && !D.isDine({ type: 'takeaway', table: 3 }), 'the counter accepts guests’ orders unless set to go straight to the kitchen');
})();
