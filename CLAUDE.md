# Vista Cafe: ordering app and billing software

Two apps in one page for an Indian café, in a white, black and liquid glass theme:
- **Customer app** (phones, tablets, desktop): opened from a table's QR code (dine-in) or as the online ordering app (takeaway or delivery, plus buttons to the café's Zomato and Swiggy pages; delivery finds the guest's address from the phone's location). A home page with a photo banner, a search bar, category chips and rows of dish cards; a search screen with recent searches, best sellers and offers. Menu of 90 dishes in 11 categories, each with a product photo, a dish page with the photo (and a 3D model where there is one) and every detail (price and offer, size, kcal, prep time, what's inside, allergens, add-ons), a VR view, cart with the GST bill, UPI / card / pay at the counter. Every order gets a daily token number with a live timer. Guests are alerted when staff press Ready, and the bill appears in the app when staff press Paid. At a table, guests can call a server, ask for the bill or for water, and they can rate a finished order. Online orders follow the café's opening hours. Optional sign-in asks once for name, phone and a 4-digit PIN, keeps orders, the stamp card and points, and offers to install the app.
- **Billing software** (counter PC or tablet, staff PIN 1234 by default): online and QR orders as tickets with tokens, running wait timers and Start / Ready / Paid buttons; calls from tables with a chime and a Done button; a one-tap pause for online orders; delivery tickets with the address and a map link; counter billing (POS) with photo tiles, a quantity search ("2 vada"), dine-in, takeaway or delivery, held bills, payment taken in the bill panel (cash with quick amounts and change, UPI, card) and a paid card with print, kitchen ticket and a WhatsApp bill; bills; today's dashboard with guest feedback; the day close (expenses, a cash count note by note, a printable day-end report); menu editor (photo upload or the photo library, optional 3D model) with a stock in/out switch per dish; recipe-based stock with a purchase list by supplier and WhatsApp orders; customers (profiles with visits, spend, birthday, notes and the stamp card); GST reports with expenses and an estimated profit; table QR codes; setup.

Plain JavaScript (ES2020), no framework and no runtime dependencies. The build inlines the code into one `dist/index.html` and copies the dish photos (`dishes/`) and the installable-app files next to it.

## Commands

- Build: `node build.mjs` (or `python3 build.py`). Output: `dist/index.html` plus `dishes/`, `manifest.webmanifest`, `sw.js` and `icons/`. Rebuild after every change in `src/`.
- Run locally: `npx serve dist`, then open http://localhost:3000.
- Unit tests: `npm test` (GST billing math, delivery charges, distance and addresses, stock and availability, the menu's recipes and photos, the one-time menu upgrade, tokens, sign-in, points and the stamp card, opening hours, ratings and calls, the day report and cash drawer, expenses and WhatsApp orders, geometry winding).
- End-to-end: `npm i && npx playwright install chromium`, then `npm run test:e2e` (Node + Playwright, serves `dist/` itself). It gives the browser a test location and answers the OpenStreetMap street lookup itself, so it makes no outside calls. Writes screenshots to `shots/`.
- README screenshots: `npm run screenshots` regenerates `docs/screenshots/`.
- QR tests: `npm i && npm run test:qr` (needs `pip install opencv-python`).
- App icons: `node tools/make-icons.mjs` redraws `src/pwa/icons/`.
- Seed data for a real database: `node tools/export-seed.js` writes `tools/out/*.json` as write operations.
- Preview all 3D dishes: open `test/dishes.html` in a browser.

## Source layout (`src/`, concatenated in this order by the build)

| File | Global | What it does |
|---|---|---|
| `engine.js` | `E3` | Small WebGL1 renderer: geometry builders (lathe, tube, extrude, rounded box), canvas textures, PBR-style shader, procedural bump and browning, shadow map |
| `models.js` | `Dishes` | 18 procedural dishes at real-world scale in metres (`Dishes.get(key)`), plus the marble table. Keys are stored on each menu item as `model` |
| `qr.js` | `QR` | QR encoder, `QR.svg(text)` |
| `data.js` | `Data` | Defaults (settings, menu with add-ons, stock), billing math, delivery charge, distance and addresses, stock and availability, tokens, PIN sign-in, points, storage adapters, sample sales |
| `ui.js` | `UI` | DOM helpers, icons, toasts, dialogs and sheets, downloads, audio chime |
| `viewer.js` | `Viewer` | One shared WebGL canvas moved between stages (dish page, VR, editor), orbit controls, dish thumbnails |
| `vr.js` | `VR` | Full-screen VR view: 3D (drag), motion (gyroscope), headset (split screen for a phone VR viewer) and WebXR immersive VR where supported; swipe between dishes |
| `customer.js` | `Cust`, `Invoice` | Customer app (phone, tablet and wide layouts) and the GST invoice |
| `staff.js` | `Staff` | Billing software screens |
| `app.js` | | Boot, hash router, installable-app registration |
| `styles.css`, `template.html` | | Styles and page shell |
| `pwa/` | | `manifest.webmanifest`, `sw.js` (the build stamps the page and photo cache names into it), `icons/` |
| `dishes/` | | Dish photos as WebP on a see-through background: `dishes/{photo}.webp` (640 px, dish page) and `dishes/s/{photo}.webp` (360 px, cards and tiles) |

Layouts in the customer app come from `layout()` in `customer.js`: `phone` below 720px (the home: the guest's greeting over a photo banner, a search pill, category chips and rows of two-up dish cards; a white bottom nav and a floating cart bar), `tab` from 720px (the same home in a wider grid, a glass dock on the right and the cart bar), `wide` from 1024px (adds the order panel between the menu and the dock). On `tab` and `wide`, a category row shows only as many cards as fit; its chip or "See all" opens the whole category. `#search` is its own screen (`searchView`), with recent searches in `km.recent`.

Routes (hash):
- Customer: `#welcome`, `#table-N` (a table's QR code, dine-in), `#order` (online ordering: takeaway or delivery; the first visit asks which, in a sheet that also links to Zomato and Swiggy), `#home`, `#search`, `#menu`, `#cart`, `#orders`, `#account`, `#saved`. Old links `#bills`, `#ar` and `#vr` still work.
- Billing: `#staff` (online and QR orders), `#staff-pos` (counter billing), `#staff-bills`, `#staff-today`, `#staff-close` (day close; `#staff-expenses` also opens it), `#staff-menu`, `#staff-stock`, `#staff-customers`, `#staff-reports`, `#staff-tables`, `#staff-setup`.

## Data model

Document paths: `cafe/settings`, `menu/{id}`, `stock/{id}`, `orders/{id}`, `ledger/{id}`, `customers/{phone}`, `calls/{id}`, `expenses/{id}`, `closes/{day}`, `meta/counter`.

- **Settings**: `name, tagline, address, phone, gstin, fssai, sac, gstRate, taxInclusive, upiId, upiName, prefix, tables, pin, portalUrl` (the address the QR codes open), `timeMenus, takeaway` (accept online orders, takeaway and delivery; the pause switch on the orders page), `delivery` (offer delivery), `deliveryFee` (₹ before GST), `deliveryFree` (₹ of dishes from which delivery is free, 0 always charges), `deliveryMin` (₹ smallest item total for delivery), `deliveryKm` (delivery distance, 0 for no limit), `lat, lng` (the café's location; empty skips the distance check), `zomatoUrl, swiggyUrl` (the café's pages on the delivery apps; empty hides a button), `stamps` (stamp card on), `stampMin` (₹ on one bill per stamp, 0 for every order), `stampMax` (stamps per order), `stampGoal` (stamps for a reward), `stampValue` (₹ the reward takes off at most), `stampReward` (its wording), `stampDays` (days without a stamp that clear a part-filled card, 0 for never), `loyalty, earnPer` (₹ per point), `minRedeem, waitAlert` (minutes before a ticket turns red), `menuVer` (which starter-menu upgrade has run), `opensAt, closesAt` ("HH:MM", both empty for always open; a closing time at or before the opening time runs past midnight), `closedOn` (weekdays the café stays closed, 0 Sunday to 6 Saturday), `suppliers` (`[{name, phone}]`: the WhatsApp number a supplier's purchase orders go to).
- **Dish**: `name, category, price` (rupees, before GST), `was` (price before an offer, 0 for none), `veg, model` (3D model key, empty for none), `photo` (a file name in `dishes/` without `.webp`, or an uploaded photo as a data URL, empty for none), `kcal, prep, size, from, to` ("HH:MM" or empty for all day), `desc, inside, allergens[], tags[], active, soldOut` (the stock in/out switch), `sort, recipe: [{ing, qty}]` (per serving, in the ingredient's unit), `extras: [{id, name, price, recipe}]` (add-ons).
- **Ingredient**: `name, unit` (g, ml, pc, slice), `base, baseAt` (counted quantity and when), `reorder, cost` (₹ per unit), `supplier`.
- **Ledger entry**: `at, ing, type` (purchase, waste, count), `qty` (signed), `cost, note`.
- **Order**: `id` (VC-1043), `no, inv` (VC/26-27/1043), `token` (daily, from 1), `createdAt, table, type` (dine-in, takeaway, delivery), `source` (portal, pos), `customer, phone, custName, pickupAt, addr` (delivery only: `{name, phone, flat, line, landmark}`, plus `lat, lng, acc` when the guest's phone found the point; see `Data.cleanAddr`), `items[]` (`{id, name, price, base, qty, note, veg, model, ex[]}`), money fields `sub, disc, fee` (the delivery charge), `taxable, cgst, sgst, round, total` (integer paise), `rate, incl, redeem, earn` (points), `stamps` (earned once paid), `stampUse, stampOff` (a reward used and the paise it took off), `rating {stars, text, at}` (the guest's 1 to 5 stars and note), `status` (new, preparing, ready, served, cancelled), `log[]` (`{s, at}`), `use` (ingredient consumption snapshot), `pay {method, status, ref, last4, ...}` with status unpaid, pending (guest says they paid by UPI), paid or refunded, `demo` for sample sales.
- **Customer** (`customers/{phone}`): `name, phone, pin` (SHA-256 of `km|phone|PIN`, never the PIN), `createdAt, last, bday` ("MM-DD"), `note` (preferences and allergies, shown on bills and tickets), `stampAdj: [{at, n, note}]` (stamps staff added or took off by hand).
- **Call** (`calls/{id}`): `table, kind` (staff, bill, water), `at, status` (open, done, cancelled), `doneAt, by` (the guest's device or account id). Calls open for two hours are treated as stale.
- **Expense** (`expenses/{id}`): `at, amount` (paise), `cat` (a key of `Data.EXP_CATS`: ingredients, dairy, gas, packing, staff, rent, repairs, marketing, other; the first two buy ingredients), `method` (cash, upi, card, bank; cash comes out of the drawer), `note, ing` (the ingredient, when a stock purchase is paid on the spot), `demo` for sample spending.
- **Day close** (`closes/{day}`, day as "YYYY-MM-DD"): `day, at, float` (opening cash), `cashIn, cashBack` (cash refunds), `cashExp, expected, counted, diff` (counted − expected), `keep` (cash left in the drawer, the next day's opening cash), `notes` (`{500: n, …}`), `coins, note, gross, bills, upi, card, spent`, all money in paise. Counting again replaces the close.
- **Counter** (`meta/counter`): `{no, at, day, token}`. `nextNo()` returns `{no, token}`; the token restarts at 1 each day.

## Rules that matter

- **Money is integer paise.** `Data.bill()` is the only place tax is computed. Exclusive prices: CGST = SGST = round(taxable × rate / 200). Totals round to the rupee with a visible round-off line.
- **GST**: 5% without ITC for a standalone café (18% option for hotel premises). SAC 996331 prints on bills.
- **FSSAI**: the 14-digit licence number must print on every bill.
- **No automatic service charge.** It must stay voluntary, so the software never adds one.
- **Invoice numbers** are consecutive per financial year (April to March): `PREFIX/YY-YY/NNNN`.
- **Stock is derived, not decremented**: stock = `base` (at `baseAt`) + ledger entries after `baseAt` − `use` of non-cancelled orders created at or after `baseAt`. A stock count resets `base` and `baseAt`. This avoids lost updates when several devices order at once.
- **Food marks**: green for vegetarian; amber for egg dishes (`veg` false plus the label `Contains egg`, see `Data.isEgg`); brown for meat and fish. The menu editor's Type field sets both.
- **Pictures**: `Viewer.pic(dish)` shows the photo, else the 3D thumbnail. A photo that fails to load falls back to the 3D thumbnail or a plain plate. The dish page opens on the photo, with a Photo / 3D switch and the VR view only for dishes that have a 3D model.
- **Menu upgrades**: `Data.upgrade()` runs once per café (`settings.menuVer` below `Data.MENU_VER`). It adds new starter dishes and ingredients, adds photos to the starter dishes, and moves names, categories and hours only where the café never changed them. A starter dish the café deleted stays deleted. Version 3 removes the 13 starter dishes that never had a product photo (`NO_PHOTO`), unless the café has since given one a photo; Coffee and Tea & coolers are empty until the café adds drinks with photos.
- **Availability** (`Data.dishStatus`): on the menu, switched in stock (`soldOut` false), inside serving hours (when `settings.timeMenus` is on), and enough stock for one more portion after what is already in the cart. A dish switched out of stock is hidden from the customer app and the billing tiles.
- **Points are derived too**: `Data.points()` adds up `earn` on paid orders and subtracts `redeem`. 1 point = ₹1; a cart may use at most half its item total.
- **The stamp card is derived too**: `Data.card()` replays a guest's orders and `stampAdj` in time order. Paid orders add their `stamps`, every `stampGoal` stamps make a reward ready, and a reward used on any live order (`stampUse`) is taken off. `Data.rewardOff()` sets the reward (at most `stampValue`, never more than the item total); it goes into `Data.bill()` as a discount, and `Data.discParts()` prints it on bills apart from points.
- **Opening hours** (`Data.openState`, `Data.openLabel`) only gate online orders (takeaway and delivery). Table orders and counter billing always work.
- **Delivery**: `Data.deliveryFee()` is `deliveryFee` unless the item total reaches `deliveryFree`, and nothing on a bill with no items. It goes into `Data.bill()` as `fee`, after discounts, and is taxed at the food's GST rate. An online delivery order needs an address (`Data.addrOk`: flat, street, name and phone), an item total of at least `deliveryMin` (`Data.deliveryMin`), and, when the café's `lat`/`lng` are set, a point within `deliveryKm` (`Data.reach`; unknown points pass). The guest's point comes from the browser's geolocation and the street from OpenStreetMap Nominatim's reverse lookup (one call per tap on Detect my location, with the attribution shown); the guest checks it and adds the flat. At the counter, a delivery bill needs the guest's phone and an address; staff judge the distance and the minimum. Tickets and bills print the address; tickets link to a map of the point, or of the address when there is no point.
- **Counter billing** (`#staff-pos`): the search reads a quantity ("2 vada", "vada x2", at most 50), arrow keys pick a tile, Enter adds it. Payment is taken in the bill panel (`payHtml` in `staff.js`: cash with quick amounts and live change, UPI with the QR, card), then a paid card (`doneHtml`) shows the token, the change, print, kitchen ticket and a WhatsApp bill (`billText`). Held bills stay on the device in `km.pos.held` (12 hours, at most 12). After a delivery bill the counter goes back to dine-in.
- **The day close** (`Data.dayReport`): sales are the bills issued that day; payments, refunds and expenses count on the day the money moved (`pay.at`, `pay.refundAt`, the expense's `at`), so a bill paid after midnight goes into the next day's drawer. Expected cash = opening cash + cash sales − cash refunds − cash expenses. The opening cash is the `keep` of the last close before that day (`Data.floatFor`). A saved close is a snapshot: the page says so when bills or expenses change after it.
- **Estimated profit** in Reports = net sales (taxable value) − food cost from recipes − running costs. Running costs are the expenses that do not buy ingredients; ingredients reach the estimate as food cost instead.
- **Calling staff** needs the table's QR code scanned in the last four hours (`cart.scan`), or an order of the guest's in progress at that table, so nobody can call a table from home.
- **Order flow**: new → preparing (Start) → ready (guest alerted) → served. Paid is separate: it sets `pay.status` to paid, can also mark a ready order served, and shows the bill in the guest's app.
- **Sign-in asks for the PIN once.** The signed-in guest is kept in `localStorage` (`km.me`); never ask again on the same device.
- Internal keys keep the short name `km` from the café's first name on purpose (`km.*` in localStorage, `km-cafe` channel, `km-` cache names, the `km|` PIN salt). Renaming them would sign every guest out and stop every saved PIN from matching.
- `route(KEEP)` in `app.js` redraws without closing open sheets; use it for redraws after data loads.
- Escape every data string with `UI.esc()` when building HTML.
- Copy style: sentence case, plain verbs, no all-caps labels.

## Storage

`Data.init()` picks an adapter:
- Inside the Claude artifact viewer it uses the runtime's shared database (`claude.use('db')`, a Firestore-style API). The order counter uses a short lease (`acquire`).
- Anywhere else it uses **Local**: localStorage (`km.cafe.v1`) plus BroadcastChannel, so tabs in one browser stay in sync, but phones and the counter do not.

**To sync real devices on your own hosting**, add an adapter with the same methods as `Cloud` in `data.js` (`setSettings, putDish, patchDish, delDish, putStock, delStock, putMany, nextNo, putOrder, patchOrder, putOrders, delOrders, addLedger, putCall, patchCall, putExpenses, delExpenses, putClose, getCustomer, putCustomer, watchCustomers, watchBooks, watchOrdersFor, seed`) and select it in `Data.init()`. Firebase Firestore's API is almost identical to the one `Cloud` already uses; replace `acquire` with a transaction for `nextNo`. Supabase works too, with realtime subscriptions per table. Every client reads recent orders, because stock and tokens are derived from them. Only the billing software loads the customer list (`watchCustomers`) and the books (`watchBooks`: expenses and day closes); a guest looks up their own record by phone (`getCustomer`) and follows their own orders (`watchOrdersFor`).

## Browser limits to keep in mind

- Dish photos load from `dishes/` next to `index.html`; the service worker keeps them in their own cache, so a new page version does not download them again. Uploaded photos are stored in the dish itself (about 50 to 100 KB each).
- The installable app needs HTTPS (or localhost) with `manifest.webmanifest`, `sw.js` and `icons/` next to `index.html`. iPhone has no install prompt: the app shows Share → Add to Home Screen steps.
- Motion and headset VR need HTTPS and a tap; iOS also needs `DeviceOrientationEvent.requestPermission()`. WebXR immersive VR only appears where the browser supports it.
- Inside the Claude preview, `window.print` and plain downloads are blocked; the code falls back to the downloads capability.

## Next steps

1. Shared backend (Firestore or Supabase) for multi-device sync when self-hosted, plus real staff accounts instead of the PIN.
2. Razorpay Checkout for card and UPI with webhook confirmation. The card form is test mode only (4111 1111 1111 1111 passes, 4000 0000 0000 0002 is declined).
3. Web push for ready alerts when the app is closed (today the guest's open app chimes and vibrates).
4. Real dish scans: upload a GLB per dish and load it with a glTF loader, keeping the procedural models as fallback. Photo uploads could move to file storage instead of the dish document.
5. Thermal printer support (ESC/POS) for KOTs and bills, multiple outlets.
6. Replace the placeholder GSTIN, FSSAI number, UPI ID and address in `SETTINGS` (`data.js`) or in Setup, and set the café's location and its Zomato and Swiggy pages there.
7. Delivery: assign a rider and share the live location; for many orders, use a geocoding service with an agreement instead of the public Nominatim server.

`DESIGN.md` records the visual direction: white, black and liquid glass, taken from the reference self-ordering tablet screens (fonts Inter, Inter Tight, Archivo for the wordmark and Instrument Serif italic accents). The customer home and search follow a later coffee app reference: a warm photo banner, a search pill, photo chips and Young Serif section titles.
