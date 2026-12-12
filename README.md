# Vista Cafe: ordering app and billing software

One web page, two apps for an Indian café, in a white, black and liquid glass theme: a light grey ground, white panels, black pills and frosted glass bars.

**Customer app** (phones, tablets and the web). Guests scan the QR code on their table, or open the online ordering app. The home page opens on a photo banner with a greeting, a search bar, category chips and rows of dish cards; search remembers recent searches and suggests best sellers and offers. The menu has 90 dishes in 11 categories, from South Indian breakfasts to street food, sandwiches, bakery and desserts, each with a product photo. Tapping a dish shows everything about it: its photo (and, for a few dishes, a 3D model to turn around), price and offer, size, calories, prep time, what's inside, allergens and add-ons, plus a VR view to swipe through dishes. Every order gets a token number. The app tells the guest when the counter accepts the order, and a timer runs from then; it says when the order is ready and which waiter is bringing it, and when the counter marks it paid, the GST bill appears in the app. At the table, guests can call a server, ask for the bill or for water, and once an order is served they can rate it with stars and a note. Signing in asks once for a name, phone number and 4-digit PIN. It keeps orders and the stamp card across visits (a stamp on every order of ₹200 or more, a treat after 8 stamps; both are set in Setup), and the app offers to install itself on the phone.

**Online orders**: takeaway or delivery straight to the café, or the café's Zomato and Swiggy pages for guests who prefer them. For delivery, the app finds the guest's address from the phone's location (the street comes from OpenStreetMap), and the guest adds the flat number. A delivery charge is added (₹40, free from ₹499 of dishes, with a ₹199 smallest order; all three are set in Setup), and once the café's location is set, addresses beyond the delivery distance can't order. Online orders follow the café's opening hours.

