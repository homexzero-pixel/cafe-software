'use strict';
/* End-to-end test in a real browser, against the built dist/index.html.
   1. A guest scans table 3, signs in once, lands in online ordering (asked once: takeaway or delivery) and orders takeaway.
      The counter gets the order with a token and a running timer, presses Ready (the guest's phone alerts), then Paid (the
      guest gets the bill and a stamp on their card). 1b. A delivery order: the address comes from the phone's location
      (geolocation and OpenStreetMap are mocked), the delivery charge is taxed, and the counter ticket shows the address.
   2. Stock in/out: a dish switched off disappears from the guest app and from billing, and comes back.
   3. Counter billing: "2 vada pav" in the search, UPI in the bill panel with the next token; a bill on hold, cash with
      change; a phone order for delivery.
   4. Customer layouts (phone, tablet, desktop), the dish page and the VR view.
   3b. Calls from tables, ratings, opening hours. 3c. Back office: an expense, the day close with the cash count and the
      day-end report, a WhatsApp order to a supplier, running costs and profit in reports.
   5. Installable app: manifest and service worker.
   6. The shared-database adapter (test/mock_runtime.js stands in for the artifact runtime): starter menu, sign-in,
      tokens and the order counter, customers list and PIN reset, calls, expenses and the day close.
   7. Branches and roles: the owner adds a branch and a team; counter staff, the kitchen, purchasing and the branch manager
      sign in with their own PINs and see their own pages; a guest orders by the branch's table QR code (its own token and
      invoice series) and finds the nearest branch online; the kitchen bumps the order ready; a purchase order is raised
      and received into the branch's stock; the owner sees every branch and the activity log.
   8. The order flow: a branch manager adds a waiter with their tables; a guest orders at a table, the counter accepts it
      (the guest is told), the kitchen makes it and the waiter's phone rings, the waiter picks it up (the guest sees who
      is bringing it) and serves it; the waiter takes an order that goes straight to the kitchen; the counter declines an
      order with a reason the guest sees; the live board shows each step with its time and who did it.
   Needs Playwright with Chromium: npm i && npx playwright install chromium (or set CHROME_PATH to an installed Chrome).
   Run: npm run test:e2e. Screenshots land in shots/. */
const fs = require('fs'), path = require('path'), assert = require('assert');
const serve = require('./_serve');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.error('Playwright is missing. Run: npm i && npx playwright install chromium'); process.exit(1); }

const SHOTS = path.resolve(__dirname, '..', 'shots');
const PHONE = '9876501234', PIN = '4321';
// where the guest's phone says it is, and what OpenStreetMap answers for that point (no real request is made)
const HERE = { latitude: 12.9750, longitude: 77.6050, accuracy: 18 };
const OSM = { display_name: '14, Church Street, Shanthala Nagar, Bengaluru, Karnataka, 560001, India', address: { house_number: '14', road: 'Church Street', suburb: 'Shanthala Nagar', city: 'Bengaluru', postcode: '560001' } };
let failed = 0;

