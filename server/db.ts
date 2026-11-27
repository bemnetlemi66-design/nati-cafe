import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

export const db = new Database(path.join(DATA_DIR, 'nati_cafe.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function getUploadsDir(): string {
  return UPLOADS_DIR;
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
      saved_address TEXT,
      saved_lat REAL,
      saved_lng REAL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      price_etb REAL NOT NULL,
      image_url TEXT NOT NULL,
      is_available INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      prep_minutes INTEGER NOT NULL DEFAULT 15,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS offers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      discount_percent REAL NOT NULL,
      min_order_etb REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      valid_until TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT,
      fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('delivery', 'pickup')),
      delivery_address TEXT,
      delivery_lat REAL,
      delivery_lng REAL,
      delivery_place_id TEXT,
      delivery_instructions TEXT,
      subtotal_etb REAL NOT NULL,
      discount_etb REAL NOT NULL DEFAULT 0,
      delivery_fee_etb REAL NOT NULL DEFAULT 0,
      total_etb REAL NOT NULL,
      promo_code TEXT,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('telebirr', 'cbebirr')),
      payment_status TEXT NOT NULL DEFAULT 'Pending' CHECK (payment_status IN ('Pending', 'Successful', 'Failed')),
      payment_reference TEXT,
      gateway_tx_id TEXT,
      payer_phone TEXT,
      customer_tx_reference TEXT,
      payment_proof_url TEXT,
      payment_verified_by TEXT,
      payment_verified_at TEXT,
      payment_note TEXT,
      order_status TEXT NOT NULL DEFAULT 'Order received',
      rejection_reason TEXT,
      assigned_rider_id INTEGER,
      assigned_rider_name TEXT,
      assigned_rider_phone TEXT,
      picked_up_at TEXT,
      rider_delivery_note TEXT,
      delivered_at TEXT,
      delivery_confirmed_by_customer INTEGER NOT NULL DEFAULT 0,
      delivery_confirmed_at TEXT,
      delivery_confirmed_by TEXT,
      delivery_rating INTEGER,
      delivery_feedback TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS riders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      vehicle_info TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      menu_item_id INTEGER NOT NULL,
      item_name TEXT NOT NULL,
      unit_price_etb REAL NOT NULL,
      quantity INTEGER NOT NULL,
      line_total_etb REAL NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL,
      user_id INTEGER,
      target_role TEXT NOT NULL DEFAULT 'customer',
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cafe_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Safe migrations for existing databases
  const existingCols = new Set(
    (db.prepare('PRAGMA table_info(orders)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  const newOrderCols: Array<[string, string]> = [
    ['payer_phone', 'TEXT'],
    ['customer_tx_reference', 'TEXT'],
    ['payment_proof_url', 'TEXT'],
    ['payment_verified_by', 'TEXT'],
    ['payment_verified_at', 'TEXT'],
    ['payment_note', 'TEXT'],
    ['delivered_at', 'TEXT'],
    ['delivery_confirmed_by_customer', 'INTEGER NOT NULL DEFAULT 0'],
    ['delivery_confirmed_at', 'TEXT'],
    ['delivery_confirmed_by', 'TEXT'],
    ['delivery_rating', 'INTEGER'],
    ['delivery_feedback', 'TEXT'],
    ['assigned_rider_id', 'INTEGER'],
    ['assigned_rider_name', 'TEXT'],
    ['assigned_rider_phone', 'TEXT'],
    ['picked_up_at', 'TEXT'],
    ['rider_delivery_note', 'TEXT'],
    ['delivery_lat', 'REAL'],
    ['delivery_lng', 'REAL'],
    ['delivery_place_id', 'TEXT'],
  ];
  for (const [col, colType] of newOrderCols) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE orders ADD COLUMN ${col} ${colType}`);
    }
  }

  const existingUserCols = new Set(
    (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name)
  );
  const newUserCols: Array<[string, string]> = [
    ['saved_lat', 'REAL'],
    ['saved_lng', 'REAL'],
  ];
  for (const [col, colType] of newUserCols) {
    if (!existingUserCols.has(col)) {
      db.exec(`ALTER TABLE users ADD COLUMN ${col} ${colType}`);
    }
  }

  seedInitialData();
}

function seedInitialData(): void {
  const settingsDefaults: Record<string, string> = {
    guest_checkout_enabled: 'true',
    delivery_fee_etb: '80',
    free_delivery_threshold_etb: '1200',
    phone: '+251 11 667 4490',
    whatsapp: '+251 91 124 8890',
    address: 'Bole Medhanialem, Cameroon Street, Addis Ababa, Ethiopia',
    maps_url: 'https://maps.google.com/?q=Bole+Medhanialem+Addis+Ababa+Ethiopia',
    opening_hours: 'Mon – Sun · 6:30 AM – 10:30 PM',
    instagram_url: 'https://instagram.com/naticafe.et',
    facebook_url: 'https://facebook.com/naticafe.et',
    tiktok_url: 'https://tiktok.com/@naticafe.et',
    telebirr_account_name: 'Nati Cafe',
    telebirr_account_number: '+251 91 124 8890',
    cbebirr_account_name: 'Nati Cafe PLC',
    cbebirr_account_number: '1000482910384',
    payment_approval_mode: 'both',
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO cafe_settings (key, value) VALUES (?, ?)'
  );
  for (const [key, value] of Object.entries(settingsDefaults)) {
    insertSetting.run(key, value);
  }

  const categoryCount = (
    db.prepare('SELECT COUNT(*) as count FROM categories').get() as { count: number }
  ).count;

  if (categoryCount === 0) {
    const categories = [
      { name: 'Breakfast', slug: 'breakfast', sort_order: 1 },
      { name: 'Lunch', slug: 'lunch', sort_order: 2 },
      { name: 'Dinner', slug: 'dinner', sort_order: 3 },
      { name: 'Traditional Ethiopian Food', slug: 'traditional-ethiopian-food', sort_order: 4 },
      { name: 'Fast Food', slug: 'fast-food', sort_order: 5 },
      { name: 'Pizza and Burgers', slug: 'pizza-and-burgers', sort_order: 6 },
      { name: 'Coffee and Tea', slug: 'coffee-and-tea', sort_order: 7 },
      { name: 'Fresh Juices', slug: 'fresh-juices', sort_order: 8 },
      { name: 'Cakes and Desserts', slug: 'cakes-and-desserts', sort_order: 9 },
    ];

    const insertCat = db.prepare(
      'INSERT INTO categories (name, slug, sort_order) VALUES (?, ?, ?)'
    );
    const catIds: Record<string, number> = {};
    for (const c of categories) {
      const info = insertCat.run(c.name, c.slug, c.sort_order);
      catIds[c.slug] = Number(info.lastInsertRowid);
    }

    const menuSeed = [
      // Breakfast
      {
        category: 'breakfast',
        name: 'Special Chechebsa & Honey',
        description: 'Warm shredded kitta flatbread tossed in niter kibbeh and berbere, served with pure Tigray white honey and soft-scrambled eggs.',
        price_etb: 290,
        image_url: '/src/assets/images/dish_breakfast_chechebsa_1795596845500.jpg',
        is_featured: 1,
        prep_minutes: 12,
      },
      {
        category: 'breakfast',
        name: 'Nati Artisan Morning Plate',
        description: 'Flaky butter croissants, poached eggs on sourdough, avocado slices, seasonal berries, and house-cured herbs.',
        price_etb: 380,
        image_url: '/src/assets/images/hero_nati_cafe_table_1795596908509.jpg',
        is_featured: 0,
        prep_minutes: 14,
      },
      // Lunch
      {
        category: 'lunch',
        name: 'Rosemary Beef Tibs & Herbed Rice',
        description: 'Tender prime beef cubes seared with caramelized onions, fresh rosemary, green chilies, and fragrant basmati herb rice.',
        price_etb: 540,
        image_url: '/src/assets/images/dish_lunch_tibs_rice_1795596845969.jpg',
        is_featured: 1,
        prep_minutes: 18,
      },
      {
        category: 'lunch',
        name: 'Grilled Chicken & Avocado Bowl',
        description: 'Char-grilled spiced chicken breast over warm quinoa, roasted sweet peppers, fresh greens, and lemon-tahini dressing.',
        price_etb: 460,
        image_url: '/src/assets/images/dish_fastfood_club_wrap_1795596847433.jpg',
        is_featured: 0,
        prep_minutes: 15,
      },
      // Dinner
      {
        category: 'dinner',
        name: 'Pan-Seared Lake Tana Nile Perch',
        description: 'Crisp herb-crusted Nile perch fillet served with roasted baby potatoes, charred lemon, and garlic-herb butter.',
        price_etb: 680,
        image_url: '/src/assets/images/dish_dinner_grilled_fish_1795596846239.jpg',
        is_featured: 1,
        prep_minutes: 22,
      },
      {
        category: 'dinner',
        name: 'Peppercorn Tenderloin Medallions',
        description: 'Slow-seared beef tenderloin medallions finished with roasted root vegetables and reduced Ethiopian coffee-peppercorn jus.',
        price_etb: 760,
        image_url: '/src/assets/images/dish_lunch_tibs_rice_1795596845969.jpg',
        is_featured: 0,
        prep_minutes: 25,
      },
      // Traditional Ethiopian Food
      {
        category: 'traditional-ethiopian-food',
        name: 'Royal Doro Wat & Beyaynetu',
        description: 'Slow-simmered spicy chicken stew with boiled egg, paired with misir wat, kik alicha, gomen, and fresh teff injera.',
        price_etb: 620,
        image_url: '/src/assets/images/dish_ethiopian_beyaynetu_1795596848024.jpg',
        is_featured: 1,
        prep_minutes: 20,
      },
      {
        category: 'traditional-ethiopian-food',
        name: 'Grand Fasting Beyaynetu Platter',
        description: '100% plant-based teff injera platter featuring red lentils, yellow split peas, collard greens, shiro, and beetroot salad.',
        price_etb: 390,
        image_url: '/src/assets/images/dish_ethiopian_beyaynetu_1795596848024.jpg',
        is_featured: 0,
        prep_minutes: 15,
      },
      // Fast Food
      {
        category: 'fast-food',
        name: 'Crispy Chicken & Shawarma Box',
        description: 'Golden herb-breaded chicken tenders, grilled chicken shawarma wrap, spiced fries, and roasted garlic dipping sauce.',
        price_etb: 430,
        image_url: '/src/assets/images/dish_fastfood_club_wrap_1795596847433.jpg',
        is_featured: 1,
        prep_minutes: 12,
      },
      {
        category: 'fast-food',
        name: 'Loaded Berbere Fries & Wings',
        description: 'Double-fried crispy potato wedges dusted with smoked paprika and six glazed wings with house ranch.',
        price_etb: 370,
        image_url: '/src/assets/images/dish_fastfood_club_wrap_1795596847433.jpg',
        is_featured: 0,
        prep_minutes: 12,
      },
      // Pizza and Burgers
      {
        category: 'pizza-and-burgers',
        name: 'Nati Gourmet Brioche Smash Burger',
        description: 'Double seared beef patties, aged cheddar, crisp greens, pickled red onion, and smoky house sauce with fries.',
        price_etb: 510,
        image_url: '/src/assets/images/dish_pizza_burger_1795596848054.jpg',
        is_featured: 1,
        prep_minutes: 15,
      },
      {
        category: 'pizza-and-burgers',
        name: 'Wood-Fired Margherita Pizza',
        description: 'Hand-stretched 48-hour sourdough crust topped with crushed San Marzano tomatoes, fresh mozzarella, and sweet basil.',
        price_etb: 560,
        image_url: '/src/assets/images/dish_pizza_burger_1795596848054.jpg',
        is_featured: 0,
        prep_minutes: 16,
      },
      // Coffee and Tea
      {
        category: 'coffee-and-tea',
        name: 'Yirgacheffe Layered Macchiato',
        description: 'Single-origin washed Yirgacheffe double espresso layered with silky micro-steamed milk and raw cocoa dust.',
        price_etb: 140,
        image_url: '/src/assets/images/dish_coffee_macchiato_1795596848251.jpg',
        is_featured: 1,
        prep_minutes: 5,
      },
      {
        category: 'coffee-and-tea',
        name: 'Traditional Jebena Buna',
        description: 'Freshly pan-roasted Harar Arabica beans brewed in clay jebena with aromatic rue (tena adam).',
        price_etb: 110,
        image_url: '/src/assets/images/dish_coffee_macchiato_1795596848251.jpg',
        is_featured: 1,
        prep_minutes: 8,
      },
      {
        category: 'coffee-and-tea',
        name: 'Spiced Ethiopian Qeshem Chai',
        description: 'Black Ethiopian highland tea steeped with cardamom pods, cinnamon bark, cloves, and steamed milk.',
        price_etb: 105,
        image_url: '/src/assets/images/dish_coffee_macchiato_1795596848251.jpg',
        is_featured: 0,
        prep_minutes: 5,
      },
      // Fresh Juices
      {
        category: 'fresh-juices',
        name: 'Classic Layered Spris Juice',
        description: 'Three vibrant fresh-pressed layers of sweet Rift Valley mango, creamy avocado, and ripe papaya with fresh lime.',
        price_etb: 220,
        image_url: '/src/assets/images/dish_fresh_juice_spris_1795596848256.jpg',
        is_featured: 1,
        prep_minutes: 6,
      },
      {
        category: 'fresh-juices',
        name: 'Cold-Pressed Mango & Mint Cooler',
        description: '100% pure seasonal mango nectar blended with garden mint leaves and crushed ice.',
        price_etb: 185,
        image_url: '/src/assets/images/dish_fresh_juice_spris_1795596848256.jpg',
        is_featured: 0,
        prep_minutes: 5,
      },
      // Cakes and Desserts
      {
        category: 'cakes-and-desserts',
        name: 'Ethiopian Espresso Chocolate Torte',
        description: 'Three-layer dark Valrhona chocolate sponge infused with Jimma espresso ganache and raw cocoa.',
        price_etb: 250,
        image_url: '/src/assets/images/dish_cake_tiramisu_1795596849318.jpg',
        is_featured: 1,
        prep_minutes: 5,
      },
      {
        category: 'cakes-and-desserts',
        name: 'Warm Honey Croissant & Berry Tart',
        description: 'Buttery laminated pastry glazed with Ethiopian highland blossom honey and vanilla bean cream.',
        price_etb: 210,
        image_url: '/src/assets/images/hero_nati_cafe_table_1795596908509.jpg',
        is_featured: 0,
        prep_minutes: 5,
      },
    ];

    const insertItem = db.prepare(`
      INSERT INTO menu_items (category_id, name, description, price_etb, image_url, is_available, is_featured, prep_minutes)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `);

    for (const item of menuSeed) {
      insertItem.run(
        catIds[item.category],
        item.name,
        item.description,
        item.price_etb,
        item.image_url,
        item.is_featured,
        item.prep_minutes
      );
    }
  }

  const offerCount = (
    db.prepare('SELECT COUNT(*) as count FROM offers').get() as { count: number }
  ).count;

  if (offerCount === 0) {
    const insertOffer = db.prepare(`
      INSERT INTO offers (title, subtitle, code, discount_percent, min_order_etb, is_active, valid_until)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `);
    insertOffer.run(
      'Morning Coffee & Breakfast Pairing',
      'Save 15% on orders above 400 ETB when ordering before noon or with any specialty coffee.',
      'BUNA15',
      15,
      400,
      '2026-12-31'
    );
    insertOffer.run(
      'Family Feast Combo',
      'Enjoy 10% off traditional Ethiopian platters, pizzas, and burgers over 900 ETB.',
      'NATI10',
      10,
      900,
      '2026-12-31'
    );
  }
}
