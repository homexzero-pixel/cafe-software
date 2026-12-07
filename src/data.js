'use strict';
/* Data: defaults, billing math (GST), availability, recipe-based stock, tokens, customer accounts, points, storage adapters */
const Data = (() => {
  /* ---------------- defaults ---------------- */
  const SETTINGS = {
    name: 'Kaapi & Marble', tagline: 'coffee and bakery',
    address: 'Shop 1, Sample Street, Bengaluru 560001', phone: '+91 90000 00000',
    gstin: '29AAAAA0000A1Z5', fssai: '00000000000000', sac: '996331',
    gstRate: 5, taxInclusive: false,
    upiId: 'yourcafe@upi', upiName: 'Kaapi & Marble',
    prefix: 'KM', tables: 12, pin: '1234', portalUrl: '', timeMenus: true,
    takeaway: true, // accept online takeaway orders
    loyalty: true, earnPer: 20, minRedeem: 50, // 1 point for every ₹20 paid, 1 point = ₹1 off
    waitAlert: 15, // minutes before a waiting ticket turns red
  };
  const CATEGORIES = ['Coffee', 'Tea & coolers', 'Bakery', 'Breakfast', 'Mains', 'Snacks', 'Desserts'];
  const ALLERGENS = ['Milk', 'Gluten', 'Egg', 'Nuts', 'Soy', 'Sesame'];
  // shared add-ons: [name, price (₹), recipe per serving]
  const EX = {
    shot: ['Extra espresso shot', 40, { beans: 9 }], oat: ['Oat milk', 50, { oatmilk: 150 }], vanilla: ['Vanilla syrup', 30, { syrup: 15 }],
    hazel: ['Hazelnut syrup', 30, { syrup: 15 }], decoction: ['Extra decoction', 20, { filter: 7 }], jaggery: ['Jaggery instead of sugar', 10, {}],
    bunmaska: ['Bun maska on the side', 60, { bread: 2, butter: 15 }], mango: ['Extra mango pulp', 40, { mango: 40 }],
    jam: ['Butter and jam', 30, { butter: 10 }], chocfill: ['Chocolate filling', 40, { choc: 20 }], scoop: ['Scoop of ice cream', 60, { icecream: 60 }],
    maple: ['Extra maple syrup', 30, { maple: 20 }], avo: ['Extra avocado', 70, { avocado: 0.5 }], cheese: ['Extra cheese slice', 30, { cheese: 1 }],
    fries: ['Side of fries', 90, { potato: 150, oil: 30 }], mozz: ['Extra cheese', 60, { mozzarella: 40 }], garlic: ['Garlic bread', 70, { bread: 2, butter: 10 }],
    chilli: ['Chilli flakes and oregano', 0, { herbs: 1 }], cheesesauce: ['Cheese sauce', 40, { cheese: 1 }], chocsauce: ['Extra chocolate sauce', 30, { choc: 20 }],
    cream: ['Extra whipped cream', 30, { cream: 25 }],
  };
  // dishes: name, category, price (₹ before GST), was (₹ before the offer, optional), veg, 3D model, kcal, prep (min), size, serving hours,
  // desc, inside (what guests read), allergens, recipe per serving (ingredient units), labels, add-ons
  const M = [
    { id: 'cappuccino', name: 'Cappuccino', category: 'Coffee', price: 180, veg: true, model: 'cappuccino', kcal: 120, prep: 5, size: '220 ml', desc: 'Double ristretto, velvety milk and heart latte art.', inside: 'Double ristretto, steamed milk, cocoa dust', allergens: ['Milk'], recipe: { beans: 18, milk: 150, sugar: 8 }, tags: ['Bestseller'], extras: ['shot', 'oat', 'vanilla', 'hazel'] },
    { id: 'filter-kaapi', name: 'Filter Kaapi', category: 'Coffee', price: 90, veg: true, model: 'filterCoffee', kcal: 90, prep: 4, size: '150 ml', desc: 'Chicory decoction and boiled milk, poured high in a steel davara.', inside: 'Filter decoction with chicory, boiled milk, sugar', allergens: ['Milk'], recipe: { filter: 14, milk: 120, sugar: 10 }, tags: [], extras: ['decoction', 'jaggery'] },
    { id: 'cold-coffee', name: 'Cold Coffee', category: 'Coffee', price: 210, was: 240, veg: true, model: 'coldCoffee', kcal: 290, prep: 5, size: '350 ml', desc: 'Blended espresso and milk, whipped cream, chocolate drizzle.', inside: 'Espresso, chilled milk, vanilla ice cream, whipped cream, chocolate sauce', allergens: ['Milk'], recipe: { beans: 18, milk: 220, sugar: 20, cream: 30, choc: 15, icecream: 40 }, tags: [], extras: ['shot', 'scoop', 'cream'] },
    { id: 'kulhad-chai', name: 'Masala Kulhad Chai', category: 'Tea & coolers', price: 60, veg: true, model: 'masalaChai', kcal: 110, prep: 6, size: '150 ml', desc: 'Ginger, cardamom and clove, brewed strong. Rusk on the side.', inside: 'Assam CTC tea, milk, ginger, cardamom, clove', allergens: ['Milk', 'Gluten'], recipe: { tea: 8, milk: 120, sugar: 10 }, tags: ['Bestseller'], extras: ['jaggery', 'bunmaska'] },
    { id: 'mango-lassi', name: 'Mango Lassi', category: 'Tea & coolers', price: 150, veg: true, model: 'mangoLassi', kcal: 260, prep: 4, size: '300 ml', desc: 'Alphonso pulp and thick curd, saffron and pistachio on top.', inside: 'Alphonso mango pulp, thick curd, saffron, pistachio', allergens: ['Milk', 'Nuts'], recipe: { mango: 120, curd: 150, sugar: 15 }, tags: [], extras: ['mango'] },
    { id: 'croissant', name: 'Butter Croissant', category: 'Bakery', price: 140, veg: true, model: 'croissant', kcal: 270, prep: 3, size: '1 piece', desc: 'Laminated for 72 hours and baked fresh every morning.', inside: 'Butter-laminated dough, baked in-house', allergens: ['Gluten', 'Milk'], recipe: { 'croissant-dough': 1, butter: 5 }, tags: [], extras: ['jam', 'chocfill'] },
    { id: 'muffin', name: 'Blueberry Muffin', category: 'Bakery', price: 120, veg: true, model: 'blueberryMuffin', kcal: 340, prep: 2, size: '1 piece', desc: 'Eggless, packed with blueberries, crunchy sugar top.', inside: 'Eggless batter, blueberries, sugar crumble', allergens: ['Gluten', 'Milk'], recipe: { 'muffin-mix': 110, blueberry: 25 }, tags: ['Eggless'], extras: ['scoop'] },
    { id: 'donut', name: 'Strawberry Donut', category: 'Bakery', price: 110, veg: true, model: 'glazedDonut', kcal: 280, prep: 2, size: '1 piece', desc: 'Eggless yeast-raised donut, strawberry glaze and sprinkles.', inside: 'Eggless yeast dough, strawberry glaze, sprinkles', allergens: ['Gluten', 'Milk'], recipe: { donut: 1, sugar: 10 }, tags: ['Eggless'], extras: [] },
    { id: 'pancakes', name: 'Buttermilk Pancakes', category: 'Breakfast', price: 240, veg: false, model: 'pancakes', kcal: 520, prep: 10, size: '3 pieces', from: '07:00', to: '12:00', desc: 'Three-stack with maple syrup, butter and berries.', inside: 'Buttermilk batter with egg, maple syrup, butter, blueberries', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { 'pancake-mix': 150, eggs: 2, milk: 120, butter: 15, maple: 30, blueberry: 15 }, tags: ['Contains egg'], extras: ['maple', 'scoop'] },
    { id: 'avocado-toast', name: 'Avocado Toast', category: 'Breakfast', price: 260, veg: true, model: 'avocadoToast', kcal: 380, prep: 8, size: '2 slices', from: '07:00', to: '12:00', desc: 'Sourdough, smashed avocado, cherry tomato and chilli flakes.', inside: 'Sourdough, smashed avocado, cherry tomato, chilli flakes, herbs', allergens: ['Gluten'], recipe: { bread: 2, avocado: 1, tomato: 40, herbs: 3 }, tags: [], extras: ['avo', 'cheese'] },
    { id: 'club-sandwich', name: 'Veg Club Sandwich', category: 'Mains', price: 220, veg: true, model: 'vegClub', kcal: 450, prep: 10, size: '3 layers', desc: 'Triple-decker with paneer, cheese, cucumber, tomato and lettuce.', inside: 'White bread, paneer, cheese, cucumber, tomato, lettuce', allergens: ['Gluten', 'Milk'], recipe: { bread: 3, paneer: 60, cheese: 1, tomato: 50, lettuce: 25, butter: 10 }, tags: [], extras: ['fries', 'cheese'] },
    { id: 'chicken-burger', name: 'Smoky Chicken Burger', category: 'Mains', price: 290, veg: false, model: 'chickenBurger', kcal: 610, prep: 14, size: '1 burger', from: '11:00', to: '23:00', desc: 'Grilled chicken thigh, cheddar, red onion and a brioche bun.', inside: 'Grilled chicken thigh, cheddar, red onion, lettuce, brioche bun', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { buns: 1, chicken: 150, cheese: 1, lettuce: 20, tomato: 30, oil: 15 }, tags: [], extras: ['fries', 'cheese'] },
    { id: 'margherita', name: 'Margherita Pizza', category: 'Mains', price: 340, veg: true, model: 'margherita', kcal: 780, prep: 16, size: '10 inch', from: '12:00', to: '23:00', desc: 'Hand-stretched base, slow-cooked tomato sauce, mozzarella, basil.', inside: 'Hand-stretched dough, tomato sauce, mozzarella, basil', allergens: ['Gluten', 'Milk'], recipe: { 'pizza-dough': 1, mozzarella: 120, tomato: 120, herbs: 3 }, tags: [], extras: ['mozz', 'chilli'] },
    { id: 'penne', name: 'Penne Arrabbiata', category: 'Mains', price: 320, veg: true, model: 'penne', kcal: 560, prep: 14, size: '1 bowl', from: '12:00', to: '23:00', desc: 'Spicy tomato, garlic and chilli, finished with parmesan and basil.', inside: 'Penne, spicy tomato sauce, garlic, chilli, parmesan, basil', allergens: ['Gluten', 'Milk'], recipe: { pasta: 120, tomato: 150, oil: 20, herbs: 4, mozzarella: 10 }, tags: ['Spicy'], extras: ['mozz', 'garlic'] },
    { id: 'samosa', name: 'Punjabi Samosa, 2 pc', category: 'Snacks', price: 70, veg: true, model: 'samosa', kcal: 310, prep: 6, size: '2 pieces', desc: 'Spiced potato and peas with mint and tamarind chutneys.', inside: 'Potato and peas in crisp pastry, mint and tamarind chutneys', allergens: ['Gluten'], recipe: { samosa: 2, oil: 40, herbs: 2 }, tags: [], extras: [] },
    { id: 'fries', name: 'Peri Peri Fries', category: 'Snacks', price: 150, was: 170, veg: true, model: 'fries', kcal: 410, prep: 8, size: '1 basket', desc: 'Double-fried, dusted with peri peri, chipotle mayo dip.', inside: 'Potatoes, peri peri seasoning, eggless chipotle mayo', allergens: ['Milk'], recipe: { potato: 220, oil: 60, herbs: 3 }, tags: ['Spicy'], extras: ['cheesesauce'] },
    { id: 'truffle-cake', name: 'Chocolate Truffle Cake', category: 'Desserts', price: 190, was: 220, veg: true, model: 'chocoCake', kcal: 420, prep: 2, size: '1 slice', desc: 'Eggless dark chocolate sponge, ganache layers, a cherry on top.', inside: 'Eggless chocolate sponge, dark ganache, cherry', allergens: ['Gluten', 'Milk'], recipe: { cake: 1 }, tags: ['Eggless'], extras: ['scoop'] },
    { id: 'sizzling-brownie', name: 'Sizzling Brownie', category: 'Desserts', price: 230, veg: true, model: 'sizzler', kcal: 640, prep: 7, size: '1 plate', desc: 'Hot walnut brownie on an iron plate, vanilla ice cream, chocolate sauce.', inside: 'Walnut brownie, vanilla ice cream, hot chocolate sauce', allergens: ['Gluten', 'Milk', 'Nuts'], recipe: { brownie: 1, icecream: 80, choc: 30 }, tags: ['Eggless', 'Bestseller'], extras: ['scoop', 'chocsauce'] },
  ];
  // [id, name, unit, stock, reorder, cost per unit (₹), supplier]
  const S = [
    ['beans', 'Espresso beans', 'g', 2400, 1000, 1.6, 'Hill Estate Roasters'], ['filter', 'Filter coffee powder', 'g', 1800, 800, 0.9, 'Hill Estate Roasters'],
    ['tea', 'CTC tea and masala', 'g', 1500, 500, 0.6, 'Assam Leaf Co.'], ['milk', 'Milk', 'ml', 18000, 8000, 0.065, 'Local dairy'],
    ['sugar', 'Sugar', 'g', 6000, 2000, 0.045, 'Wholesale market'], ['cream', 'Whipping cream', 'ml', 900, 1000, 0.32, 'Local dairy'],
    ['choc', 'Chocolate sauce', 'ml', 1400, 500, 0.4, 'Bakers supply'], ['mango', 'Mango pulp', 'ml', 0, 2000, 0.18, 'Fruit supplier'],
    ['curd', 'Curd', 'g', 4000, 1500, 0.08, 'Local dairy'], ['croissant-dough', 'Croissant, frozen', 'pc', 24, 12, 38, 'Bakers supply'],
    ['muffin-mix', 'Eggless muffin batter', 'g', 3000, 1200, 0.22, 'In-house'], ['blueberry', 'Blueberries', 'g', 180, 400, 1.2, 'Fruit supplier'],
    ['donut', 'Donut base', 'pc', 30, 12, 22, 'Bakers supply'], ['pancake-mix', 'Pancake mix', 'g', 4000, 1500, 0.12, 'In-house'],
    ['eggs', 'Eggs', 'pc', 60, 30, 7, 'Poultry farm'], ['maple', 'Maple syrup', 'ml', 700, 300, 1.1, 'Importer'],
    ['butter', 'Butter', 'g', 3000, 1000, 0.55, 'Local dairy'], ['bread', 'Bread, sliced', 'slice', 70, 30, 9, 'Bakers supply'],
    ['avocado', 'Avocado', 'pc', 9, 10, 75, 'Fruit supplier'], ['tomato', 'Tomatoes', 'g', 5000, 2000, 0.04, 'Vegetable market'],
    ['lettuce', 'Lettuce', 'g', 1500, 600, 0.12, 'Vegetable market'], ['cheese', 'Cheese slices', 'pc', 80, 40, 9, 'Local dairy'],
    ['paneer', 'Paneer', 'g', 2500, 1000, 0.38, 'Local dairy'], ['chicken', 'Chicken thigh', 'g', 6000, 2500, 0.32, 'Meat supplier'],
    ['buns', 'Brioche buns', 'pc', 40, 20, 14, 'Bakers supply'], ['pizza-dough', 'Pizza dough ball', 'pc', 28, 12, 25, 'In-house'],
    ['mozzarella', 'Mozzarella', 'g', 4000, 1500, 0.55, 'Local dairy'], ['pasta', 'Penne, dry', 'g', 5000, 2000, 0.16, 'Importer'],
    ['potato', 'Potatoes', 'g', 12000, 5000, 0.03, 'Vegetable market'], ['samosa', 'Samosa, handmade', 'pc', 60, 30, 9, 'In-house'],
    ['oil', 'Cooking oil', 'ml', 15000, 5000, 0.14, 'Wholesale market'], ['cake', 'Truffle cake slice', 'pc', 14, 6, 65, 'In-house'],
    ['brownie', 'Brownie', 'pc', 18, 8, 45, 'In-house'], ['icecream', 'Vanilla ice cream', 'g', 4000, 1500, 0.28, 'Local dairy'],
    ['herbs', 'Seasoning and herbs', 'g', 2000, 600, 0.3, 'Wholesale market'], ['cups', 'Takeaway cups and lids', 'pc', 300, 150, 4, 'Packaging supplier'],
    ['oatmilk', 'Oat milk', 'ml', 4000, 1500, 0.28, 'Importer'], ['syrup', 'Flavour syrups', 'ml', 2000, 600, 0.6, 'Bakers supply'],
  ];
  const recipeList = (r) => Object.entries(r || {}).map(([ing, qty]) => ({ ing, qty }));
  function defaultMenu() {
    return M.map((d, i) => ({
      id: d.id, name: d.name, category: d.category, price: d.price, was: d.was || 0, veg: d.veg, model: d.model, kcal: d.kcal, prep: d.prep,
      size: d.size || '', from: d.from || '', to: d.to || '', desc: d.desc, inside: d.inside || '', allergens: (d.allergens || []).slice(), tags: (d.tags || []).slice(),
      active: true, soldOut: false, sort: i, recipe: recipeList(d.recipe),
      extras: (d.extras || []).map((k) => ({ id: k, name: EX[k][0], price: EX[k][1], recipe: recipeList(EX[k][2]) })),
    }));
  }
  function defaultStock(at = Date.now()) {
    return S.map(([id, name, unit, base, reorder, cost, supplier]) => ({ id, name, unit, base, baseAt: at, reorder, cost, supplier }));
  }

  /* ---------------- money + time ---------------- */
  const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const INR0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const NUM = new Intl.NumberFormat('en-IN');
  // paise -> "₹1,234.50" ; whole rupees drop decimals when dec !== true
  function money(paise, dec) {
    const r = (paise || 0) / 100;
    if (dec === true || (dec !== false && Math.round(r) !== r)) return INR.format(r);
    return INR0.format(r);
  }
  const rupees = (p) => money(Math.round(p * 100));
  const compact = (paise) => { const r = paise / 100; if (Math.abs(r) >= 1e7) return '₹' + (r / 1e7).toFixed(2) + ' Cr'; if (Math.abs(r) >= 1e5) return '₹' + (r / 1e5).toFixed(1) + ' L'; if (Math.abs(r) >= 1e3) return '₹' + (r / 1e3).toFixed(1) + 'K'; return INR0.format(r); };
  const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const pad2 = (n) => String(n).padStart(2, '0');
  const fy = (d = new Date()) => { const y = d.getFullYear() % 100, m = d.getMonth(); return m >= 3 ? `${pad2(y)}-${pad2(y + 1)}` : `${pad2(y - 1)}-${pad2(y)}`; };
  const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const startOfDay = (t = Date.now()) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const time12 = (t) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const dateShort = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const dateLong = (t) => new Date(t).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const hm = (hhmm) => { const m = toMin(hhmm), h = Math.floor(m / 60) % 24, mm = m % 60; const ap = h < 12 ? 'am' : 'pm'; const h12 = h % 12 || 12; return mm ? `${h12}:${pad2(mm)} ${ap}` : `${h12} ${ap}`; };

  /* ---------------- billing (integer paise) ---------------- */
  function bill(lines, o = {}) {
    const rate = o.rate == null ? 5 : Number(o.rate), incl = !!o.incl;
    const sub = lines.reduce((s, l) => s + Math.round(Number(l.price) * 100) * l.qty, 0);
    let disc = o.discPct ? Math.round((sub * Number(o.discPct)) / 100) : Math.round(Number(o.disc || 0));
    disc = Math.max(0, Math.min(disc, sub));
    const net = sub - disc;
    let taxable, cgst, sgst;
    if (incl) { taxable = Math.round((net * 100) / (100 + rate)); const tax = net - taxable; cgst = Math.round(tax / 2); sgst = tax - cgst; }
    else { taxable = net; cgst = Math.round((taxable * rate) / 200); sgst = cgst; }
    const gross = taxable + cgst + sgst;
    const total = Math.round(gross / 100) * 100;
    return { sub, disc, taxable, cgst, sgst, round: total - gross, total, rate, incl };
  }
  // add-ons: a line keeps the ids of its extras; the unit price includes them (₹)
  const exIds = (ex) => (ex || []).map((x) => (typeof x === 'string' ? x : x && x.id)).filter(Boolean);
  function pickExtras(d, ex) { const ids = exIds(ex); return (d && d.extras ? d.extras : []).filter((x) => ids.includes(x.id)); }
  function lineUnit(d, ex) { return Math.round((Number(d.price) + pickExtras(d, ex).reduce((s, x) => s + (Number(x.price) || 0), 0)) * 100) / 100; }
  const lineKey = (id, note, ex) => [id, (note || '').trim(), exIds(ex).sort().join('+')].join('|');

  /* ---------------- stock + availability ---------------- */
  function computeStock(stock, orders, ledger) {
    const map = {};
    for (const s of stock || []) map[s.id] = Object.assign({}, s, { qty: Number(s.base) || 0, used: 0, in: 0, out: 0 });
    for (const e of ledger || []) { const s = map[e.ing]; if (e.type === 'count') continue; if (s && e.at > (s.baseAt || 0)) { s.qty += Number(e.qty) || 0; if (e.qty > 0) s.in += e.qty; else s.out -= e.qty; } }
    for (const o of orders || []) {
      if (o.status === 'cancelled') continue;
      for (const ing in o.use || {}) { const s = map[ing]; if (s && o.createdAt >= (s.baseAt || 0)) { s.qty -= o.use[ing]; s.used += o.use[ing]; } }
    }
    for (const id in map) { const s = map[id]; s.qty = Math.round(s.qty * 1000) / 1000; s.state = s.qty <= 0 ? 'out' : s.qty <= s.reorder ? 'low' : 'ok'; }
    return map;
  }
  // ingredients used by lines [{id, qty, ex}] including their add-ons
  function consumption(lines, menuById) {
    const use = {};
    const addR = (rec, n) => { for (const r of rec || []) use[r.ing] = (use[r.ing] || 0) + r.qty * n; };
    for (const l of lines) {
      const d = menuById[l.id]; if (!d) continue;
      addR(d.recipe, l.qty);
      for (const x of pickExtras(d, l.ex)) addR(x.recipe, l.qty);
    }
    return use;
  }
  function inWindow(d, now) {
    if (!d.from || !d.to) return true;
    const m = now.getHours() * 60 + now.getMinutes(), f = toMin(d.from), t = toMin(d.to);
    return f <= t ? m >= f && m < t : m >= f || m < t;
  }
  // shown to guests and on the billing grid: on the menu and not switched to out of stock
  const visible = (d) => !!d && d.active !== false && !d.soldOut;
  // Is a dish orderable right now? reserve = qty already in the cart, per ingredient
  function dishStatus(d, stockMap, settings, now = new Date(), reserve = null) {
    if (!d || d.active === false) return { ok: false, reason: 'off', label: 'Not on the menu today', short: 'Off menu', hidden: true };
    if (d.soldOut) return { ok: false, reason: 'out', label: 'Out of stock', short: 'Out of stock', hidden: true };
    if ((!settings || settings.timeMenus !== false) && !inWindow(d, now)) return { ok: false, reason: 'time', label: `Served ${hm(d.from)} to ${hm(d.to)}`, short: `From ${hm(d.from)}` };
    let portions = Infinity, short = null;
    for (const r of d.recipe || []) {
      const s = stockMap[r.ing];
      if (!s || !(r.qty > 0)) continue;
      const have = s.qty - (reserve ? reserve[r.ing] || 0 : 0), n = Math.floor(have / r.qty + 1e-9);
      if (n < portions) { portions = n; short = r.ing; }
    }
    if (portions <= 0) return { ok: false, reason: 'stock', label: 'Sold out', short: 'Sold out', ing: short };
    return { ok: true, portions: portions === Infinity ? null : portions, low: portions !== Infinity && portions <= 5 };
  }
  // can one more serving of this add-on be made?
  function extraOk(x, stockMap, reserve = null) {
    for (const r of x.recipe || []) { const s = stockMap[r.ing]; if (s && r.qty > 0 && s.qty - (reserve ? reserve[r.ing] || 0 : 0) < r.qty - 1e-9) return false; }
    return true;
  }
  function foodCost(d, stockById) {
    let c = 0;
    for (const r of d.recipe || []) { const s = stockById[r.ing]; if (s) c += r.qty * (Number(s.cost) || 0); }
    return Math.round(c * 100); // paise
  }

  /* ---------------- ids ---------------- */
  const rid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  function orderIds(no, prefix, t = Date.now()) { return { id: `${prefix}-${no}`, inv: `${prefix}/${fy(new Date(t))}/${String(no).padStart(4, '0')}` }; }
  // highest token handed out today (tokens restart at 1 every day)
  const maxTokenToday = (orders, now = Date.now()) => { const sod = startOfDay(now); let m = 0; for (const o of orders || []) if (o.createdAt >= sod && o.token > m) m = o.token; return m; };

  /* ---------------- customer accounts ---------------- */
  // Indian mobile numbers: keep 10 digits, drop +91 / 0 prefixes
  function cleanPhone(s) {
    let d = String(s || '').replace(/\D/g, '');
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : null;
  }
  const fmtPhone = (p) => (p && p.length === 10 ? `+91 ${p.slice(0, 5)} ${p.slice(5)}` : p || '');
  // SHA-256 in plain JS, so a PIN hashes the same on every device and in tests
  const K256 = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  function sha256(str) {
    const b = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) { c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00); }
      if (c < 0x80) b.push(c); else if (c < 0x800) b.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) b.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else b.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    const bits = b.length * 8;
    b.push(0x80); while (b.length % 64 !== 56) b.push(0);
    for (let k = 7; k >= 0; k--) b.push(k >= 4 ? 0 : (bits >>> (k * 8)) & 255);
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], W = new Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < b.length; off += 64) {
      for (let t = 0; t < 16; t++) W[t] = ((b[off + t * 4] << 24) | (b[off + t * 4 + 1] << 16) | (b[off + t * 4 + 2] << 8) | b[off + t * 4 + 3]) >>> 0;
      for (let t = 16; t < 64; t++) { const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3), s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10); W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0; }
      let [a, bb, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[t] + W[t]) >>> 0;
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + bb) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0; H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map((x) => x.toString(16).padStart(8, '0')).join('');
  }
  const pinHash = (phone, pin) => sha256(`km|${phone}|${pin}`);
  // One form for new and returning guests: a new phone creates the account, a known phone checks the PIN once.
  async function signIn({ name, phone, pin }) {
    const p = cleanPhone(phone);
    if (!p) return { ok: false, field: 'phone', error: 'Enter a 10-digit mobile number.' };
    if (!/^\d{4}$/.test(String(pin || ''))) return { ok: false, field: 'pin', error: 'Your PIN has 4 digits.' };
    const nm = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    let c = null;
    try { c = await adapter.getCustomer(p); } catch (e) { return { ok: false, error: 'Could not reach the café. Check your connection and try again.' }; }
    const h = pinHash(p, pin), now = Date.now();
    if (c && c.pin) {
      if (c.pin !== h) return { ok: false, field: 'pin', error: 'That PIN doesn’t match this number. Ask the staff to reset it if you forgot.' };
      const next = Object.assign({}, c, { last: now }, nm && !c.name ? { name: nm } : {});
      try { await adapter.putCustomer(next); } catch (e) { /* signing in still works */ }
      return { ok: true, created: false, customer: next };
    }
    if (!nm && !(c && c.name)) return { ok: false, field: 'name', error: 'Tell us your name to create your account.' };
    const next = Object.assign({ createdAt: now }, c || {}, { phone: p, name: nm || c.name, pin: h, last: now });
    await adapter.putCustomer(next);
    return { ok: true, created: !c, customer: next };
  }

  /* ---------------- loyalty points (derived from orders, like stock) ---------------- */
  const earnFor = (totalPaise, settings) => (settings && settings.loyalty === false ? 0 : Math.floor((totalPaise || 0) / (Math.max(1, Number(settings && settings.earnPer) || 20) * 100)));
  function points(phone, orders, settings) {
    const r = { balance: 0, earned: 0, used: 0, pending: 0 };
    if (!phone) return r;
    for (const o of orders || []) {
      if (o.phone !== phone || o.status === 'cancelled' || (o.pay && o.pay.status === 'refunded')) continue;
      r.used += o.redeem || 0;
      const e = o.earn != null ? o.earn : earnFor(o.total, settings);
      if (o.pay && o.pay.status === 'paid') r.earned += e; else r.pending += e;
    }
    r.balance = Math.max(0, r.earned - r.used);
    return r;
  }
  // points a cart may use: at least minRedeem, at most half the item total (1 point = ₹1)
  function redeemable(balance, subPaise, settings) {
    if (!settings || settings.loyalty === false || balance < (Number(settings.minRedeem) || 0)) return 0;
    return Math.max(0, Math.min(balance, Math.floor(subPaise / 200)));
  }

  /* ---------------- sample sales ---------------- */
  function sampleOrders(menu, settings, startNo, days = 14) {
    const r = E3.rng(20260419 + startNo);
    const out = [];
    const byCat = {};
    for (const d of menu) (byCat[d.category] = byCat[d.category] || []).push(d);
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    let no = startNo;
    const now = Date.now();
    for (let day = days; day >= 0; day--) {
      const base = startOfDay(now - day * 864e5);
      const count = day === 0 ? 0 : 5 + Math.floor(r() * 6) + (new Date(base).getDay() % 6 === 0 ? 4 : 0);
      const times = [];
      for (let k = 0; k < count; k++) { const h = 8 + Math.pow(r(), 0.9) * 14; times.push(base + h * 36e5); }
      if (day === 0) { const lim = (now - base) / 36e5; for (let h = 7.6; h < lim - 0.25; h += 0.35 + r() * 0.6) times.push(base + h * 36e5); }
      times.sort((a, b) => a - b);
      let token = 0;
      for (const t of times) {
        if (t >= now - 60000) continue;
        const hr = new Date(t).getHours();
        const n = 1 + Math.floor(r() * 3), lines = [];
        for (let k = 0; k < n; k++) {
          const cat = hr < 11 ? pick(['Coffee', 'Coffee', 'Tea & coolers', 'Bakery', 'Breakfast', 'Breakfast']) : hr < 16 ? pick(['Coffee', 'Mains', 'Mains', 'Snacks', 'Tea & coolers', 'Desserts']) : pick(['Coffee', 'Mains', 'Snacks', 'Desserts', 'Desserts', 'Tea & coolers']);
          const pool = (byCat[cat] || menu).filter((d) => inWindow(d, new Date(t)));
          const d = pick(pool.length ? pool : menu);
          const ex = lines.find((l) => l.id === d.id);
          if (ex) ex.qty++; else lines.push({ id: d.id, name: d.name, price: d.price, base: d.price, qty: 1 + (r() < 0.2 ? 1 : 0), veg: d.veg, model: d.model, note: '', ex: [] });
        }
        const b = bill(lines, { rate: settings.gstRate, incl: settings.taxInclusive });
        const pr = r(), method = pr < 0.58 ? 'upi' : pr < 0.82 ? 'card' : 'cash';
        no++; token++;
        const ids = orderIds(no, settings.prefix, t);
        const portal = r() < 0.55, takeaway = r() < 0.18;
        const ready = Math.round(t + (4 + r() * 12) * 60000);
        out.push(Object.assign({
          id: ids.id, no, inv: ids.inv, token, createdAt: Math.round(t), table: takeaway ? null : 1 + Math.floor(r() * (settings.tables || 12)),
          source: portal ? 'portal' : 'pos', items: lines, status: 'served', use: {}, demo: true, note: '',
          pay: { method, status: 'paid', at: Math.round(t + 6e5), ref: method === 'upi' ? 'UPI' + Math.floor(r() * 1e9) : method === 'card' ? 'TEST' + Math.floor(r() * 1e6) : '', last4: method === 'card' ? String(1000 + Math.floor(r() * 8999)) : '' },
          log: [{ s: 'new', at: Math.round(t) }, { s: 'ready', at: ready }, { s: 'served', at: ready + 120000 }],
        }, b, { type: takeaway ? 'takeaway' : 'dine-in' }));
      }
    }
    return out;
  }

  /* ---------------- storage ---------------- */
  // Common in-memory state + listeners. Adapters: Cloud (artifact db) or Local (this browser).
  const state = { ready: false, mode: 'local', settings: Object.assign({}, SETTINGS), menu: [], stock: [], orders: [], ledger: [], customers: [], uid: null, canEdit: true, error: null, synced: false };
  const listeners = new Set();
  let notifyQueued = false;
  function notify() { if (notifyQueued) return; notifyQueued = true; queueMicrotask(() => { notifyQueued = false; for (const fn of listeners) { try { fn(state); } catch (e) { console.error(e); } } }); }
  const on = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  const sortMenu = (arr) => arr.slice().sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999) || String(a.name).localeCompare(b.name));
  const sortOrders = (arr) => arr.slice().sort((a, b) => b.createdAt - a.createdAt);

  const safeLS = {
    get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { window.localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  const fresh = () => ({ settings: Object.assign({}, SETTINGS), menu: defaultMenu(), stock: defaultStock(), orders: [], ledger: [], customers: {}, counter: 1000 });

  /* Local adapter (self-hosted or offline): one browser, syncs across its tabs */
  const Local = {
    key: 'km.cafe.v1', chan: null, mem: null,
    load() {
      let d = null;
      try { d = JSON.parse(safeLS.get(this.key) || 'null'); } catch (e) { d = null; }
      let isNew = false;
      if (!d || !Array.isArray(d.menu)) { d = fresh(); isNew = true; }
      if (!d.customers || typeof d.customers !== 'object') d.customers = {};
      this.mem = d;
      if (isNew) safeLS.set(this.key, JSON.stringify(d));
      this.apply();
    },
    apply() {
      const d = this.mem;
      state.settings = Object.assign({}, SETTINGS, d.settings);
      state.menu = sortMenu(d.menu); state.stock = d.stock.slice(); state.orders = sortOrders(d.orders); state.ledger = d.ledger.slice().sort((a, b) => b.at - a.at);
      state.customers = Object.values(d.customers || {}).sort((a, b) => (b.last || 0) - (a.last || 0));
      notify();
    },
    save(broadcast = true) {
      safeLS.set(this.key, JSON.stringify(this.mem));
      this.apply();
      if (broadcast && this.chan) try { this.chan.postMessage('sync'); } catch (e) { /* ignore */ }
    },
    async init() {
      state.mode = 'local';
      this.load();
      try { this.chan = new BroadcastChannel('km-cafe'); this.chan.onmessage = () => this.load(); } catch (e) { this.chan = null; }
      window.addEventListener('storage', (e) => { if (e.key === this.key) this.load(); });
      state.ready = true; state.synced = true; notify();
    },
    async setSettings(patch) { this.mem.settings = Object.assign({}, this.mem.settings, patch); this.save(); },
    async putDish(d) { const i = this.mem.menu.findIndex((x) => x.id === d.id); if (i >= 0) this.mem.menu[i] = d; else this.mem.menu.push(d); this.save(); },
    async patchDish(id, patch) { const d = this.mem.menu.find((x) => x.id === id); if (d) { Object.assign(d, patch); this.save(); } },
    async delDish(id) { this.mem.menu = this.mem.menu.filter((x) => x.id !== id); this.save(); },
    async putStock(s) { const i = this.mem.stock.findIndex((x) => x.id === s.id); if (i >= 0) this.mem.stock[i] = s; else this.mem.stock.push(s); this.save(); },
    async delStock(id) { this.mem.stock = this.mem.stock.filter((x) => x.id !== id); this.save(); },
    async nextNo() {
      this.load();
      const m = this.mem, today = dayKey(Date.now());
      m.counter = Math.max(m.counter || 1000, ...m.orders.map((o) => o.no || 0)) + 1;
      m.token = Math.max(m.tokenDay === today ? m.token || 0 : 0, maxTokenToday(m.orders)) + 1; m.tokenDay = today;
      this.save();
      return { no: m.counter, token: m.token };
    },
    async putOrder(o) { const i = this.mem.orders.findIndex((x) => x.id === o.id); if (i >= 0) this.mem.orders[i] = o; else this.mem.orders.push(o); this.save(); },
    async patchOrder(id, patch) { const o = this.mem.orders.find((x) => x.id === id); if (o) { Object.assign(o, patch); this.save(); } },
    async putOrders(list) { for (const o of list) { const i = this.mem.orders.findIndex((x) => x.id === o.id); if (i >= 0) this.mem.orders[i] = o; else this.mem.orders.push(o); } this.save(); },
    async delOrders(ids) { const s = new Set(ids); this.mem.orders = this.mem.orders.filter((o) => !s.has(o.id)); this.save(); },
    async addLedger(e) { this.mem.ledger.push(e); this.save(); },
    async getCustomer(phone) { this.load(); return this.mem.customers[phone] ? Object.assign({}, this.mem.customers[phone]) : null; },
    async putCustomer(c) { this.mem.customers[c.phone] = Object.assign({}, c); this.save(); },
    watchCustomers() { return () => {}; },
    // a signed-in guest's own orders (all of them, for points and history)
    watchOrdersFor(phone, cb) { const run = () => cb(state.orders.filter((o) => o.phone === phone)); run(); return on(run); },
    async seed() { this.mem.menu = defaultMenu(); this.mem.stock = defaultStock(); this.save(); },
    async reset() { this.mem = fresh(); this.save(); },
  };

  /* Cloud adapter: the artifact's shared database (all signed-in viewers, live) */
  const Cloud = {
    db: null, unsubs: [], writing: new Map(), holder: rid('tab'), custUnsub: null,
    // one write at a time per document
    write(path, fn) {
      const prev = this.writing.get(path) || Promise.resolve();
      const next = prev.catch(() => {}).then(fn);
      this.writing.set(path, next);
      return next.catch((e) => { handleWriteError(e); throw e; });
    },
    async init(db, user) {
      this.db = db;
      state.mode = 'cloud';
      try { state.uid = user ? await user.id() : null; } catch (e) { state.uid = null; }
      try { if (user && user.canEdit) state.canEdit = !!(await user.canEdit()); } catch (e) { /* keep default */ }
      let got = 0;
      const timer = setTimeout(() => { if (!state.synced) { state.error = 'slow'; notify(); } }, 10000);
      const mark = (snap) => { if (snap && snap.metadata && !snap.metadata.fromCache) { got++; if (got >= 3) { state.synced = true; state.error = null; clearTimeout(timer); } } state.ready = true; notify(); };
      const fail = (e) => { state.error = (e && e.code) || 'unavailable'; state.ready = true; clearTimeout(timer); notify(); };
      this.unsubs.push(db.doc('cafe/settings').onSnapshot((s) => { state.settings = Object.assign({}, SETTINGS, s.exists ? s.data() : {}); mark(s); }, fail));
      this.unsubs.push(db.collection('menu').onSnapshot((s) => { state.menu = sortMenu(s.docs.map((d) => Object.assign({ id: d.id }, d.data()))); mark(s); }, fail));
      this.unsubs.push(db.collection('stock').onSnapshot((s) => { state.stock = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); mark(s); }, fail));
      this.unsubs.push(db.collection('orders').orderBy('createdAt', 'desc').limit(800).onSnapshot((s) => { state.orders = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); mark(s); }, fail));
      this.unsubs.push(db.collection('ledger').orderBy('at', 'desc').limit(400).onSnapshot((s) => { state.ledger = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); mark(s); }, fail));
    },
    clean(o) { return JSON.parse(JSON.stringify(o)); },
    setSettings(patch) { const next = Object.assign({}, state.settings, patch); return this.write('cafe/settings', () => this.db.doc('cafe/settings').set(this.clean(next))); },
    putDish(d) { const { id, ...rest } = d; return this.write('menu/' + id, () => this.db.doc('menu/' + id).set(this.clean(rest))); },
    patchDish(id, patch) { return this.write('menu/' + id, () => this.db.doc('menu/' + id).update(this.clean(patch))); },
    delDish(id) { return this.write('menu/' + id, () => this.db.doc('menu/' + id).delete()); },
    putStock(s) { const { id, qty, used, in: _i, out: _o, state: _s, ...rest } = s; return this.write('stock/' + id, () => this.db.doc('stock/' + id).set(this.clean(rest))); },
    delStock(id) { return this.write('stock/' + id, () => this.db.doc('stock/' + id).delete()); },
    // order number + today's token, under a short lease so two phones never get the same pair
    async nextNo() {
      const ref = this.db.doc('meta/counter');
      const floor = Math.max(1000, ...state.orders.map((o) => o.no || 0)), today = dayKey(Date.now()), tfloor = maxTokenToday(state.orders);
      for (let attempt = 0; attempt < 8; attempt++) {
        let lease = { acquired: true };
        try { lease = await ref.acquire({ holder: this.holder, ttlMs: 5000 }); } catch (e) { lease = { acquired: true }; }
        if (lease.acquired) {
          const snap = await ref.get(), cur = snap.exists ? snap.data() : {};
          const no = Math.max(floor, Number(cur.no) || 0) + 1;
          const token = Math.max(tfloor, cur.day === today ? Number(cur.token) || 0 : 0) + 1;
          await ref.set({ no, at: Date.now(), day: today, token });
          return { no, token };
        }
        await new Promise((res) => setTimeout(res, 250 + Math.random() * 500));
      }
      return { no: floor + 1 + Math.floor(Math.random() * 50), token: tfloor + 1 };
    },
    putOrder(o) { const { id, ...rest } = o; return this.write('orders/' + id, () => this.db.doc('orders/' + id).set(this.clean(rest))); },
    patchOrder(id, patch) { return this.write('orders/' + id, () => this.db.doc('orders/' + id).update(this.clean(patch))); },
    // bulk writes go straight to the store with retry + backoff, so a rate limit pauses instead of failing
    async retry(fn, n = 5) {
      for (let k = 0; ; k++) {
        try { return await fn(); } catch (e) {
          const code = e && e.code;
          if (k >= n || !(code === 'resource_exhausted' || code === 'unavailable')) throw e;
          await new Promise((r) => setTimeout(r, 700 * Math.pow(2, k) + Math.random() * 400));
        }
      }
    },
    async putOrders(list, progress) { let i = 0; for (const o of list) { const { id, ...rest } = o; await this.retry(() => this.db.doc('orders/' + id).set(this.clean(rest))); if (++i % 20 === 0 && progress) progress(i, list.length); } },
    async delOrders(ids, progress) { let i = 0; for (const id of ids) { await this.retry(() => this.db.doc('orders/' + id).delete()); if (++i % 20 === 0 && progress) progress(i, ids.length); } },
    addLedger(e) { const { id, ...rest } = e; return this.write('ledger/' + id, () => this.db.doc('ledger/' + id).set(this.clean(rest))); },
    async getCustomer(phone) { const s = await this.db.doc('customers/' + phone).get(); return s.exists ? Object.assign({ phone }, s.data()) : null; },
    putCustomer(c) { const { phone, ...rest } = c; return this.write('customers/' + phone, () => this.db.doc('customers/' + phone).set(this.clean(Object.assign({ phone }, rest)))); },
    // staff only: guests never load the customer list
    watchCustomers() {
      if (this.custUnsub) return this.custUnsub;
      const un = this.db.collection('customers').onSnapshot((s) => { state.customers = s.docs.map((d) => Object.assign({ phone: d.id }, d.data())).sort((a, b) => (b.last || 0) - (a.last || 0)); notify(); }, () => {});
      this.custUnsub = () => { un(); this.custUnsub = null; };
      return this.custUnsub;
    },
    watchOrdersFor(phone, cb) { return this.db.collection('orders').where('phone', '==', phone).onSnapshot((s) => cb(s.docs.map((d) => Object.assign({ id: d.id }, d.data()))), () => {}); },
    async seed() {
      for (const d of defaultMenu()) await this.putDish(d);
      for (const s of defaultStock()) await this.putStock(s);
      if (!state.settings || !state.settings._saved) await this.setSettings({ _saved: true });
    },
  };
  let writeErrorHandler = null;
  function handleWriteError(e) { if (writeErrorHandler) writeErrorHandler(e); }

  let adapter = Local;
  async function init() {
    // Inside the Claude artifact viewer a `claude` runtime offers a shared database; elsewhere use this browser.
    const hasRuntime = typeof window.claude === 'object' && window.claude && typeof window.claude.use === 'function';
    if (!hasRuntime) { adapter = Local; return Local.init(); }
    state.ready = false; state.mode = 'connecting'; notify();
    let db = null, user = null;
    try { [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user').catch(() => null)]); } catch (e) { db = null; }
    if (db) { adapter = Cloud; return Cloud.init(db, user); }
    adapter = Local;
    await Local.init();
    state.mode = 'local-preview';
    notify();
  }
  const api = {
    get adapter() { return adapter; },
    setSettings: (p) => adapter.setSettings(p), putDish: (d) => adapter.putDish(d), patchDish: (id, p) => adapter.patchDish(id, p), delDish: (id) => adapter.delDish(id),
    putStock: (s) => adapter.putStock(s), delStock: (id) => adapter.delStock(id), nextNo: () => adapter.nextNo(),
    putOrder: (o) => adapter.putOrder(o), patchOrder: (id, p) => adapter.patchOrder(id, p), putOrders: (l, pr) => adapter.putOrders(l, pr), delOrders: (ids, pr) => adapter.delOrders(ids, pr),
    addLedger: (e) => adapter.addLedger(e), seed: () => adapter.seed(), reset: () => (adapter.reset ? adapter.reset() : null),
    getCustomer: (p) => adapter.getCustomer(p), putCustomer: (c) => adapter.putCustomer(c), watchCustomers: () => adapter.watchCustomers(), watchOrdersFor: (p, cb) => adapter.watchOrdersFor(p, cb),
  };

  // derived, memoised per state change
  let memo = { key: null };
  function derived() {
    const key = [state.menu, state.stock, state.orders, state.ledger, state.settings];
    if (memo.key && memo.key.every((v, i) => v === key[i])) return memo;
    const menuById = {}; for (const d of state.menu) menuById[d.id] = d;
    const stockById = {}; for (const s of state.stock) stockById[s.id] = s;
    const stockMap = computeStock(state.stock, state.orders, state.ledger);
    memo = { key, menuById, stockById, stockMap };
    return memo;
  }

  return {
    SETTINGS, CATEGORIES, ALLERGENS, defaultMenu, defaultStock, money, rupees, compact, NUM, toMin, pad2, fy, dayKey, startOfDay, time12, dateShort, dateLong, hm,
    bill, lineUnit, lineKey, pickExtras, exIds, computeStock, consumption, dishStatus, extraOk, visible, inWindow, foodCost, rid, orderIds, maxTokenToday, sampleOrders,
    cleanPhone, fmtPhone, sha256, pinHash, signIn, earnFor, points, redeemable,
    state, on, notify, init, api, derived, safeLS, onWriteError: (fn) => { writeErrorHandler = fn; },
  };
})();