async function step(name, fn) {
  try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e && e.message || e).split('\n').slice(0, 6).join('\n     ')); }
}
// screenshots wait for dialogs to finish animating in
const shot = (page, name) => page.waitForTimeout(450).then(() => page.screenshot({ path: path.join(SHOTS, name + '.png') })).catch(() => {});
function track(page, label, errors) {
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|fonts\.g|net::ERR/.test(m.text())) errors.push(`${label}: ${m.text()}`); });
}
const mine = (page) => page.evaluate((ph) => Data.state.orders.filter((o) => o.phone === ph), PHONE);
async function unlock(page) {
  await page.waitForSelector('.pinpad');
  for (const k of '1234') await page.click(`[data-pin="${k}"]`);
  await page.waitForSelector('.sapp');
}
// the first visit to online ordering asks how to order; pick takeaway
async function pickTakeaway(page) {
  const sheet = page.locator('.mode-sheet');
  await sheet.waitFor({ timeout: 4000 });
  await sheet.locator('[data-mt=takeaway]').click();
  await sheet.locator('[data-pick] [data-done]').click();
  await page.waitForSelector('.mode-sheet', { state: 'detached' });
}
async function signIn(page, name) {
  await page.locator('[data-act=signin]:visible').first().click();
  const f = page.locator('.signin-sheet form');
  await f.locator('[name=name]').fill(name);
  await f.locator('[name=phone]').fill(PHONE);
  await f.locator('[name=pin]').fill(PIN);
  await f.locator('button[type=submit]').click();
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const srv = await serve(), URL = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch(serve.launchOptions());
  const errors = [];

  /* ---------- 1. guest phone and the counter, one browser (local storage, synced between tabs) ---------- */
  const ctx = await browser.newContext({ serviceWorkers: 'block', geolocation: HERE, permissions: ['geolocation'] });
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(OSM) }));
  const counter = await ctx.newPage(), phone = await ctx.newPage();
  await counter.setViewportSize({ width: 1440, height: 900 });
  await phone.setViewportSize({ width: 390, height: 844 });
  track(counter, 'counter', errors); track(phone, 'phone', errors);
  let order = null;

  await step('the billing software opens with the staff PIN', async () => {
    await counter.goto(URL + '#staff');
    await unlock(counter);
    await counter.waitForSelector('.s-modes a.on:has-text("Online & QR orders")');
    assert.ok(await counter.isVisible('.s-modes a:has-text("Counter billing")'), 'both billing modes are in the top bar');
  });
  await step('a table QR code opens the phone menu for that table', async () => {
    await phone.goto(URL + '#table-3');
    await phone.waitForSelector('.capp.phone');
    await phone.waitForFunction(() => document.body.textContent.includes('Table 3'));
    assert.ok(await phone.isVisible('[data-act=signin]'), 'the sign-in button is always visible');
    await shot(phone, 'e2e-phone-table');
  });
  await step('a sheet opened while the café data loads stays open', async () => {
    await phone.goto(URL + '#table-3');
    await phone.waitForSelector('.capp.phone');
    await phone.locator('[data-act=signin]:visible').first().click();
    await phone.waitForTimeout(1600); // start-up finishes loading and redraws the page
    assert.ok(await phone.isVisible('.signin-sheet'), 'the sign-in sheet is still open');
    await phone.keyboard.press('Escape');
    await phone.waitForSelector('.signin-sheet', { state: 'detached' });
  });
  await step('the guest signs in once and lands in online ordering, asked once how to order', async () => {
    await signIn(phone, 'Asha Rao');
    await phone.waitForFunction(() => location.hash === '#order');
    await phone.waitForSelector('.toast:has-text("Welcome, Asha")');
    const acct = await phone.evaluate((ph) => JSON.parse(localStorage.getItem('km.cafe.v1')).customers[ph], PHONE);
    assert.ok(acct && acct.name === 'Asha Rao', 'the account is saved');
    assert.ok(acct.pin && acct.pin !== PIN && acct.pin.length >= 32, 'the PIN is stored hashed');
    await phone.waitForSelector('.mode-sheet');
    const t = await phone.textContent('.mode-sheet');
    for (const w of ['Takeaway', 'Delivery', 'Zomato', 'Swiggy']) assert.ok(t.includes(w), 'the sheet offers ' + w);
    await shot(phone, 'e2e-phone-mode');
    await pickTakeaway(phone);
  });
  await step('the home page: greeting, search and dish cards; search keeps recent searches', async () => {
    await phone.waitForSelector('.h-top .h-name');
    assert.ok(/Asha/.test(await phone.textContent('.h-top .h-name')), 'the header greets the guest by name');
    await phone.click('.h-search [data-act=search]');
    await phone.waitForFunction(() => location.hash === '#search');
    await phone.fill('.sx-in input', 'dosa');
    await phone.waitForSelector('#c-list .hc:has-text("Masala Dosa")');
    await phone.keyboard.press('Enter');
    await phone.click('.sx-cancel');
    await phone.waitForFunction(() => location.hash === '#order');
    await phone.click('.h-search [data-act=search]');
    await phone.waitForSelector('[data-recent="dosa"]');
    await phone.click('.sx-cancel');
    await phone.waitForFunction(() => location.hash === '#order');
  });
  await step('the guest orders two dishes for takeaway, to pay at the counter', async () => {
    await phone.click('[data-inc="croissant"]');
    await phone.click('[data-inc="fries"]');
    await phone.click('.c-cartbar');
    await phone.waitForSelector('[data-type="takeaway"][aria-pressed="true"]');
    await shot(phone, 'e2e-phone-cart');
    await phone.click('[data-act=place]');
    await phone.waitForFunction(() => location.hash === '#orders');
    await phone.waitForSelector('.dialog:has-text("Token")');
    [order] = await mine(phone);
    assert.ok(order && order.token >= 1, 'the order has a token');
    assert.strictEqual(order.type, 'takeaway');
    assert.strictEqual(order.status, 'new');
    assert.strictEqual(order.pay.status, 'unpaid');
    assert.strictEqual(order.custName, 'Asha Rao');
    await shot(phone, 'e2e-phone-placed');
  });
  await step('the counter is alerted and shows the token with a running timer', async () => {
    const card = counter.locator(`.lane-new .tkt[data-tkt="${order.id}"]`);
    await card.waitFor();
    await counter.waitForSelector(`.toast:has-text("token ${order.token}")`);
    assert.ok((await card.textContent()).includes('Asha'), 'the ticket names the guest');
    const t1 = await card.locator('.tkt-time b').textContent();
    await counter.waitForFunction(([id, t]) => document.querySelector(`.tkt[data-tkt="${id}"] .tkt-time b`).textContent !== t, [order.id, t1], { timeout: 4000 });
    await shot(counter, 'e2e-counter-new-order');
  });
  await step('Accept on the counter tells the guest, and the timer runs from then', async () => {
    await phone.keyboard.press('Escape');
    await phone.waitForFunction(() => !document.querySelector('.scrim'));
    await phone.waitForSelector('.track .st-pill:has-text("Waiting to be accepted")');
    assert.ok(!(await counter.isVisible(`.tkt[data-tkt="${order.id}"] [data-to="ready"]`)), 'a new order is accepted before anything else');
    await counter.click(`[data-accept="${order.id}"]`);
    await counter.waitForSelector(`.lane-preparing .tkt[data-tkt="${order.id}"]`);
    await phone.waitForSelector('.toast:has-text("your order is accepted")');
    await phone.waitForSelector('.track .steps li.now:has-text("Accepted")');
    await shot(phone, 'e2e-phone-accepted');
    const o = (await mine(phone)).find((x) => x.id === order.id), acc = o.log.find((x) => x.s === 'preparing');
    assert.ok(acc && acc.by === 'owner' && acc.name === 'Owner', 'the log says who accepted it: ' + JSON.stringify(acc));
    assert.ok(/Accepted .* Owner/.test(await counter.textContent(`.tkt[data-tkt="${order.id}"] .trail`)), 'the ticket shows the step and the name');
  });
  await step('Ready on the counter alerts the guest’s phone', async () => {
    await counter.click(`.tkt[data-tkt="${order.id}"] [data-to="ready"]`);
    await phone.waitForSelector(`.dialog.ready-alert:has-text("Token ${order.token} is ready")`);
    await shot(phone, 'e2e-phone-ready');
    await phone.click('.dialog.ready-alert .dialog-f .btn:last-child');
    const card = counter.locator(`.lane-ready .tkt[data-tkt="${order.id}"]`);
    await card.waitFor();
    assert.strictEqual((await card.locator('.tkt-time small').textContent()).trim(), 'ready to collect', 'the ticket’s timer now counts the wait for collection');
  });
  await step('Paid on the counter sends the bill to the guest’s app', async () => {
    await counter.click(`.tkt[data-tkt="${order.id}"] [data-collect]`);
    await counter.waitForSelector('.pay-dialog');
    await shot(counter, 'e2e-counter-collect');
    await counter.click('.pay-dialog .dialog-f .btn:last-child');
    const bill = phone.locator('.dialog.bill-sheet');
    await bill.waitFor();
    const text = await bill.textContent();
    assert.ok(text.includes(order.inv), 'the bill shows the invoice number');
    assert.ok(/FSSAI/.test(text), 'the bill shows the FSSAI licence');
    assert.ok(/996331/.test(text), 'the bill shows the SAC code');
    assert.ok(!/service charge(?! levied)/i.test(text.replace(/No service charge/i, '')), 'no service charge is added');
    await shot(phone, 'e2e-phone-bill');
    const [o] = await mine(phone);
    assert.strictEqual(o.pay.status, 'paid');
    assert.strictEqual(o.status, 'served', 'paying a ready order also marks it collected');
    const card = await phone.evaluate((ph) => Data.card(ph, Data.state.orders, Data.state.settings, []), PHONE);
    assert.ok(o.stamps === 1 && card.stamps === 1 && card.earned === 1, `a stamp on the guest's card: ${card.stamps} (order ${o.stamps})`);
    assert.ok(/Stamps earned/.test(text), 'the bill shows the stamp');
  });
  await step('a delivery order: the address from the phone’s location, a taxed delivery charge, the address on the ticket', async () => {
    await phone.keyboard.press('Escape');
    await phone.evaluate(() => { location.hash = 'order'; });
    await phone.click('.h-top [data-act=mode]');
    await phone.click('.mode-sheet [data-mt=delivery]');
    await phone.waitForSelector('.addr-sheet');
    await phone.click('.addr-sheet [data-locate]');
    await phone.waitForFunction(() => { const t = document.querySelector('.addr-sheet [name=line]'); return t && t.value.includes('Church Street'); });
    await phone.fill('.addr-sheet [name=flat]', 'Flat 4B, Rose Apartments');
    await shot(phone, 'e2e-phone-address');
    await phone.click('.addr-sheet button[type=submit]');
    await phone.click('.mode-sheet [data-del] [data-done]');
    await phone.waitForSelector('.mode-sheet', { state: 'detached' });
    await phone.click('[data-inc="masala-dosa"]');
    await phone.click('[data-inc="vada-pav"]');
    await phone.click('.c-cartbar');
    await phone.waitForSelector('.cartpage [data-type="delivery"][aria-pressed="true"]');
    const sum = await phone.textContent('.cartpage .sum');
    assert.ok(/Delivery charge/.test(sum), 'the cart shows the delivery charge: ' + sum.replace(/\s+/g, ' '));
    await shot(phone, 'e2e-phone-delivery-cart');
    await phone.click('[data-act=place]');
    await phone.waitForFunction(() => location.hash === '#orders');
    const d = (await mine(phone)).find((o) => o.type === 'delivery');
    assert.ok(d, 'the order is a delivery');
    assert.strictEqual(d.fee, 4000, 'a ₹40 delivery charge');
    assert.strictEqual(d.total, 26300, 'a ₹140 dosa, a ₹70 vada pav and the ₹40 charge, plus 5% GST on all three: ₹262.50, rounded to ₹263');
    assert.ok(d.addr && /Church Street/.test(d.addr.line) && d.addr.flat === 'Flat 4B, Rose Apartments' && d.addr.lat && d.addr.lng, 'the address and the point are saved: ' + JSON.stringify(d.addr));
    assert.strictEqual(d.phone, PHONE);
    const tk = counter.locator(`.tkt[data-tkt="${d.id}"]`);
    await tk.waitFor();
    assert.ok(/Church Street/.test(await tk.locator('.tkt-addr').textContent()), 'the ticket shows the address');
    assert.ok(await tk.locator('.tkt-addr a[href^="https://www.google.com/maps"]').count(), 'with a map link');
    await shot(counter, 'e2e-counter-delivery');
    // cancel it, so the rest of the run counts only the first order
    await tk.locator('[data-cancel]').click();
    await counter.click('.dialog-f .btn:last-child');
    await counter.waitForFunction((id) => Data.state.orders.find((o) => o.id === id).status === 'cancelled', d.id);
    await phone.evaluate(() => UI.closeAll());
    await phone.evaluate(() => { location.hash = 'order'; });
    await phone.click('.h-top [data-act=mode]');
    await pickTakeaway(phone);
  });

  /* ---------- 2. stock in and out ---------- */
  await step('a dish switched out of stock disappears from the guest app and billing', async () => {
    await counter.click('.s-top [data-a=stock]');
    await counter.waitForSelector('.stock-drawer');
    await counter.click('.stock-drawer [data-sold="croissant"]');
    await counter.waitForSelector('.stock-drawer .sd-row.off:has-text("Butter Croissant")');
    await shot(counter, 'e2e-counter-stock');
    await counter.keyboard.press('Escape');
    await phone.evaluate(() => { location.hash = 'menu'; });
    await phone.waitForSelector('.capp.phone [data-view="menu"], .capp.phone');
    await phone.waitForTimeout(300);
    assert.strictEqual(await phone.locator('[data-open="croissant"]').count(), 0, 'hidden from the guest menu');
    await counter.goto(URL + '#staff-pos');
    await counter.waitForSelector('.tiles .tile');
    assert.strictEqual(await counter.locator('[data-padd="croissant"]').count(), 0, 'hidden from billing');
  });
  await step('switching it back in stock shows it again everywhere', async () => {
    await counter.click('.s-top [data-a=stock]');
    await counter.click('.stock-drawer [data-sold="croissant"]');
    await counter.waitForSelector('.stock-drawer .sd-row:not(.off):has-text("Butter Croissant")');
    await counter.keyboard.press('Escape');
    await phone.waitForSelector('[data-open="croissant"]');
    await counter.waitForSelector('[data-padd="croissant"]');
  });

  /* ---------- 3. counter billing ---------- */
  const lastToken = () => counter.evaluate(() => Math.max(0, ...Data.state.orders.filter((o) => Data.dayKey(o.createdAt) === Data.dayKey(Date.now())).map((o) => o.token || 0)));
  await step('counter billing: "2 vada pav" in the search, a tap, and UPI in the bill panel', async () => {
    const before = await counter.evaluate(() => Data.state.orders.length), tok = await lastToken();
    await counter.keyboard.press('/');
    await counter.keyboard.type('2 vada pav');
    await counter.waitForSelector('.tile.hi[data-padd="vada-pav"] .tile-go:text-is("+2")');
    await counter.keyboard.press('Enter');
    await counter.waitForSelector('.tl:has-text("Vada Pav") .stepper span:text-is("2")');
    assert.strictEqual(await counter.inputValue('[data-pq]'), '', 'the search clears for the next dish');
    await counter.click('[data-padd="fries"]');
    await counter.waitForSelector('.tl:has-text("French Fries")');
    await shot(counter, 'e2e-counter-billing');
    await counter.click('[data-pay="upi"]');
    await counter.waitForSelector('.tk-co .tp-upi svg');
    assert.ok((await counter.textContent('.tk-co .tp-head')).includes('₹305'), 'the bill panel asks for the total');
    await shot(counter, 'e2e-counter-upi');
    await counter.click('[data-a="pconfirm"]');
    await counter.waitForSelector('.tk-done');
    const o = await counter.evaluate(() => Data.state.orders[0]);
    assert.strictEqual(await counter.evaluate(() => Data.state.orders.length), before + 1);
    assert.strictEqual(o.source, 'pos');
    assert.strictEqual(o.pay.method, 'upi');
    assert.strictEqual(o.pay.status, 'paid');
    assert.strictEqual(o.token, tok + 1, 'the next token of the day');
    assert.ok((await counter.textContent('.tk-done .tok-big')).includes(String(o.token)), 'the paid card shows the token');
    assert.strictEqual(o.total, 30500, 'two vada pav and fries: ₹290 + 5% GST = ₹304.50, rounded to ₹305');
    assert.strictEqual(o.round, 50, 'the round-off is on the bill');
    await shot(counter, 'e2e-counter-paid');
    // billed at the counter, so it goes straight to the kitchen, with the name of who billed it
    assert.strictEqual(o.status, 'preparing');
    assert.ok(o.log.some((x) => x.s === 'preparing' && x.by === 'owner'), 'accepted at once by the person billing');
    await counter.goto(URL + '#staff');
    await counter.waitForSelector(`.lane-preparing .tkt[data-tkt="${o.id}"]`);
  });
  await step('counter billing: a bill on hold, cash with change on the next, then the held bill comes back', async () => {
    await counter.goto(URL + '#staff-pos');
    await counter.click('[data-padd="bun-maska"]');
    await counter.click('[data-pt="takeaway"]');
    await counter.click('[data-a="phold"]');
    await counter.waitForSelector('.tk-held [data-presume]:has-text("Takeaway")');
    await counter.waitForSelector('.tk-empty');
    await counter.click('[data-padd="pav-bhaji"]');
    await counter.keyboard.press('Control+Enter');
    await counter.waitForSelector('.tk-co [data-precv]');
    await counter.click('[data-pquick="50000"]');
    await counter.waitForSelector('[data-pchange]:has-text("₹311")');
    await counter.click('[data-a="pconfirm"]');
    await counter.waitForSelector('.tk-done .td-change:has-text("₹311")');
    const o = await counter.evaluate(() => Data.state.orders[0]);
    assert.strictEqual(o.total, 18900, 'pav bhaji ₹180 + 5% GST');
    assert.ok(o.pay.method === 'cash' && o.pay.received === 50000 && o.pay.change === 31100, 'cash received and change: ' + JSON.stringify(o.pay));
    await counter.click('.tk-held [data-presume]');
    await counter.waitForSelector('.tl:has-text("Bun Maska")');
    await counter.waitForSelector('[data-pt="takeaway"][aria-pressed="true"]');
    assert.strictEqual(await counter.locator('.tk-held').count(), 0, 'nothing left on hold');
    await counter.click('[data-a="pclear"]');
    await counter.waitForSelector('.tk-empty');
  });
  await step('counter billing: a phone order for delivery, paid on delivery', async () => {
    await counter.click('[data-padd="masala-dosa"]');
    await counter.click('[data-pt="delivery"]');
    await counter.click('[data-pay="later"]');
    await counter.waitForSelector('.toast:has-text("phone number for the delivery")');
    await counter.fill('[data-pname]', 'Meera');
    await counter.fill('[data-pphone]', '9812345670');
    await counter.fill('[data-paddr]', '22 Hill Road, Bandra West');
    await counter.waitForSelector('[data-ptot]:has-text("Delivery charge")');
    await counter.click('[data-pay="later"]');
    await counter.waitForSelector('.tk-done:has-text("on delivery")');
    const o = await counter.evaluate(() => Data.state.orders[0]);
    assert.ok(o.type === 'delivery' && o.source === 'pos' && o.fee === 4000 && o.total === 18900, 'a counter delivery with its charge: ' + JSON.stringify({ type: o.type, fee: o.fee, total: o.total }));
    assert.ok(o.addr && o.addr.name === 'Meera' && o.addr.line === '22 Hill Road, Bandra West' && o.phone === '9812345670' && o.pay.status === 'unpaid', 'the address and the phone are on the order');
    await counter.waitForSelector('[data-pt="dine-in"][aria-pressed="true"]');
    await counter.goto(URL + '#staff');
    await counter.waitForSelector(`.tkt[data-tkt="${o.id}"] .tkt-addr:has-text("22 Hill Road")`);
  });
  await step('the other billing pages open without errors', async () => {
    for (const p of ['bills', 'today', 'close', 'menu', 'stock', 'customers', 'reports', 'tables', 'setup']) {
      await counter.goto(URL + '#staff-' + p);
      await counter.waitForSelector(`.sapp[data-page="${p}"] .s-head h1`);
    }
    await counter.goto(URL + '#staff-customers');
    await counter.waitForSelector('.tbl td:has-text("Asha Rao")');
  });

  /* ---------- 3b. loyalty: stamp settings, manual stamps, the reward at the counter, the guest's card ---------- */
  await step('loyalty: Setup sets the stamp rule and shows what it costs', async () => {
    await counter.goto(URL + '#staff-setup');
    await counter.fill('[name=stampMin]', '100');
    await counter.fill('[name=stampGoal]', '3');
    await counter.waitForFunction(() => /every order of ₹100 or more.*Fill all 3/.test(document.querySelector('[data-stprev]').textContent));
    await counter.click('[data-a=ssave]');
    await counter.waitForFunction(() => Data.state.settings.stampMin === 100 && Data.state.settings.stampGoal === 3);
  });
  await step('loyalty: staff add stamps by hand and the guest’s card fills', async () => {
    await counter.goto(URL + '#staff-customers');
    await counter.click(`tr[data-cust="${PHONE}"]`);
    await counter.waitForSelector('.cust-dialog .cd-st-h:has-text("1 of 3 stamps")');
    for (let i = 0; i < 2; i++) {
      await counter.click('.cust-dialog [data-cadj="1"]');
      await counter.fill('[data-an]', 'Missed on a bill');
      await counter.keyboard.press('Enter');
    }
    await counter.waitForSelector('.cust-dialog .cd-st-h:has-text("1 reward ready")');
    await shot(counter, 'e2e-counter-guest-profile');
    await counter.keyboard.press('Escape');
    const card = await counter.evaluate((ph) => { const c = Data.state.customers.find((x) => x.phone === ph); return Data.card(ph, Data.state.orders, Data.state.settings, c.stampAdj); }, PHONE);
    assert.ok(card.ready === 1 && card.stamps === 0, `a full card: ${JSON.stringify(card)}`);
  });
  await step('loyalty: the reward comes off a counter bill and the bill earns a new stamp', async () => {
    await counter.goto(URL + '#staff-pos');
    await counter.click('[data-padd="pav-bhaji"]');
    await counter.fill('[data-pphone]', PHONE);
    await counter.waitForSelector('.tk-cust:has-text("1 reward ready")');
    await counter.locator('[data-prew]').check({ force: true });
    await counter.waitForSelector('[data-ptot]:has-text("Stamp card reward")');
    await counter.waitForSelector('.tk-stamp:has-text("₹68 more for a stamp")');
    await counter.click('[data-pay="cash"]');
    await counter.click('[data-a="pconfirm"]');
    await counter.waitForSelector('.tk-done');
    const o = await counter.evaluate((ph) => Data.state.orders.find((x) => x.phone === ph && x.source === 'pos'), PHONE);
    assert.ok(o && o.stampUse === 1 && o.stampOff === 15000 && o.disc === 15000, `the reward is on the bill: ${JSON.stringify(o && { stampUse: o.stampUse, stampOff: o.stampOff, disc: o.disc })}`);
    assert.strictEqual(o.total, 3200, 'a ₹180 pav bhaji less the ₹150 reward, plus 5% GST');
    assert.ok(/reward used/.test(await counter.textContent('.tk-done')), 'the paid card shows the reward');
    assert.ok(/WhatsApp bill/.test(await counter.textContent('.tk-done')), 'and offers the bill on WhatsApp');
    const wa = decodeURIComponent((await counter.getAttribute('.tk-done a[href^="https://wa.me/91' + PHONE + '"]', 'href')).split('text=')[1]);
    assert.ok(/Stamp card reward/.test(wa) && /FSSAI/.test(wa) && /Total ₹32/.test(wa), 'the WhatsApp bill: ' + wa.replace(/\n/g, ' | '));
    const card = await counter.evaluate((ph) => { const c = Data.state.customers.find((x) => x.phone === ph); return Data.card(ph, Data.state.orders, Data.state.settings, c.stampAdj); }, PHONE);
    assert.ok(card.ready === 0 && card.used === 1, `the reward is used once: ${JSON.stringify(card)}`);
    assert.strictEqual(card.stamps, 0, 'a ₹32 bill is under the ₹100 minimum, so no new stamp');
  });
  await step('loyalty: the guest sees the stamp card in the app', async () => {
    await phone.goto(URL + '#account');
    await phone.waitForSelector('.st-card');
    const t = await phone.textContent('.st-card');
    assert.ok(/0\s*of 3/.test(t) && /every order of ₹100 or more/.test(t), `the card on the account page: ${t.replace(/\s+/g, ' ')}`);
    await shot(phone, 'e2e-phone-stamp-card');
    await counter.goto(URL + '#staff-setup');
    await counter.fill('[name=stampMin]', '200');
    await counter.fill('[name=stampGoal]', '8');
    await counter.click('[data-a=ssave]');
    await counter.waitForFunction(() => Data.state.settings.stampMin === 200 && Data.state.settings.stampGoal === 8);
  });

  /* ---------- 3b. calls from tables, ratings, opening hours ---------- */
  await step('a guest at a table calls for the bill and the counter marks it done', async () => {
    await phone.goto(URL + '#table-6');
    await phone.waitForSelector('.capp.phone .h-top [data-act=call]');
    await phone.click('.h-top [data-act=call]');
    await phone.click('.call-sheet [data-ckind=bill]');
    await phone.waitForSelector('.h-top [data-act=call] .h-dot');
    await counter.goto(URL + '#staff');
    await counter.waitForSelector('.call-c:has-text("Table 6 asks for the bill")');
    assert.ok(/Table 6 asks for the bill/.test(await counter.textContent('.s-calls')), 'the top bar shows the call');
    await shot(counter, 'e2e-counter-call');
    await counter.click('.call-c [data-calldone]');
    await counter.waitForFunction(() => Data.openCalls(Data.state.calls).length === 0);
    await phone.waitForFunction(() => !document.querySelector('.h-top [data-act=call] .h-dot'));
  });
  await step('the guest rates a paid order and the counter sees the note', async () => {
    await phone.evaluate(() => { location.hash = 'orders'; });
    await phone.waitForSelector('.rate-card [data-rate$=":4"]');
    await phone.click('.rate-card [data-rate$=":4"]');
    await phone.fill('.rate-sheet [data-rtext]', 'Lovely croissant');
    await phone.click('.rate-sheet .dialog-f .btn:last-child');
    await phone.waitForFunction((ph) => Data.state.orders.some((o) => o.phone === ph && o.rating && o.rating.stars === 4 && o.rating.text === 'Lovely croissant'), PHONE);
    const id = (await mine(phone)).find((o) => o.rating).id;
    await phone.waitForFunction((x) => !document.querySelector(`.rate-card [data-rate^="${x}:"]`), id);
    await counter.goto(URL + '#staff-bills');
    await counter.click('[data-br=all]');
    await counter.click(`tr[data-bill="${id}"]`);
    await counter.waitForSelector('.bill-dialog .bd-rate:has-text("Lovely croissant")');
    await counter.keyboard.press('Escape');
  });
  await step('outside opening hours the app takes no takeaway orders; table orders still work', async () => {
    const t = (m) => { const d = new Date(Date.now() + m * 60000); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    await counter.goto(URL + '#staff-setup');
    await counter.fill('[name=opensAt]', t(90));
    await counter.fill('[name=closesAt]', t(150));
    await counter.click('[data-a=ssave]');
    await counter.waitForFunction(() => !Data.openState(Data.state.settings).open);
    await phone.evaluate(() => { location.hash = 'order'; });
    await phone.click('[data-inc="croissant"] >> nth=0');
    await phone.evaluate(() => { location.hash = 'cart'; });
    await phone.waitForSelector('[data-act=place][disabled]');
    assert.ok(/Closed now\. Opens/.test(await phone.textContent('.cartpage')), 'the cart says when takeaway opens');
    await phone.click('.cartpage [data-type="dine-in"]');
    await phone.waitForSelector('[data-act=place]:not([disabled])');
    await phone.click('.cartpage [data-ldec] >> nth=0');
    await counter.fill('[name=opensAt]', '');
    await counter.fill('[name=closesAt]', '');
    await counter.click('[data-a=ssave]');
    await counter.waitForFunction(() => Data.openState(Data.state.settings).always);
  });
  await step('the counter pauses online takeaway orders with one switch', async () => {
    await counter.goto(URL + '#staff');
    await counter.click('[data-a=takeaway]');
    await counter.waitForFunction(() => Data.state.settings.takeaway === false);
    await phone.evaluate(() => { location.hash = 'order'; });
    await phone.waitForSelector('.mode-note.warn:has-text("Takeaway orders are paused")');
    await counter.click('[data-a=takeaway]');
    await counter.waitForFunction(() => Data.state.settings.takeaway === true);
  });

  /* ---------- 3c. back office: expenses, the day close, supplier orders, reports ---------- */
  await step('day close: an expense from the drawer, the cash count and the day-end report', async () => {
    await counter.goto(URL + '#staff-close');
    await counter.waitForSelector('.k-box [data-kfloat]');
    await counter.click('.s-acts [data-a=exnew]');
    await counter.fill('[data-xa]', '120');
    await counter.selectOption('[data-xc]', 'gas');
    await counter.fill('[data-xn]', 'Gas refill');
    await counter.click('.dialog-f .btn:last-child');
    await counter.waitForFunction(() => Data.state.expenses.some((x) => x.note === 'Gas refill' && x.amount === 12000 && x.method === 'cash' && x.cat === 'gas'));
    await counter.waitForSelector('.ex-i:has-text("Gas refill")');
    await counter.fill('[data-kfloat]', '500');
    const want = await counter.evaluate(() => Data.dayReport(Data.state.orders, Data.state.expenses, Data.dayKey(Date.now()), 50000).expected);
    assert.ok(want >= 50000 - 12000, 'expected cash = opening cash + cash sales - cash expenses: ' + want);
    await counter.fill('[data-kcoins]', String(want / 100));
    await counter.waitForSelector('[data-kdiff]:has-text("Cash matches")');
    await counter.fill('[data-kkeep]', '500');
    await shot(counter, 'e2e-day-close');
    await counter.click('[data-a=kclose]');
    await counter.click('.dialog-f .btn:last-child');
    await counter.waitForFunction((w) => Data.state.closes.some((c) => c.day === Data.dayKey(Date.now()) && c.counted === w && c.diff === 0 && c.keep === 50000 && c.expected === w && c.cashExp === 12000), want);
    await counter.waitForSelector('.k-ban.ok:has-text("Cash matches")');
    await counter.click('.k-go [data-a=zprint]');
    const z = await counter.locator('#print-area .receipt').textContent({ timeout: 3000 });
    for (const t of ['Day-end report', 'Cash drawer', 'Gas and fuel', 'FSSAI']) assert.ok(z.includes(t), 'the day report shows ' + t);
  });
  await step('stock: the purchase list sends a supplier the order on WhatsApp', async () => {
    await counter.goto(URL + '#staff-stock');
    await counter.click('[data-st=buy]');
    await counter.waitForSelector('.sup-h:has-text("Local dairy")');
    await counter.click('[data-supnum="Local dairy"]');
    await counter.fill('[data-wn]', '98765 43210');
    await counter.click('.dialog-f .btn:last-child');
    await counter.waitForFunction(() => Data.supplierPhone(Data.state.settings, 'local dairy') === '9876543210');
    await counter.waitForSelector('.sup-h:has-text("+91 98765 43210")');
    const href = await counter.getAttribute('.sup-h:has-text("Local dairy") a.wa', 'href');
    assert.ok(href.startsWith('https://wa.me/919876543210?text='), 'the order opens the supplier’s chat: ' + href.slice(0, 44));
    assert.ok(/Please send:\n- Whipping cream: /.test(decodeURIComponent(href.split('text=')[1])), 'the message lists what to send');
  });
  await step('reports: running costs and an estimated profit', async () => {
    await counter.goto(URL + '#staff-reports');
    await counter.click('[data-rr=today]');
    await counter.waitForSelector('.kpi:has-text("Running costs") b:has-text("₹120")');
    await counter.waitForSelector('.kpi:has-text("Estimated profit")');
  });

  /* ---------- 4. customer layouts, dish page and VR ---------- */
  await step('the tablet layout has a side rail; desktop adds the order panel', async () => {
    await phone.evaluate(() => { location.hash = 'order'; });
    await phone.setViewportSize({ width: 820, height: 1180 });
    await phone.waitForSelector('.capp.tab .c-rail');
    await phone.waitForTimeout(600);
    await shot(phone, 'e2e-tablet');
    await phone.setViewportSize({ width: 1280, height: 820 });
    await phone.waitForSelector('.capp.wide .c-order');
    await phone.waitForTimeout(600);
    await shot(phone, 'e2e-desktop');
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.waitForSelector('.capp.phone');
  });
  await step('a dish opens its details in 3D and the VR view', async () => {
    await phone.evaluate(() => { UI.closeAll(); location.hash = 'menu'; });
    await phone.waitForSelector('.mrow-img[data-open="croissant"] img');
    await phone.waitForFunction(() => !document.querySelector('.scrim'));
    await phone.click('[data-open="croissant"] >> nth=0');
    const sheet = phone.locator('.dialog:has([data-vr])');
    await sheet.waitFor();
    const txt = await sheet.textContent();
    assert.ok(/kcal/.test(txt) && /Butter Croissant/.test(txt), 'calories and name on the dish page');
    await phone.waitForTimeout(800);
    await shot(phone, 'e2e-phone-dish');
    await phone.click('[data-vr]');
    await phone.waitForSelector('.vr .vr-card:has-text("Butter Croissant")');
    await phone.waitForTimeout(800);
    await shot(phone, 'e2e-phone-vr');
    await phone.click('.vr [data-v="next"]');
    await phone.waitForFunction(() => !document.querySelector('.vr .vr-card').textContent.includes('Butter Croissant'));
    await phone.click('.vr [data-v="close"]');
    await phone.waitForFunction(() => !document.querySelector('.vr'));
  });
  const UIclose = async (p) => { await p.evaluate(() => UI.closeAll()); await p.waitForTimeout(200); };
  await step('dish photos load on the menu and the dish page, with 3D a tap away', async () => {
    await UIclose(phone);
    await phone.evaluate(() => { location.hash = 'menu'; });
    await phone.waitForSelector('.mrow-img img.photo');
    const rows = await phone.evaluate(() => [document.querySelectorAll('.mrow').length, document.querySelectorAll('.mrow-img img.photo').length]);
    assert.ok(rows[0] === 90 && rows[1] === 90, 'every dish shows its photo: ' + rows);
    await phone.click('[data-open="masala-dosa"] >> nth=0');
    await phone.waitForFunction(() => { const i = document.querySelector('.ds-photo'); return i && i.complete && i.naturalWidth > 0; });
    assert.strictEqual(await phone.locator('.dialog [data-vr]').count(), 0, 'no VR button without a 3D model');
    await UIclose(phone);
    await phone.click('[data-open="margherita"] >> nth=0');
    await phone.waitForFunction(() => { const i = document.querySelector('.ds-photo'); return i && i.complete && i.naturalWidth > 0; });
    await phone.click('.dialog button[data-view="3d"]');
    await phone.waitForSelector('.ds-stage[data-view="3d"] canvas');
    await UIclose(phone);
    const broken = await phone.evaluate(async () => { const imgs = [...document.querySelectorAll('img.photo')]; for (const i of imgs) { i.loading = 'eager'; if (!i.complete) await new Promise((r) => { i.onload = i.onerror = r; }); } return imgs.filter((i) => !i.naturalWidth).length; });
    assert.strictEqual(broken, 0, 'no broken photos');
  });
  await ctx.close();

  /* ---------- 5. installable app ---------- */
  await step('the app is installable: manifest and offline service worker', async () => {
    const c2 = await browser.newContext();
    const p = await c2.newPage();
    track(p, 'pwa', errors);
    await p.goto(URL + '#order');
    const m = await p.evaluate(async () => { const r = await fetch(document.querySelector('link[rel=manifest]').href); return r.json(); });
    assert.strictEqual(m.start_url, './#order');
    assert.strictEqual(m.display, 'standalone');
    assert.ok(m.icons.some((i) => i.sizes === '512x512'));
    const active = await p.evaluate(() => Promise.race([navigator.serviceWorker.ready.then((r) => !!r.active), new Promise((r) => setTimeout(() => r(false), 8000))]));
    assert.ok(active, 'the service worker is active');
    await c2.close();
  });

  /* ---------- 6. shared database adapter ---------- */
  const c3 = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 860 } });
  await c3.addInitScript({ path: path.join(__dirname, 'mock_runtime.js') });
  const pg = await c3.newPage();
  track(pg, 'cloud', errors);
  const go = (h) => pg.evaluate((x) => { location.hash = x; }, h);
  await step('shared database: the starter menu loads into an empty café', async () => {
    await pg.goto(URL + '#staff');
    await pg.waitForFunction(() => Data.state.mode === 'cloud' && Data.state.synced);
    await unlock(pg);
    await pg.click('.banner [data-a=seed]');
    await pg.waitForFunction(() => Data.state.menu.length === Data.defaultMenu().length && Data.state.stock.length === Data.defaultStock().length && Number(Data.state.settings.menuVer) === Data.MENU_VER, null, { timeout: 40000 });
  });
  await step('shared database: sign-in, order number, token and counter', async () => {
    await go('table-5');
    await pg.waitForSelector('.capp');
    await signIn(pg, 'Ravi');
    await pg.waitForFunction(() => location.hash === '#order');
    await pickTakeaway(pg);
    const cust = await pg.evaluate((ph) => window.__store.get('customers/' + ph), PHONE);
    assert.ok(cust && cust.name === 'Ravi' && cust.pin && cust.pin !== PIN, 'customer saved with a hashed PIN');
    // on a wide screen a category row shows its first few dishes; the chip opens them all
    await pg.click('.h-cat[data-cat="Bakery"]');
    await pg.click('.h-grid [data-inc="muffin"]');
    await go('cart');
    await pg.waitForSelector('[data-act=place]');
    await pg.click('[data-act=place]');
    await pg.waitForFunction(() => Data.state.orders.length === 1, null, { timeout: 8000 });
    await pg.waitForSelector('.dialog:has-text("Token")');
    const o = await pg.evaluate(() => Data.state.orders[0]);
    assert.strictEqual(o.no, 1001); assert.strictEqual(o.token, 1); assert.strictEqual(o.phone, PHONE);
    const ctr = await pg.evaluate(() => window.__store.get('meta/counter'));
    assert.ok(ctr && ctr.no === 1001 && ctr.token === 1 && ctr.day, 'meta/counter holds the number and today’s token');
  });
  await step('shared database: the counter sees the customer and can reset the PIN', async () => {
    await go('staff-customers');
    await pg.waitForSelector('.tbl td:has-text("Ravi")');
    await pg.click(`tr[data-cust="${PHONE}"]`);
    await pg.click('.cust-dialog [data-cpin]');
    await pg.click('.dialog-f .btn:last-child');
    await pg.waitForFunction((ph) => window.__store.get('customers/' + ph).pin === '', PHONE);
  });
  await step('shared database: a call from a table reaches the counter and is marked done', async () => {
    await pg.evaluate(() => Data.api.putCall({ id: 'call-e2e', table: 5, kind: 'water', at: Date.now(), status: 'open' }));
    await pg.waitForFunction(() => Data.openCalls(Data.state.calls).some((c) => c.id === 'call-e2e'));
    await go('staff');
    await pg.waitForSelector('.call-c:has-text("Table 5 asks for water")');
    await pg.click('.call-c [data-calldone]');
    await pg.waitForFunction(() => window.__store.get('calls/call-e2e').status === 'done');
  });
  await step('shared database: the counter keeps the expense book and closes the day', async () => {
    await go('staff-close');
    await pg.waitForSelector('.k-box [data-kcoins]');
    await pg.evaluate(() => Data.api.putExpenses([Data.cleanExpense({ id: 'ex_e2e', amount: 5000, cat: 'packing', method: 'cash', note: 'Paper cups' })]));
    await pg.waitForFunction(() => window.__store.get('expenses/ex_e2e') && Data.state.expenses.some((x) => x.id === 'ex_e2e'));
    await pg.waitForSelector('.ex-i:has-text("Paper cups")');
    await pg.fill('[data-kcoins]', '100');
    await pg.click('[data-a=kclose]');
    await pg.click('.dialog-f .btn:last-child');
    const day = await pg.evaluate(() => Data.dayKey(Date.now()));
    await pg.waitForFunction((d) => { const c = window.__store.get('closes/' + d); return c && c.day === d && c.counted === 10000 && c.cashExp === 5000; }, day);
    await pg.waitForFunction((d) => Data.state.closes.some((c) => c.day === d), day);
  });
  await c3.close();

  /* ---------- 7. branches and roles ---------- */
  const c4 = await browser.newContext({ serviceWorkers: 'block', geolocation: HERE, permissions: ['geolocation'] });
  const own = await c4.newPage(), guest = await c4.newPage();
  await own.setViewportSize({ width: 1440, height: 900 });
  await guest.setViewportSize({ width: 390, height: 844 });
  track(own, 'branches', errors); track(guest, 'branch guest', errors);
  const pinIn = async (p, pin) => { await p.waitForSelector('.lock .pinpad'); for (const k of pin) await p.click(`.lock [data-pin="${k}"]`); await p.waitForSelector('.sapp'); };
  const lockUp = async (p) => { await p.click('[data-a=lock]'); await p.waitForSelector('.lock .pinpad'); };
  const rail = (p) => p.$$eval('.s-links a span', (l) => l.map((x) => x.textContent.trim()));
  // a dialog focuses its first field just after it opens; wait for that before typing
  const dlg = (p) => p.waitForSelector('.dialog').then(() => p.waitForTimeout(150));
  const save = async (p) => { await p.click('.dialog-f .btn:not(.ghost):not(.danger)'); await p.waitForSelector('.dialog', { state: 'detached' }); };
  let bOrder = null;
  await step('branches: the owner adds a branch with its own code and FSSAI licence', async () => {
    await own.goto(URL + '#staff');
    await pinIn(own, '1234');
    await own.goto(URL + '#staff-branches');
    await own.click('[data-a=bnew]'); await dlg(own);
    await own.fill('[data-bf=name]', 'Indiranagar');
    await own.fill('[data-bf=prefix]', 'in');
    await own.fill('[data-bf=fssai]', '11223344556677');
    await own.fill('[data-bf=address]', '100 Feet Road, Indiranagar, Bengaluru');
    await save(own);
    await own.waitForFunction(() => Data.branches().length === 2 && Data.eff('indiranagar').prefix === 'IN' && Data.eff('indiranagar').fssai === '11223344556677');
  });
  await step('roles: the owner adds a team, and counter staff sign in with their own PIN to their branch and pages', async () => {
    await own.goto(URL + '#staff-team');
    for (const [name, role, pin] of [['Asha Rao', 'cashier', '2580'], ['Kiran', 'kitchen', '4826'], ['Ravi', 'purchase', '5937'], ['Vikram Shah', 'manager', '3691']]) {
      await own.click('[data-a=tnew]'); await dlg(own);
      await own.fill('[data-tn]', name);
      await own.selectOption('[data-trole]', role);
      await own.selectOption('[data-tbr]', 'indiranagar');
      await own.fill('[data-tpin]', pin);
      await save(own);
    }
    const team = await own.evaluate(() => Data.state.staff.map((x) => [x.role, x.branch, /^[0-9a-f]{64}$/.test(x.pin)]));
    assert.strictEqual(team.length, 4, 'four people');
    assert.ok(team.every(([, b, hashed]) => b === 'indiranagar' && hashed), 'all at Indiranagar, PINs kept only as hashes');
    await lockUp(own); await pinIn(own, '2580');
    const r = await rail(own);
    assert.ok(r.includes('Orders') && r.includes('Billing') && !r.includes('Team') && !r.includes('Reports') && !r.includes('Setup'), 'counter staff pages: ' + r.join(', '));
    await own.waitForSelector('.s-br:has-text("Indiranagar")');
  });
  await step('a guest scanning a table QR code at the branch orders there, with its own token and invoice series', async () => {
    await guest.goto(URL + '#table-2@indiranagar');
    await guest.waitForSelector('.h-mode:has-text("Indiranagar · Table 2")');
    await guest.locator('[data-inc]').first().click();
    await guest.evaluate(() => { location.hash = 'cart'; });
    await guest.waitForSelector('.where-row[data-act=branch]:has-text("Indiranagar")');
    await guest.click('[data-act=place]');
    await guest.waitForFunction(() => Data.state.orders.some((o) => o.branch === 'indiranagar' && o.source === 'portal'));
    bOrder = await guest.evaluate(() => Data.state.orders.find((o) => o.branch === 'indiranagar' && o.source === 'portal'));
    assert.ok(/^IN-\d+$/.test(bOrder.id) && /^IN\/\d\d-\d\d\/\d{4}$/.test(bOrder.inv) && bOrder.token === 1 && bOrder.table === 2, `${bOrder.id} ${bOrder.inv} token ${bOrder.token}`);
    await own.waitForSelector('.tkt:has-text("Table 2")');
    assert.strictEqual(await own.evaluate((id) => Data.view('main').orders.some((o) => o.id === id), bOrder.id), false, 'not in the main branch queue');
    await own.click(`[data-accept="${bOrder.id}"]`);
    await own.waitForFunction((id) => Data.state.orders.find((o) => o.id === id).status === 'preparing', bOrder.id);
    await guest.evaluate(() => UI.closeAll());
  });
  await step('online ordering: the guest picks a branch or finds the nearest one', async () => {
    await own.evaluate(async () => { await Data.api.setSettings({ lat: 12.976, lng: 77.604 }); await Data.setBranchSettings('indiranagar', { lat: 12.9719, lng: 77.6412 }); });
    await guest.evaluate(() => { location.hash = 'order'; });
    const sheet = guest.locator('.mode-sheet');
    await sheet.waitFor();
    assert.strictEqual(await sheet.locator('.cb-o').count(), 2, 'both branches listed');
    await sheet.locator('[data-nearest]').click();
    await guest.waitForSelector('.mode-sheet [data-nst]:has-text("Main branch is the nearest")');
    assert.strictEqual(await guest.evaluate(() => JSON.parse(localStorage.getItem('km.cart.v3')).branch), 'main');
    await sheet.locator('.cb-o[data-brp=indiranagar]').click();
    await guest.waitForSelector('.mode-sheet .cb-o[data-brp=indiranagar][aria-checked=true]');
    await shot(guest, 'e2e-branch-pick');
    await guest.evaluate(() => UI.closeAll());
  });
  await step('kitchen display: the cook bumps each dish and the order turns ready', async () => {
    await lockUp(own); await pinIn(own, '4826');
    await own.waitForFunction(() => location.hash === '#staff-kitchen');
    assert.deepStrictEqual((await rail(own)).sort(), ['Kitchen', 'Live orders', 'Menu'], 'kitchen pages');
    const card = '.kds-t:has-text("Table 2")';
    await own.waitForSelector(card);
    const n = await own.locator(`${card} .kds-l`).count();
    for (let i = 0; i < n; i++) await own.locator(`${card} .kds-l:not(.done)`).first().click();
    await own.waitForFunction((id) => Data.state.orders.find((o) => o.id === id).status === 'ready', bOrder.id);
  });
  await step('purchasing: a low ingredient goes on a purchase order and the branch manager receives it into stock', async () => {
    await own.evaluate(() => Data.putIngredient('indiranagar', 'butter', { base: 200, baseAt: Date.now() - 1000 }));
    await lockUp(own); await pinIn(own, '5937');
    await own.waitForFunction(() => location.hash === '#staff-buy');
    assert.deepStrictEqual(await rail(own), ['Stock', 'Purchasing'], 'purchasing pages');
    await own.click('[data-poraise]'); await dlg(own);
    await save(own);
    await own.waitForFunction(() => Data.state.purchases.some((p) => p.branch === 'indiranagar' && p.status === 'approved' && p.lines.some((l) => l.ing === 'butter')));
    const before = await own.evaluate(() => Data.derived('indiranagar').stockMap.butter.qty);
    await lockUp(own); await pinIn(own, '3691');
    await own.goto(URL + '#staff-buy');
    await own.click('[data-btab=po]');
    await own.click('[data-porecv]'); await dlg(own);
    await save(own);
    await own.waitForFunction(() => Data.state.purchases.some((p) => p.status === 'received'));
    const after = await own.evaluate(() => Data.derived('indiranagar').stockMap.butter.qty);
    assert.ok(after > before, `butter at Indiranagar ${before} g, then ${after} g`);
  });
  await step('all branches: the owner sees both branches side by side, and the activity log', async () => {
    await lockUp(own); await pinIn(own, '1234');
    await own.goto(URL + '#staff-overview');
    await own.waitForSelector('.tbl.ov .ov-b:has-text("Main branch")');
    await own.waitForSelector('.tbl.ov .ov-b:has-text("Indiranagar")');
    await shot(own, 'e2e-all-branches');
    await own.goto(URL + '#staff-activity');
    await own.waitForSelector('.tbl.act td:has-text("Added the branch Indiranagar")');
    await own.waitForSelector('.tbl.act td:has-text("Received PO")');
  });

  /* ---------- 8. the order flow: the counter accepts, the kitchen cooks, a waiter serves ---------- */
  const waiter = await c4.newPage();
  await waiter.setViewportSize({ width: 390, height: 844 });
  track(waiter, 'waiter', errors);
  const orderOf = (p, id) => p.evaluate((x) => Data.state.orders.find((o) => o.id === x), id);
  // a guest at a branch table orders one dish and lands on their orders, with the order sheet closed
  const tableOrder = async (t, dish) => {
    await guest.goto(URL + `#table-${t}@indiranagar`);
    await guest.waitForSelector(`.h-mode:has-text("Indiranagar · Table ${t}")`);
    await guest.click(`[data-inc="${dish}"]`);
    await guest.evaluate(() => { location.hash = 'cart'; });
    await guest.click('[data-act=place]');
    await guest.waitForFunction(() => location.hash === '#orders');
    await guest.waitForSelector('.dialog:has-text("Token")');
    await guest.evaluate(() => UI.closeAll());
    return guest.evaluate((n) => Data.state.orders.filter((o) => o.branch === 'indiranagar' && o.table === n && o.source === 'portal').sort((a, b) => b.createdAt - a.createdAt)[0], t);
  };
  let fOrder = null;
  await step('order flow: a branch manager adds a waiter with their tables', async () => {
    await lockUp(own); await pinIn(own, '3691');
    await own.goto(URL + '#staff-team');
    await own.click('[data-a=tnew]'); await dlg(own);
    await own.fill('[data-tn]', 'Meena Iyer');
    await own.selectOption('[data-trole]', 'waiter');
    await own.fill('[data-ttab]', '1 - 4');
    await own.fill('[data-tpin]', '6174');
    await save(own);
    const w = await own.evaluate(() => Data.state.staff.find((x) => x.role === 'waiter'));
    assert.ok(w && w.branch === 'indiranagar' && w.tables === '1-4', JSON.stringify(w && { b: w.branch, t: w.tables }));
    await own.waitForSelector('.tbl.team td:has-text("tables 1-4")');
  });
  await step('order flow: the waiter signs in on a phone and lands on their own page', async () => {
    await waiter.goto(URL + '#staff');
    await waiter.waitForFunction(() => typeof Data !== 'undefined' && Data.state.team);
    await pinIn(waiter, '6174');
    await waiter.waitForFunction(() => location.hash === '#staff-waiter');
    assert.deepStrictEqual(await rail(waiter), ['Waiter', 'Live orders'], 'waiter pages');
    await waiter.waitForSelector('.waiter [data-wtab=serve][aria-pressed=true]');
  });
  await step('order flow: a guest orders at a table, the counter accepts it and the guest is told', async () => {
    await lockUp(own); await pinIn(own, '2580');
    fOrder = await tableOrder(2, 'croissant');
    assert.strictEqual(fOrder.status, 'new', 'it waits for the counter');
    await guest.waitForSelector('.track .st-pill:has-text("Waiting to be accepted")');
    await own.goto(URL + '#staff');
    await own.waitForSelector(`.lane-new [data-accept="${fOrder.id}"]`);
    await shot(own, 'e2e-flow-accept');
    await own.click(`[data-accept="${fOrder.id}"]`);
    await guest.waitForSelector('.toast:has-text("your order is accepted")');
    await guest.waitForSelector('.track .steps li.now:has-text("Accepted")');
    await shot(guest, 'e2e-flow-guest-accepted');
    const acc = await own.evaluate((id) => Data.stages(Data.state.orders.find((o) => o.id === id)).accepted, fOrder.id);
    assert.ok(acc && acc.name === 'Asha Rao', 'accepted by ' + (acc && acc.name));
  });
  await step('order flow: the kitchen makes it and the waiter’s phone rings', async () => {
    await lockUp(own); await pinIn(own, '4826');
    await own.waitForSelector(`.kds-t[data-kt="${fOrder.id}"]`);
    assert.ok(/accepted .* by Asha/.test(await own.textContent(`.kds-t[data-kt="${fOrder.id}"] .kds-h`)), 'the ticket says who accepted it');
    await waiter.waitForSelector(`.wr-row:has-text("Token ${fOrder.token}")`);
    await own.click(`[data-kdone="${fOrder.id}"]`);
    await waiter.waitForSelector(`.wr-card [data-wpick="${fOrder.id}"]`);
    await waiter.waitForSelector(`.toast:has-text("Ready · token ${fOrder.token}")`);
    assert.ok(await waiter.isVisible(`.wr-card:has([data-wpick="${fOrder.id}"]) .chip:has-text("Your table")`), 'table 2 is Meena’s');
    await shot(waiter, 'e2e-flow-waiter-ready');
    await own.waitForSelector('.pass-c:has-text("Waiting for a waiter")');
  });
  await step('order flow: the waiter picks it up, the guest sees who is bringing it, and it is served', async () => {
    await waiter.click(`.wr-card [data-wpick="${fOrder.id}"]`);
    await waiter.waitForSelector(`.wr-card.me [data-wserve="${fOrder.id}"]`);
    await own.waitForSelector('.pass-c.run:has-text("Meena Iyer is taking it")');
    await shot(own, 'e2e-flow-kitchen-pass');
    await guest.waitForSelector('.toast:has-text("Meena is bringing")');
    await guest.waitForSelector('.track .st-pill:has-text("Coming to you")');
    await shot(guest, 'e2e-flow-guest-coming');
    await waiter.click(`.wr-card [data-wserve="${fOrder.id}"]`);
    await waiter.waitForFunction((id) => Data.state.orders.find((o) => o.id === id).status === 'served', fOrder.id);
    const st = await waiter.evaluate((id) => Data.stages(Data.state.orders.find((o) => o.id === id)), fOrder.id);
    assert.ok(st.ready.name === 'Kiran' && st.picked.name === 'Meena Iyer' && st.served.name === 'Meena Iyer', JSON.stringify(st));
    await guest.waitForSelector('.toast:has-text("Served")');
  });
  await step('order flow: the waiter takes an order at table 3 and it goes straight to the kitchen', async () => {
    await waiter.click('[data-wtab=tables]');
    await waiter.waitForSelector('.wr-tbl[data-wtbl="2"]:not(.st-free)');
    await waiter.waitForSelector('.wr-tbl[data-wtbl="3"].st-free');
    await shot(waiter, 'e2e-flow-waiter-tables');
    await waiter.click('[data-wtab=order]');
    await waiter.click('[data-wpickt="3"]');
    await waiter.fill('[data-wq]', 'fries');
    await waiter.click('.wr-dish [data-wadd="fries"]');
    await waiter.click('[data-wreview]');
    await waiter.fill('[data-wname]', 'Mr Rao');
    await shot(waiter, 'e2e-flow-waiter-order');
    await waiter.click('[data-wsend]');
    await waiter.waitForFunction(() => Data.state.orders.some((o) => o.source === 'waiter'));
    const w = await waiter.evaluate(() => Data.state.orders.find((o) => o.source === 'waiter'));
    assert.ok(w.branch === 'indiranagar' && w.table === 3 && w.status === 'preparing' && w.by === 'Meena Iyer' && w.custName === 'Mr Rao' && w.pay.status === 'unpaid' && /^IN-/.test(w.id), JSON.stringify({ b: w.branch, t: w.table, s: w.status, by: w.by, id: w.id }));
    await own.waitForSelector(`.kds-t[data-kt="${w.id}"]:has-text("Waiter · Meena")`);
    assert.ok(await waiter.isVisible('.waiter [data-wtab=serve][aria-pressed=true]'), 'back to the list to serve');
  });
  await step('order flow: the counter declines an order with a reason the guest sees', async () => {
    await lockUp(own); await pinIn(own, '2580');
    const d = await tableOrder(4, 'fries');
    await own.goto(URL + '#staff');
    await own.click(`[data-decline="${d.id}"]`); await dlg(own);
    await own.click('.decline-dialog .dc-r:has-text("The kitchen is too busy")');
    await shot(own, 'e2e-flow-decline');
    await own.click('.decline-dialog .dialog-f .btn.danger');
    await own.waitForFunction((id) => Data.state.orders.find((o) => o.id === id).status === 'cancelled', d.id);
    const o = await orderOf(own, d.id);
    assert.strictEqual(o.why, 'The kitchen is too busy right now');
    await guest.waitForSelector(`.toast:has-text("couldn’t take token ${d.token}")`);
    await guest.waitForSelector(`.orow[data-order="${d.id}"] .st-pill:has-text("Declined")`);
  });
  await step('order flow: the live board shows every step with its time and who did it', async () => {
    await own.goto(URL + '#staff-live');
    await own.click('[data-lf=all]');
    const row = await own.textContent(`.tbl.live tr[data-bill="${fOrder.id}"]`);
    assert.ok(/Asha/.test(row) && /Kiran/.test(row) && /Meena/.test(row), 'names on the board: ' + row.replace(/\s+/g, ' '));
    await shot(own, 'e2e-flow-live');
  });
  await c4.close();
  await browser.close();
  srv.close();

  if (errors.length) { failed++; console.log('FAIL no page errors\n     ' + errors.slice(0, 12).join('\n     ')); } else console.log('ok   no page errors');
  console.log(failed ? `\n${failed} failed` : '\nall end-to-end checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
