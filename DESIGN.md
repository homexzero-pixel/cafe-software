# Vista Cafe: design notes

Subject: an Indian café with a coffee bar and bakery.
Customer app: find a dish, see it in 3D, order in a few taps, then follow the token until it is ready.
Billing software: a calm, glanceable counter screen where the oldest ticket and the next action are always obvious.

The look follows the owner's latest reference screens: a self-ordering tablet app on a light grey ground, with white panels, black pills and frosted "liquid glass" controls. The café keeps its own name and brand; only the type, palette, spacing and layout ideas are borrowed. The device frame around the reference screens is not part of the design.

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

**Liquid glass** is `background: var(--glass)` with `backdrop-filter: blur(24px) saturate(180%)`, a white 1px border, a bright inset top edge and a soft shadow (`--glass-sh`). Use it for things that float over content: the phone bottom bar, the dock, header pills, sticky toolbars, toasts, the billing rail and the desktop order panel. Never put dense text such as a bill directly on glass; it sits on a white card. Browsers without backdrop blur get near-solid white instead.

## Type

- Inter for all UI text; tabular numerals for money and timers.
- Inter Tight, weight 700 to 800 with tight tracking, for page titles, section titles and big totals.
- Archivo, extra bold and slightly wide, for the café name only (the wordmark). It is shown in capitals through CSS; the name itself stays "Vista Cafe". This is the one place capitals are allowed.
- Instrument Serif italic for a single accent: "Menu" after the wordmark, the second sentence of the greeting, "Billing" in the billing rail, the tagline on receipts.

## Shapes

- Radii 12, 16, 24 and 32px; 999px for every button, chip and pill. Big panels use 30 to 36px, dish image tiles 26px.
- Buttons are pills. The main action is black with white text and its amount in a translucent pill on the right; secondary buttons are white with a soft pill shadow.
- Selected chips, segments and nav items are black (or a pressed grey inside glass).
- Dotted 1.5px rules separate receipt and bill sections.

## Phone

- Top row: the order type pill and the account avatar with a star count (stamps or points), or a round sign-in button.
- The wordmark with "Menu", then the greeting: "Hi, Asha. *What are you craving today?*"
- Offers as white cards, then a white sheet with a search pill, a red heart button for saved dishes and a filter button, then text chips (grey, black when selected).
- Dish cards are centred: a grey image tile with a small heart, the name, what's inside in grey, a grey price pill next to a round plus (or the stepper once it is in the cart).
- Bottom nav: a floating glass capsule with a black count on the cart and a red dot while an order is active. A black glass cart bar floats above it when the cart has items.
- Dish page: the photo (or 3D), the name, facts as grey pills, allergens tinted red, add-ons, and a black "Add to cart" pill.
- Cart: lines on a white card, the stamp row, the bill with a dotted line above the total, pay pills (the chosen one blue) and the black "Place order" pill.

## Tablet and desktop

The same layout as the reference self-ordering screen:
- Header: the wordmark with "Menu", the greeting, and glass pills for Veg only and the table or takeaway.
- A white menu panel with a second sheet peeking behind it. Its sticky bar holds a round search button that opens into a field, the saved heart and the text chips; the dish grid follows.
- From 1024px, the order panel on the right in light grey glass: "Current order" with the table or pickup pill, a paper receipt (wordmark, tagline, date and the lines), a white bill card with the pay pills and the place button, and a grey footer "You'll earn 1 stamp" that signs the guest in when they are not signed in yet.
- A slim glass dock on the far right with round white buttons: orders (a bell with a red dot), account (avatar and star count), saved, install and home (pressed).

## Billing software

- Glass left rail with the wordmark and "Billing" in italic; the active page is a black pill.
- Two modes in the top bar as a pill switch: Online & QR orders, and Counter billing.
- White cards with large radii and no borders on the grey ground.
- Order lanes (New, Preparing, Ready, To pay) in glass. Each ticket has a black token block (green when ready), the table or takeaway, a running timer that turns amber and then red, and one obvious next button (Start, Ready, Paid). Ready and paid are green.
- Counter billing: dish tiles with photos on the left, the bill on the right, big Cash (green), UPI (blue) and Card (black) buttons.
- Charts: near-black bars on light grey grids; UPI blue, card black, cash green.

## Principles

- Spend boldness once per screen: the dish picture, the total or the token number. Everything else stays quiet.
- Black means selected or the main action. Colour is for status only.
- Money right-aligned, tabular, Indian grouping (₹1,23,456).
- Sentence case, plain verbs, no all-caps labels (the wordmark is the only exception).
- Touch targets at least 44px. Respect reduced motion.
