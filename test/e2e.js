'use strict';
/* End-to-end test in a real browser, against the built dist/index.html.
   1. A guest scans table 3, signs in once, lands in takeaway ordering and orders. The counter gets the order with a token
      and a running timer, presses Ready (the guest's phone alerts), then Paid (the guest gets the bill and a stamp on their card).
   2. Stock in/out: a dish switched off disappears from the guest app and from billing, and comes back.
   3. Counter billing: keyboard search, a walk-in bill paid by UPI with the next token.
   4. Customer layouts (phone, tablet, desktop), the dish page and the VR view.
   3b. Calls from tables, ratings, opening hours. 3c. Back office: an expense, the day close with the cash count and the
      day-end report, a WhatsApp order to a supplier, running costs and profit in reports.
   5. Installable app: manifest and service worker.
   6. The shared-database adapter (test/mock_runtime.js stands in for the artifact runtime): starter menu, sign-in,
      tokens and the order counter, customers list and PIN reset, calls, expenses and the day close.
   Needs Playwright with Chromium: npm i && npx playwright install chromium (or set CHROME_PATH to an installed Chrome).
   Run: npm run test:e2e. Screenshots land in shots/. */
const fs = require('fs'), path = require('path'), assert = require('assert');
const serve = require('./_serve');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { console.error('Playwright is missing. Run: npm i && npx playwright install chromium'); process.exit(1); }

