# Vista Cafe: design notes

Subject: an Indian café with a coffee bar and bakery.
Customer app: find a dish, see it in 3D, order in a few taps, then follow the token until it is ready.
Billing software: a calm, glanceable counter screen where the oldest ticket and the next action are always obvious.

The look follows the owner's reference screens: a self-ordering tablet app on a light grey ground, with white panels, black pills and frosted "liquid glass" controls. The customer home page and search follow a later reference, a coffee ordering app: a warm photo banner, a white search pill, photo chips, two-up dish cards and serif section titles. The café keeps its own name and brand; only the type, palette, spacing and layout ideas are borrowed. The device frame around the reference screens is not part of the design.

## Palette: white, black and glass

Large areas are a light grey ground with white panels. Black marks what is selected or the main action. Three small accents come from the reference: a red heart, an orange pending pill and a blue payment pill.

| Token | Value | Use |
|---|---|---|
| `--bg` | #EDEDEF | Page ground, theme colour |
| `--card` | #FFFFFF | Panels, cards, receipts |
| `--foam`, `--cream`, `--cream-2` | #F7F7F8, #F1F1F2, #E6E6E8 | Image tiles, grey pills and chips, the bill band |
| `--ink`, `--ink-2`, `--ink-3` | #0B0B0C, #6C6C70, #A1A1A6 | Text and black pills, secondary text, hints and dotted rules |
| `--line`, `--line-2` | #EBEBED, #DCDCDF | Hairlines and dotted dividers |
| `--glass`, `--glass-2` | white at 60% and 76% | Frosted bars, the dock, header pills, the order panel |
| `--heart` | #FF3B30 | Saved dishes, notification dots |
| `--orange`, `--orange-g` | #FF9F0A, a gradient | New and pending order pills, rewards ready |
| `--blue` | #1570EF | The chosen payment method, the UPI button |
| `--gold` | #FFD60A | Bestseller star |
| `--green` | #22884F | Ready, paid, in stock, veg mark |
| `--amber`, `--red` | #B25E00, #D92D20 | Wait timers at two thirds of `waitAlert`, then past it; errors |

The older names (`--brown`, `--tan`, `--mocha` and the rest) stay as aliases so older rules keep working; they now hold black and greys.

The home page and search use a warmer set of their own, scoped to those two views:

| Token | Value | Use |
|---|---|---|
| `--h-ground` | #FBFAF8 | The page under the banner |
| `--h-ink`, `--h-ink-2` | #2B221C, #6F655D | Dark brown text and the selected chip, secondary text |
| `--h-tan`, `--h-tan-t` | #A68A66, #F1ECE6 | Prices and the plus button, its tint |
| `--h-line` | #F1ECE7 | Card and chip outlines |

The banner is a soft beige gradient with the dishes on a wooden board.

**Liquid glass** is `background: var(--glass)` with `backdrop-filter: blur(24px) saturate(180%)`, a white 1px border, a bright inset top edge and a soft shadow (`--glass-sh`). Use it for things that float over content: the phone bottom bar, the dock, header pills, sticky toolbars, toasts, the billing rail and the desktop order panel. Never put dense text such as a bill directly on glass; it sits on a white card. Browsers without backdrop blur get near-solid white instead.

## Type

- Inter for all UI text; tabular numerals for money and timers.
- Inter Tight, weight 700 to 800 with tight tracking, for page titles, section titles and big totals.
- Archivo, extra bold and slightly wide, for the café name only (the wordmark). It is shown in capitals through CSS; the name itself stays "Vista Cafe". This is the one place capitals are allowed.
- Instrument Serif italic for a single accent: "Menu" after the wordmark, the second sentence of the greeting, "Billing" in the billing rail, the tagline on receipts, and the small word in the banner's line ("Savour *the* moment").
- Young Serif for the section titles and "See all" on the home page and search only.
- Archivo condensed, extra bold and in capitals, for the banner's line. Like the wordmark, it is a picture of words, not a label.

## Shapes

- Radii 12, 16, 24 and 32px; 999px for every button, chip and pill. Big panels use 30 to 36px, dish image tiles 26px.
- Buttons are pills. The main action is black with white text and its amount in a translucent pill on the right; secondary buttons are white with a soft pill shadow.
- Selected chips, segments and nav items are black (or a pressed grey inside glass).
- Dotted 1.5px rules separate receipt and bill sections.

## Phone

