# Kaapi & Marble: design notes

Subject: an Indian café with a coffee bar and bakery.
Customer app: find a dish, see it in 3D, order in a few taps, then follow the token until it is ready.
Billing software: a calm, glanceable counter screen where the oldest ticket and the next action are always obvious.

The look follows the owner's reference screens: a light brown and white coffee-ordering phone app, its spacing sheet, and a tablet self-ordering layout. The café keeps its own name and brand; only the palette, spacing and layout ideas are borrowed.

## Palette: light brown and white only

No dark espresso or black panels anywhere. Large areas are white; light brown carries the brand.

| Token | Value | Use |
|---|---|---|
| `--tan` | #C8B398 | Phone header, theme colour, app icon tile |
| `--brown` | #A68B68 | Buttons, active chips, prices on light brown, focus ring |
| `--brown-t` | #8B7152 | Brown text and links on white (readable contrast) |
| `--offer` | #AE9778 | Offer banner |
| `--mocha` | #7D6548 | Small accents only: the arrow circle on the main button |
| `--cream` | #F3EEE8 | Add buttons, quiet fills, hover |
| `--sand` | #E4D8C8 | Soft fills behind images and chart bars |
| `--bg`, `--card` | #FFFFFF | Page and cards |
| `--line`, `--line-2` | #EFEBE6, #E1D9CF | Hairlines and borders |
| `--ink`, `--ink-2`, `--ink-3` | #1C1A17, #6F6A64, #A29D97 | Text, secondary text, hints and inactive nav icons |
| `--gold` | #FFCF13 | Bestseller badge and rating star |
| `--green` | #2E8B57 | Ready, paid, in stock, veg mark |
| `--amber`, `--red` | #A8620A / #F59E2B, #C0392B | Wait timers at two thirds of `waitAlert`, then past it; errors |

## Type

- Plus Jakarta Sans for all UI; tabular numerals for money and timers.
- Young Serif for page titles, dish names on the dish page, and token numbers.
- Instrument Serif italic for a single accent word in a heading (for example "takeaway").
- Monospace only on the receipt preview and printed KOT.

## Phone (the main surface)

- Tan header with the greeting, location or table, and a round sign-in or account button.
- Search pill sitting on the header's bottom edge, with a filter button.
- Offer banner, then category chips with small dish pictures; the active chip is filled light brown.
- Dish cards: white, soft shadow, picture on a warm white stage, yellow Bestseller badge, price in brown, a round cream add button.
- Bottom nav: translucent white bar with a hairline top; inactive icons are light grey and the active one is ink. A floating cart bar sits above it when the cart has items.
- Dish page: large 3D stage, name in Young Serif, chips for size, kcal and prep time, sections for what's inside, allergens and add-ons, and a footer with a quantity stepper and a pill "Add to cart" button with an arrow circle.
- Token card: big token number, live timer and steps (placed, preparing, ready, served or collected), turning green when ready.

## Tablet

Same layout as the reference self-ordering screen, in light brown and white: a slim left rail with the brand and categories, a greeting and search across the top, a dish grid in the middle, and an order panel on the right with the dine-in / takeaway switch, lines, the bill and the place-order button.

## Billing software

- White left rail with icons and labels; the active page is a light brown pill with white text.
- Two modes in the top bar: Online & QR orders, and Counter billing.
- Order lanes (New, Preparing, Ready, To pay) on a warm white ground. Each ticket has a light brown token block, the table or takeaway, a running timer that turns amber and then red, and one obvious next button (Start, Ready, Paid). Ready and paid are green.
- Counter billing: dish tiles with pictures on the left, the bill on the right, large payment buttons.

## Principles

- Spend boldness once per screen: the dish picture or the token number. Everything else stays quiet.
- Money right-aligned, tabular, Indian grouping (₹1,23,456).
- Sentence case, plain verbs, no all-caps labels.
- Touch targets at least 44px. Respect reduced motion.