const SHOTS = path.resolve(__dirname, '..', 'shots');
const PHONE = '9876501234', PIN = '4321';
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
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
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
  await step('the guest signs in once and lands in takeaway ordering', async () => {
    await signIn(phone, 'Asha Rao');
    await phone.waitForFunction(() => location.hash === '#order');
    await phone.waitForSelector('.toast:has-text("Welcome, Asha")');
    const acct = await phone.evaluate((ph) => JSON.parse(localStorage.getItem('km.cafe.v1')).customers[ph], PHONE);
    assert.ok(acct && acct.name === 'Asha Rao', 'the account is saved');
    assert.ok(acct.pin && acct.pin !== PIN && acct.pin.length >= 32, 'the PIN is stored hashed');
  });
  await step('the guest orders two dishes for takeaway, to pay at the counter', async () => {
    await phone.click('[data-inc="filter-kaapi"]');
    await phone.click('[data-inc="donut"]');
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
  await step('Ready on the counter alerts the guest’s phone', async () => {
    await phone.keyboard.press('Escape');
    await phone.waitForFunction(() => !document.querySelector('.scrim'));
    await counter.click(`.tkt[data-tkt="${order.id}"] [data-to="ready"]`);
    await phone.waitForSelector(`.dialog.ready-alert:has-text("Token ${order.token} is ready")`);
    await shot(phone, 'e2e-phone-ready');
    await phone.click('.dialog.ready-alert .dialog-f .btn:last-child');
    const card = counter.locator(`.lane-ready .tkt[data-tkt="${order.id}"]`);
    await card.waitFor();
    const t1 = await card.locator('.tkt-time b').textContent();
    await counter.waitForTimeout(1200);
    assert.strictEqual(await card.locator('.tkt-time b').textContent(), t1, 'the timer stops at Ready');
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

  /* ---------- 2. stock in and out ---------- */
  await step('a dish switched out of stock disappears from the guest app and billing', async () => {
    await counter.click('.s-top [data-a=stock]');
    await counter.waitForSelector('.stock-drawer');
    await counter.click('.stock-drawer [data-sold="cappuccino"]');
    await counter.waitForSelector('.stock-drawer .sd-row.off:has-text("Cappuccino")');
    await shot(counter, 'e2e-counter-stock');
    await counter.keyboard.press('Escape');
    await phone.evaluate(() => { location.hash = 'menu'; });
    await phone.waitForSelector('.capp.phone [data-view="menu"], .capp.phone');
    await phone.waitForTimeout(300);
    assert.strictEqual(await phone.locator('[data-open="cappuccino"]').count(), 0, 'hidden from the guest menu');
    await counter.goto(URL + '#staff-pos');
    await counter.waitForSelector('.tiles .tile');
    assert.strictEqual(await counter.locator('[data-padd="cappuccino"]').count(), 0, 'hidden from billing');
  });
  await step('switching it back in stock shows it again everywhere', async () => {
    await counter.click('.s-top [data-a=stock]');
    await counter.click('.stock-drawer [data-sold="cappuccino"]');
    await counter.waitForSelector('.stock-drawer .sd-row:not(.off):has-text("Cappuccino")');
    await counter.keyboard.press('Escape');
    await phone.waitForSelector('[data-open="cappuccino"]');
    await counter.waitForSelector('[data-padd="cappuccino"]');
  });

  /* ---------- 3. counter billing ---------- */
  await step('counter billing: search with the keyboard and bill a walk-in by UPI', async () => {
    const before = (await counter.evaluate(() => Data.state.orders.length));
    await counter.keyboard.press('/');
    await counter.keyboard.type('donut');
    await counter.keyboard.press('Enter');
    await counter.click('[data-padd="filter-kaapi"]');
    await counter.click('[data-padd="filter-kaapi"]');
    await counter.waitForSelector('.tl:has-text("Strawberry Donut")');
    await counter.waitForSelector('.tl:has-text("Filter Kaapi") .stepper span:text-is("2")');
    await shot(counter, 'e2e-counter-billing');
    await counter.click('[data-pay="upi"]');
    await counter.waitForSelector('.pay-dialog .upi-box svg');
    await counter.click('.pay-dialog .dialog-f .btn:last-child');
    await counter.waitForSelector('.receipt-dialog');
    const o = await counter.evaluate(() => Data.state.orders[0]);
    assert.strictEqual(await counter.evaluate(() => Data.state.orders.length), before + 1);
    assert.strictEqual(o.source, 'pos');
    assert.strictEqual(o.pay.method, 'upi');
    assert.strictEqual(o.pay.status, 'paid');
    assert.strictEqual(o.token, order.token + 1, 'the next token of the day');
    assert.ok((await counter.textContent('.receipt-dialog .tok-big')).includes(String(o.token)));
    assert.strictEqual(o.total, 30500, 'one donut and two filter kaapi: ₹290 + 5% GST = ₹304.50, rounded to ₹305');
    assert.strictEqual(o.round, 50, 'the round-off is on the bill');
    await shot(counter, 'e2e-counter-receipt');
    await counter.click('.receipt-dialog .dialog-f .btn:last-child');
    await counter.goto(URL + '#staff');
    await counter.waitForSelector(`.lane-new .tkt[data-tkt="${o.id}"]`);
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
    await counter.click('[data-padd="cappuccino"]');
    await counter.fill('[data-pphone]', PHONE);
    await counter.waitForSelector('.tk-cust:has-text("1 reward ready")');
    await counter.locator('[data-prew]').check({ force: true });
    await counter.waitForSelector('[data-ptot]:has-text("Stamp card reward")');
    await counter.waitForSelector('.tk-stamp:has-text("₹68 more for a stamp")');
    await counter.click('[data-pay="cash"]');
    await counter.click('.pay-dialog .dialog-f .btn:last-child');
    await counter.waitForSelector('.receipt-dialog');
    const o = await counter.evaluate((ph) => Data.state.orders.find((x) => x.phone === ph && x.source === 'pos'), PHONE);
    assert.ok(o && o.stampUse === 1 && o.stampOff === 15000 && o.disc === 15000, `the reward is on the bill: ${JSON.stringify(o && { stampUse: o.stampUse, stampOff: o.stampOff, disc: o.disc })}`);
    assert.strictEqual(o.total, 3200, 'a ₹180 cappuccino less the ₹150 reward, plus 5% GST');
    assert.ok(/Stamp card reward/.test(await counter.textContent('.receipt-dialog')), 'the receipt shows the reward');
    await counter.click('.receipt-dialog .dialog-f .btn:last-child');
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
    await phone.waitForSelector('.capp.phone .c-hero [data-act=call]');
    await phone.click('.c-hero [data-act=call]');
    await phone.click('.call-sheet [data-ckind=bill]');
    await phone.waitForSelector('.c-hero .c-call .nd');
    await counter.goto(URL + '#staff');
    await counter.waitForSelector('.call-c:has-text("Table 6 asks for the bill")');
    assert.ok(/Table 6 asks for the bill/.test(await counter.textContent('.s-calls')), 'the top bar shows the call');
    await shot(counter, 'e2e-counter-call');
    await counter.click('.call-c [data-calldone]');
    await counter.waitForFunction(() => Data.openCalls(Data.state.calls).length === 0);
    await phone.waitForFunction(() => !document.querySelector('.c-hero .c-call .nd'));
  });
  await step('the guest rates a paid order and the counter sees the note', async () => {
    await phone.evaluate(() => { location.hash = 'orders'; });
    await phone.waitForSelector('.rate-card [data-rate$=":4"]');
    await phone.click('.rate-card [data-rate$=":4"]');
    await phone.fill('.rate-sheet [data-rtext]', 'Lovely cappuccino');
    await phone.click('.rate-sheet .dialog-f .btn:last-child');
    await phone.waitForFunction((ph) => Data.state.orders.some((o) => o.phone === ph && o.rating && o.rating.stars === 4 && o.rating.text === 'Lovely cappuccino'), PHONE);
    const id = (await mine(phone)).find((o) => o.rating).id;
    await phone.waitForFunction((x) => !document.querySelector(`.rate-card [data-rate^="${x}:"]`), id);
    await counter.goto(URL + '#staff-bills');
    await counter.click('[data-br=all]');
    await counter.click(`tr[data-bill="${id}"]`);
    await counter.waitForSelector('.bill-dialog .bd-rate:has-text("Lovely cappuccino")');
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
    await phone.click('[data-inc="cappuccino"] >> nth=0');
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
    await phone.evaluate(() => { location.hash = 'menu'; });
    await phone.click('[data-open="cappuccino"] >> nth=0');
    const sheet = phone.locator('.dialog:has([data-vr])');
    await sheet.waitFor();
    const txt = await sheet.textContent();
    assert.ok(/kcal/.test(txt) && /Cappuccino/.test(txt), 'calories and name on the dish page');
    await phone.waitForTimeout(800);
    await shot(phone, 'e2e-phone-dish');
    await phone.click('[data-vr]');
    await phone.waitForSelector('.vr .vr-card:has-text("Cappuccino")');
    await phone.waitForTimeout(800);
    await shot(phone, 'e2e-phone-vr');
    await phone.click('.vr [data-v="next"]');
    await phone.waitForFunction(() => !document.querySelector('.vr .vr-card').textContent.includes('Cappuccino'));
    await phone.click('.vr [data-v="close"]');
    await phone.waitForFunction(() => !document.querySelector('.vr'));
  });
  const UIclose = async (p) => { await p.evaluate(() => UI.closeAll()); await p.waitForTimeout(200); };
  await step('dish photos load on the menu and the dish page, with 3D a tap away', async () => {
    await UIclose(phone);
    await phone.evaluate(() => { location.hash = 'menu'; });
    await phone.waitForSelector('.mrow-img img.photo');
    const rows = await phone.evaluate(() => [document.querySelectorAll('.mrow').length, document.querySelectorAll('.mrow-img img.photo').length]);
    assert.ok(rows[0] === 103 && rows[1] === 90, 'every photo dish shows its photo: ' + rows);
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
    const cust = await pg.evaluate((ph) => window.__store.get('customers/' + ph), PHONE);
    assert.ok(cust && cust.name === 'Ravi' && cust.pin && cust.pin !== PIN, 'customer saved with a hashed PIN');
    await pg.click('[data-inc="muffin"]');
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
  await browser.close();
  srv.close();

  if (errors.length) { failed++; console.log('FAIL no page errors\n     ' + errors.slice(0, 12).join('\n     ')); } else console.log('ok   no page errors');
  console.log(failed ? `\n${failed} failed` : '\nall end-to-end checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
