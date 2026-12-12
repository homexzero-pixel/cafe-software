'use strict';
/* Data: defaults, billing math (GST), availability, recipe-based stock, tokens, customer accounts, points, storage adapters */
const Data = (() => {
  /* ---------------- defaults ---------------- */
  const SETTINGS = {
    name: 'Vista Cafe', tagline: 'coffee and bakery',
    address: 'Shop 1, Sample Street, Bengaluru 560001', phone: '+91 90000 00000',
    gstin: '29AAAAA0000A1Z5', fssai: '00000000000000', sac: '996331',
    gstRate: 5, taxInclusive: false,
    upiId: 'yourcafe@upi', upiName: 'Vista Cafe',
    prefix: 'VC', tables: 12, pin: '1234', portalUrl: '', timeMenus: true,
    takeaway: true, // accept online takeaway orders
    // opening hours for online takeaway orders: "HH:MM" (both empty = always open; a closing time at or before the
    // opening time runs past midnight), and the weekdays the café stays closed (0 Sunday to 6 Saturday)
    opensAt: '', closesAt: '', closedOn: [],
    // stamp card: a stamp for every stampMin (₹) on the bill (0 = every order), at most stampMax per order;
    // stampGoal stamps win a reward of up to stampValue (₹) off; stampDays without a stamp clears a part-filled card (0 = never)
    stamps: true, stampMin: 200, stampMax: 1, stampGoal: 8, stampValue: 150, stampReward: 'A free dessert or snack, up to ₹150', stampDays: 0,
    loyalty: false, earnPer: 20, minRedeem: 50, // points (off by default): 1 point for every ₹20 paid, 1 point = ₹1 off
    waitAlert: 15, // minutes before a waiting ticket turns red
    // what counter staff can't do alone: a discount above discMax (%) needs a manager's PIN, and a purchase order
    // above poApprove (₹) from a purchasing login waits for a manager; regions group branches ([{ id, name }])
    discMax: 10, poApprove: 5000, regions: [], ownerName: '',
    // the order flow: the counter accepts each order from the guest app and table QR codes (acceptMode 'counter'), or
    // they go straight to the kitchen ('auto'); an order nobody answers accepts itself after acceptAfter minutes (0 = never);
    // orders a waiter takes go straight to the kitchen (waiterDirect); a ready order left at the pass for passAlert
    // minutes alerts every waiter again
    acceptMode: 'counter', acceptAfter: 0, waiterDirect: true, passAlert: 2,
    suppliers: [], // [{ name, phone }]: the WhatsApp number a supplier's purchase orders go to
    // delivery from the online app: a charge (₹, before GST) unless the item total reaches deliveryFree (₹, 0 = always
    // charged), a minimum item total (₹), and how far the café delivers (km from lat, lng; no limit without a location or at 0)
    delivery: true, deliveryFee: 40, deliveryFree: 499, deliveryMin: 199, deliveryKm: 5, lat: null, lng: null,
    // the café's pages on the delivery apps, shown to online guests (empty hides a button); replace them with your own pages
    zomatoUrl: 'https://www.zomato.com/', swiggyUrl: 'https://www.swiggy.com/',
  };
  const CATEGORIES = ['Coffee', 'Tea & coolers', 'Breakfast', 'Healthy bowls', 'South Indian', 'Indian classics', 'Sandwiches & wraps', 'Mains', 'Soups & salads', 'Street food', 'Snacks', 'Bakery', 'Desserts'];
  const ALLERGENS = ['Milk', 'Gluten', 'Egg', 'Nuts', 'Peanuts', 'Soy', 'Sesame', 'Fish'];
  // shared add-ons: [name, price (₹), recipe per serving]
  const EX = {
    oat: ['Oat milk', 50, { oatmilk: 150 }],
    jam: ['Butter and jam', 30, { butter: 10 }], chocfill: ['Chocolate filling', 40, { choc: 20 }], scoop: ['Scoop of ice cream', 60, { icecream: 60 }],
    maple: ['Extra maple syrup', 30, { maple: 20 }], avo: ['Extra avocado', 70, { avocado: 0.5 }], cheese: ['Extra cheese slice', 30, { cheese: 1 }],
    fries: ['Side of fries', 90, { potato: 150, oil: 30 }], mozz: ['Extra cheese', 60, { mozzarella: 40 }], garlic: ['Garlic bread', 70, { bread: 2, butter: 10 }],
    chilli: ['Chilli flakes and oregano', 0, { herbs: 1 }], cheesesauce: ['Cheese sauce', 40, { cheese: 1 }], chocsauce: ['Extra chocolate sauce', 30, { choc: 20 }],
    cream: ['Extra whipped cream', 30, { cream: 25 }], poached: ['Add a poached egg', 40, { eggs: 1 }], egg: ['Add a fried egg', 40, { eggs: 1 }],
    toast: ['Buttered toast, 2 slices', 40, { bread: 2, butter: 10 }], sausage: ['Add chicken sausage', 70, { ham: 50 }], fruit: ['Extra fruit', 50, { fruit: 60 }],
    granola: ['Extra granola', 40, { granola: 40 }], ghee: ['Extra ghee', 20, { butter: 10 }], sambar: ['Extra sambar', 30, { sambar: 150 }],
    chutney: ['Extra chutney', 20, { chutney: 40 }], vada: ['One medu vada', 40, { batter: 50, oil: 15 }], sev: ['Sev on top', 20, { chaat: 15 }],
    curd: ['Bowl of curd', 40, { curd: 100 }], butter: ['Extra butter', 20, { butter: 15 }], bhatura: ['Extra bhatura', 50, { maida: 75, oil: 30 }],
    puri: ['Two more puris', 40, { atta: 60, oil: 30 }], pav: ['Extra pav', 30, { pav: 1, butter: 5 }], paneer: ['Add paneer', 60, { paneer: 60 }],
    chicken: ['Add grilled chicken', 90, { chicken: 80 }], peri: ['Peri peri seasoning', 20, { herbs: 2 }], pita: ['Extra pita', 40, { pita: 1 }],
    jamside: ['Strawberry jam', 20, { fruit: 15 }],
  };
  // dishes: name, category, price (₹ before GST), was (₹ before the offer, optional), veg, 3D model (optional), photo (a file in dishes/, optional),
  // kcal, prep (min), size, serving hours, desc, inside (what guests read), allergens, recipe per serving (ingredient units), labels, add-ons
  const M = [
    // Breakfast (served all day)
    { id: 'pancakes', name: 'Blueberry Pancakes', category: 'Breakfast', price: 240, veg: false, model: 'pancakes', photo: 'blueberry-pancakes', kcal: 560, prep: 10, size: '3 pieces', desc: 'Fluffy buttermilk stack with blueberry compote, whipped cream and lemon zest.', inside: 'Buttermilk batter with egg, blueberry compote, whipped cream, maple syrup, butter, lemon zest', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { 'pancake-mix': 150, eggs: 2, milk: 120, butter: 15, maple: 30, blueberry: 15, cream: 20 }, tags: ['Contains egg'], extras: ['maple', 'scoop'] },
    { id: 'french-toast', name: 'Brioche French Toast', category: 'Breakfast', price: 230, veg: false, model: '', photo: 'french-toast', kcal: 540, prep: 10, size: '2 slices', desc: 'Thick brioche soaked in vanilla custard and pan-fried golden, with berries and maple syrup.', inside: 'Brioche, egg and milk custard, strawberries, blueberries, whipped cream, maple syrup', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { bread: 2, eggs: 2, milk: 60, fruit: 60, cream: 25, maple: 20, butter: 10 }, tags: ['Contains egg'], extras: ['maple', 'scoop'] },
    { id: 'waffles', name: 'Belgian Waffles', category: 'Breakfast', price: 250, was: 280, veg: false, model: '', photo: 'waffles-with-maple-syrup', kcal: 560, prep: 12, size: '2 waffles', desc: 'Crisp outside and soft inside, with maple syrup, whipped cream and fresh berries.', inside: 'Waffle batter with egg, maple syrup, whipped cream, strawberries, blueberries, raspberries', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { 'pancake-mix': 140, eggs: 1, milk: 100, butter: 15, maple: 25, fruit: 50, cream: 25 }, tags: ['Contains egg'], extras: ['maple', 'scoop', 'fruit'] },
    { id: 'avo-egg-toast', name: 'Avocado Toast with Poached Egg', category: 'Breakfast', price: 310, veg: false, model: '', photo: 'avocado-toast', kcal: 460, prep: 10, size: '1 large slice', desc: 'Smashed avocado on toasted sourdough with a soft poached egg, chilli flakes and microgreens.', inside: 'Sourdough, avocado, poached egg, lemon, chilli flakes, microgreens', allergens: ['Gluten', 'Egg'], recipe: { bread: 2, avocado: 1, eggs: 1, herbs: 3 }, tags: ['Contains egg', 'High protein'], extras: ['poached', 'avo', 'cheese'] },
    { id: 'cheese-omelette', name: 'Cheese Omelette', category: 'Breakfast', price: 190, veg: false, model: '', photo: 'cheese-omelette', kcal: 420, prep: 8, size: '3 eggs', desc: 'Fluffy three-egg omelette folded over melted cheddar, with chives.', inside: 'Eggs, cheddar, butter, chives, black pepper', allergens: ['Egg', 'Milk'], recipe: { eggs: 3, cheese: 1, butter: 10, herbs: 1 }, tags: ['Contains egg', 'High protein'], extras: ['toast', 'cheese', 'sausage'] },
    { id: 'masala-omelette', name: 'Masala Omelette', category: 'Breakfast', price: 170, veg: false, model: '', photo: 'masala-omelette', kcal: 360, prep: 8, size: '3 eggs', desc: 'Three eggs whisked with onion, tomato, green chilli and coriander, cooked thin and folded.', inside: 'Eggs, onion, tomato, green chilli, coriander, turmeric', allergens: ['Egg'], recipe: { eggs: 3, onion: 40, tomato: 30, herbs: 2, oil: 10 }, tags: ['Contains egg', 'Spicy'], extras: ['toast', 'cheese'] },
    { id: 'scrambled-eggs', name: 'Scrambled Eggs on Toast', category: 'Breakfast', price: 210, veg: false, model: '', photo: 'scrambled-eggs-on-toast', kcal: 430, prep: 8, size: '1 large slice', desc: 'Soft, buttery scrambled eggs with chives on toasted sourdough.', inside: 'Eggs, butter, milk, chives, sourdough', allergens: ['Egg', 'Milk', 'Gluten'], recipe: { eggs: 3, bread: 2, butter: 15, milk: 30, herbs: 1 }, tags: ['Contains egg'], extras: ['avo', 'cheese', 'sausage'] },
    { id: 'akuri', name: 'Parsi Akuri on Toast', category: 'Breakfast', price: 220, veg: false, model: '', photo: 'akuri-on-toast', kcal: 400, prep: 9, size: '1 large slice', desc: 'Spiced Parsi-style scrambled eggs with onion, tomato, green chilli and coriander on thick toast.', inside: 'Eggs, onion, tomato, green chilli, ginger, coriander, butter, toast', allergens: ['Egg', 'Milk', 'Gluten'], recipe: { eggs: 3, onion: 40, tomato: 40, herbs: 2, butter: 10, bread: 2 }, tags: ['Contains egg', 'Spicy'], extras: ['toast', 'cheese'] },
    { id: 'eggs-benedict', name: 'Eggs Benedict', category: 'Breakfast', price: 340, veg: false, model: '', photo: 'eggs-benedict', kcal: 620, prep: 14, size: '2 halves', desc: 'Toasted English muffin, chicken ham and wilted spinach with poached eggs under hollandaise.', inside: 'English muffin, chicken ham, spinach, poached eggs, hollandaise (egg yolk, butter, lemon)', allergens: ['Gluten', 'Egg', 'Milk'], recipe: { engmuffin: 1, eggs: 3, ham: 40, butter: 30, spinach: 30 }, tags: [], extras: ['avo', 'toast'] },
    { id: 'shakshuka', name: 'Shakshuka', category: 'Breakfast', price: 320, veg: false, model: '', photo: 'shakshuka', kcal: 480, prep: 15, size: '1 skillet', desc: 'Eggs baked in a spiced tomato and pepper sauce, served in the pan with sourdough to dip.', inside: 'Eggs, tomato, red peppers, onion, garlic, cumin, paprika, coriander, sourdough', allergens: ['Egg', 'Gluten'], recipe: { eggs: 2, tomato: 200, veg: 60, onion: 50, oil: 15, herbs: 3, bread: 2 }, tags: ['Contains egg', 'Spicy'], extras: ['poached', 'toast'] },
    { id: 'breakfast-burrito', name: 'Breakfast Burrito', category: 'Breakfast', price: 290, veg: false, model: '', photo: 'breakfast-burrito', kcal: 690, prep: 12, size: '2 halves', desc: 'Grilled tortilla packed with scrambled egg, chicken sausage, crisp potato, peppers and cheddar.', inside: 'Wheat tortilla, eggs, chicken sausage, potato, peppers, cheddar, salsa', allergens: ['Gluten', 'Egg', 'Milk'], recipe: { tortilla: 1, eggs: 2, ham: 50, potato: 80, veg: 40, cheese: 1, oil: 10 }, tags: ['High protein'], extras: ['cheese', 'avo'] },
    { id: 'egg-bagel', name: 'Egg and Cheese Bagel', category: 'Breakfast', price: 230, veg: false, model: '', photo: 'egg-and-cheese-bagel', kcal: 520, prep: 8, size: '1 bagel', desc: 'Toasted everything bagel with fluffy scrambled egg and melted cheddar.', inside: 'Everything bagel (sesame and poppy seeds), eggs, cheddar, butter', allergens: ['Gluten', 'Egg', 'Milk', 'Sesame'], recipe: { bagel: 1, eggs: 2, cheese: 1, butter: 10 }, tags: ['Contains egg'], extras: ['cheese', 'sausage', 'avo'] },
    { id: 'salmon-bagel', name: 'Smoked Salmon Bagel', category: 'Breakfast', price: 480, veg: false, model: '', photo: 'smoked-salmon-and-cream-cheese-bagel', kcal: 540, prep: 6, size: '1 bagel', desc: 'Everything bagel with whipped cream cheese, smoked salmon, red onion, capers and dill.', inside: 'Everything bagel, cream cheese, smoked salmon, red onion, capers, dill', allergens: ['Gluten', 'Milk', 'Fish', 'Sesame'], recipe: { bagel: 1, salmon: 40, creamcheese: 40, onion: 15, herbs: 2 }, tags: ['High protein'], extras: [] },
    { id: 'potato-hash', name: 'Breakfast Potato Hash', category: 'Breakfast', price: 260, veg: false, model: '', photo: 'breakfast-potato-hash', kcal: 610, prep: 14, size: '1 plate', desc: 'Crisp potatoes, peppers, onion and chicken sausage, topped with two fried eggs.', inside: 'Potatoes, red peppers, onion, chicken sausage, eggs, herbs', allergens: ['Egg'], recipe: { potato: 200, veg: 60, onion: 40, ham: 50, eggs: 2, oil: 25 }, tags: [], extras: ['toast', 'cheese'] },
    { id: 'crepes', name: 'Mushroom and Spinach Crêpes', category: 'Breakfast', price: 270, veg: true, model: '', photo: 'mushroom-and-spinach-crepes', kcal: 480, prep: 12, size: '2 crêpes', desc: 'Eggless crêpes folded around garlic mushrooms, spinach and melted cheese.', inside: 'Eggless crêpe batter, mushrooms, spinach, garlic, cheese sauce', allergens: ['Gluten', 'Milk'], recipe: { maida: 80, milk: 150, mushroom: 80, spinach: 50, cheese: 1, butter: 15 }, tags: ['Eggless'], extras: ['mozz'] },
    // Healthy bowls
    { id: 'yogurt-bowl', name: 'Yogurt, Fruit and Granola', category: 'Healthy bowls', price: 230, veg: true, model: '', photo: 'yogurt-with-fruit-and-granola', kcal: 380, prep: 4, size: '350 ml glass', desc: 'Thick hung curd layered with house granola, strawberries, blueberries and banana.', inside: 'Hung curd, honey, oat and nut granola, strawberries, blueberries, banana, mint', allergens: ['Milk', 'Nuts', 'Gluten'], recipe: { curd: 200, granola: 50, fruit: 80, sugar: 10 }, tags: ['High protein'], extras: ['fruit', 'granola'] },
    { id: 'overnight-oats', name: 'Overnight Oats with Berries', category: 'Healthy bowls', price: 220, veg: true, model: '', photo: 'overnight-oats-with-berries', kcal: 360, prep: 3, size: '350 ml jar', desc: 'Rolled oats and chia soaked overnight in milk, layered with fresh berries.', inside: 'Rolled oats, chia seeds, milk, honey, strawberries, raspberries, blueberries', allergens: ['Milk', 'Gluten'], recipe: { oats: 60, milk: 150, fruit: 80, sugar: 10 }, tags: [], extras: ['oat', 'fruit'] },
    { id: 'acai-bowl', name: 'Açaí Bowl', category: 'Healthy bowls', price: 390, veg: true, model: '', photo: 'acai-bowl', kcal: 420, prep: 5, size: '1 bowl', desc: 'Thick açaí and banana blend topped with granola, berries, banana, coconut and chia.', inside: 'Açaí, banana, granola, strawberries, blueberries, coconut flakes, chia seeds', allergens: ['Nuts', 'Gluten'], recipe: { acai: 100, fruit: 120, granola: 40 }, tags: ['Dairy free'], extras: ['granola', 'fruit'] },
    { id: 'porridge', name: 'Banana and Walnut Porridge', category: 'Healthy bowls', price: 210, veg: true, model: '', photo: 'banana-and-walnut-porridge', kcal: 410, prep: 7, size: '1 bowl', desc: 'Creamy oats cooked in milk, topped with banana, toasted walnuts and honey.', inside: 'Rolled oats, milk, banana, walnuts, honey, cinnamon', allergens: ['Milk', 'Gluten', 'Nuts'], recipe: { oats: 70, milk: 200, fruit: 60, nuts: 15, sugar: 10 }, tags: [], extras: ['oat', 'fruit'] },
    // South Indian
    { id: 'masala-dosa', name: 'Masala Dosa', category: 'South Indian', price: 140, veg: true, model: '', photo: 'masala-dosa', kcal: 420, prep: 10, size: '1 dosa', desc: 'Crisp golden dosa with potato masala, sambar, and coconut and tomato chutneys.', inside: 'Rice and urad dal batter, potato masala with onion and curry leaves, sambar, coconut chutney, tomato chutney', allergens: [], recipe: { batter: 180, potato: 120, onion: 30, oil: 15, sambar: 150, chutney: 60 }, tags: ['Bestseller', 'Gluten free'], extras: ['ghee', 'cheese', 'sambar', 'chutney'] },
    { id: 'idli', name: 'Idli Sambar', category: 'South Indian', price: 110, veg: true, model: '', photo: 'idli-with-sambar', kcal: 300, prep: 5, size: '3 pieces', from: '07:00', to: '12:00', desc: 'Three soft steamed rice cakes with hot sambar and coconut chutney.', inside: 'Rice and urad dal batter, sambar with lentils and vegetables, coconut chutney', allergens: [], recipe: { batter: 200, sambar: 150, chutney: 50 }, tags: ['Gluten free'], extras: ['vada', 'sambar', 'chutney'] },
    { id: 'medu-vada', name: 'Medu Vada', category: 'South Indian', price: 120, veg: true, model: '', photo: 'medu-vada-with-coconut-chutney', kcal: 380, prep: 8, size: '3 pieces', from: '07:00', to: '12:00', desc: 'Crisp lentil doughnuts with black pepper and curry leaves, with sambar and coconut chutney.', inside: 'Urad dal, black pepper, green chilli, curry leaves, ginger, sambar, coconut chutney', allergens: [], recipe: { batter: 150, oil: 40, sambar: 150, chutney: 60 }, tags: ['Gluten free'], extras: ['sambar', 'chutney'] },
    { id: 'uttapam', name: 'Onion Uttapam', category: 'South Indian', price: 150, veg: true, model: '', photo: 'onion-uttapam', kcal: 400, prep: 10, size: '1 uttapam', desc: 'Thick, soft dosa topped with onion, tomato, green chilli and coriander.', inside: 'Rice and urad dal batter, onion, tomato, green chilli, coriander, sambar, chutney', allergens: [], recipe: { batter: 200, onion: 60, veg: 30, oil: 15, sambar: 150, chutney: 50 }, tags: ['Gluten free'], extras: ['ghee', 'cheese', 'sambar'] },
    { id: 'upma', name: 'Rava Upma', category: 'South Indian', price: 110, veg: true, model: '', photo: 'rava-upma', kcal: 340, prep: 6, size: '1 bowl', from: '07:00', to: '12:00', desc: 'Roasted semolina cooked with vegetables, cashews and curry leaves, finished with ghee.', inside: 'Semolina, carrot, peas, onion, cashews, curry leaves, mustard seeds, ghee', allergens: ['Gluten', 'Nuts', 'Milk'], recipe: { rava: 90, veg: 50, nuts: 10, butter: 10, oil: 10, chutney: 40 }, tags: [], extras: ['ghee', 'chutney'] },
    // Indian classics
    { id: 'poha', name: 'Kanda Poha', category: 'Indian classics', price: 110, veg: true, model: '', photo: 'poha-with-peanuts', kcal: 320, prep: 6, size: '1 bowl', from: '07:00', to: '12:00', desc: 'Flattened rice with onion, turmeric, peanuts and curry leaves, finished with lemon and coriander.', inside: 'Poha, onion, peanuts, turmeric, mustard seeds, curry leaves, green chilli, lemon, coriander', allergens: ['Peanuts'], recipe: { poha: 90, onion: 40, peanuts: 20, oil: 15, herbs: 2 }, tags: ['Gluten free'], extras: ['sev'] },
    { id: 'sabudana', name: 'Sabudana Khichdi', category: 'Indian classics', price: 130, veg: true, model: '', photo: 'sabudana-khichdi', kcal: 420, prep: 8, size: '1 bowl', desc: 'Soft tapioca pearls tossed with potato, roasted peanuts, cumin and green chilli.', inside: 'Sabudana, potato, peanuts, cumin, green chilli, ghee, lemon, coriander', allergens: ['Peanuts', 'Milk'], recipe: { sabudana: 120, potato: 60, peanuts: 30, butter: 10, herbs: 2 }, tags: ['Fasting friendly', 'Gluten free'], extras: ['curd'] },
    { id: 'aloo-paratha', name: 'Aloo Paratha', category: 'Indian classics', price: 160, veg: true, model: '', photo: 'aloo-paratha-with-curd-and-pickle', kcal: 520, prep: 12, size: '2 parathas', desc: 'Whole-wheat flatbread stuffed with spiced potato, with white butter, curd and pickle.', inside: 'Wheat flour, spiced potato, white butter, curd, mango pickle', allergens: ['Gluten', 'Milk'], recipe: { atta: 150, potato: 150, butter: 20, curd: 80, herbs: 3 }, tags: [], extras: ['butter', 'curd'] },
    { id: 'chole-bhature', name: 'Chole Bhature', category: 'Indian classics', price: 190, veg: true, model: '', photo: 'chole-bhature', kcal: 760, prep: 12, size: '2 bhature', desc: 'Spicy Punjabi chickpea curry with two puffed bhature, onion, lemon and green chilli.', inside: 'Chickpeas, onion, tomato, chole masala, bhature, onion, lemon, green chilli', allergens: ['Gluten', 'Milk'], recipe: { chana: 180, maida: 150, curd: 30, oil: 60, onion: 30 }, tags: ['Spicy'], extras: ['bhatura', 'curd'] },
    { id: 'puri-bhaji', name: 'Puri Bhaji', category: 'Indian classics', price: 150, veg: true, model: '', photo: 'puri-bhaji', kcal: 620, prep: 10, size: '4 puris', from: '07:00', to: '12:00', desc: 'Four puffed whole-wheat puris with a mild potato bhaji.', inside: 'Wheat flour puris, potato bhaji with turmeric, mustard seeds and curry leaves', allergens: ['Gluten'], recipe: { atta: 120, potato: 180, oil: 60, onion: 20 }, tags: [], extras: ['puri', 'curd'] },
    // Sandwiches & wraps
    { id: 'chicken-club', name: 'Chicken Club Sandwich', category: 'Sandwiches & wraps', price: 290, veg: false, model: '', photo: 'club-sandwich', kcal: 640, prep: 12, size: '3 layers', desc: 'Toasted triple-decker with grilled chicken, chicken ham, egg, cheese, lettuce and tomato.', inside: 'White bread, grilled chicken, chicken ham, egg, cheese, lettuce, tomato, mayonnaise', allergens: ['Gluten', 'Egg', 'Milk'], recipe: { bread: 3, chicken: 100, ham: 30, eggs: 1, cheese: 1, lettuce: 20, tomato: 40, butter: 10 }, tags: ['High protein'], extras: ['fries', 'cheese'] },
    { id: 'grilled-cheese', name: 'Grilled Cheese Sandwich', category: 'Sandwiches & wraps', price: 190, veg: true, model: '', photo: 'grilled-cheese-sandwich', kcal: 520, prep: 8, size: '2 halves', desc: 'Golden buttered sourdough with molten cheddar and mozzarella.', inside: 'Sourdough, cheddar, mozzarella, butter', allergens: ['Gluten', 'Milk'], recipe: { bread: 2, cheese: 2, mozzarella: 40, butter: 15 }, tags: [], extras: ['fries', 'cheese'] },
    { id: 'panini', name: 'Tomato and Mozzarella Panini', category: 'Sandwiches & wraps', price: 240, veg: true, model: '', photo: 'tomato-and-mozzarella-panini', kcal: 480, prep: 9, size: '1 panini', desc: 'Pressed ciabatta with fresh mozzarella, tomato, basil and a swipe of pesto.', inside: 'Ciabatta, fresh mozzarella, tomato, basil, pesto', allergens: ['Gluten', 'Milk', 'Nuts'], recipe: { ciabatta: 1, mozzarella: 60, tomato: 60, pesto: 15 }, tags: [], extras: ['fries', 'mozz'] },
    { id: 'bombay-sandwich', name: 'Bombay Vegetable Sandwich', category: 'Sandwiches & wraps', price: 140, veg: true, model: '', photo: 'bombay-vegetable-sandwich-with-green-chutney', kcal: 380, prep: 7, size: '2 halves', desc: 'Grilled Mumbai-style sandwich with green chutney, potato, cucumber, tomato and onion.', inside: 'White bread, butter, green chutney, boiled potato, cucumber, tomato, onion, sandwich masala', allergens: ['Gluten', 'Milk'], recipe: { bread: 3, potato: 80, veg: 60, chutney: 30, butter: 15 }, tags: ['Bestseller'], extras: ['cheese', 'fries'] },
    { id: 'chilli-cheese-toast', name: 'Chilli Cheese Toast', category: 'Sandwiches & wraps', price: 160, veg: true, model: '', photo: 'chilli-cheese-toast', kcal: 420, prep: 7, size: '2 halves', desc: 'Open toast loaded with cheese, green chilli, capsicum, onion and chilli flakes.', inside: 'Bread, cheese, mozzarella, green chilli, capsicum, onion, chilli flakes, butter', allergens: ['Gluten', 'Milk'], recipe: { bread: 2, cheese: 1, mozzarella: 30, veg: 30, butter: 10 }, tags: ['Spicy'], extras: ['mozz'] },
    { id: 'corn-sandwich', name: 'Corn and Cheese Sandwich', category: 'Sandwiches & wraps', price: 170, veg: true, model: '', photo: 'corn-and-cheese-grilled-sandwich', kcal: 450, prep: 8, size: '2 halves', desc: 'Grilled sandwich with sweet corn in a creamy cheese filling.', inside: 'Bread, sweet corn, mozzarella, white sauce, black pepper, butter', allergens: ['Gluten', 'Milk'], recipe: { bread: 2, sweetcorn: 60, mozzarella: 40, butter: 15 }, tags: [], extras: ['cheese', 'fries'] },
    { id: 'paneer-sandwich', name: 'Paneer Tikka Sandwich', category: 'Sandwiches & wraps', price: 220, veg: true, model: '', photo: 'paneer-tikka-sandwich', kcal: 510, prep: 10, size: '2 halves', desc: 'Tandoori paneer with peppers and onion, grilled with mint mayo.', inside: 'Bread, tandoori-spiced paneer, capsicum, onion, eggless mint mayonnaise, butter', allergens: ['Gluten', 'Milk'], recipe: { bread: 2, paneer: 80, veg: 40, curd: 20, butter: 10 }, tags: ['High protein'], extras: ['cheese', 'fries'] },
    { id: 'focaccia', name: 'Pesto Mozzarella Focaccia', category: 'Sandwiches & wraps', price: 260, veg: true, model: '', photo: 'pesto-and-mozzarella-focaccia', kcal: 560, prep: 8, size: '1 sandwich', desc: 'Rosemary focaccia with basil pesto, mozzarella, sun-dried tomato and rocket.', inside: 'Rosemary focaccia, basil pesto, mozzarella, sun-dried tomato, rocket', allergens: ['Gluten', 'Milk', 'Nuts'], recipe: { ciabatta: 1, pesto: 20, mozzarella: 50, tomato: 30, lettuce: 15 }, tags: [], extras: ['mozz'] },
    { id: 'veg-wrap', name: 'Grilled Vegetable Wrap', category: 'Sandwiches & wraps', price: 220, veg: true, model: '', photo: 'grilled-vegetable-wrap', kcal: 440, prep: 9, size: '2 halves', desc: 'Char-grilled zucchini, peppers, aubergine and onion with hummus in a toasted tortilla.', inside: 'Wheat tortilla, zucchini, peppers, aubergine, red onion, hummus, greens', allergens: ['Gluten', 'Sesame'], recipe: { tortilla: 1, veg: 150, chana: 40, oil: 10, lettuce: 20 }, tags: ['Dairy free'], extras: ['paneer', 'cheese', 'fries'] },
    { id: 'falafel', name: 'Falafel Pita', category: 'Sandwiches & wraps', price: 240, veg: true, model: '', photo: 'falafel-pita', kcal: 520, prep: 10, size: '1 pita', desc: 'Warm pita stuffed with crisp falafel, hummus, salad and tahini.', inside: 'Pita, chickpea falafel, hummus, tahini, cucumber, tomato, red onion, lettuce', allergens: ['Gluten', 'Sesame'], recipe: { pita: 1, falafel: 100, chana: 50, veg: 60, lettuce: 20, oil: 30 }, tags: ['Dairy free'], extras: ['fries'] },
    { id: 'egg-roll', name: 'Egg Kathi Roll', category: 'Sandwiches & wraps', price: 170, veg: false, model: '', photo: 'egg-kathi-roll', kcal: 480, prep: 9, size: '1 roll', desc: 'Flaky paratha cooked with egg and rolled with onion, peppers and green chutney.', inside: 'Paratha, egg, onion, capsicum, green chutney, chaat masala', allergens: ['Gluten', 'Egg'], recipe: { atta: 100, eggs: 2, onion: 40, veg: 30, chutney: 20, oil: 15 }, tags: ['Contains egg'], extras: ['cheese', 'chicken'] },
    { id: 'frankie', name: 'Vegetable Frankie', category: 'Sandwiches & wraps', price: 150, veg: true, model: '', photo: 'vegetable-frankie', kcal: 430, prep: 8, size: '1 roll', desc: 'Mumbai-style roll with spiced potato, vegetables, onion and frankie masala.', inside: 'Wheat roti, spiced potato and vegetables, cabbage, onion, frankie masala, green chutney', allergens: ['Gluten'], recipe: { atta: 100, potato: 100, veg: 60, onion: 30, chutney: 20, oil: 15 }, tags: [], extras: ['cheese', 'paneer'] },
    { id: 'quesadilla', name: 'Chicken Quesadilla', category: 'Sandwiches & wraps', price: 290, veg: false, model: '', photo: 'chicken-quesadilla', kcal: 610, prep: 11, size: '4 wedges', desc: 'Grilled tortilla with spiced chicken, peppers and melted cheese, with salsa and sour cream.', inside: 'Wheat tortillas, chicken, peppers, cheddar, mozzarella, tomato salsa, sour cream', allergens: ['Gluten', 'Milk'], recipe: { tortilla: 2, chicken: 100, veg: 50, cheese: 1, mozzarella: 40, curd: 30, tomato: 40 }, tags: ['High protein'], extras: ['mozz', 'fries'] },
    // Mains
    { id: 'margherita', name: 'Margherita Pizza', category: 'Mains', price: 340, veg: true, model: 'margherita', photo: 'margherita-pizza', kcal: 780, prep: 16, size: '10 inch', from: '12:00', to: '23:00', desc: 'Hand-stretched base, slow-cooked tomato sauce, mozzarella, basil.', inside: 'Hand-stretched dough, tomato sauce, mozzarella, basil', allergens: ['Gluten', 'Milk'], recipe: { 'pizza-dough': 1, mozzarella: 120, tomato: 120, herbs: 3 }, tags: [], extras: ['mozz', 'chilli'] },
    { id: 'pesto-pasta', name: 'Basil Pesto Spaghetti', category: 'Mains', price: 340, veg: true, model: '', photo: 'pesto-pasta', kcal: 610, prep: 14, size: '1 bowl', from: '12:00', to: '23:00', desc: 'Spaghetti tossed in basil pesto with roasted cherry tomatoes and parmesan.', inside: 'Spaghetti, basil pesto (basil, cashew, garlic, olive oil), cherry tomatoes, parmesan', allergens: ['Gluten', 'Milk', 'Nuts'], recipe: { pasta: 120, pesto: 40, tomato: 40, mozzarella: 10 }, tags: [], extras: ['mozz', 'garlic'] },
    { id: 'mac-cheese', name: 'Baked Mac and Cheese', category: 'Mains', price: 300, veg: true, model: '', photo: 'macaroni-and-cheese', kcal: 720, prep: 14, size: '1 bowl', from: '12:00', to: '23:00', desc: 'Macaroni in a rich three-cheese sauce, baked with a crisp golden crumb.', inside: 'Macaroni, cheddar, mozzarella, milk, butter, breadcrumbs', allergens: ['Gluten', 'Milk'], recipe: { pasta: 120, cheese: 2, mozzarella: 50, milk: 150, butter: 15 }, tags: [], extras: ['garlic'] },
    { id: 'lasagne', name: 'Spinach and Ricotta Lasagne', category: 'Mains', price: 380, veg: true, model: '', photo: 'spinach-and-ricotta-lasagne', kcal: 680, prep: 12, size: '1 portion', from: '12:00', to: '23:00', desc: 'Layers of pasta, spinach, ricotta and tomato sauce under bubbling mozzarella.', inside: 'Lasagne sheets, spinach, ricotta, tomato sauce, mozzarella, basil', allergens: ['Gluten', 'Milk'], recipe: { lasagne: 1 }, tags: [], extras: ['garlic'] },
    { id: 'risotto', name: 'Wild Mushroom Risotto', category: 'Mains', price: 380, veg: true, model: '', photo: 'mushroom-risotto', kcal: 560, prep: 18, size: '1 bowl', from: '12:00', to: '23:00', desc: 'Slow-stirred arborio rice with mushrooms, butter and parmesan.', inside: 'Arborio rice, button and shiitake mushrooms, onion, garlic, butter, parmesan, parsley', allergens: ['Milk'], recipe: { rice: 100, mushroom: 100, butter: 20, mozzarella: 15, onion: 30 }, tags: ['Gluten free'], extras: ['garlic'] },
    // Soups & salads
    { id: 'tomato-soup', name: 'Tomato Basil Soup', category: 'Soups & salads', price: 160, veg: true, model: '', photo: 'tomato-soup', kcal: 210, prep: 6, size: '300 ml', desc: 'Roasted tomato soup with basil and a swirl of cream.', inside: 'Roasted tomatoes, onion, garlic, basil, cream, butter', allergens: ['Milk'], recipe: { tomato: 300, cream: 20, butter: 10, herbs: 2 }, tags: [], extras: ['garlic'] },
    { id: 'mushroom-soup', name: 'Cream of Mushroom Soup', category: 'Soups & salads', price: 180, veg: true, model: '', photo: 'cream-of-mushroom-soup', kcal: 260, prep: 7, size: '300 ml', desc: 'Velvety mushroom soup with thyme, black pepper and a swirl of cream.', inside: 'Mushrooms, onion, garlic, thyme, milk, cream, butter, flour', allergens: ['Milk', 'Gluten'], recipe: { mushroom: 120, milk: 150, cream: 30, butter: 15, onion: 30 }, tags: [], extras: ['garlic'] },
    { id: 'caesar-salad', name: 'Chicken Caesar Salad', category: 'Soups & salads', price: 320, veg: false, model: '', photo: 'caesar-salad', kcal: 470, prep: 9, size: '1 bowl', desc: 'Crisp romaine, grilled chicken, garlic croutons and parmesan in a creamy Caesar dressing.', inside: 'Romaine lettuce, grilled chicken, croutons, parmesan, Caesar dressing (egg, garlic, lemon)', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { lettuce: 120, chicken: 100, bread: 1, mozzarella: 15, eggs: 1 }, tags: ['High protein'], extras: ['avo', 'poached'] },
    { id: 'hummus', name: 'Hummus with Warm Pita', category: 'Soups & salads', price: 220, veg: true, model: '', photo: 'hummus-with-warm-pita', kcal: 480, prep: 6, size: '1 bowl, 4 wedges', desc: 'Silky chickpea hummus with olive oil and paprika, with warm pita wedges.', inside: 'Chickpeas, tahini, lemon, garlic, olive oil, paprika, pita', allergens: ['Gluten', 'Sesame'], recipe: { chana: 150, pita: 2, oil: 20, herbs: 2 }, tags: ['Dairy free'], extras: ['pita'] },
    // Street food
    { id: 'vada-pav', name: 'Vada Pav', category: 'Street food', price: 70, veg: true, model: '', photo: 'vada-pav', kcal: 300, prep: 5, size: '1 piece', desc: 'Spiced potato vada in a soft pav with garlic chutney, green chutney and a fried chilli.', inside: 'Pav, potato vada in gram-flour batter, dry garlic chutney, green chutney, fried green chilli', allergens: ['Gluten'], recipe: { pav: 1, potato: 100, besan: 30, oil: 40, chutney: 20 }, tags: ['Bestseller', 'Spicy'], extras: ['cheese'] },
    { id: 'dabeli', name: 'Kutchi Dabeli', category: 'Street food', price: 80, veg: true, model: '', photo: 'dabeli', kcal: 340, prep: 6, size: '1 piece', desc: 'Sweet and spicy potato in a buttered pav, with pomegranate, masala peanuts and sev.', inside: 'Pav, dabeli-spiced potato, tamarind chutney, garlic chutney, pomegranate, masala peanuts, sev, onion', allergens: ['Gluten', 'Peanuts', 'Milk'], recipe: { pav: 1, potato: 90, peanuts: 15, chutney: 25, chaat: 10, fruit: 10, butter: 10 }, tags: [], extras: ['cheese'] },
    { id: 'pav-bhaji', name: 'Pav Bhaji', category: 'Street food', price: 180, was: 200, veg: true, model: '', photo: 'pav-bhaji', kcal: 610, prep: 10, size: '2 pav', desc: 'Buttery mashed vegetable bhaji with two toasted pav, onion and lemon.', inside: 'Potato, tomato, peas, capsicum, cauliflower, pav bhaji masala, butter, pav, onion, lemon', allergens: ['Gluten', 'Milk'], recipe: { veg: 200, potato: 100, butter: 30, pav: 2, onion: 30 }, tags: ['Bestseller'], extras: ['pav', 'butter', 'cheese'] },
    { id: 'kheema-pav', name: 'Kheema Pav', category: 'Street food', price: 260, veg: false, model: '', photo: 'kheema-pav', kcal: 640, prep: 10, size: '2 pav', desc: 'Irani café-style mutton kheema with green peas, two buttered pav, onion and lemon.', inside: 'Mutton mince, green peas, onion, tomato, ginger, garlic, garam masala, pav, butter', allergens: ['Gluten', 'Milk'], recipe: { mince: 110, onion: 40, tomato: 50, pav: 2, butter: 15, oil: 10 }, tags: ['Spicy'], extras: ['pav', 'egg'] },
    { id: 'bun-maska', name: 'Bun Maska', category: 'Street food', price: 80, veg: true, model: '', photo: 'bun-maska', kcal: 330, prep: 3, size: '1 bun', desc: 'Soft Irani bun with a thick layer of salted butter. Best with a cutting chai.', inside: 'Soft milk bun, salted butter', allergens: ['Gluten', 'Milk'], recipe: { buns: 1, butter: 25 }, tags: [], extras: ['jamside'] },
    { id: 'samosa-chaat', name: 'Samosa Chaat', category: 'Street food', price: 120, veg: true, model: '', photo: 'samosa-chaat', kcal: 520, prep: 6, size: '1 bowl', desc: 'Crushed samosa topped with chole, curd, tamarind and mint chutneys, onion and sev.', inside: 'Samosa, chickpea curry, curd, tamarind chutney, mint chutney, onion, tomato, sev, coriander', allergens: ['Gluten', 'Milk'], recipe: { samosa: 2, chana: 80, curd: 60, chutney: 40, chaat: 15, onion: 20 }, tags: ['Spicy'], extras: ['curd'] },
    { id: 'papdi-chaat', name: 'Papdi Chaat', category: 'Street food', price: 110, veg: true, model: '', photo: 'papdi-chaat', kcal: 380, prep: 6, size: '1 plate', desc: 'Crisp papdi with potato, chickpeas, sweet curd and chutneys, finished with sev.', inside: 'Papdi, potato, chickpeas, sweet curd, tamarind chutney, mint chutney, sev, pomegranate, chaat masala', allergens: ['Gluten', 'Milk'], recipe: { chaat: 60, potato: 50, chana: 40, curd: 80, chutney: 40 }, tags: [], extras: [] },
    { id: 'bhel', name: 'Bhel Puri', category: 'Street food', price: 90, veg: true, model: '', photo: 'bhel-puri', kcal: 300, prep: 5, size: '1 bowl', desc: 'Puffed rice tossed with onion, tomato, potato, chutneys and sev, with a crisp puri.', inside: 'Puffed rice, sev, onion, tomato, potato, peanuts, tamarind and green chutneys, coriander, puri', allergens: ['Gluten', 'Peanuts'], recipe: { chaat: 80, onion: 30, tomato: 30, potato: 40, peanuts: 10, chutney: 30 }, tags: ['Dairy free'], extras: [] },
    { id: 'sev-puri', name: 'Sev Puri', category: 'Street food', price: 100, veg: true, model: '', photo: 'sev-puri', kcal: 320, prep: 6, size: '6 pieces', desc: 'Flat puris topped with potato, onion, chutneys and a heap of sev.', inside: 'Flat puris, potato, onion, tomato, tamarind chutney, green chutney, garlic chutney, sev, coriander', allergens: ['Gluten'], recipe: { chaat: 70, potato: 50, onion: 20, tomato: 20, chutney: 40 }, tags: [], extras: [] },
    { id: 'dahi-puri', name: 'Dahi Puri', category: 'Street food', price: 110, veg: true, model: '', photo: 'dahi-puri', kcal: 340, prep: 6, size: '6 pieces', desc: 'Crisp puris filled with potato and chutneys, topped with chilled sweet curd, sev and pomegranate.', inside: 'Puri shells, potato, sweet curd, tamarind chutney, green chutney, sev, pomegranate, coriander', allergens: ['Gluten', 'Milk'], recipe: { chaat: 60, potato: 50, curd: 100, chutney: 40 }, tags: [], extras: [] },
    // Snacks
    { id: 'fries', name: 'French Fries', category: 'Snacks', price: 150, was: 170, veg: true, model: 'fries', photo: 'french-fries', kcal: 410, prep: 8, size: '1 bowl', desc: 'Double-fried, with sea salt and herbs and a chipotle mayo dip.', inside: 'Potatoes, sea salt, herbs, eggless chipotle mayo', allergens: ['Milk'], recipe: { potato: 220, oil: 60, herbs: 3 }, tags: [], extras: ['peri', 'cheesesauce'] },
    { id: 'wedges', name: 'Potato Wedges', category: 'Snacks', price: 170, veg: true, model: '', photo: 'potato-wedges-with-sour-cream', kcal: 450, prep: 10, size: '1 bowl', desc: 'Skin-on wedges, crisp and seasoned, with a sour cream and chive dip.', inside: 'Potatoes, herb and spice seasoning, sour cream and chive dip', allergens: ['Milk'], recipe: { potato: 250, oil: 50, curd: 40, herbs: 3 }, tags: [], extras: ['peri', 'cheesesauce'] },
    { id: 'onion-pakora', name: 'Onion Pakora', category: 'Snacks', price: 110, veg: true, model: '', photo: 'onion-pakora', kcal: 390, prep: 8, size: '1 plate', desc: 'Crisp onion fritters in spiced gram-flour batter, with mint chutney.', inside: 'Onion, gram flour, ajwain, green chilli, coriander, mint chutney', allergens: [], recipe: { onion: 150, besan: 70, oil: 50, chutney: 30 }, tags: [], extras: ['chutney'] },
    { id: 'paneer-pakora', name: 'Paneer Pakora', category: 'Snacks', price: 170, veg: true, model: '', photo: 'paneer-pakora', kcal: 460, prep: 9, size: '6 pieces', desc: 'Paneer in spiced gram-flour batter, fried crisp, with mint chutney and onion rings.', inside: 'Paneer, gram flour, chaat masala, mint chutney, onion', allergens: ['Milk'], recipe: { paneer: 120, besan: 60, oil: 50, chutney: 30, onion: 20 }, tags: ['High protein'], extras: ['chutney'] },
    { id: 'cutlet', name: 'Vegetable Cutlet', category: 'Snacks', price: 120, veg: true, model: '', photo: 'vegetable-cutlet', kcal: 360, prep: 8, size: '2 pieces', desc: 'Crumbed patties of potato, carrot, peas and beans, fried golden, with green chutney.', inside: 'Potato, carrot, peas, beans, breadcrumbs, spices, green chutney', allergens: ['Gluten'], recipe: { cutlet: 2, oil: 30, chutney: 20 }, tags: [], extras: ['chutney'] },
    { id: 'veg-puff', name: 'Vegetable Puff', category: 'Snacks', price: 60, veg: true, model: '', photo: 'vegetable-puff', kcal: 290, prep: 3, size: '1 piece', desc: 'Flaky bakery puff filled with spiced mixed vegetables.', inside: 'Eggless puff pastry, potato, carrot, peas, onion, spices', allergens: ['Gluten', 'Milk'], recipe: { puff: 1 }, tags: ['Eggless'], extras: [] },
    { id: 'maggi', name: 'Masala Maggi', category: 'Snacks', price: 110, veg: true, model: '', photo: 'masala-maggi-noodles', kcal: 420, prep: 7, size: '1 bowl', desc: 'Instant noodles cooked with vegetables, masala and a knob of butter.', inside: 'Instant noodles, onion, tomato, capsicum, peas, carrot, masala, butter, coriander', allergens: ['Gluten', 'Milk'], recipe: { noodles: 1, veg: 50, butter: 10, herbs: 2 }, tags: [], extras: ['cheese'] },
    { id: 'empanada', name: 'Chicken Empanadas', category: 'Snacks', price: 220, veg: false, model: '', photo: 'chicken-empanada', kcal: 520, prep: 4, size: '2 pieces', desc: 'Golden baked pastries filled with spiced shredded chicken, peppers and onion.', inside: 'Shortcrust pastry, chicken, peppers, onion, paprika, cumin, egg wash', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { empanada: 2 }, tags: [], extras: [] },
    // Bakery
    { id: 'croissant', name: 'Butter Croissant', category: 'Bakery', price: 140, veg: true, model: 'croissant', photo: 'butter-croissant', kcal: 270, prep: 3, size: '1 piece', desc: 'Laminated for 72 hours and baked fresh every morning.', inside: 'Butter-laminated dough, baked in-house', allergens: ['Gluten', 'Milk'], recipe: { 'croissant-dough': 1, butter: 5 }, tags: [], extras: ['jam', 'chocfill'] },
    { id: 'choc-croissant', name: 'Chocolate Croissant', category: 'Bakery', price: 170, veg: true, model: '', photo: 'chocolate-croissant', kcal: 340, prep: 3, size: '1 piece', desc: 'Buttery laminated pastry baked around two batons of dark chocolate.', inside: 'Butter-laminated dough, dark chocolate', allergens: ['Gluten', 'Milk', 'Soy'], recipe: { 'choc-croissant': 1 }, tags: [], extras: [] },
    { id: 'cinnamon-roll', name: 'Cinnamon Roll', category: 'Bakery', price: 160, veg: true, model: '', photo: 'cinnamon-roll', kcal: 420, prep: 3, size: '1 piece', desc: 'Soft swirled bun with brown sugar and cinnamon, under a cream cheese glaze.', inside: 'Eggless sweet dough, butter, brown sugar, cinnamon, cream cheese glaze', allergens: ['Gluten', 'Milk'], recipe: { 'cinnamon-roll': 1 }, tags: ['Eggless'], extras: [] },
    { id: 'muffin', name: 'Blueberry Muffin', category: 'Bakery', price: 120, veg: true, model: 'blueberryMuffin', photo: 'blueberry-muffin', kcal: 340, prep: 2, size: '1 piece', desc: 'Eggless, packed with blueberries, crunchy sugar top.', inside: 'Eggless batter, blueberries, sugar crumble', allergens: ['Gluten', 'Milk'], recipe: { 'muffin-mix': 110, blueberry: 25 }, tags: ['Eggless'], extras: ['scoop'] },
    { id: 'banana-bread', name: 'Banana Bread', category: 'Bakery', price: 130, veg: true, model: '', photo: 'banana-bread', kcal: 310, prep: 2, size: '1 thick slice', desc: 'Moist banana loaf with a caramelised top, served warm with butter.', inside: 'Ripe banana, flour, brown sugar, butter, cinnamon', allergens: ['Gluten', 'Milk'], recipe: { 'banana-bread': 1, butter: 10 }, tags: ['Eggless'], extras: ['scoop'] },
    { id: 'cookie', name: 'Chocolate Chip Cookie', category: 'Bakery', price: 90, veg: true, model: '', photo: 'chocolate-chip-cookie', kcal: 260, prep: 1, size: '1 large cookie', desc: 'Big, chewy cookie with crisp edges and pools of dark chocolate.', inside: 'Flour, butter, brown sugar, dark chocolate chunks', allergens: ['Gluten', 'Milk', 'Soy'], recipe: { cookie: 1 }, tags: ['Eggless'], extras: ['scoop'] },
    { id: 'walnut-brownie', name: 'Walnut Brownie', category: 'Bakery', price: 130, veg: true, model: '', photo: 'chocolate-brownie', kcal: 380, prep: 1, size: '1 piece', desc: 'Dense, fudgy chocolate brownie with toasted walnuts and a crackly top.', inside: 'Dark chocolate, butter, sugar, flour, walnuts', allergens: ['Gluten', 'Milk', 'Nuts'], recipe: { brownie: 1 }, tags: ['Eggless'], extras: ['scoop', 'chocsauce'] },
    { id: 'biscotti', name: 'Almond Biscotti', category: 'Bakery', price: 120, veg: false, model: '', photo: 'almond-biscotti', kcal: 280, prep: 1, size: '3 pieces', desc: 'Twice-baked almond biscuits, crisp and made for dunking in coffee.', inside: 'Flour, almonds, sugar, egg, vanilla', allergens: ['Gluten', 'Nuts', 'Egg'], recipe: { biscotti: 3 }, tags: ['Contains egg'], extras: [] },
    { id: 'macaroons', name: 'Coconut Macaroons', category: 'Bakery', price: 120, veg: false, model: '', photo: 'coconut-macaroon', kcal: 300, prep: 1, size: '3 pieces', desc: 'Golden toasted coconut macaroons, crisp outside and chewy inside.', inside: 'Desiccated coconut, egg white, sugar, vanilla', allergens: ['Egg'], recipe: { macaroon: 3 }, tags: ['Contains egg', 'Gluten free'], extras: [] },
    { id: 'scone', name: 'Scone with Jam and Cream', category: 'Bakery', price: 160, veg: true, model: '', photo: 'scone-with-jam-and-cream', kcal: 450, prep: 3, size: '1 scone', desc: 'Warm raisin scone, split and filled with strawberry jam and thick cream.', inside: 'Eggless scone with raisins, strawberry jam, whipped cream', allergens: ['Gluten', 'Milk'], recipe: { scone: 1, cream: 30, fruit: 20 }, tags: ['Eggless'], extras: [] },
    { id: 'quiche', name: 'Spinach and Cheese Quiche', category: 'Bakery', price: 190, veg: false, model: '', photo: 'spinach-and-cheese-quiche', kcal: 420, prep: 4, size: '1 slice', desc: 'Buttery shortcrust filled with spinach, cheese and a silky egg custard.', inside: 'Shortcrust pastry, eggs, cream, spinach, cheddar', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { quiche: 1 }, tags: ['Contains egg'], extras: [] },
    // Desserts
    { id: 'cheesecake', name: 'Baked New York Cheesecake', category: 'Desserts', price: 280, veg: false, model: '', photo: 'baked-cheesecake', kcal: 460, prep: 2, size: '1 slice', desc: 'Rich, creamy baked cheesecake on a buttery biscuit base.', inside: 'Cream cheese, eggs, sugar, cream, vanilla, biscuit base', allergens: ['Milk', 'Egg', 'Gluten'], recipe: { cheesecake: 1 }, tags: ['Contains egg'], extras: [] },
    { id: 'tiramisu', name: 'Tiramisu', category: 'Desserts', price: 320, was: 350, veg: false, model: '', photo: 'tiramisu', kcal: 450, prep: 2, size: '1 portion', desc: 'Espresso-soaked sponge fingers layered with mascarpone cream and cocoa. No alcohol.', inside: 'Sponge fingers, espresso, mascarpone, egg, sugar, cocoa', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { tiramisu: 1 }, tags: ['Contains egg', 'Bestseller'], extras: [] },
    { id: 'carrot-cake', name: 'Carrot Walnut Cake', category: 'Desserts', price: 220, veg: true, model: '', photo: 'carrot-cake', kcal: 450, prep: 2, size: '1 slice', desc: 'Spiced carrot and walnut sponge with cream cheese frosting.', inside: 'Eggless carrot sponge, walnuts, cinnamon, cream cheese frosting', allergens: ['Gluten', 'Milk', 'Nuts'], recipe: { 'carrot-cake': 1 }, tags: ['Eggless'], extras: [] },
    { id: 'lemon-cake', name: 'Lemon Drizzle Cake', category: 'Desserts', price: 180, veg: true, model: '', photo: 'lemon-drizzle-cake', kcal: 380, prep: 2, size: '1 slice', desc: 'Light lemon sponge soaked in lemon syrup and finished with a sharp icing.', inside: 'Eggless sponge, lemon zest, lemon syrup, icing', allergens: ['Gluten', 'Milk'], recipe: { 'lemon-cake': 1 }, tags: ['Eggless'], extras: [] },
    { id: 'raspberry-tart', name: 'Raspberry Tart', category: 'Desserts', price: 260, veg: false, model: '', photo: 'raspberry-tart', kcal: 360, prep: 2, size: '1 tart', desc: 'Crisp sweet pastry, vanilla custard and fresh raspberries.', inside: 'Sweet shortcrust, vanilla custard (egg, milk), raspberries, mint', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { tart: 1 }, tags: ['Contains egg'], extras: [] },
    { id: 'mousse', name: 'Dark Chocolate Mousse', category: 'Desserts', price: 220, veg: true, model: '', photo: 'chocolate-mousse', kcal: 410, prep: 2, size: '1 glass', desc: 'Airy dark chocolate mousse with whipped cream, chocolate shavings and a raspberry.', inside: 'Dark chocolate, cream, sugar, raspberry', allergens: ['Milk', 'Soy'], recipe: { mousse: 1 }, tags: ['Eggless'], extras: [] },
    { id: 'panna-cotta', name: 'Mango Panna Cotta', category: 'Desserts', price: 220, veg: true, model: '', photo: 'mango-panna-cotta', kcal: 330, prep: 2, size: '1 portion', desc: 'Vanilla cream set with agar, topped with fresh mango and mango coulis.', inside: 'Cream, milk, vanilla, agar-agar, mango, mango coulis', allergens: ['Milk'], recipe: { pannacotta: 1 }, tags: ['Eggless'], extras: [] },
    { id: 'eclair', name: 'Chocolate Éclair', category: 'Desserts', price: 150, veg: false, model: '', photo: 'chocolate-eclair', kcal: 300, prep: 1, size: '1 piece', desc: 'Choux pastry filled with chocolate cream and dipped in dark chocolate.', inside: 'Choux pastry (egg), chocolate cream, dark chocolate glaze', allergens: ['Gluten', 'Milk', 'Egg'], recipe: { eclair: 1 }, tags: ['Contains egg'], extras: [] },
    { id: 'toffee-pudding', name: 'Sticky Toffee Pudding', category: 'Desserts', price: 260, veg: false, model: '', photo: 'sticky-toffee-pudding', kcal: 590, prep: 4, size: '1 portion', desc: 'Warm date sponge in toffee sauce with a scoop of vanilla ice cream.', inside: 'Date sponge (egg), toffee sauce, vanilla ice cream, pecans', allergens: ['Gluten', 'Milk', 'Egg', 'Nuts'], recipe: { toffee: 1, icecream: 50 }, tags: ['Contains egg'], extras: ['scoop'] },
    { id: 'apple-crumble', name: 'Apple Crumble', category: 'Desserts', price: 240, veg: true, model: '', photo: 'apple-crumble', kcal: 480, prep: 5, size: '1 portion', desc: 'Baked cinnamon apples under a crunchy oat crumble, with vanilla ice cream.', inside: 'Apples, cinnamon, brown sugar, butter, oats, flour, vanilla ice cream', allergens: ['Gluten', 'Milk'], recipe: { crumble: 1, icecream: 60 }, tags: ['Eggless'], extras: ['scoop'] },
  ];
  // [id, name, unit, stock, reorder, cost per unit (₹), supplier]
  const S = [
    ['milk', 'Milk', 'ml', 18000, 8000, 0.065, 'Local dairy'],
    ['sugar', 'Sugar', 'g', 6000, 2000, 0.045, 'Wholesale market'], ['cream', 'Whipping cream', 'ml', 900, 1000, 0.32, 'Local dairy'],
    ['choc', 'Chocolate sauce', 'ml', 1400, 500, 0.4, 'Bakers supply'],
    ['curd', 'Curd', 'g', 4000, 1500, 0.08, 'Local dairy'], ['croissant-dough', 'Croissant, frozen', 'pc', 24, 12, 38, 'Bakers supply'],
    ['muffin-mix', 'Eggless muffin batter', 'g', 3000, 1200, 0.22, 'In-house'], ['blueberry', 'Blueberries', 'g', 180, 400, 1.2, 'Fruit supplier'],
    ['pancake-mix', 'Pancake mix', 'g', 4000, 1500, 0.12, 'In-house'],
    ['eggs', 'Eggs', 'pc', 60, 30, 7, 'Poultry farm'], ['maple', 'Maple syrup', 'ml', 700, 300, 1.1, 'Importer'],
    ['butter', 'Butter', 'g', 3000, 1000, 0.55, 'Local dairy'], ['bread', 'Bread, sliced', 'slice', 70, 30, 9, 'Bakers supply'],
    ['avocado', 'Avocado', 'pc', 9, 10, 75, 'Fruit supplier'], ['tomato', 'Tomatoes', 'g', 5000, 2000, 0.04, 'Vegetable market'],
    ['lettuce', 'Lettuce', 'g', 1500, 600, 0.12, 'Vegetable market'], ['cheese', 'Cheese slices', 'pc', 80, 40, 9, 'Local dairy'],
    ['paneer', 'Paneer', 'g', 2500, 1000, 0.38, 'Local dairy'], ['chicken', 'Chicken thigh', 'g', 6000, 2500, 0.32, 'Meat supplier'],
    ['buns', 'Brioche buns', 'pc', 40, 20, 14, 'Bakers supply'], ['pizza-dough', 'Pizza dough ball', 'pc', 28, 12, 25, 'In-house'],
    ['mozzarella', 'Mozzarella', 'g', 4000, 1500, 0.55, 'Local dairy'], ['pasta', 'Pasta, dry', 'g', 5000, 2000, 0.16, 'Importer'],
    ['potato', 'Potatoes', 'g', 12000, 5000, 0.03, 'Vegetable market'], ['samosa', 'Samosa, handmade', 'pc', 60, 30, 9, 'In-house'],
    ['oil', 'Cooking oil', 'ml', 15000, 5000, 0.14, 'Wholesale market'],
    ['brownie', 'Brownie', 'pc', 18, 8, 45, 'In-house'], ['icecream', 'Vanilla ice cream', 'g', 4000, 1500, 0.28, 'Local dairy'],
    ['herbs', 'Seasoning and herbs', 'g', 2000, 600, 0.3, 'Wholesale market'], ['cups', 'Takeaway cups and lids', 'pc', 300, 150, 4, 'Packaging supplier'],
    ['oatmilk', 'Oat milk', 'ml', 4000, 1500, 0.28, 'Importer'],
    // breads and bases
    ['engmuffin', 'English muffins', 'pc', 24, 10, 18, 'Bakers supply'], ['bagel', 'Bagels', 'pc', 24, 10, 28, 'Bakers supply'],
    ['tortilla', 'Wheat tortillas', 'pc', 40, 16, 12, 'Bakers supply'], ['pita', 'Pita bread', 'pc', 40, 16, 12, 'Bakers supply'],
    ['ciabatta', 'Ciabatta and focaccia', 'pc', 24, 10, 30, 'Bakers supply'], ['pav', 'Pav', 'pc', 80, 30, 4, 'Bakers supply'],
    // Indian kitchen
    ['batter', 'Dosa and idli batter', 'g', 10000, 4000, 0.06, 'In-house'], ['sambar', 'Sambar', 'ml', 8000, 3000, 0.05, 'In-house'],
    ['chutney', 'Chutneys', 'g', 4000, 1500, 0.12, 'In-house'], ['rava', 'Rava (semolina)', 'g', 3000, 1000, 0.05, 'Wholesale market'],
    ['poha', 'Poha', 'g', 2500, 1000, 0.06, 'Wholesale market'], ['sabudana', 'Sabudana', 'g', 2500, 1000, 0.09, 'Wholesale market'],
    ['peanuts', 'Peanuts', 'g', 2000, 600, 0.14, 'Wholesale market'], ['atta', 'Wheat flour', 'g', 10000, 4000, 0.04, 'Wholesale market'],
    ['maida', 'Refined flour', 'g', 8000, 3000, 0.04, 'Wholesale market'], ['besan', 'Gram flour', 'g', 4000, 1500, 0.09, 'Wholesale market'],
    ['chana', 'Chickpeas, boiled', 'g', 5000, 2000, 0.08, 'In-house'], ['chaat', 'Puris, papdi and sev', 'g', 4000, 1500, 0.15, 'In-house'],
    // fresh produce, dairy and meat
    ['onion', 'Onions', 'g', 10000, 4000, 0.035, 'Vegetable market'], ['veg', 'Mixed vegetables', 'g', 8000, 3000, 0.06, 'Vegetable market'],
    ['spinach', 'Spinach', 'g', 2000, 800, 0.08, 'Vegetable market'], ['mushroom', 'Mushrooms', 'g', 2500, 1000, 0.22, 'Vegetable market'],
    ['sweetcorn', 'Sweet corn', 'g', 2000, 800, 0.12, 'Vegetable market'], ['fruit', 'Fresh fruit and berries', 'g', 4000, 1500, 0.2, 'Fruit supplier'],
    ['acai', 'Açaí pulp, frozen', 'g', 1500, 600, 1, 'Importer'], ['creamcheese', 'Cream cheese', 'g', 2000, 800, 0.6, 'Local dairy'],
    ['salmon', 'Smoked salmon', 'g', 600, 300, 3.2, 'Importer'], ['ham', 'Chicken ham and sausages', 'g', 3000, 1200, 0.6, 'Meat supplier'],
    ['mince', 'Mutton mince', 'g', 3000, 1200, 0.7, 'Meat supplier'],
    // dry store and prep
    ['oats', 'Rolled oats', 'g', 3000, 1000, 0.16, 'Wholesale market'], ['granola', 'Granola', 'g', 2000, 800, 0.45, 'In-house'],
    ['nuts', 'Nuts (almond, cashew, walnut)', 'g', 2000, 800, 0.9, 'Wholesale market'], ['pesto', 'Basil pesto', 'g', 1500, 500, 0.7, 'In-house'],
    ['rice', 'Arborio rice', 'g', 3000, 1000, 0.3, 'Importer'], ['noodles', 'Instant noodles', 'pc', 48, 24, 14, 'Wholesale market'],
    ['falafel', 'Falafel mix', 'g', 2500, 1000, 0.12, 'In-house'], ['lasagne', 'Lasagne portions', 'pc', 12, 5, 95, 'In-house'],
    // made ahead, counted by the piece
    ['choc-croissant', 'Chocolate croissant, frozen', 'pc', 18, 8, 45, 'Bakers supply'], ['cinnamon-roll', 'Cinnamon rolls', 'pc', 12, 6, 32, 'In-house'],
    ['banana-bread', 'Banana bread slices', 'pc', 16, 6, 22, 'In-house'], ['cookie', 'Cookies', 'pc', 30, 12, 14, 'In-house'],
    ['biscotti', 'Biscotti', 'pc', 45, 18, 10, 'In-house'], ['macaroon', 'Coconut macaroons', 'pc', 36, 12, 9, 'In-house'],
    ['scone', 'Scones', 'pc', 12, 6, 24, 'In-house'], ['quiche', 'Quiche slices', 'pc', 8, 4, 55, 'In-house'],
    ['cheesecake', 'Cheesecake slices', 'pc', 10, 4, 85, 'In-house'], ['carrot-cake', 'Carrot cake slices', 'pc', 10, 4, 60, 'In-house'],
    ['lemon-cake', 'Lemon cake slices', 'pc', 10, 4, 45, 'In-house'], ['tart', 'Raspberry tarts', 'pc', 8, 4, 85, 'In-house'],
    ['tiramisu', 'Tiramisu portions', 'pc', 10, 4, 95, 'In-house'], ['mousse', 'Chocolate mousse cups', 'pc', 10, 4, 60, 'In-house'],
    ['pannacotta', 'Mango panna cotta', 'pc', 10, 4, 55, 'In-house'], ['eclair', 'Éclairs', 'pc', 14, 6, 38, 'In-house'],
    ['toffee', 'Sticky toffee puddings', 'pc', 8, 4, 70, 'In-house'], ['crumble', 'Apple crumble portions', 'pc', 8, 4, 60, 'In-house'],
    ['puff', 'Vegetable puffs', 'pc', 24, 10, 14, 'In-house'], ['empanada', 'Chicken empanadas', 'pc', 16, 6, 42, 'In-house'],
    ['cutlet', 'Vegetable cutlets', 'pc', 30, 12, 12, 'In-house'],
  ];
  const MENU_VER = 3; // 2: photo dishes and their ingredients; 3: the starter dishes without a photo leave the menu
  const recipeList = (r) => Object.entries(r || {}).map(([ing, qty]) => ({ ing, qty }));
  function defaultMenu() {
    return M.map((d, i) => ({
      id: d.id, name: d.name, category: d.category, price: d.price, was: d.was || 0, veg: d.veg, model: d.model || '', photo: d.photo || '', kcal: d.kcal, prep: d.prep,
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

  /* ---------------- opening hours ---------------- */
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const clock = (v) => (/^\d{1,2}:\d{2}$/.test(String(v || '').trim()) ? toMin(v) : null);
  // is the café open at `now`? { open, always, hours, until (closing time while open), next (next opening while closed) }
  function openState(st, now = Date.now()) {
    const o = clock(st && st.opensAt), c = clock(st && st.closesAt), off = new Set(((st && st.closedOn) || []).map(Number));
    const hours = o != null && c != null;
    if (!hours && !off.size) return { open: true, always: true, hours, until: 0, next: 0 };
    // midnight k days from today, plus `min` minutes (minutes past 24 hours run into the next day)
    const at = (k, min) => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + k, 0, min).getTime(); };
    // opening windows from yesterday (a late night can run past midnight) to a week ahead
    for (let k = -1; k <= 8; k++) {
      if (off.has(new Date(at(k, 0)).getDay())) continue;
      const a = hours ? at(k, o) : at(k, 0), b = hours ? at(k, c > o ? c : c + 1440) : at(k + 1, 0);
      if (now >= a && now < b) return { open: true, always: false, hours, until: b, next: 0 };
      if (a > now) return { open: false, always: false, hours, until: 0, next: a };
    }
    return { open: false, always: false, hours, until: 0, next: 0 };
  }
  // one line for guests: "Open until 10:00 pm", "Closed now. Opens at 8:00 am", "Closed now. Opens tomorrow at 8:00 am"
  function openLabel(st, now = Date.now()) {
    const s = openState(st, now);
    if (s.always) return '';
    if (s.open) return s.hours ? `Open until ${time12(s.until)}` : 'Open today';
    if (!s.next) return 'Closed for now';
    const days = Math.round((startOfDay(s.next) - startOfDay(now)) / 864e5), t = s.hours ? ` at ${time12(s.next)}` : '';
    return `Closed now. Opens ${days <= 0 ? t.trim() : days === 1 ? `tomorrow${t}` : `${WEEKDAYS[new Date(s.next).getDay()]}${t}`}`;
  }

  /* ---------------- guest feedback ---------------- */
  // star ratings guests left on their orders between two times: how many, the average and the newest first
  function feedback(orders, from = 0, to = Infinity) {
    const list = (orders || []).filter((o) => o.rating && o.rating.stars && o.status !== 'cancelled' && (o.rating.at || 0) >= from && (o.rating.at || 0) < to).sort((a, b) => b.rating.at - a.rating.at);
    const n = list.length, avg = n ? list.reduce((a, o) => a + Number(o.rating.stars), 0) / n : 0;
    return { n, avg: Math.round(avg * 10) / 10, list };
  }
  const cleanRating = (stars, text, at = Date.now()) => ({ stars: Math.max(1, Math.min(5, Math.round(Number(stars) || 1))), text: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 280), at });

  /* ---------------- calls from tables ---------------- */
  // a guest at a table can call a server, ask for the bill or for water; staff mark the call done
  const CALLS = { staff: ['Call a server', 'needs a server'], bill: ['Bring the bill', 'asks for the bill'], water: ['Water for the table', 'asks for water'] };
  // calls still open, oldest first. One left open for two hours is stale and dropped.
  const openCalls = (calls, now = Date.now()) => (calls || []).filter((c) => c.status === 'open' && now - (c.at || 0) < 2 * 36e5).sort((a, b) => a.at - b.at);

  /* ---------------- the order flow: the counter accepts, the kitchen cooks, a waiter serves ---------------- */
  // An order goes new (waiting for the counter) → preparing (accepted, in the kitchen) → ready (at the pass) → served.
  // Each step is a log entry { s, at, by, name }: by is the staff id ('auto' when the order accepted itself), name who it
  // was. The waiter who takes a ready order from the pass is o.run { by, name, at }. Counter and waiter orders start accepted.
  const DECLINE = ['A dish has run out', 'The kitchen is too busy right now', 'The kitchen is closing for the day', 'Please order at the counter'];
  const autoAccept = (s) => !!s && s.acceptMode === 'auto';
  const isDine = (o) => !!o && (o.type === 'dine-in' || (!o.type && !!o.table));
  // when each step happened and who did it: placed, accepted, ready, picked (a waiter took it), served, cancelled
  function stages(o) {
    const st = { placed: { at: (o && o.createdAt) || 0, by: '', name: o && (o.source === 'pos' || o.source === 'waiter') ? o.by || '' : '' } };
    for (const x of (o && o.log) || []) {
      const e = { at: x.at || 0, by: x.by || '', name: x.name || (x.s === 'cancelled' ? x.by || '' : '') };
      if (x.s === 'preparing') { if (!st.accepted) st.accepted = e; if (x.recall) delete st.ready; }
      else if (x.s === 'ready') st.ready = e;
      else if (x.s === 'served') st.served = e;
      else if (x.s === 'cancelled') st.cancelled = Object.assign(e, { why: x.why || o.why || '' });
    }
    if (o && o.run && o.run.at) st.picked = { at: o.run.at, by: o.run.by || '', name: o.run.name || '' };
    return st;
  }
  // where an order stands: waiting (for the counter), kitchen, pass (ready, no waiter yet), carrying (a waiter has it),
  // served or cancelled; and since when
  function stageOf(o) {
    if (!o) return 'waiting';
    if (o.status === 'cancelled') return 'cancelled';
    if (o.status === 'new') return 'waiting';
    if (o.status === 'preparing') return 'kitchen';
    if (o.status === 'ready') return o.run ? 'carrying' : 'pass';
    return 'served';
  }
  function stageSince(o) {
    const k = stageOf(o), last = (s) => { let at = 0; for (const x of (o && o.log) || []) if (x.s === s) at = x.at || 0; return at; };
    const t0 = (o && o.createdAt) || 0;
    if (k === 'kitchen') return last('preparing') || t0;
    if (k === 'pass') return last('ready') || t0;
    if (k === 'carrying') return (o.run && o.run.at) || last('ready') || t0;
    if (k === 'served') return last('served') || t0;
    if (k === 'cancelled') return last('cancelled') || t0;
    return t0;
  }
  // how long each step took (ms, null where the order hasn't got there): accept (a guest's order, placed to accepted),
  // cook (accepted to ready), pass (ready to taken by a waiter, or to served), carry (taken to served) and total (placed
  // to served at a table, to ready otherwise)
  function flowTimes(o) {
    const st = stages(o), d = (a, b) => (a && b && b.at >= a.at ? b.at - a.at : null), dine = isDine(o);
    return {
      accept: o && o.source === 'portal' && st.accepted ? d(st.placed, st.accepted) : null,
      cook: d(st.accepted || st.placed, st.ready),
      pass: dine && st.ready ? d(st.ready, st.picked || st.served) : null,
      carry: dine && st.picked ? d(st.picked, st.served) : null,
      total: d(st.placed, dine ? st.served : st.ready),
    };
  }
  // each step's average over a list of orders (ms, null when no order got there), with how many orders each counts
  function flowAverages(orders) {
    const keys = ['accept', 'cook', 'pass', 'carry', 'total'], sum = {}, n = {}, out = {};
    for (const k of keys) { sum[k] = 0; n[k] = 0; }
    for (const o of orders || []) {
      if (!o || o.status === 'cancelled') continue;
      const t = flowTimes(o);
      for (const k of keys) if (t[k] != null && t[k] < 6 * 36e5) { sum[k] += t[k]; n[k] += 1; }
    }
    for (const k of keys) out[k] = n[k] ? Math.round(sum[k] / n[k]) : null;
    out.n = n; return out;
  }
  // a waiter's tables, typed as "1-6, 9": the numbers in order
  function tableList(t) {
    const out = new Set();
    for (const part of String(t == null ? '' : t).replace(/\s*[-–]\s*/g, '-').split(/[,;\s]+/)) {
      const m = part.match(/^(\d{1,3})(?:-(\d{1,3}))?$/); if (!m) continue;
      let a = +m[1], b = m[2] ? +m[2] : a; if (a > b) [a, b] = [b, a];
      for (let i = Math.max(1, a); i <= Math.min(999, b); i++) out.add(i);
    }
    return [...out].sort((x, y) => x - y);
  }
  // the same numbers written short: [1, 2, 3, 4, 9] → "1-4, 9"
  function tablesText(list) {
    const a = [...new Set((list || []).map(Number).filter((x) => x > 0))].sort((x, y) => x - y), out = [];
    for (let i = 0; i < a.length; i++) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; out.push(j > i ? `${a[i]}-${a[j]}` : String(a[i])); i = j; }
    return out.join(', ');
  }

  /* ---------------- back office: expenses, the day close, supplier orders ---------------- */
  // kinds of spending: [key, label, buys ingredients]. Ingredients reach the profit estimate as food cost, not as running costs.
  const EXP_CATS = [
    ['ingredients', 'Ingredients', true], ['dairy', 'Milk and dairy', true], ['gas', 'Gas and fuel'], ['packing', 'Packing and cleaning'],
    ['staff', 'Staff wages'], ['rent', 'Rent and bills'], ['repairs', 'Repairs and upkeep'], ['marketing', 'Marketing'], ['other', 'Other'],
  ];
  const EXP_PAY = { cash: 'Cash from the drawer', upi: 'UPI', card: 'Card', bank: 'Bank transfer' };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const expCat = (k) => { const c = EXP_CATS.find((x) => x[0] === k); return c ? c[1] : String(k || 'Other'); };
  const expStock = (k) => { const c = EXP_CATS.find((x) => x[0] === k); return !!(c && c[2]); };
  const cleanExpense = (x) => Object.assign({
    id: x.id || rid('ex_'), at: Number(x.at) || Date.now(), amount: Math.max(0, Math.round(Number(x.amount) || 0)),
    cat: EXP_CATS.some((c) => c[0] === x.cat) ? x.cat : 'other', method: own(EXP_PAY, x.method) ? x.method : 'cash',
    note: String(x.note || '').replace(/\s+/g, ' ').trim().slice(0, 140),
  }, x.ing ? { ing: String(x.ing) } : {}, x.branch ? { branch: String(x.branch) } : {}, x.demo ? { demo: true } : {});
  // spending between two times: the total, running costs (everything but ingredients) and per kind, largest first
  function spend(expenses, from = 0, to = Infinity) {
    const list = (expenses || []).filter((x) => x.at >= from && x.at < to).sort((a, b) => a.at - b.at), by = new Map();
    let total = 0, running = 0, cash = 0;
    for (const x of list) { const v = Number(x.amount) || 0; total += v; if (!expStock(x.cat)) running += v; if (x.method === 'cash') cash += v; by.set(x.cat, (by.get(x.cat) || 0) + v); }
    return { n: list.length, total, running, stock: total - running, cash, byCat: [...by.entries()].sort((a, b) => b[1] - a[1]), list };
  }
  // rupee notes counted at the day close; coins are entered as one amount
  const NOTES = [500, 200, 100, 50, 20, 10];
  const cashCount = (notes, coins) => NOTES.reduce((s, n) => s + Math.max(0, Math.floor(Number((notes || {})[n]) || 0)) * n * 100, 0) + Math.max(0, Math.round((Number(coins) || 0) * 100));
  // "YYYY-MM-DD" to [local midnight, the next midnight]
  const dayBounds = (day) => { const [y, m, d] = String(day).split('-').map(Number); return [new Date(y, (m || 1) - 1, d || 1).getTime(), new Date(y, (m || 1) - 1, (d || 1) + 1).getTime()]; };
  // One business day for the day close and the day-end (Z) report, in paise. Sales are the bills issued that day;
  // payments, refunds and expenses count on the day the money moved, so the cash drawer adds up.
  function dayReport(orders, expenses, day, float = 0) {
    const [a, b] = dayBounds(day), on = (t) => t >= a && t < b, sum = (l, f) => l.reduce((s, x) => s + (Number(f(x)) || 0), 0);
    const list = orders || [], all = list.filter((o) => on(o.createdAt)).sort((x, y) => (x.no || 0) - (y.no || 0) || x.createdAt - y.createdAt);
    const live = all.filter((o) => o.status !== 'cancelled' && !(o.pay && o.pay.status === 'refunded'));
    const taken = list.filter((o) => o.pay && (o.pay.status === 'paid' || o.pay.status === 'refunded') && on(o.pay.at || o.createdAt));
    const back = list.filter((o) => o.pay && o.pay.status === 'refunded' && on(o.pay.refundAt || 0));
    const pay = { cash: 0, upi: 0, card: 0, other: 0 };
    for (const o of taken) pay[['cash', 'upi', 'card'].includes(o.pay.method) ? o.pay.method : 'other'] += Number(o.total) || 0;
    const src = { counter: 0, table: 0, online: 0 }, items = new Map();
    for (const o of live) {
      src[srcKey(o)] += Number(o.total) || 0;
      for (const l of o.items || []) { const it = items.get(l.name) || { name: l.name, qty: 0, value: 0 }; it.qty += l.qty; it.value += Math.round(l.price * 100) * l.qty; items.set(l.name, it); }
    }
    const exp = spend(expenses, a, b), fl = Math.max(0, Math.round(Number(float) || 0));
    const cashBack = sum(back.filter((o) => o.pay.method === 'cash'), (o) => o.total);
    const first = all[0], last = all[all.length - 1];
    return {
      day, from: a, to: b, bills: live.length, cancelled: all.length - live.length,
      first: first ? first.inv || first.id : '', last: last ? last.inv || last.id : '',
      sub: sum(live, (o) => o.sub), disc: sum(live, (o) => o.disc), fee: sum(live, (o) => o.fee), taxable: sum(live, (o) => o.taxable), cgst: sum(live, (o) => o.cgst), sgst: sum(live, (o) => o.sgst), round: sum(live, (o) => o.round), gross: sum(live, (o) => o.total),
      pay, refunds: sum(back, (o) => o.total), unpaid: sum(live.filter((o) => o.pay && (o.pay.status === 'unpaid' || o.pay.status === 'pending')), (o) => o.total),
      owing: live.filter((o) => o.pay && (o.pay.status === 'unpaid' || o.pay.status === 'pending')).length,
      src, items: [...items.values()].sort((x, y) => y.value - x.value || y.qty - x.qty), exp,
      float: fl, cashIn: pay.cash, cashBack, cashExp: exp.cash, expected: fl + pay.cash - cashBack - exp.cash,
    };
  }
  // the cash kept in the drawer at the last close before `day` opens that day
  function floatFor(closes, day) {
    let best = null;
    for (const c of closes || []) if (c && c.day < day && (!best || c.day > best.day)) best = c;
    return best ? Math.max(0, Math.round(Number(best.keep) || 0)) : 0;
  }
  // a supplier's saved WhatsApp number, and a purchase order as a wa.me link (no number: WhatsApp asks who to send it to)
  const supplierPhone = (st, name) => { const k = String(name || '').trim().toLowerCase(), l = st && Array.isArray(st.suppliers) ? st.suppliers : []; const x = k && l.find((y) => String(y.name || '').trim().toLowerCase() === k); return (x && cleanPhone(x.phone)) || ''; };
  // o.ref: the purchase order's number, o.note: a line for the supplier
  function waOrder(cafe, lines, phone, o = {}) {
    const text = `Hello, this is ${cafe}. Please send${o.ref ? ` (our order ${o.ref})` : ''}:\n${lines.map((l) => `- ${l}`).join('\n')}${o.note ? `\nNote: ${o.note}` : ''}\nThank you.`, p = cleanPhone(phone);
    return { text, url: `https://wa.me/${p ? '91' + p : ''}?text=${encodeURIComponent(text)}` };
  }

  /* ---------------- billing (integer paise) ---------------- */
  // o.fee: a delivery charge in paise. It is part of the restaurant service, so it is taxed at the same rate as the food.
  function bill(lines, o = {}) {
    const rate = o.rate == null ? 5 : Number(o.rate), incl = !!o.incl;
    const sub = lines.reduce((s, l) => s + Math.round(Number(l.price) * 100) * l.qty, 0);
    let disc = o.discPct ? Math.round((sub * Number(o.discPct)) / 100) : Math.round(Number(o.disc || 0));
    disc = Math.max(0, Math.min(disc, sub));
    const fee = Math.max(0, Math.round(Number(o.fee) || 0));
    const net = sub - disc + fee;
    let taxable, cgst, sgst;
    if (incl) { taxable = Math.round((net * 100) / (100 + rate)); const tax = net - taxable; cgst = Math.round(tax / 2); sgst = tax - cgst; }
    else { taxable = net; cgst = Math.round((taxable * rate) / 200); sgst = cgst; }
    const gross = taxable + cgst + sgst;
    const total = Math.round(gross / 100) * 100;
    return { sub, disc, fee, taxable, cgst, sgst, round: total - gross, total, rate, incl };
  }

  /* ---------------- delivery ---------------- */
  // the delivery charge in paise for an item total in paise: free once the item total reaches deliveryFree
  function deliveryFee(subPaise, st) {
    const fee = Math.max(0, Number(st && st.deliveryFee) || 0), free = Math.max(0, Number(st && st.deliveryFree) || 0);
    return free && (subPaise || 0) >= free * 100 ? 0 : Math.round(fee * 100);
  }
  const deliveryMin = (st) => Math.round(Math.max(0, Number(st && st.deliveryMin) || 0) * 100);
  const isLat = (v) => v != null && v !== '' && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 90;
  const isLng = (v) => v != null && v !== '' && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 180;
  const hasPoint = (p) => !!p && isLat(p.lat) && isLng(p.lng);
  // the distance between two points in km, along the earth's surface
  function distKm(a, b) {
    if (!hasPoint(a) || !hasPoint(b)) return null;
    const R = 6371, rad = (x) => (Number(x) * Math.PI) / 180, dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // how far a delivery point is from the café, and whether that is inside the delivery radius (ok when either is unknown)
  function reach(st, p) {
    const km = distKm(st, p), max = Math.max(0, Number(st && st.deliveryKm) || 0);
    return { km, max, ok: km == null || !max || km <= max + 0.05 };
  }
  // a delivery address as stored on the order: who and where, plus the point the guest's phone found (when it did)
  const s80 = (v, n = 80) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  function cleanAddr(a) {
    a = a || {};
    const out = { name: s80(a.name, 40), phone: cleanPhone(a.phone) || '', flat: s80(a.flat), line: s80(a.line, 160), landmark: s80(a.landmark) };
    if (hasPoint(a)) { out.lat = Math.round(Number(a.lat) * 1e6) / 1e6; out.lng = Math.round(Number(a.lng) * 1e6) / 1e6; out.acc = Math.max(0, Math.round(Number(a.acc) || 0)); }
    return out;
  }
  const addrOk = (a) => !!a && s80(a.name).length >= 2 && !!cleanPhone(a.phone) && !!s80(a.flat) && s80(a.line, 160).length >= 3;
  const addrText = (a) => (a ? [a.flat, a.line].map((x) => s80(x, 160)).filter(Boolean).join(', ') + (s80(a.landmark) ? ` (${s80(a.landmark)})` : '') : '');
  // where an order came from: the counter, a table's QR code, or the online app (takeaway and delivery)
  const srcKey = (o) => (o.source === 'pos' ? 'counter' : o.type === 'dine-in' || (!o.type && o.table) ? 'table' : 'online');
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
    for (const id in map) { const s = map[id]; s.qty = Math.round(s.qty * 1000) / 1000; s.state = (s.fresh || s.baseAt == null) && !s.in && !s.out ? 'new' : s.qty <= 0 ? 'out' : s.qty <= s.reorder ? 'low' : 'ok'; }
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
  // an egg dish (not vegetarian, no meat or fish): its labels say so
  const isEgg = (d) => !!d && !d.veg && (d.tags || []).includes('Contains egg');
  const visible = (d) => !!d && d.active !== false && !d.soldOut;
  // Is a dish orderable right now? reserve = qty already in the cart, per ingredient
  function dishStatus(d, stockMap, settings, now = new Date(), reserve = null) {
    if (!d || d.active === false) return { ok: false, reason: 'off', label: 'Not on the menu today', short: 'Off menu', hidden: true };
    if (d.soldOut) return { ok: false, reason: 'out', label: 'Out of stock', short: 'Out of stock', hidden: true };
    if ((!settings || settings.timeMenus !== false) && !inWindow(d, now)) return { ok: false, reason: 'time', label: `Served ${hm(d.from)} to ${hm(d.to)}`, short: `From ${hm(d.from)}` };
    let portions = Infinity, short = null;
    for (const r of d.recipe || []) {
      const s = stockMap[r.ing];
      if (!s || !(r.qty > 0) || s.state === 'new') continue;
      const have = s.qty - (reserve ? reserve[r.ing] || 0 : 0), n = Math.floor(have / r.qty + 1e-9);
      if (n < portions) { portions = n; short = r.ing; }
    }
    if (portions <= 0) return { ok: false, reason: 'stock', label: 'Sold out', short: 'Sold out', ing: short };
    return { ok: true, portions: portions === Infinity ? null : portions, low: portions !== Infinity && portions <= 5 };
  }
  // can one more serving of this add-on be made?
  function extraOk(x, stockMap, reserve = null) {
    for (const r of x.recipe || []) { const s = stockMap[r.ing]; if (s && s.state !== 'new' && r.qty > 0 && s.qty - (reserve ? reserve[r.ing] || 0 : 0) < r.qty - 1e-9) return false; }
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

  /* ---------------- stamp card (derived from paid orders, like points) ---------------- */
  const stampOn = (st) => !!st && st.stamps !== false;
  const stampGoal = (st) => Math.max(2, Math.floor(Number(st && st.stampGoal) || 8));
  // stamps a bill earns: one per full stampMin, at most stampMax; with no minimum every order earns one
  function stampsFor(totalPaise, st) {
    if (!stampOn(st) || !(totalPaise > 0)) return 0;
    const min = Math.round((Number(st.stampMin) || 0) * 100), max = Math.max(1, Math.floor(Number(st.stampMax) || 1));
    return min > 0 ? Math.min(max, Math.floor(totalPaise / min)) : 1;
  }
  // how much more a bill needs for its next stamp (paise); 0 when it already earns all it can
  function stampGap(totalPaise, st) {
    if (!stampOn(st)) return 0;
    const min = Math.round((Number(st.stampMin) || 0) * 100), max = Math.max(1, Math.floor(Number(st.stampMax) || 1));
    if (min <= 0) return 0;
    const n = Math.floor(Math.max(0, totalPaise || 0) / min);
    return n >= max ? 0 : (n + 1) * min - Math.max(0, totalPaise || 0);
  }
  // a guest's card: stamps on the current card, rewards ready, totals. Paid orders add stamps, a reward used on any
  // live order is taken off, staff adjustments ([{at, n}]) count like orders. A long gap clears a part-filled card.
  function card(phone, orders, st, adj, now = Date.now()) {
    const goal = stampGoal(st), days = Math.max(0, Number(st && st.stampDays) || 0), DAY = 864e5;
    const r = { goal, stamps: 0, ready: 0, earned: 0, used: 0, pending: 0, visits: 0, last: 0, expires: 0, value: Math.max(0, Number(st && st.stampValue) || 0) };
    if (!phone) return r;
    const ev = [];
    for (const o of orders || []) {
      if (o.phone !== phone || o.status === 'cancelled' || (o.pay && o.pay.status === 'refunded')) continue;
      const paid = !!o.pay && o.pay.status === 'paid';
      ev.push({ at: o.createdAt || 0, add: paid ? o.stamps || 0 : 0, pend: paid ? 0 : o.stamps || 0, use: o.stampUse || 0, visit: true });
    }
    for (const a of adj || []) ev.push({ at: a.at || 0, add: Number(a.n) || 0, pend: 0, use: 0, visit: false });
    ev.sort((a, b) => a.at - b.at);
    let cur = 0, seen = false;
    for (const e of ev) {
      if (days && seen && e.at - r.last > days * DAY) cur = 0;
      r.ready -= e.use; r.used += e.use; r.pending += e.pend;
      if (e.add) {
        cur += e.add; r.earned += e.add; if (e.add > 0) { r.last = e.at; seen = true; if (e.visit) r.visits++; }
        if (cur < 0) cur = 0;
        while (cur >= goal) { cur -= goal; r.ready++; }
      }
    }
    if (days && seen && now - r.last > days * DAY) cur = 0;
    r.stamps = cur; r.ready = Math.max(0, r.ready);
    r.expires = days && seen && cur ? r.last + days * DAY : 0;
    return r;
  }
  // how stamps are earned, in one sentence for guests and bills
  function stampRule(st) {
    const min = Number(st && st.stampMin) || 0, max = Math.max(1, Math.floor(Number(st && st.stampMax) || 1));
    if (!(min > 0)) return 'A stamp on every order.';
    return max > 1 ? `A stamp for every ${rupees(min)} you spend, up to ${max} an order.` : `A stamp on every order of ${rupees(min)} or more.`;
  }
  // the reward on a bill: up to stampValue off the item total
  const rewardOff = (subPaise, st) => Math.max(0, Math.min(subPaise || 0, Math.round((Number(st && st.stampValue) || 0) * 100)));
  // the parts of an order's discount, for bills: the stamp reward, points and any other discount
  function discParts(o) {
    const disc = o.disc || 0, pts = Math.min(disc, (o.redeem || 0) * 100), rew = Math.min(o.stampOff || 0, disc - pts), other = disc - pts - rew;
    return [rew ? ['Stamp card reward', rew] : null, pts ? [`Points used (${o.redeem})`, pts] : null, other > 0 ? ['Discount', other] : null].filter(Boolean);
  }

  /* ---------------- sample sales ---------------- */
  // sample guests for the customers page. Their numbers (900000 1xxx) are kept for samples, and the billing software
  // offers no call or WhatsApp buttons for them. A few have a birthday this month.
  const SAMPLE_NAMES = [['Priya Sharma', 'Oat milk in her coffee'], ['Arjun Mehta', ''], ['Kavya Iyer', 'Allergic to peanuts'], ['Rohan Das', ''],
    ['Ananya Reddy', 'Less sugar'], ['Vikram Singh', ''], ['Meera Nair', ''], ['Siddharth Rao', 'Less oil, extra chutney'], ['Isha Kapoor', ''],
    ['Aditya Joshi', ''], ['Neha Gupta', 'Vegan, no dairy'], ['Karan Malhotra', ''], ['Pooja Menon', ''], ['Rahul Verma', '']];
  function sampleGuestList(now = Date.now()) {
    const m = new Date(now).getMonth();
    return SAMPLE_NAMES.map(([name, note], i) => ({ phone: '900000' + (1001 + i), name, note, bday: `${pad2(((m + i * 5) % 12) + 1)}-${pad2(1 + ((i * 7 + 3) % 28))}` }));
  }
  // customer accounts for the sample guests found in a list of sample orders
  function sampleGuests(orders, now = Date.now()) {
    const info = {}, by = {};
    for (const g of sampleGuestList(now)) info[g.phone] = g;
    for (const o of orders) {
      const g = o.demo && o.phone && info[o.phone]; if (!g) continue;
      const c = by[o.phone] || (by[o.phone] = { phone: o.phone, name: g.name, pin: '', createdAt: o.createdAt, last: o.createdAt, bday: g.bday, note: g.note, demo: true });
      c.createdAt = Math.min(c.createdAt, o.createdAt); c.last = Math.max(c.last, o.createdAt);
    }
    return Object.values(by);
  }
  const SAMPLE_NOTES = {
    5: ['Lovely filter coffee', 'Quick service and friendly staff', 'Best croissant in town', 'Perfect masala dosa, crisp and hot', 'Great place to work from'],
    4: ['Good food, a little slow at lunch', 'Nice coffee, could be hotter', 'Tasty, the portion could be bigger'],
    3: ['Food was fine, the wait was long', 'Sandwich was a bit dry'],
    2: ['Coffee was cold when it came'],
  };
  // settings may be a branch's (Data.eff): its orders get that branch, its prefix and a busier or quieter day (scale)
  function sampleOrders(menu, settings, startNo, days = 14, seed = 0, scale = 1) {
    const r = E3.rng(20260419 + startNo + seed), rr = E3.rng(7 + startNo + seed);
    const out = [];
    const goal = stampGoal(settings), cardAt = {}, fullAt = {};
    // eight regulars (the first come most often), three new guests in the last 12 days, three who stopped coming a month ago
    const guests = sampleGuestList().map((g, i) => Object.assign(g, i < 8 ? { from: 1e9, to: 0, w: 1 / (1 + i * 0.45) } : i < 11 ? { from: 12, to: 0, w: 0.3 } : { from: 38, to: 31, w: 1.4 }));
    const pickGuest = (day) => {
      const el = guests.filter((g) => day <= g.from && day >= g.to);
      let x = r() * el.reduce((a, g) => a + g.w, 0);
      for (const g of el) { x -= g.w; if (x <= 0) return g; }
      return el[el.length - 1] || null;
    };
    const byCat = {};
    for (const d of menu) (byCat[d.category] = byCat[d.category] || []).push(d);
    const pick = (arr) => arr[Math.floor(r() * arr.length)];
    let no = startNo;
    const now = Date.now();
    for (let day = days; day >= 0; day--) {
      const base = startOfDay(now - day * 864e5);
      const count = day === 0 ? 0 : Math.round((5 + Math.floor(r() * 6) + (new Date(base).getDay() % 6 === 0 ? 4 : 0)) * scale);
      const times = [];
      for (let k = 0; k < count; k++) { const h = 8 + Math.pow(r(), 0.9) * 14; times.push(base + h * 36e5); }
      if (day === 0) { const lim = (now - base) / 36e5; for (let h = 7.6; h < lim - 0.25; h += (0.35 + r() * 0.6) / scale) times.push(base + h * 36e5); }
      times.sort((a, b) => a - b);
      let token = 0;
      for (const t of times) {
        if (t >= now - 60000) continue;
        const hr = new Date(t).getHours();
        const n = 1 + Math.floor(r() * 3), lines = [];
        for (let k = 0; k < n; k++) {
          const cat = hr < 11 ? pick(['Coffee', 'Coffee', 'Tea & coolers', 'Bakery', 'Breakfast', 'Breakfast', 'South Indian', 'Healthy bowls'])
            : hr < 16 ? pick(['Coffee', 'Mains', 'Indian classics', 'South Indian', 'Sandwiches & wraps', 'Soups & salads', 'Snacks', 'Tea & coolers', 'Desserts'])
              : pick(['Coffee', 'Street food', 'Snacks', 'Mains', 'Indian classics', 'Desserts', 'Desserts', 'Tea & coolers', 'Sandwiches & wraps']);
          const pool = (byCat[cat] || menu).filter((d) => inWindow(d, new Date(t)));
          const d = pick(pool.length ? pool : menu);
          const ex = lines.find((l) => l.id === d.id);
          if (ex) ex.qty++; else lines.push({ id: d.id, name: d.name, price: d.price, base: d.price, qty: 1 + (r() < 0.2 ? 1 : 0), veg: d.veg, model: d.model, note: '', ex: [] });
        }
        // about four in ten orders come from a guest with an account; a full card is usually spent on the next visit
        const g = r() < 0.42 ? pickGuest(day) : null, extra = {};
        let off = 0;
        // guests spend a full card a few days after filling it, so the latest full cards are still waiting
        if (g && stampOn(settings) && (cardAt[g.phone] || 0) >= goal && t - (fullAt[g.phone] || 0) > 5 * 864e5 && r() < 0.8) { off = rewardOff(lines.reduce((a, l) => a + Math.round(l.price * 100) * l.qty, 0), settings); cardAt[g.phone] -= goal; }
        const b = bill(lines, { rate: settings.gstRate, incl: settings.taxInclusive, disc: off });
        if (g) {
          Object.assign(extra, { phone: g.phone, custName: g.name, stamps: stampsFor(b.total, settings), earn: earnFor(b.total, settings) });
          if (off) Object.assign(extra, { stampUse: 1, stampOff: off });
          const had = cardAt[g.phone] || 0;
          cardAt[g.phone] = had + extra.stamps;
          if (had < goal && cardAt[g.phone] >= goal) fullAt[g.phone] = t;
        }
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
        }, b, extra, { type: takeaway ? 'takeaway' : 'dine-in' }, settings.branch ? { branch: settings.branch } : {}));
        // about a third of app and QR orders get a rating from the guest, most of them good
        if (portal && rr() < 0.34) {
          const x = rr(), stars = x < 0.55 ? 5 : x < 0.85 ? 4 : x < 0.95 ? 3 : 2, at = ready + 120000 + Math.round((5 + rr() * 30) * 60000), notes = SAMPLE_NOTES[stars];
          if (at < now) out[out.length - 1].rating = cleanRating(stars, rr() < 0.45 ? notes[Math.floor(rr() * notes.length)] : '', at);
        }
      }
    }
    return out;
  }
  // a few weeks of spending to go with the sample sales (marked as samples): milk every morning from the drawer,
  // vegetables, gas and packing now and then, rent and wages on the 1st and the power bill on the 15th
  function sampleExpenses(days = 40, now = Date.now()) {
    const r = E3.rng(4021), out = [], sod = startOfDay(now);
    const add = (t, k, cat, method, note, rupees) => out.push({ id: `ex_demo_${dayKey(t)}_${k}`, at: Math.round(t), amount: Math.round(rupees) * 100, cat, method, note, demo: true });
    for (let k = days; k >= 1; k--) {
      const t = startOfDay(sod - k * 864e5 + 36e5), d = new Date(t).getDate();
      add(t + 7.5 * 36e5, 'milk', 'dairy', 'cash', 'Milk and curd, morning delivery', 340 + r() * 160);
      if (k % 2 === 0) add(t + 9 * 36e5, 'veg', 'ingredients', r() < 0.5 ? 'cash' : 'upi', 'Vegetables and fruit', 250 + r() * 300);
      if (k % 10 === 0) add(t + 11 * 36e5, 'gas', 'gas', 'cash', 'LPG cylinder', 1890);
      if (k % 9 === 0) add(t + 15 * 36e5, 'pack', 'packing', 'upi', 'Takeaway boxes, cups and napkins', 500 + r() * 300);
      if (d === 1) { add(t + 10 * 36e5, 'rent', 'rent', 'bank', 'Rent for the month', 18000); add(t + 10.5 * 36e5, 'wages', 'staff', 'bank', 'Wages for last month', 24000); }
      if (d === 15) add(t + 12 * 36e5, 'power', 'rent', 'upi', 'Electricity bill', 3200 + r() * 1000);
    }
    return out;
  }

  /* ---------------- branches, regions and the people who run them ---------------- */
  // Every record belongs to a branch (o.branch); records saved before branches existed belong to the main branch.
  const MAIN = 'main';
  const bOf = (x) => (x && x.branch) || MAIN;
  // settings a branch sets for itself (its place, licence, payments, invoice series, hours and delivery);
  // the main branch keeps them in the café settings, which also hold everything shared (name, menu rules, GST rate, loyalty)
  const BRANCH_KEYS = ['address', 'phone', 'gstin', 'fssai', 'upiId', 'upiName', 'prefix', 'tables', 'takeaway', 'opensAt', 'closesAt', 'closedOn',
    'delivery', 'deliveryFee', 'deliveryFree', 'deliveryMin', 'deliveryKm', 'lat', 'lng', 'zomatoUrl', 'swiggyUrl'];
  // roles: [key, name, what they see]
  const ROLES = [
    ['owner', 'Owner', 'Every branch and region: sales, the menu, the team and setup'],
    ['region', 'Region manager', 'The branches in their region'],
    ['manager', 'Branch manager', 'One branch: orders, billing, stock, purchasing, the day close and its team'],
    ['cashier', 'Counter staff', 'Orders, counter billing, bills and the cash drawer'],
    ['kitchen', 'Kitchen', 'The kitchen display and dishes in or out of stock'],
    ['waiter', 'Waiter', 'Ready orders to serve, calls from tables and orders taken at the table'],
    ['purchase', 'Purchasing', 'Low stock, purchase orders, receiving and transfers'],
  ];
  const roleName = (k) => (ROLES.find((r) => r[0] === k) || [k, 'Staff'])[1];
  const MANAGERS = ['owner', 'region', 'manager'];
  // a staff PIN is never stored, only its hash; PINs are unique, so the PIN alone says who is signing in
  const staffHash = (pin) => sha256(`km|staff|${pin}`);
  // a branch code starts its invoice numbers: 2 to 4 capital letters, so PREFIX/YY-YY/NNNN stays within GST's 16 characters
  const codeOk = (c) => /^[A-Z]{2,4}$/.test(String(c || ''));
  // the branch nearest to a point, of those with a location
  function nearest(list, p) {
    if (!hasPoint(p)) return null;
    let best = null;
    for (const b of list || []) { if (!hasPoint(b)) continue; const km = distKm(b, p); if (!best || km < best.km) best = { b, km }; }
    return best;
  }
  // hours worked from clock-in records between two times; a shift left open counts up to now, at most 16 hours
  const shiftEnd = (x, now = Date.now()) => x.out || Math.min(now, (x.in || 0) + 16 * 36e5);
  function shiftHours(shifts, from = 0, to = Date.now(), now = Date.now()) {
    let ms = 0;
    for (const x of shifts || []) { const a = Math.max(from, x.in || 0), b = Math.min(to, shiftEnd(x, now)); if (b > a) ms += b - a; }
    return Math.round((ms / 36e5) * 100) / 100;
  }
  // who is on shift now: clocked in, not out, within the last 16 hours
  const onShift = (shifts, now = Date.now()) => (shifts || []).filter((x) => !x.out && now - (x.in || 0) < 16 * 36e5);

  /* ---------------- purchasing ---------------- */
  // the level a purchase tops an ingredient up to: its par, or twice the reorder level when no par is set
  const parOf = (s) => (Number(s.par) > 0 ? Number(s.par) : Math.max(0, Number(s.reorder) || 0) * 2);
  // what to order of a low or finished ingredient: up to par, in 500 g or ml packs or whole pieces
  function suggest(s) {
    if (!s || (s.state !== 'low' && s.state !== 'out')) return 0;
    const need = Math.max(parOf(s) - Math.max(0, Number(s.qty) || 0), Number(s.reorder) || 0);
    return s.unit === 'g' || s.unit === 'ml' ? Math.ceil(need / 500) * 500 : Math.ceil(need);
  }
  // a purchase order's value in paise: lines [{qty, cost}] with cost in ₹ per unit
  const poTotal = (lines) => (lines || []).reduce((t, l) => t + Math.round((Number(l.qty) || 0) * (Number(l.cost) || 0) * 100), 0);
  const PO_STATES = { waiting: 'Waiting for approval', approved: 'Approved', sent: 'Sent to the supplier', partial: 'Part received', received: 'Received', cancelled: 'Cancelled' };
  const poOpen = (p) => !!p && ['waiting', 'approved', 'sent', 'partial'].includes(p.status);
  // an order above the approval limit (₹, settings.poApprove) waits for a manager, unless a manager raised it
  const poNeedsOk = (total, role, st) => !MANAGERS.includes(role) && total > Math.round(Math.max(0, Number(st && st.poApprove) || 0) * 100);
  // how far a delivered price is from the expected one, as a fraction (0.12 is 12% dearer)
  const priceGap = (was, now) => (Number(was) > 0 ? (Number(now) - Number(was)) / Number(was) : 0);

  /* ---------------- the kitchen display and menu engineering ---------------- */
  // kitchen stations by menu category
  const STATIONS = [['all', 'All stations'], ['kitchen', 'Kitchen'], ['bakery', 'Bakery and desserts'], ['drinks', 'Drinks']];
  const stationOf = (cat) => (['Coffee', 'Tea & coolers'].includes(cat) ? 'drinks' : ['Bakery', 'Desserts'].includes(cat) ? 'bakery' : 'kitchen');
  // Menu engineering (Kasavana and Smith, 1982): a dish is popular when its share of dishes sold reaches 70% of an
  // equal share, and profitable when its contribution (price less food cost) reaches the average weighted by sales.
  // rows: [{id, name, qty, sales (paise before GST), cost (paise of food per portion)}]
  const MM = {
    star: ['Star', 'Popular and profitable. Keep it where guests see it first.'],
    plowhorse: ['Plowhorse', 'Popular, thin margin. Look at the recipe cost or the price.'],
    puzzle: ['Puzzle', 'Good margin, few orders. Move it up the menu, rename or photograph it.'],
    dog: ['Dog', 'Few orders, thin margin. Rework it or take it off.'],
  };
  function menuMatrix(rows) {
    const list = (rows || []).filter((r) => r.qty > 0), sold = list.reduce((a, r) => a + r.qty, 0);
    if (!list.length) return { rows: [], popBar: 0, cmBar: 0, sold: 0, n: 0 };
    const out = list.map((r) => { const price = r.sales / r.qty, cm = price - (r.cost || 0); return Object.assign({}, r, { price, cm, cmTot: cm * r.qty, mix: r.qty / sold }); });
    const popBar = 0.7 / out.length, cmBar = out.reduce((a, r) => a + r.cmTot, 0) / sold;
    for (const r of out) { const pop = r.mix >= popBar - 1e-12, prof = r.cm >= cmBar - 1e-9; r.cls = pop && prof ? 'star' : pop ? 'plowhorse' : prof ? 'puzzle' : 'dog'; }
    out.sort((a, b) => b.cmTot - a.cmTot);
    return { rows: out, popBar, cmBar, sold, n: out.length };
  }

  /* ---------------- storage ---------------- */
  // Common in-memory state + listeners. Adapters: Cloud (artifact db) or Local (this browser).
  const state = { ready: false, mode: 'local', settings: Object.assign({}, SETTINGS), menu: [], stock: [], orders: [], ledger: [], customers: [], calls: [], expenses: [], closes: [], books: false, uid: null, canEdit: true, error: null, synced: false,
    branches: [], bstock: [], staff: [], shifts: [], audit: [], purchases: [], team: false };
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
  const fresh = () => ({ settings: Object.assign({}, SETTINGS, { menuVer: MENU_VER }), menu: defaultMenu(), stock: defaultStock(), orders: [], ledger: [], customers: {}, calls: [], expenses: [], closes: [], counter: 1000,
    branches: [], bstock: [], staff: [], shifts: [], audit: [], purchases: [], counters: {} });
  const LISTS = ['calls', 'expenses', 'closes', 'branches', 'bstock', 'staff', 'shifts', 'audit', 'purchases'];

  /* Local adapter (self-hosted or offline): one browser, syncs across its tabs */
  const Local = {
    key: 'km.cafe.v1', chan: null, mem: null,
    load() {
      let d = null;
      try { d = JSON.parse(safeLS.get(this.key) || 'null'); } catch (e) { d = null; }
      let isNew = false;
      if (!d || !Array.isArray(d.menu)) { d = fresh(); isNew = true; }
      if (!d.customers || typeof d.customers !== 'object') d.customers = {};
      for (const k of LISTS) if (!Array.isArray(d[k])) d[k] = [];
      if (!d.counters || typeof d.counters !== 'object') d.counters = {};
      this.mem = d;
      if (isNew) safeLS.set(this.key, JSON.stringify(d));
      this.apply();
    },
    apply() {
      const d = this.mem;
      state.settings = Object.assign({}, SETTINGS, d.settings);
      state.menu = sortMenu(d.menu); state.stock = d.stock.slice(); state.orders = sortOrders(d.orders); state.ledger = d.ledger.slice().sort((a, b) => b.at - a.at);
      state.customers = Object.values(d.customers || {}).sort((a, b) => (b.last || 0) - (a.last || 0));
      state.calls = (d.calls || []).slice().sort((a, b) => b.at - a.at);
      state.expenses = d.expenses.slice().sort((a, b) => b.at - a.at);
      state.closes = d.closes.slice().sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)); state.books = true;
      state.branches = d.branches.slice(); state.bstock = d.bstock.slice(); state.staff = d.staff.slice();
      state.shifts = d.shifts.slice().sort((a, b) => b.in - a.in); state.audit = d.audit.slice().sort((a, b) => b.at - a.at);
      state.purchases = d.purchases.slice().sort((a, b) => b.createdAt - a.createdAt); state.team = true;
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
    // many dishes or ingredients in one save (starter menu, upgrades)
    async putMany(coll, list) { const arr = this.mem[coll]; for (const x of list) { const i = arr.findIndex((y) => y.id === x.id); if (i >= 0) arr[i] = x; else arr.push(x); } this.save(); },
    // each branch numbers its own orders (its invoice series) and tokens
    async nextNo(branch = MAIN) {
      this.load();
      const m = this.mem, today = dayKey(Date.now()), mine = m.orders.filter((o) => bOf(o) === branch);
      const c = branch === MAIN ? { no: m.counter, token: m.token, day: m.tokenDay } : m.counters[branch] || {};
      const no = Math.max(Number(c.no) || 1000, ...mine.map((o) => o.no || 0)) + 1;
      const token = Math.max(c.day === today ? Number(c.token) || 0 : 0, maxTokenToday(mine)) + 1;
      if (branch === MAIN) Object.assign(m, { counter: no, token, tokenDay: today }); else m.counters[branch] = { no, token, day: today };
      this.save();
      return { no, token };
    },
    async putOrder(o) { const i = this.mem.orders.findIndex((x) => x.id === o.id); if (i >= 0) this.mem.orders[i] = o; else this.mem.orders.push(o); this.save(); },
    async patchOrder(id, patch) { const o = this.mem.orders.find((x) => x.id === id); if (o) { Object.assign(o, patch); this.save(); } },
    async putOrders(list) { for (const o of list) { const i = this.mem.orders.findIndex((x) => x.id === o.id); if (i >= 0) this.mem.orders[i] = o; else this.mem.orders.push(o); } this.save(); },
    async delOrders(ids) { const s = new Set(ids); this.mem.orders = this.mem.orders.filter((o) => !s.has(o.id)); this.save(); },
    async addLedger(e) { this.mem.ledger.push(e); this.save(); },
    // calls from tables: keep two days of them
    async putCall(c) { this.load(); const now = Date.now(); this.mem.calls = this.mem.calls.filter((x) => x.id !== c.id && now - (x.at || 0) < 2 * 864e5).concat([c]).slice(-200); this.save(); },
    async patchCall(id, patch) { this.load(); const c = this.mem.calls.find((x) => x.id === id); if (c) { Object.assign(c, patch); this.save(); } },
    // the expense book and the day closes (one per day)
    async putExpenses(list) { this.load(); const ids = new Set(list.map((x) => x.id)); this.mem.expenses = this.mem.expenses.filter((x) => !ids.has(x.id)).concat(list); this.save(); },
    async delExpenses(ids) { this.load(); const s = new Set(ids); this.mem.expenses = this.mem.expenses.filter((x) => !s.has(x.id)); this.save(); },
    async putClose(c) { this.load(); this.mem.closes = this.mem.closes.filter((x) => !(x.day === c.day && bOf(x) === bOf(c))).concat([c]); this.save(); },
    watchBooks() { return () => {}; },
    // branches, their stock counts, the team, shifts, the activity log and purchase orders (cap keeps the newest)
    async upsert(coll, list, cap = 0) {
      this.load();
      let arr = this.mem[coll];
      for (const x of list) { const i = arr.findIndex((y) => y.id === x.id); if (i >= 0) arr[i] = x; else arr.push(x); }
      if (cap && arr.length > cap) arr = arr.slice(-cap);
      this.mem[coll] = arr; this.save();
    },
    putBranch(b) { return this.upsert('branches', [b]); },
    putBStock(c) { return this.upsert('bstock', [c]); },
    putStaff(p) { return this.upsert('staff', [p]); },
    addAudit(e) { return this.upsert('audit', [e], 1500); },
    putShift(x) { return this.upsert('shifts', [x], 1000); },
    putPurchase(p) { return this.upsert('purchases', [p], 600); },
    watchTeam() { return () => {}; },
    async getCustomer(phone) { this.load(); return this.mem.customers[phone] ? Object.assign({}, this.mem.customers[phone]) : null; },
    async putCustomer(c) { this.mem.customers[c.phone] = Object.assign({}, c); this.save(); },
    async delCustomers(phones) { for (const p of phones) delete this.mem.customers[p]; this.save(); },
    watchCustomers() { return () => {}; },
    // a signed-in guest's own orders (all of them, for points and history)
    watchOrdersFor(phone, cb) { const run = () => cb(state.orders.filter((o) => o.phone === phone)); run(); return on(run); },
    async seed() { this.mem.menu = defaultMenu(); this.mem.stock = defaultStock(); this.mem.settings = Object.assign({}, this.mem.settings, { menuVer: MENU_VER }); this.save(); },
    async reset() { this.mem = fresh(); this.save(); },
  };

  /* Cloud adapter: the artifact's shared database (all signed-in viewers, live) */
  const Cloud = {
    db: null, unsubs: [], writing: new Map(), holder: rid('tab'), custUnsub: null, bookUnsub: null, teamUnsub: null,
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
      // calls from tables: a problem here never stops orders
      this.unsubs.push(db.collection('calls').orderBy('at', 'desc').limit(60).onSnapshot((s) => { state.calls = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); notify(); }, () => {}));
      // branches and their stock counts: every device needs them (a guest's branch, its hours and what it has in stock)
      this.unsubs.push(db.collection('branches').onSnapshot((s) => { state.branches = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); notify(); }, () => {}));
      this.unsubs.push(db.collection('bstock').onSnapshot((s) => { state.bstock = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); notify(); }, () => {}));
    },
    clean(o) { return JSON.parse(JSON.stringify(o)); },
    setSettings(patch) { const next = Object.assign({}, state.settings, patch); return this.write('cafe/settings', () => this.db.doc('cafe/settings').set(this.clean(next))); },
    putDish(d) { const { id, ...rest } = d; return this.write('menu/' + id, () => this.db.doc('menu/' + id).set(this.clean(rest))); },
    patchDish(id, patch) { return this.write('menu/' + id, () => this.db.doc('menu/' + id).update(this.clean(patch))); },
    delDish(id) { return this.write('menu/' + id, () => this.db.doc('menu/' + id).delete()); },
    putStock(s) { const { id, qty, used, in: _i, out: _o, state: _s, ...rest } = s; return this.write('stock/' + id, () => this.db.doc('stock/' + id).set(this.clean(rest))); },
    delStock(id) { return this.write('stock/' + id, () => this.db.doc('stock/' + id).delete()); },
    // order number + today's token, under a short lease so two phones never get the same pair
    async nextNo(branch = MAIN) {
      const ref = this.db.doc(branch === MAIN ? 'meta/counter' : 'meta/counter-' + branch), mine = state.orders.filter((o) => bOf(o) === branch);
      const floor = Math.max(1000, ...mine.map((o) => o.no || 0)), today = dayKey(Date.now()), tfloor = maxTokenToday(mine);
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
    // many dishes or ingredients (starter menu, upgrades); derived stock fields are not stored
    async putMany(coll, list, progress) { let i = 0; for (const x of list) { const { id, qty, used, in: _i, out: _o, state: _s, ...rest } = x; await this.retry(() => this.db.doc(coll + '/' + id).set(this.clean(rest))); if (++i % 20 === 0 && progress) progress(i, list.length); } },
    addLedger(e) { const { id, ...rest } = e; return this.write('ledger/' + id, () => this.db.doc('ledger/' + id).set(this.clean(rest))); },
    putCall(c) { const { id, ...rest } = c; return this.write('calls/' + id, () => this.db.doc('calls/' + id).set(this.clean(rest))); },
    patchCall(id, patch) { return this.write('calls/' + id, () => this.db.doc('calls/' + id).update(this.clean(patch))); },
    async putExpenses(list) { try { for (const x of list) { const { id, ...rest } = x; await this.retry(() => this.db.doc('expenses/' + id).set(this.clean(rest))); } } catch (e) { handleWriteError(e); throw e; } },
    async delExpenses(ids) { try { for (const id of ids) await this.retry(() => this.db.doc('expenses/' + id).delete()); } catch (e) { handleWriteError(e); throw e; } },
    // the main branch's closes keep the day as their id; other branches' are "branch~day"
    putClose(c) { const id = bOf(c) === MAIN ? c.day : `${c.branch}~${c.day}`; return this.write('closes/' + id, () => this.db.doc('closes/' + id).set(this.clean(c))); },
    putBranch(b) { const { id, ...rest } = b; return this.write('branches/' + id, () => this.db.doc('branches/' + id).set(this.clean(rest))); },
    putBStock(c) { const { id, ...rest } = c; return this.write('bstock/' + id, () => this.db.doc('bstock/' + id).set(this.clean(rest))); },
    putStaff(p) { const { id, ...rest } = p; return this.write('staff/' + id, () => this.db.doc('staff/' + id).set(this.clean(rest))); },
    addAudit(e) { const { id, ...rest } = e; return this.write('audit/' + id, () => this.db.doc('audit/' + id).set(this.clean(rest))); },
    putShift(x) { const { id, ...rest } = x; return this.write('shifts/' + id, () => this.db.doc('shifts/' + id).set(this.clean(rest))); },
    putPurchase(p) { const { id, ...rest } = p; return this.write('purchases/' + id, () => this.db.doc('purchases/' + id).set(this.clean(rest))); },
    // the billing software only, like the customer list: the team, shifts, the activity log and purchase orders
    watchTeam() {
      if (this.teamUnsub) return this.teamUnsub;
      const db = this.db, rows = (s) => s.docs.map((d) => Object.assign({ id: d.id }, d.data()));
      const subs = [
        db.collection('staff').onSnapshot((s) => { state.staff = rows(s); state.team = true; notify(); }, () => { state.team = true; notify(); }),
        db.collection('shifts').orderBy('in', 'desc').limit(300).onSnapshot((s) => { state.shifts = rows(s); notify(); }, () => {}),
        db.collection('audit').orderBy('at', 'desc').limit(400).onSnapshot((s) => { state.audit = rows(s); notify(); }, () => {}),
        db.collection('purchases').orderBy('createdAt', 'desc').limit(300).onSnapshot((s) => { state.purchases = rows(s); notify(); }, () => {}),
      ];
      this.teamUnsub = () => { for (const u of subs) u(); this.teamUnsub = null; };
      return this.teamUnsub;
    },
    // staff only, like the customer list: the expense book and the day closes
    watchBooks() {
      if (this.bookUnsub) return this.bookUnsub;
      const a = this.db.collection('expenses').orderBy('at', 'desc').limit(600).onSnapshot((s) => { state.expenses = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); notify(); }, () => {});
      const b = this.db.collection('closes').orderBy('day', 'desc').limit(240).onSnapshot((s) => { state.closes = s.docs.map((d) => { const x = d.data(); return Object.assign({}, x, { day: x.day || d.id }); }); state.books = true; notify(); }, () => {});
      this.bookUnsub = () => { a(); b(); this.bookUnsub = null; };
      return this.bookUnsub;
    },
    async getCustomer(phone) { const s = await this.db.doc('customers/' + phone).get(); return s.exists ? Object.assign({ phone }, s.data()) : null; },
    putCustomer(c) { const { phone, ...rest } = c; return this.write('customers/' + phone, () => this.db.doc('customers/' + phone).set(this.clean(Object.assign({ phone }, rest)))); },
    async delCustomers(phones) { for (const p of phones) await this.retry(() => this.db.doc('customers/' + p).delete()); },
    // staff only: guests never load the customer list
    watchCustomers() {
      if (this.custUnsub) return this.custUnsub;
      const un = this.db.collection('customers').onSnapshot((s) => { state.customers = s.docs.map((d) => Object.assign({ phone: d.id }, d.data())).sort((a, b) => (b.last || 0) - (a.last || 0)); notify(); }, () => {});
      this.custUnsub = () => { un(); this.custUnsub = null; };
      return this.custUnsub;
    },
    watchOrdersFor(phone, cb) { return this.db.collection('orders').where('phone', '==', phone).onSnapshot((s) => cb(s.docs.map((d) => Object.assign({ id: d.id }, d.data()))), () => {}); },
    async seed(progress) {
      const menu = defaultMenu(), stock = defaultStock(), n = menu.length + stock.length;
      await this.putMany('menu', menu, (i) => progress && progress(i, n));
      await this.putMany('stock', stock, (i) => progress && progress(menu.length + i, n));
      await this.setSettings({ _saved: true, menuVer: MENU_VER });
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
    putStock: (s) => adapter.putStock(s), delStock: (id) => adapter.delStock(id), nextNo: (b) => adapter.nextNo(b || MAIN),
    delCustomers: (l) => adapter.delCustomers(l), putOrder: (o) => adapter.putOrder(o), patchOrder: (id, p) => adapter.patchOrder(id, p), putOrders: (l, pr) => adapter.putOrders(l, pr), delOrders: (ids, pr) => adapter.delOrders(ids, pr),
    addLedger: (e) => adapter.addLedger(e), putCall: (c) => adapter.putCall(c), patchCall: (id, p) => adapter.patchCall(id, p), seed: (pr) => adapter.seed(pr), reset: () => (adapter.reset ? adapter.reset() : null), putMany: (c, l, pr) => adapter.putMany(c, l, pr),
    getCustomer: (p) => adapter.getCustomer(p), putCustomer: (c) => adapter.putCustomer(c), watchCustomers: () => adapter.watchCustomers(), watchOrdersFor: (p, cb) => adapter.watchOrdersFor(p, cb),
    putExpenses: (l) => adapter.putExpenses(l), delExpenses: (ids) => adapter.delExpenses(ids), putClose: (c) => adapter.putClose(c), watchBooks: () => adapter.watchBooks(),
    putBranch: (b) => adapter.putBranch(b), putBStock: (c) => adapter.putBStock(c), putStaff: (p) => adapter.putStaff(p), addAudit: (e) => adapter.addAudit(e),
    putShift: (x) => adapter.putShift(x), putPurchase: (p) => adapter.putPurchase(p), watchTeam: () => adapter.watchTeam(),
  };

  /* A menu saved by an older version is brought up to date once (settings.menuVer): version 2 adds the photo dishes,
     photos and ingredients; version 3 takes the starter dishes that never had a product photo off the menu. */
  // the first starter menu in its order, and the fields this version changed on those dishes when the café never edited them
  const V1_ORDER = ['cappuccino', 'filter-kaapi', 'cold-coffee', 'kulhad-chai', 'mango-lassi', 'croissant', 'muffin', 'donut', 'pancakes', 'avocado-toast', 'club-sandwich', 'chicken-burger', 'margherita', 'penne', 'samosa', 'fries', 'truffle-cake', 'sizzling-brownie'];
  const V1 = {
    pancakes: { name: 'Buttermilk Pancakes', from: '07:00', to: '12:00' }, 'avocado-toast': { from: '07:00', to: '12:00' }, fries: { name: 'Peri Peri Fries' },
    'club-sandwich': { category: 'Mains' }, 'chicken-burger': { category: 'Mains' }, samosa: { category: 'Snacks' },
  };
  // the starter dishes that only ever had a 3D render, no product photo
  const NO_PHOTO = ['cappuccino', 'filter-kaapi', 'cold-coffee', 'kulhad-chai', 'mango-lassi', 'avocado-toast', 'club-sandwich', 'chicken-burger', 'penne', 'samosa', 'donut', 'truffle-cake', 'sizzling-brownie'];
  let upgrading = false;
  async function upgrade() {
    const ver = Number(state.settings.menuVer) || 1;
    if (upgrading || !state.ready || !state.synced || !state.canEdit || !state.menu.length || ver >= MENU_VER) return false;
    upgrading = true;
    try {
      if (ver < 2) {
        const have = new Map(state.menu.map((d) => [d.id, d])), add = [];
        for (const d of defaultMenu()) {
          const cur = have.get(d.id);
          if (!cur) { if (!V1_ORDER.includes(d.id)) add.push(d); continue; } // a starter dish the café deleted stays deleted
          const old = V1[d.id] || {}, patch = {};
          if (d.photo && !cur.photo) patch.photo = d.photo;
          if (cur.sort === V1_ORDER.indexOf(d.id) && cur.sort !== d.sort) patch.sort = d.sort;
          for (const k in old) if (cur[k] === old[k]) patch[k] = d[k];
          if (old.name && cur.name === old.name) Object.assign(patch, { desc: d.desc, inside: d.inside, tags: d.tags });
          if (Object.keys(patch).length) await api.patchDish(d.id, patch);
        }
        if (add.length) await api.putMany('menu', add);
        const haveS = new Set(state.stock.map((x) => x.id)), addS = defaultStock().filter((x) => !haveS.has(x.id));
        if (addS.length) await api.putMany('stock', addS);
      }
      // only the dishes with a product photo stay; a starter dish the café has since given a photo keeps its place
      for (const id of NO_PHOTO) { const cur = state.menu.find((d) => d.id === id); if (cur && !cur.photo) await api.delDish(id); }
      await api.setSettings({ menuVer: MENU_VER });
      return true;
    } catch (e) { console.warn('menu upgrade stopped', e); return false; } finally { upgrading = false; }
  }

  /* ---------------- branches: their settings, who sees which, and each branch's own view of the data ---------------- */
  let bmemo = { key: undefined, list: [] };
  // every branch, the main one first; it exists before the café adds a second and can't be switched off
  function branches() {
    if (bmemo.key === state.branches) return bmemo.list;
    const docs = state.branches || [], main = docs.find((b) => b.id === MAIN);
    const list = [Object.assign({ name: 'Main branch', region: '' }, main || {}, { id: MAIN, active: true }),
      ...docs.filter((b) => b.id !== MAIN).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.name).localeCompare(String(b.name)))];
    bmemo = { key: state.branches, list };
    return list;
  }
  const branchById = (id) => branches().find((b) => b.id === (id || MAIN)) || null;
  const liveBranches = () => branches().filter((b) => b.active !== false);
  const regions = () => (Array.isArray(state.settings.regions) ? state.settings.regions : []);
  const regionName = (id) => { const r = regions().find((x) => x.id === id); return r ? r.name : ''; };
  // a branch document as stored (the main branch's holds only its name and region)
  const rawBranch = (id) => Object.assign({}, (state.branches || []).find((b) => b.id === id) || (id === MAIN ? { name: 'Main branch', region: '' } : {}), { id });
  // the settings that apply at a branch: the café's, with the branch's own place, licence, payments, series, hours and delivery
  let emo = { s: null, b: null, map: new Map() };
  function eff(id) {
    if (emo.s !== state.settings || emo.b !== state.branches) emo = { s: state.settings, b: state.branches, map: new Map() };
    const k = id || MAIN; let o = emo.map.get(k); if (o) return o;
    const b = branchById(k) || branches()[0];
    o = Object.assign({}, state.settings);
    if (b.id !== MAIN) for (const key of BRANCH_KEYS) if (own(b, key) && b[key] !== undefined) o[key] = b[key];
    Object.assign(o, { branch: b.id, branchName: b.name || '', region: b.region || '', multi: liveBranches().length > 1 });
    emo.map.set(k, o); return o;
  }
  // the branches a staff account works in: the owner every branch, a region manager the region's, others their own
  function scopeOf(acct) {
    if (!acct) return [];
    if (acct.role === 'owner') return branches().map((b) => b.id);
    const list = liveBranches();
    if (acct.branch) return list.filter((b) => b.id === acct.branch).map((b) => b.id);
    if (acct.region) return list.filter((b) => b.region === acct.region).map((b) => b.id);
    return acct.role === 'purchase' ? list.map((b) => b.id) : [];
  }
  // a dish switched out of stock at one branch: the main branch keeps the switch on the dish (soldOut), others in branchOut
  const isOut = (d, id) => ((id || MAIN) === MAIN ? !!d.soldOut : !!(d.branchOut && d.branchOut[id]));
  // a branch's stock: the shared ingredients with the branch's own count, reorder level and par. An ingredient
  // the branch never counted is new there (fresh) and never stops a sale until it is counted or delivered.
  let smemo = { s: null, c: null, map: new Map() };
  function stockFor(id) {
    if (!id || id === MAIN) return state.stock;
    if (smemo.s !== state.stock || smemo.c !== state.bstock) smemo = { s: state.stock, c: state.bstock, map: new Map() };
    let l = smemo.map.get(id); if (l) return l;
    const counts = new Map(); for (const c of state.bstock || []) if (c.branch === id) counts.set(c.ing, c);
    l = state.stock.map((x) => {
      const c = counts.get(x.id) || {}, counted = c.baseAt != null && c.baseAt !== '';
      return Object.assign({}, x, { base: counted ? Number(c.base) || 0 : 0, baseAt: counted ? Number(c.baseAt) || 0 : 0, reorder: c.reorder != null ? c.reorder : x.reorder, par: c.par != null ? c.par : x.par }, counted ? {} : { fresh: true });
    });
    smemo.map.set(id, l); return l;
  }
  let mmemo = { m: null, map: new Map() };
  function menuFor(id) {
    if (!id || id === MAIN) return state.menu;
    if (mmemo.m !== state.menu) mmemo = { m: state.menu, map: new Map() };
    let l = mmemo.map.get(id); if (l) return l;
    l = state.menu.map((d) => (!!d.soldOut === isOut(d, id) ? d : Object.assign({}, d, { soldOut: isOut(d, id) })));
    mmemo.map.set(id, l); return l;
  }
  // one branch's records from a list, kept while the list is the same
  const fcache = new WeakMap();
  function only(arr, id) {
    if (!Array.isArray(arr)) return [];
    let m = fcache.get(arr); if (!m) { m = new Map(); fcache.set(arr, m); }
    let r = m.get(id); if (!r) { r = arr.filter((x) => bOf(x) === id); m.set(id, r); }
    return r;
  }
  // one branch's slice of the data, shaped like state; everything else (customers, the team, sync status) reads through
  const vmemo = new Map();
  function view(id) {
    const k = id || MAIN, key = [state.orders, state.ledger, state.calls, state.expenses, state.closes, state.stock, state.bstock, state.menu, state.settings, state.branches];
    const m = vmemo.get(k); if (m && m.key.every((x, i) => x === key[i])) return m.v;
    const v = Object.create(state);
    Object.assign(v, { branch: k, orders: only(state.orders, k), ledger: only(state.ledger, k), calls: only(state.calls, k), expenses: only(state.expenses, k), closes: only(state.closes, k), stock: stockFor(k), menu: menuFor(k), settings: eff(k) });
    vmemo.set(k, { key, v });
    return v;
  }
  // a branch's dishes and ingredients by id and its stock, memoised per change
  const dmemo = new Map();
  function derived(id) {
    const k = id || MAIN, v = view(k), key = [v.menu, v.stock, v.orders, v.ledger];
    const m = dmemo.get(k); if (m && m.key.every((x, i) => x === key[i])) return m;
    const menuById = {}; for (const d of v.menu) menuById[d.id] = d;
    const stockById = {}; for (const x of v.stock) stockById[x.id] = x;
    const r = { key, menuById, stockById, stockMap: computeStock(v.stock, v.orders, v.ledger) };
    dmemo.set(k, r);
    return r;
  }
  // who is signing in: the owner's PIN from setup, or a team member's
  function findStaff(pin) {
    const p = String(pin || '');
    if (!/^\d{4}$/.test(p)) return null;
    if (p === String(state.settings.pin || '1234')) return { id: 'owner', name: String(state.settings.ownerName || '').trim() || 'Owner', role: 'owner' };
    const h = staffHash(p);
    return (state.staff || []).find((x) => x.active !== false && x.pin === h) || null;
  }
  const pinTaken = (pin, exceptId) => String(pin) === String(state.settings.pin || '1234') || (state.staff || []).some((x) => x.id !== exceptId && x.active !== false && x.pin === staffHash(pin));
  // the waiters at a branch whose tables include this one (a waiter with no tables listed covers none)
  const waitersFor = (table, branch) => (state.staff || []).filter((p) => p.role === 'waiter' && p.active !== false && (p.branch || MAIN) === (branch || MAIN) && tableList(p.tables).includes(Number(table)));
  // save settings at a branch: the branch's own keys go on the branch, the rest to the café
  async function setBranchSettings(id, patch) {
    const k = id || MAIN;
    if (k === MAIN) return api.setSettings(patch);
    const org = {}, br = {};
    for (const key in patch) (BRANCH_KEYS.includes(key) ? br : org)[key] = patch[key];
    if (Object.keys(org).length) await api.setSettings(org);
    if (Object.keys(br).length) await api.putBranch(Object.assign(rawBranch(k), br));
  }
  // an ingredient: its shared details (name, unit, cost, supplier) and one branch's count, reorder level and par
  const COUNT_KEYS = ['base', 'baseAt', 'reorder', 'par'];
  const pickIng = (x) => { const o = { id: x.id }; for (const k of ['name', 'unit', 'base', 'baseAt', 'reorder', 'par', 'cost', 'supplier']) if (x[k] !== undefined) o[k] = x[k]; return o; };
  async function putIngredient(id, ing, patch) {
    const k = id || MAIN, master = state.stock.find((x) => x.id === ing);
    if (k === MAIN) return api.putStock(Object.assign(master ? pickIng(master) : { id: ing }, patch));
    const shared = {}, here = {};
    for (const key in patch) (COUNT_KEYS.includes(key) ? here : shared)[key] = patch[key];
    if (!master) await api.putStock(Object.assign({ id: ing, reorder: Number(here.reorder) || 0 }, shared));
    else if (Object.keys(shared).length) await api.putStock(Object.assign(pickIng(master), shared));
    if (Object.keys(here).length) { const cid = `${k}~${ing}`, cur = (state.bstock || []).find((c) => c.id === cid); await api.putBStock(Object.assign({ id: cid, branch: k, ing }, cur || {}, here)); }
  }
  // the first delivery or transfer of an ingredient a branch never counted starts its stock from zero
  async function startTracking(id, ing, at = Date.now()) {
    const x = stockFor(id || MAIN).find((y) => y.id === ing);
    if (x && (x.fresh || x.baseAt == null)) await putIngredient(id, ing, { base: 0, baseAt: at - 1 });
  }
  // switch a dish in or out of stock at one branch
  function setOut(id, dishId, out) {
    const k = id || MAIN, d = state.menu.find((x) => x.id === dishId);
    if (!d) return Promise.resolve();
    if (k === MAIN) return api.patchDish(dishId, { soldOut: !!out });
    const m = Object.assign({}, d.branchOut || {}); if (out) m[k] = true; else delete m[k];
    return api.patchDish(dishId, { branchOut: m });
  }

  return {
    SETTINGS, CATEGORIES, ALLERGENS, defaultMenu, defaultStock, money, rupees, compact, NUM, toMin, pad2, fy, dayKey, startOfDay, time12, dateShort, dateLong, hm,
    bill, deliveryFee, deliveryMin, distKm, reach, hasPoint, cleanAddr, addrOk, addrText, srcKey, lineUnit, lineKey, pickExtras, exIds, computeStock, consumption, dishStatus, extraOk, visible, inWindow, foodCost, rid, orderIds, maxTokenToday, sampleOrders, sampleGuests,
    cleanPhone, fmtPhone, sha256, pinHash, signIn, earnFor, points, redeemable, isEgg, MENU_VER, upgrade,
    stampOn, stampGoal, stampsFor, stampGap, stampRule, card, rewardOff, discParts,
    WEEKDAYS, openState, openLabel, feedback, cleanRating, CALLS, openCalls,
    DECLINE, autoAccept, isDine, stages, stageOf, stageSince, flowTimes, flowAverages, tableList, tablesText, waitersFor,
    EXP_CATS, EXP_PAY, expCat, expStock, cleanExpense, spend, NOTES, cashCount, dayBounds, dayReport, floatFor, supplierPhone, waOrder, sampleExpenses,
    state, on, notify, init, api, derived, safeLS, onWriteError: (fn) => { writeErrorHandler = fn; },
    MAIN, bOf, BRANCH_KEYS, ROLES, roleName, MANAGERS, staffHash, codeOk, nearest, shiftHours, onShift, shiftEnd,
    parOf, suggest, poTotal, PO_STATES, poOpen, poNeedsOk, priceGap, STATIONS, stationOf, MM, menuMatrix,
    branches, branchById, liveBranches, regions, regionName, rawBranch, eff, scopeOf, isOut, stockFor, menuFor, view, findStaff, pinTaken,
    setBranchSettings, putIngredient, pickIng, startTracking, setOut,
  };
})();