- Home, top: the guest's round avatar (or a sign-in button), "Good evening · Table 3" over their name or the café's (tap it to change the order type), then round white buttons for orders (a red dot when something is new) and a call button (staff at a table, the café's phone otherwise).
- The banner under it: three dishes on a board beside the café's line, sliding to the stamp card and the deal of the day, with dots below.
- A white search pill overlaps the banner's bottom edge: a hint such as "Search for Masala Dosa…" and a round filter button (a red dot while a filter is on). It opens the search screen.
- Category chips: white rounded rectangles with a small dish photo; the chosen one is dark brown.
- Sections: a serif title with "See all", then two-up cards: a white image tile with a small heart and a yellow "Best seller" or tan offer badge, the food mark and name, the size in grey, the price in tan and a round tan plus (the stepper once it is in the cart).
- Search: the field with Cancel, recent searches with a clock icon and a cross each, "Clear all" in red, then best sellers and offers. Typing shows the matching dishes as two-up cards.
- The first visit to the online app asks how to order: Dine-in, Takeaway or Delivery as three cards, pick-up times as pills, then Zomato and Swiggy as outlined pills with a coloured dot.
- The delivery address sheet: a black "Detect my location" button, then the flat, street, landmark, name and phone, with the OpenStreetMap credit under it.
- Bottom nav: a white bar with a black count on the cart and a red dot while an order is active. A black glass cart bar floats above it when the cart has items.
- Dish page: the photo (or 3D), the name, facts as grey pills, allergens tinted red, add-ons, and a black "Add to cart" pill.
- Cart: lines on a white card, the stamp row, the bill with a dotted line above the total, pay pills (the chosen one blue) and the black "Place order" pill.

## Tablet and desktop

The home follows the coffee app reference, the order panel and the dock follow the self-ordering screen:
- The phone's home in a wider grid: the banner becomes a rounded card with the greeting and the round buttons inside it, the search pill overlaps its lower edge, then the chips and serif sections of three-up cards. Each category row shows as many cards as fit; its chip or "See all" opens the rest.
- From 1024px, the order panel on the right in light grey glass: "Current order" with the table, pickup or delivery pill, a paper receipt (wordmark, tagline, date and the lines), a white bill card with the pay pills and the place button, and a grey footer "You'll earn 1 stamp" that signs the guest in when they are not signed in yet.
- A slim glass dock on the far right with round white buttons: orders (a bell with a red dot), account (avatar and star count), saved, install and home (pressed).

## Billing software

- Glass left rail with the wordmark and "Billing" in italic; the active page is a black pill.
- Two modes in the top bar as a pill switch: Online & QR orders, and Counter billing.
- White cards with large radii and no borders on the grey ground.
- Order lanes (To accept, In the kitchen, Ready, To pay) in glass. Each ticket has a black token block (green when ready), the table or takeaway, the timer of the step it is on with its label under it (to accept, in the kitchen, at the pass, with Meena), turning amber and then red, and one obvious next button (Accept in green with a quiet Decline beside it, Ready, Paid). Ready and paid are green. Under the dishes, a small grey trail says who did each step and when, separated by ›.
- Counter billing: dish tiles with photos on the left, the bill on the right, big Cash (green), UPI (blue) and Card (black) buttons. The tile the search will add has a blue ring and a "+2" badge for a quantity. Payment opens inside the bill panel, not a dialog: the amount to collect, the method as a segment, the cash received with quick amounts, and the change in a green band (red while the cash is short). Once paid, a white card with the black token block, the change, and Print bill, Kitchen ticket and WhatsApp bill buttons takes its place. Held bills are pale yellow pills above the lines, each with a cross to drop it.
- Delivery tickets show the address in a pale blue box with a map button.
- Charts: near-black bars on light grey grids; UPI blue, card black, cash green.
- Branches and roles reuse the same parts, so every page looks like the first: a white KPI row, white tables with a black left edge on the branch being viewed, status chips (green good, amber low or waiting, red out or short), and black pills for the one action. The branch picker sits in the top bar as a white pill; a person with one branch sees it as a plain label. The signed-in person is a small avatar at the foot of the rail with Clock in and Lock under it.
- Kitchen display: one white card per order, the black token block and the timer on top, each dish a full-width row to tap; a bumped dish is struck through in green. Station tabs are a segment above the cards, with a pale amber strip of orders still waiting for the counter and a strip of what is still to make across all orders. The pass is a white box of small rows: token, table, "Meena is taking it" or "Waiting for a waiter", the timer and a quiet Recall.
- Waiter app (a phone first): a segment for To serve, Tables and New order with red counts; ready orders as big white cards with the black table block, "Your table" in a green chip, the timer at the pass and one full-width green Pick up button; once picked up it becomes a black Served button with a quiet Let go beside it, and the other waiters see whose it is. Calls are pale amber cards with On my way. Tables are a grid of square tiles coloured by state (solid green and gently pulsing when ready, pale green on the way, grey cooking, pale amber waiting to be accepted, pale blue eating or to pay, white free), with a legend above and a small dot on the waiter's own tables. Taking an order reuses the counter's search pill, category chips and the bill card.
- Live orders: the white KPI row (average time for each step) over a white table with one column per step: the time in bold, who did it and how long it took in grey under it, and the current step as a chip with its timer.
- Manager approval is a small PIN pad dialog with a shield icon saying what needs approving; nothing else on the page moves.
- In the guest app, "Order from" lists the branches as soft rows in the order sheet, the chosen one ringed in black with a tick, distances on the right once the guest's location is known.

## Principles

- Spend boldness once per screen: the dish picture, the total or the token number. Everything else stays quiet.
- Black means selected or the main action. Colour is for status only.
- Money right-aligned, tabular, Indian grouping (₹1,23,456).
- Sentence case, plain verbs, no all-caps labels (the wordmark is the only exception).
- Touch targets at least 44px. Respect reduced motion.
