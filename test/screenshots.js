'use strict';
/* Screenshots for the README, written to docs/screenshots/. Run after a build: npm run screenshots
   The counter and tablet shots use two weeks of sample sales plus a few live orders in every state of the queue. */
const fs = require('fs'), path = require('path');
const serve = require('./_serve');
const { chromium } = require('playwright');
const OUT = path.resolve(__dirname, '..', 'docs', 'screenshots');
const wait = (p, ms) => p.waitForTimeout(ms);
const jpg = (page, name, q = 80) => wait(page, 500).then(() => page.screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: q }));

// live orders for the queue, made the way the apps make them
async function liveOrders(page) {
  await page.evaluate(async () => {
    const D = Data, s = D.state.settings, M = D.derived().menuById, now = Date.now(), min = 60000;
    const mk = async (o) => {
      const lines = o.items.map(([id, qty, note]) => ({ id, name: M[id].name, price: M[id].price, base: M[id].price, qty, note: note || '', veg: M[id].veg, model: M[id].model, ex: [] }));
      const b = D.bill(lines, { rate: s.gstRate, incl: s.taxInclusive });
      const { no, token } = await D.api.nextNo(), at = now - o.ago * min, ids = D.orderIds(no, s.prefix || 'VC', at);
      const log = [{ s: 'new', at }]; for (const [st, m] of o.log || []) log.push({ s: st, at: now - m * min });
      await D.api.putOrder(Object.assign({ id: ids.id, no, inv: ids.inv, token, createdAt: at, table: o.table || null, type: o.table ? 'dine-in' : 'takeaway', source: o.source || 'portal', customer: null,
        phone: o.phone || null, custName: o.name || '', items: lines, status: o.status, log, use: D.consumption(lines, M), pay: o.pay || { method: 'counter', status: 'unpaid' }, note: '',
        pickupAt: o.pickup ? now + o.pickup * min : null }, b));
    };
    await mk({ ago: 21, table: null, source: 'pos', status: 'served', log: [['ready', 12], ['served', 9]], items: [['cold-coffee', 2], ['fries', 1]] });
    await mk({ ago: 17, table: 7, status: 'preparing', log: [['preparing', 14]], name: 'Kabir', phone: '9811122233', items: [['club-sandwich', 2], ['kulhad-chai', 2]] });
    await mk({ ago: 11, table: null, status: 'preparing', log: [['preparing', 8]], name: 'Arjun', phone: '9822233344', pickup: 6, items: [['cappuccino', 2], ['croissant', 2, 'Warm it up']] });
    await mk({ ago: 7, table: 2, status: 'ready', log: [['preparing', 6], ['ready', 1]], name: 'Meera', phone: '9833344455', pay: { method: 'upi', status: 'paid', at: Date.now() - 6 * 60000, ref: '4521' }, items: [['filter-kaapi', 2], ['samosa', 1]] });
    await mk({ ago: 2, table: 4, status: 'new', name: 'Asha', phone: '9876501234', items: [['cappuccino', 1], ['truffle-cake', 1], ['donut', 1]] });
    await mk({ ago: 0.5, table: null, status: 'new', name: 'Rohan', phone: '9844455566', pay: { method: 'upi', status: 'pending', claimed: true, ref: '8812' }, items: [['penne', 1], ['cold-coffee', 1]] });
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(OUT, f));
  const srv = await serve(), URL = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch(serve.launchOptions());

  /* counter and tablet, at 1x */
  const a = await browser.newContext({ serviceWorkers: 'block', deviceScaleFactor: 1 });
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
  for (const id of ['cappuccino', 'cappuccino', 'croissant', 'filter-kaapi']) await s.click(`[data-padd="${id}"]`);
  await s.fill('[data-pphone]', '9833344455');
  await wait(s, 1200);
  await jpg(s, 'staff-billing');
  await s.click('[data-pay=cash]');
  await s.click('[data-quick] >> nth=2');
  await jpg(s, 'staff-cash');
  await s.keyboard.press('Escape');
  await s.click('.s-top [data-a=stock]');
  await s.click('.stock-drawer [data-sold="truffle-cake"]');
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
  await s.click('.stock-drawer [data-sold="truffle-cake"]');
  await s.keyboard.press('Escape');
  const t = await a.newPage();
  await t.setViewportSize({ width: 1180, height: 820 });
  await t.goto(URL + '#table-4');
  await t.waitForSelector('.capp.wide');
  for (const id of ['cappuccino', 'croissant', 'cold-coffee']) await t.click(`[data-inc="${id}"]`);
  await wait(t, 1500);
  await jpg(t, 'tablet-order');
  await a.close();

  /* guest phone, at 2x */
  const b = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await b.newPage();
  await p.goto(URL + '#table-3');
  await p.waitForSelector('.capp.phone');
  await wait(p, 1500);
  await jpg(p, 'phone-home', 72);
  await p.locator('[data-act=signin]:visible').first().click();
  await p.fill('.signin-sheet [name=name]', 'Asha Rao');
  await p.fill('.signin-sheet [name=phone]', '9876501234');
  await p.fill('.signin-sheet [name=pin]', '4321');
  await jpg(p, 'phone-signin', 72);
  await p.click('.signin-sheet button[type=submit]');
  await p.waitForFunction(() => location.hash === '#order');
  await p.evaluate(() => { location.hash = 'menu'; });
  await p.click('[data-open="cappuccino"] >> nth=0');
  await p.waitForSelector('[data-vr]');
  await wait(p, 1800);
  await jpg(p, 'phone-dish', 72);
  await p.click('[data-vr]');
  await p.waitForSelector('.vr .vr-card');
  await wait(p, 1500);
  await jpg(p, 'phone-vr', 72);
  await p.click('.vr [data-v=close]');
  await p.keyboard.press('Escape');
  await p.click('[data-inc="cappuccino"]');
  await p.click('[data-inc="croissant"]');
  await p.evaluate(() => { location.hash = 'cart'; });
  await p.waitForSelector('[data-act=place]');
  await jpg(p, 'phone-cart', 72);
  await p.click('[data-act=place]');
  await p.waitForSelector('.dialog:has-text("Token")');
  await p.keyboard.press('Escape');
  // the counter starts the order, then marks it ready and paid (done here directly, as the billing software would)
  const patch = (st) => p.evaluate(async (x) => { const o = Data.state.orders.find((y) => y.phone === '9876501234'); const q = { status: x, log: [...o.log, { s: x, at: Date.now() }] }; if (x === 'paid') { delete q.status; delete q.log; q.pay = { method: 'cash', status: 'paid', at: Date.now(), by: 'staff' }; } await Data.api.patchOrder(o.id, q); }, st);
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
  await b.close();
  await browser.close();
  srv.close();
  for (const f of fs.readdirSync(OUT).sort()) console.log(f, Math.round(fs.statSync(path.join(OUT, f)).size / 1024) + ' KB');
})().catch((e) => { console.error(e); process.exit(1); });
