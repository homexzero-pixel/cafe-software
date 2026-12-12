'use strict';
/* Screenshots for the README, written to docs/screenshots/. Run after a build: npm run screenshots
   The counter and tablet shots use two weeks of sample sales plus a few live orders in every state of the queue.
   The phone's location and the OpenStreetMap answer for the delivery address are mocked: no real request is made.
   The last shots add two more branches in one region, their sales and a team. */
const fs = require('fs'), path = require('path');
const serve = require('./_serve');
const { chromium } = require('playwright');
const OUT = path.resolve(__dirname, '..', 'docs', 'screenshots');
const wait = (p, ms) => p.waitForTimeout(ms);
const jpg = (page, name, q = 80) => wait(page, 500).then(() => page.screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: q }));
const OSM = { display_name: '14, Church Street, Shanthala Nagar, Bengaluru, Karnataka, 560001, India', address: { house_number: '14', road: 'Church Street', suburb: 'Shanthala Nagar', city: 'Bengaluru', postcode: '560001' } };

// two more branches in a Bengaluru region; the main branch sits near Church Street
const BRANCHES = [
  { id: 'indiranagar', name: 'Indiranagar', region: 'blr', active: true, prefix: 'IN', address: '100 Feet Road, Indiranagar, Bengaluru 560038', phone: '+91 90000 11111', fssai: '11223344556677', tables: 10, lat: 12.9719, lng: 77.6412 },
  { id: 'whitefield', name: 'Whitefield', region: 'blr', active: true, prefix: 'WF', address: 'ITPL Main Road, Whitefield, Bengaluru 560066', phone: '+91 90000 22222', fssai: '22334455667788', tables: 8, lat: 12.9698, lng: 77.75 },
];
const addBranches = (page) => page.evaluate(async (list) => {
  const D = Data, now = Date.now();
  await D.api.setSettings({ regions: [{ id: 'blr', name: 'Bengaluru' }], lat: 12.9757, lng: 77.6011 });
  await D.api.putBranch(Object.assign(D.rawBranch(D.MAIN), { region: 'blr' }));
  for (const [i, b] of list.entries()) await D.api.putBranch(Object.assign({ createdAt: now + i }, b));
}, BRANCHES);