**Billing software** (counter PC or tablet; the owner's PIN is 1234, and each person in the team gets their own). Two modes in the top bar:
- **Online & QR orders**: tickets from table QR codes, the online app, waiters and the counter, in four lanes: To accept, In the kitchen, Ready and To pay. An order from a guest chimes, and chimes again every 30 seconds, until the counter accepts it, which sends it to the kitchen and tells the guest, or declines it with a reason the guest sees. Each ticket shows its token, a timer for the step it is on that turns amber, then red, and who did each step and when (placed, accepted by Asha, ready, Meena taking it, served). Delivery tickets show the address with a map link. Paid sends the bill to the guest's app. Calls from tables chime and wait at the top with a Done button, and one switch pauses online orders in a rush.
- **Counter billing**: tap dish tiles, or type to search: "2 vada" adds two Vada Pav, the arrow keys pick a tile and Enter adds it. Choose dine-in, takeaway or delivery (name, phone and address, with the guest's last address offered), and add the guest's phone number for their stamp card. Payment is taken right in the bill: cash with quick amounts and the change to return, UPI with the QR on screen, or card; pressing Ctrl + Enter twice takes exact cash. The paid bill stays in the panel with its token, the change, print, kitchen ticket and a WhatsApp bill. Hold a bill to serve the next guest and pick it up again later; Clear can be undone.

**Stock in/out** switches a dish off in one tap. It disappears from the customer app and the billing tiles until it is switched back on. Also included: bills, a dashboard for today with guest ratings and notes, a menu editor (upload a photo or pick one from the photo library, with an optional 3D model), recipe-based stock, customers (profiles with visits, spend, birthdays, notes and the stamp card), GST reports, table QR codes and setup.

**Day close** at the end of the day: record what you spent (milk, vegetables, gas, rent and so on) and count the cash drawer note by note. The page shows what the drawer should hold (opening cash, plus cash sales, less cash refunds and cash paid out of the drawer) and whether it is short or over, keeps the count, the cash left for tomorrow and what goes to the bank, and prints the day-end (Z) report. The purchase list groups what to reorder by supplier, with a WhatsApp order ready to send. Reports add running costs, an estimated profit and menu engineering: which dishes are stars, plowhorses, puzzles and dogs, from how often they sell and what they earn over food cost.

**Branches and the team**, for a café that grows:
- **Branches**, grouped into regions. Each has its own code and invoice series (IN/26-27/1001), FSSAI licence, address, UPI ID, hours, delivery area, tables and QR codes, stock counts and cash drawer; the menu, prices and stamp card are shared. A table's QR code opens its branch, and the online app lists the branches or finds the nearest one. A delivery address that one branch can't reach goes to a branch that can.
- **One sign-in per person**, by their own PIN. The owner sees every branch; a region manager the branches of their region; a branch manager their branch. Counter staff get orders, billing, bills and the day close; the kitchen gets the kitchen display; waiters get the waiter app on their phone; purchasing gets stock and purchase orders. Everyone who handles orders also sees the live orders board. Cancelling an order, a refund or a discount above 10% needs a manager's PIN.
- **All branches**: sales, bills, food cost, labour and what is in the kitchen for each branch and region, against the previous period, with what needs attention (a day not closed, cash short, ingredients out, orders to approve, low ratings).
- **Kitchen display** by station (kitchen, bakery and desserts, drinks): the orders the counter has accepted or billed, and those waiters have taken, each with a chime and a timer from when it reached the kitchen. Orders still waiting for the counter show in a strip on top so the kitchen can see what is coming. Tap each dish as it is done; the last one makes the order ready, rings every waiter and tells the guest. The pass shows the ready orders and which waiter is taking each. A recall sends an order back.
- **Waiter app**, on each waiter's phone: ready orders to take from the pass, with a chime and a buzz on every waiter's phone ("your table" on the table's own waiter's), and a reminder after 2 minutes if nobody has picked it up. Pick up tells the other waiters and the guest who is bringing it; Served closes it. Calls from tables come with an On my way button, so the others know someone is going. Every table at a glance (free, waiting to be accepted, cooking, ready, on the way, eating or still to pay), and a new order taken at the table goes straight to the kitchen, with the bill collected at the counter. Alerts reach a phone while the app is open, so the app can keep the screen on during a shift.
- **Live orders**: every open order in one table with the time of each step and who did it (placed, accepted, ready, picked up, served), and the average time for each step today.
- **Purchasing**: what is low at the branch, with how much to buy up to its par level; purchase orders to suppliers on WhatsApp, approved by a manager above ₹5,000; receiving with the delivered quantities and prices (a price more than 10% off is flagged); transfers between branches.
- **Team**: people, roles, PINs and pay per hour; clock in and out, hours and labour cost. **Activity** shows who did what and when, and downloads as a spreadsheet.

<p>
<img src="docs/screenshots/phone-home.jpg" width="200" alt="Phone home: greeting over a photo banner, search, category chips and dishes">
<img src="docs/screenshots/phone-dish.jpg" width="200" alt="Dish page with the photo, a 3D and VR view, and every detail">
<img src="docs/screenshots/phone-orders.jpg" width="200" alt="Order with its token and live timer">
<img src="docs/screenshots/phone-bill.jpg" width="200" alt="Bill in the app after the counter marks it paid">
</p>

<p>
<img src="docs/screenshots/phone-search.jpg" width="200" alt="Search with recent searches, best sellers and offers">
<img src="docs/screenshots/phone-mode.jpg" width="200" alt="Order type: dine-in, takeaway or delivery, or Zomato and Swiggy">
<img src="docs/screenshots/phone-address.jpg" width="200" alt="Delivery address found from the phone's location">
<img src="docs/screenshots/phone-vr.jpg" width="200" alt="VR view">
</p>

<p>
<img src="docs/screenshots/phone-cart.jpg" width="200" alt="Cart with the GST bill and payment">
<img src="docs/screenshots/phone-ready.jpg" width="200" alt="The phone alerts the guest when the order is ready">
<img src="docs/screenshots/phone-signin.jpg" width="200" alt="Sign in once with a name, phone number and PIN">
<img src="docs/screenshots/phone-branch.jpg" width="200" alt="Order from: the café's branches, nearest first">
</p>

![Online and QR orders in four lanes: to accept, in the kitchen, ready and to pay, with each step's time and who did it](docs/screenshots/staff-orders.jpg)

<p>
<img src="docs/screenshots/waiter-serve.jpg" width="200" alt="Waiter app: ready orders to pick up, calls from tables and what is cooking">
<img src="docs/screenshots/waiter-tables.jpg" width="200" alt="Waiter app: every table at a glance">
<img src="docs/screenshots/waiter-order.jpg" width="200" alt="Waiter app: taking an order at the table">
</p>

## How an order flows

1. A guest scans the QR code on table 4 and orders. Signing in is optional and happens once. The guest gets token 12, and the app says it is waiting to be accepted.
2. The counter hears a chime, and again every 30 seconds until someone acts, and sees token 12 under To accept with the table, the dishes and how long it has waited. Accept sends it to the kitchen: the guest's phone says it is accepted and the timer starts. Decline asks for a reason (a dish has run out, the kitchen is too busy, it is closing for the day), and the guest sees it.
3. The kitchen hears the new ticket and sees the table, the dishes, the guest's notes, who accepted it and a timer from then. Cooks tap each dish as it is done; the last one makes the order ready.
4. Every waiter's phone rings and buzzes: "Ready · token 12 · Table 4", with "your table" on the phone of the waiter who looks after table 4. One of them taps Pick up, and everyone else sees "Meena is taking it", on their phones, in the kitchen's pass and at the counter. The guest's phone says "Meena is bringing it". If nobody picks it up, the waiters are reminded after 2 minutes, up to three times.
5. The waiter serves it and taps Served. A bill still to pay moves to To pay at the counter.
6. The guest pays at the counter, or by UPI in the app, which staff confirm. Staff press Paid and the tax invoice appears in the guest's app.

Every screen shows the same order with the same times: the counter's tickets, the kitchen display, the waiters' phones, the live orders board and the guest's phone all show the token, the table, what step it is on, since when, and who has it.

Other ways in:
- **Walk-in guests** are billed at the counter. The order goes straight to the kitchen with a token.
- **A waiter takes the order at the table** on their phone: pick the table, add the dishes with add-ons and notes, and send it. It goes straight to the kitchen, and the guest pays at the counter.
- **Takeaway and delivery** from the online app follow the same steps. When they are ready the counter hears it, to hand over or send out.

Setup → Order flow changes the rules: guests' orders can go straight to the kitchen without the counter, or be accepted by themselves after a few minutes; waiters' orders can wait for the counter instead; and the reminder for orders left at the pass can come sooner or later.

![Live orders: every open order with the time of each step and who did it, and the average time for each step](docs/screenshots/staff-live.jpg)

## Quick start

```bash
node build.mjs
```

```bash
npx serve dist
```

Open http://localhost:3000 and choose a door, or go straight to a page:

| Link | What it opens |
|---|---|
| `#table-3` | Table 3's QR menu, dine-in |
| `#order` | The online ordering app: takeaway or delivery |
| `#staff` | Billing software: online and QR orders |
| `#staff-pos` | Counter billing |
| `#staff-kitchen` | Kitchen display |
| `#staff-waiter` | The waiter app (open it on a phone) |
| `#staff-live` | Live orders: every step's time and who did it |
| `#staff-close` | Day close: expenses, the cash count and the day-end report |

Print the table QR codes and the online app's QR code from Billing → Tables & QR. If the app is hosted somewhere else, set its address there first so the codes point to it.

## Install as an app

On Android, open the online app in Chrome and tap Install on the home screen. On iPhone, open it in Safari, tap Share, then Add to Home Screen. The installed app opens straight to ordering. Installing needs HTTPS hosting with `manifest.webmanifest`, `sw.js` and `icons/` next to `index.html`. The build puts them all in `dist/`, with the dish photos in `dist/dishes/`.

## Put it online

Upload the whole `dist/` folder to any static host with HTTPS, such as Netlify, Vercel, Cloudflare Pages or GitHub Pages.

On its own, the hosted app saves data in each browser, and tabs in one browser stay in sync. **Guests' phones and the counter only see each other's orders once a shared database is connected**, which is what makes ready alerts and bills in the app work across devices. `CLAUDE.md` explains how. Inside the Claude artifact viewer, a shared database is already provided.

## Tests

```bash
npm test
```

```bash
npm i && npx playwright install chromium
```

```bash
npm run test:e2e
```

```bash
npm run screenshots
```

`npm test` checks GST billing, delivery charges, distances and addresses, stock, tokens, sign-in, the stamp card and points, opening hours, ratings and calls, the day report and cash drawer, expenses, WhatsApp orders, branches (settings, stock, invoice series and closes), staff PINs and shifts, purchase orders, menu engineering, the order flow (each step's time and who did it, averages, waiters' tables, accepting and declining) and the 3D geometry. `npm run test:e2e` runs the whole order flow in Chromium: QR sign-in, the home page and search, order, counter alert, Accept with the guest told and the timer started, Ready, Paid, a delivery order with the address found from a test location (the street lookup is answered by the test, so nothing leaves the machine), stock switches, counter billing with a quantity search, held bills, cash change and a counter delivery, the stamp card, calls from tables, ratings, opening hours, an expense and the day close, a WhatsApp supplier order, tablet and desktop layouts, VR, the installable app and the shared database, and then branches and roles: a new branch and its team, each person signing in to their own pages, a guest ordering by the branch's table QR code and finding the nearest branch, the kitchen display, a purchase order received into stock, and the all-branches view. The last part walks one order through every screen: a waiter added with their tables, a guest's order accepted at the counter, cooked in the kitchen, picked up and served by the waiter, with the guest's phone following each step; an order a waiter takes at a table; a declined order with its reason; and the live orders board. `npm run screenshots` regenerates `docs/screenshots/`.

## Work on it with Claude Code

```bash
claude
```

Claude Code reads `CLAUDE.md` for the architecture, data model, billing rules and next steps. `DESIGN.md` records the visual direction.

## More screenshots

| | |
|---|---|
| ![Counter billing](docs/screenshots/staff-billing.jpg) | ![Cash taken in the bill panel, with the change to return](docs/screenshots/staff-cash.jpg) |
| ![Paid bill with the change, print, kitchen ticket and WhatsApp bill](docs/screenshots/staff-paid.jpg) | ![Stock in/out switches](docs/screenshots/staff-stock-switch.jpg) |
| ![Today](docs/screenshots/staff-today.jpg) | ![GST invoice](docs/screenshots/staff-invoice.jpg) |
| ![Reports](docs/screenshots/staff-reports.jpg) | ![Day close with the cash count](docs/screenshots/staff-close.jpg) |
| ![Purchase list by supplier with WhatsApp orders](docs/screenshots/staff-buy.jpg) | ![Tablet ordering with the order panel](docs/screenshots/tablet-order.jpg) |
| ![All branches: sales, food cost, labour and what needs attention, by region](docs/screenshots/staff-branches.jpg) | ![Kitchen display by station](docs/screenshots/staff-kitchen.jpg) |
| ![Purchasing: what to buy up to par, by supplier](docs/screenshots/staff-purchasing.jpg) | ![Team: roles, PINs, shifts and labour cost](docs/screenshots/staff-team.jpg) |