// live orders for the queue, made the way the apps make them
async function liveOrders(page) {
  await page.evaluate(async () => {
    const D = Data, s = D.state.settings, M = D.derived().menuById, now = Date.now(), min = 60000;
    const mk = async (o) => {
      const lines = o.items.map(([id, qty, note]) => ({ id, name: M[id].name, price: M[id].price, base: M[id].price, qty, note: note || '', veg: M[id].veg, model: M[id].model, ex: [] }));
      const sub = lines.reduce((a, l) => a + Math.round(l.price * 100) * l.qty, 0), del = o.type === 'delivery';
      const b = D.bill(lines, { rate: s.gstRate, incl: s.taxInclusive, fee: del ? D.deliveryFee(sub, s) : 0 });
      const { no, token } = await D.api.nextNo(), at = now - o.ago * min, ids = D.orderIds(no, s.prefix || 'VC', at);
      // each step with who did it, as the billing software logs them
      const log = [{ s: 'new', at }]; for (const [st, m, name] of o.log || []) log.push({ s: st, at: now - m * min, by: name ? 'st_' + name : '', name: name || '' });
      const order = Object.assign({ id: ids.id, no, inv: ids.inv, token, createdAt: at, table: o.table || null, type: o.type || (o.table ? 'dine-in' : 'takeaway'), source: o.source || 'portal', customer: null,
        phone: o.phone || null, custName: o.name || '', items: lines, status: o.status, log, use: D.consumption(lines, M), pay: o.pay || { method: 'counter', status: 'unpaid' }, note: '',
        pickupAt: o.pickup ? now + o.pickup * min : null, by: o.by || '' }, b);
      if (o.run) order.run = { by: 'st_' + o.run[0], name: o.run[0], at: now - o.run[1] * min };
      if (del) order.addr = D.cleanAddr(Object.assign({ name: o.name, phone: o.phone }, o.addr));
      await D.api.putOrder(order);
    };
    await mk({ ago: 21, table: null, source: 'pos', by: 'Asha Rao', status: 'served', log: [['preparing', 21, 'Asha Rao'], ['ready', 12, 'Kiran'], ['served', 9, 'Asha Rao']], items: [['bun-maska', 2], ['fries', 1]] });
    await mk({ ago: 17, table: 7, status: 'preparing', log: [['preparing', 14, 'Asha Rao']], name: 'Kabir', phone: '9811122233', items: [['chicken-club', 2], ['dabeli', 2]] });
    await mk({ ago: 12, table: 6, status: 'ready', log: [['preparing', 11, 'Asha Rao'], ['ready', 2, 'Kiran']], run: ['Meena', 1], name: 'Dev', items: [['pav-bhaji', 1], ['fries', 1]] });
    await mk({ ago: 9, table: 5, source: 'waiter', by: 'Meena', status: 'preparing', log: [['preparing', 9, 'Meena']], items: [['masala-dosa', 1], ['croissant', 2, 'Warm it up']] });
    await mk({ ago: 13, type: 'delivery', status: 'preparing', log: [['preparing', 10, 'Asha Rao']], name: 'Kavya', phone: '9855566677', addr: { flat: '2nd floor, 11', line: 'Hill Road, Bandra West, Mumbai', landmark: 'Near the church' }, items: [['pav-bhaji', 2], ['masala-dosa', 1]] });
    await mk({ ago: 11, table: null, status: 'preparing', log: [['preparing', 8, 'Asha Rao']], name: 'Arjun', phone: '9822233344', pickup: 6, items: [['choc-croissant', 2], ['croissant', 2, 'Warm it up']] });
    await mk({ ago: 7, table: 2, status: 'ready', log: [['preparing', 6, 'Asha Rao'], ['ready', 1, 'Kiran']], name: 'Meera', phone: '9833344455', pay: { method: 'upi', status: 'paid', at: Date.now() - 6 * 60000, ref: '4521' }, items: [['masala-dosa', 2], ['samosa-chaat', 1]] });
    await mk({ ago: 2, table: 4, status: 'new', name: 'Asha', phone: '9876501234', items: [['pancakes', 1], ['cheesecake', 1], ['cookie', 1]] });
    await mk({ ago: 0.5, table: null, status: 'new', name: 'Rohan', phone: '9844455566', pay: { method: 'upi', status: 'pending', claimed: true, ref: '8812' }, items: [['panini', 1], ['mousse', 1]] });
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(OUT, f));
  const srv = await serve(), URL = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch(serve.launchOptions());

  /* counter and tablet, at 1x */
  const a = await browser.newContext({ serviceWorkers: 'block', deviceScaleFactor: 1 });
  await a.addInitScript(() => { try { localStorage.setItem('km.mode.asked', '1'); } catch (e) { /* ignore */ } });
  const s = await a.newPage();
  await s.setViewportSize({ width: 1440, height: 900 });
  await s.goto(URL + '#staff');
  for (const k of '1234') await s.click(`[data-pin="${k}"]`);
  await s.waitForSelector('.sapp');
  await s.waitForFunction(() => Data.state.ready && Data.state.menu.length > 0);
  await s.evaluate(async () => { const list = Data.sampleOrders(Data.state.menu, Data.state.settings, 1000, 40).filter((o) => o.createdAt < Data.startOfDay()); await Data.api.putOrders(list); await Data.api.putExpenses(Data.sampleExpenses(40)); for (const g of Data.sampleGuests(list)) await Data.api.putCustomer(g); });
  await liveOrders(s);
  await wait(s, 800);
  await s.evaluate(() => document.querySelectorAll('#toasts > *').forEach((t) => t.remove())); // new-order alerts would cover the title
  await jpg(s, 'staff-orders');
  await s.goto(URL + '#staff-pos');
  await s.waitForSelector('.tiles .tile');
  for (const id of ['masala-dosa', 'masala-dosa', 'croissant', 'pav-bhaji']) await s.click(`[data-padd="${id}"]`);
  await s.fill('[data-pphone]', '9833344455');
  await s.evaluate(() => document.activeElement.blur());
  await wait(s, 1200);
  await jpg(s, 'staff-billing');
  await s.click('[data-pay=cash]');
  await s.click('[data-pquick] >> nth=2');
  await s.evaluate(() => document.activeElement.blur());
  await jpg(s, 'staff-cash');
  await s.click('[data-a=pconfirm]');
  await s.waitForSelector('.tk-done');
  await s.evaluate(() => document.querySelectorAll('#toasts > *').forEach((t) => t.remove()));
  await jpg(s, 'staff-paid');
  await s.click('.s-top [data-a=stock]');
  await s.click('.stock-drawer [data-sold="cheesecake"]');
  await wait(s, 2600);
  await jpg(s, 'staff-stock-switch');
  await s.keyboard.press('Escape');
  await s.goto(URL + '#staff-today');
  await wait(s, 600);
  await jpg(s, 'staff-today');
  await s.goto(URL + '#staff-bills');
  await s.click('tr.click:has-text("Meera")');
  await jpg(s, 'staff-invoice');
  await s.keyboard.press('Escape');
  await s.goto(URL + '#staff-reports');
  await wait(s, 600);
  await jpg(s, 'staff-reports');
  // the day close: ₹2,000 opening cash, milk paid from the drawer, the drawer counted to the rupee
  await s.goto(URL + '#staff-close');
  await s.waitForSelector('.k-box [data-kfloat]');
  await s.evaluate(() => Data.api.putExpenses([Data.cleanExpense({ amount: 42000, cat: 'dairy', method: 'cash', note: 'Milk and curd, morning delivery' })]));
  await wait(s, 300);
  await s.fill('[data-kfloat]', '2000');
  for (const [n, v] of [['500', '2'], ['200', '2'], ['100', '1'], ['50', '1'], ['20', '1'], ['10', '1']]) await s.fill(`[data-knote="${n}"]`, v);
  await s.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
  await jpg(s, 'staff-close');
  // the purchase list by supplier, with a WhatsApp order each
  await s.evaluate(() => Data.api.setSettings({ suppliers: [{ name: 'Local dairy', phone: '9876543210' }] }));
  await s.goto(URL + '#staff-stock');
  await s.click('[data-st=buy]');
  await wait(s, 400);
  await jpg(s, 'staff-buy');
  await s.click('.s-top [data-a=stock]');
  await s.click('.stock-drawer [data-sold="cheesecake"]');
  await s.keyboard.press('Escape');
  const t = await a.newPage();
  await t.setViewportSize({ width: 1180, height: 820 });
  await t.goto(URL + '#table-4');
  await t.waitForSelector('.capp.wide');
  for (const id of ['pancakes', 'croissant', 'cheesecake']) await t.click(`[data-inc="${id}"] >> nth=0`);
  await wait(t, 1500);
  await jpg(t, 'tablet-order');
  await t.close();

  /* branches and the team: two more branches with two weeks of sales, and people with their own PINs */
  await addBranches(s);
  await s.evaluate(async () => {
    const D = Data, now = Date.now(), h = 36e5;
    for (const [id, seed, scale] of [['indiranagar', 97, 0.8], ['whitefield', 211, 0.6]]) await D.api.putOrders(D.sampleOrders(D.state.menu, D.eff(id), 1000, 30, seed, scale).filter((o) => o.createdAt < D.startOfDay()));
    // name, role, branch, PIN, pay per hour, and the usual shift in hours of the day (none: no clocking in)
    const team = [['Asha Rao', 'cashier', 'main', '2580', 120, [9, 14]], ['Kiran', 'kitchen', 'main', '4826', 140, [8, 12]], ['Ravi', 'purchase', '', '5937', 150, [9, 11]],
      ['Vikram Shah', 'manager', 'indiranagar', '3691', 260, [10, 13]], ['Neha Iyer', 'region', '', '7412', 380, null], ['Imran', 'cashier', 'whitefield', '8203', 120, [11, 16]],
      ['Meena', 'waiter', 'main', '6174', 110, [9, 15]]];
    for (const [i, [name, role, branch, pin, wage, sh]] of team.entries()) {
      const id = 'st_' + i, at = branch || 'main';
      await D.api.putStaff({ id, name, role, branch, region: role === 'region' ? 'blr' : '', phone: '', pin: D.staffHash(pin), wage, active: true, createdAt: now - 30 * 864e5, addedBy: 'Owner', tables: role === 'waiter' ? '1-6' : '' });
      if (!sh) continue;
      // the last week's shifts (purchasing comes in three days a week), and today's for the morning people
      for (let d = 7; d >= 1; d--) if (role !== 'purchase' || d % 2 === 0) await D.api.putShift({ id: `sh_${i}_${d}`, staff: id, name, role, branch: at, in: D.startOfDay(now - d * 864e5) + sh[0] * h, out: D.startOfDay(now - d * 864e5) + sh[1] * h });
      if (i < 4) await D.api.putShift({ id: `sh_${i}_0`, staff: id, name, role, branch: at, in: Math.min(now - (i + 1) * 9e5, D.startOfDay(now) + sh[0] * h) });
    }
  });
  await s.goto(URL + '#staff-overview');
  await s.click('[data-ovr="7d"]');
  await wait(s, 600);
  await s.evaluate(() => document.querySelectorAll('#toasts > *').forEach((x) => x.remove()));
  await jpg(s, 'staff-branches');
  await s.goto(URL + '#staff-kitchen');
  await wait(s, 600);
  await jpg(s, 'staff-kitchen');
  await s.goto(URL + '#staff-live');
  await wait(s, 600);
  await jpg(s, 'staff-live');
  await s.goto(URL + '#staff-buy');
  await wait(s, 600);
  await jpg(s, 'staff-purchasing');
  await s.goto(URL + '#staff-team');
  await wait(s, 600);
  await jpg(s, 'staff-team');
  const saved = await a.storageState();
  await a.close();

  /* a waiter's phone, at 2x, with the same café data */
  const w = await browser.newContext({ storageState: saved, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const wp = await w.newPage();
  await wp.goto(URL + '#staff');
  await wp.waitForFunction(() => typeof Data !== 'undefined' && Data.state.team);
  for (const k of '6174') await wp.click(`[data-pin="${k}"]`);
  await wp.waitForSelector('.waiter');
  await wait(wp, 800);
  await wp.evaluate(() => document.querySelectorAll('#toasts > *').forEach((x) => x.remove()));
  await jpg(wp, 'waiter-serve', 72);
  await wp.click('[data-wtab=tables]');
  await wait(wp, 400);
  await jpg(wp, 'waiter-tables', 72);
  await wp.click('[data-wtab=order]');
  await wp.click('[data-wpickt="3"]');
  for (const id of ['masala-dosa', 'masala-dosa', 'fries']) await wp.click(`.wr-dish [data-wadd="${id}"]`);
  await wp.click('[data-wreview]');
  await wp.fill('[data-wname]', 'Mr Rao');
  await wp.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
  await jpg(wp, 'waiter-order', 72);
  await w.close();

  /* guest phone, at 2x */
  const b = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, geolocation: { latitude: 12.9750, longitude: 77.6050, accuracy: 18 }, permissions: ['geolocation'] });
  await b.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(OSM) }));
  const p = await b.newPage();
  await p.goto(URL + '#table-3');
  await p.waitForSelector('.capp.phone');
  await wait(p, 1500);
  await jpg(p, 'phone-home', 72);
  // the search screen with a recent search
  await p.click('.h-search [data-act=search]');
  await p.fill('.sx-in input', 'dosa');
  await p.keyboard.press('Enter');
  await p.fill('.sx-in input', 'chaat');
  await p.keyboard.press('Enter');
  await p.fill('.sx-in input', '');
  await p.evaluate(() => document.activeElement.blur());
  await wait(p, 800);
  await jpg(p, 'phone-search', 72);
  await p.click('.sx-cancel');
  await p.locator('[data-act=signin]:visible').first().click();
  await p.fill('.signin-sheet [name=name]', 'Asha Rao');
  await p.fill('.signin-sheet [name=phone]', '9876501234');
  await p.fill('.signin-sheet [name=pin]', '4321');
  await jpg(p, 'phone-signin', 72);
  await p.click('.signin-sheet button[type=submit]');
  await p.waitForFunction(() => location.hash === '#order');
  // the first visit to online ordering: takeaway, delivery, or the delivery apps
  await p.waitForSelector('.mode-sheet');
  await wait(p, 600);
  await jpg(p, 'phone-mode', 72);
  await p.click('.mode-sheet [data-mt=takeaway]');
  await p.click('.mode-sheet [data-pick] [data-done]');
  await p.evaluate(() => { location.hash = 'menu'; });
  await p.click('[data-open="croissant"] >> nth=0');
  await p.waitForSelector('[data-vr]');
  await wait(p, 1800);
  await jpg(p, 'phone-dish', 72);
  await p.click('[data-vr]');
  await p.waitForSelector('.vr .vr-card');
  await wait(p, 1500);
  await jpg(p, 'phone-vr', 72);
  await p.click('.vr [data-v=close]');
  await p.keyboard.press('Escape');
  await p.click('[data-inc="masala-dosa"]');
  await p.click('[data-inc="croissant"]');
  await p.evaluate(() => { location.hash = 'cart'; });
  await p.waitForSelector('[data-act=place]');
  await jpg(p, 'phone-cart', 72);
  await p.click('[data-act=place]');
  await p.waitForSelector('.dialog:has-text("Token")');
  await p.keyboard.press('Escape');
  // the counter starts the order, then marks it ready and paid (done here directly, as the billing software would)
  const patch = (st) => p.evaluate(async (x) => { const o = Data.state.orders.find((y) => y.phone === '9876501234'); const q = { status: x, log: [...o.log, { s: x, at: Date.now(), by: 'owner', name: x === 'ready' ? 'Kiran' : 'Asha Rao' }] }; if (x === 'paid') { delete q.status; delete q.log; q.pay = { method: 'cash', status: 'paid', at: Date.now(), by: 'staff' }; } await Data.api.patchOrder(o.id, q); }, st);
  await patch('preparing');
  await wait(p, 4200);
  await jpg(p, 'phone-orders', 72);
  await patch('ready');
  await p.waitForSelector('.dialog.ready-alert');
  await jpg(p, 'phone-ready', 72);
  await p.click('.dialog.ready-alert .dialog-f .btn:last-child');
  await patch('paid');
  await p.waitForSelector('.dialog.bill-sheet');
  await jpg(p, 'phone-bill', 72);
  // delivery: the address detected from the phone's location
  await p.evaluate(() => { UI.closeAll(); location.hash = 'order'; });
  await p.click('.h-top [data-act=mode]');
  await p.click('.mode-sheet [data-mt=delivery]');
  await p.waitForSelector('.addr-sheet');
  await p.click('.addr-sheet [data-locate]');
  await p.waitForFunction(() => { const x = document.querySelector('.addr-sheet [name=line]'); return x && x.value.includes('Church Street'); });
  await p.fill('.addr-sheet [name=flat]', 'Flat 4B, Rose Apartments');
  await p.evaluate(() => document.activeElement.blur());
  await jpg(p, 'phone-address', 72);
  // several branches: the order sheet lists them and finds the nearest
  await p.evaluate(() => UI.closeAll());
  await addBranches(p);
  await p.click('.h-top [data-act=mode]');
  await p.click('.mode-sheet [data-mt=takeaway]');
  await p.click('.mode-sheet [data-nearest]');
  await p.waitForSelector('.mode-sheet [data-nst]:has-text("is the nearest")');
  await jpg(p, 'phone-branch', 72);
  await b.close();
  await browser.close();
  srv.close();
  for (const f of fs.readdirSync(OUT).sort()) console.log(f, Math.round(fs.statSync(path.join(OUT, f)).size / 1024) + ' KB');
})().catch((e) => { console.error(e); process.exit(1); });
