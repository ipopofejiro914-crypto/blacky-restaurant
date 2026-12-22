const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir);

const db = new Database(path.join(dataDir, 'restaurant.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ===== TABLES =====
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  password TEXT NOT NULL,
  role TEXT DEFAULT 'customer',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  price INTEGER NOT NULL,
  category TEXT NOT NULL,
  image TEXT,
  featured INTEGER DEFAULT 0,
  available INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  discount INTEGER DEFAULT 0,
  total INTEGER NOT NULL,
  promo_code TEXT,
  status TEXT DEFAULT 'pending',
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  menu_item_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS newsletter (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  location TEXT,
  rating INTEGER NOT NULL,
  comment TEXT NOT NULL,
  approved INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
`);

// ===== SEED DEFAULT ADMIN (only once) =====
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@blacky.com').toLowerCase();
const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);

if (!existingAdmin) {
  const hash = bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'Admin@1234', 10);
  db.prepare(
    'INSERT INTO users (name, email, phone, password, role) VALUES (?, ?, ?, ?, ?)'
  ).run(process.env.ADMIN_NAME || 'Blacky Admin', adminEmail, null, hash, 'admin');
  console.log(`✅ Admin created → email: ${adminEmail} | password: ${process.env.ADMIN_PASSWORD || 'Admin@1234'}`);
}

// ===== SEED MENU (only if empty) =====
const menuCount = db.prepare('SELECT COUNT(*) as c FROM menu_items').get().c;
if (menuCount === 0) {
  const insert = db.prepare(`
    INSERT INTO menu_items (name, description, price, category, image, featured)
    VALUES (@name, @description, @price, @category, @image, @featured)
  `);
  const seed = [
    { name: 'Jollof Rice', description: 'Smoky party jollof with fried plantain and grilled chicken', price: 4500, category: 'rice', featured: 1, image: 'https://images.unsplash.com/photo-1604329760661-e71dc83f8f26?w=400&auto=format&fit=crop&q=80' },
    { name: 'Fried Rice', description: 'Nigerian-style fried rice with mixed vegetables and beef', price: 4000, category: 'rice', featured: 0, image: 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?w=400&auto=format&fit=crop&q=80' },
    { name: 'Pounded Yam & Egusi', description: 'Smooth pounded yam with rich melon seed soup and goat meat', price: 5500, category: 'swallow', featured: 1, image: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=400&auto=format&fit=crop&q=80' },
    { name: 'Eba & Efo Riro', description: 'Cassava swallow with spicy spinach stew and assorted meat', price: 4800, category: 'swallow', featured: 0, image: 'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?w=400&auto=format&fit=crop&q=80' },
    { name: 'Suya Platter', description: 'Spicy grilled beef skewers with yaji spice and onions', price: 6000, category: 'grills', featured: 1, image: 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&auto=format&fit=crop&q=80' },
    { name: 'Peppered Chicken', description: 'Grilled chicken tossed in fiery pepper sauce', price: 5200, category: 'grills', featured: 0, image: 'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?w=400&auto=format&fit=crop&q=80' },
    { name: 'Chilled Zobo', description: 'Refreshing hibiscus drink with ginger and pineapple', price: 1500, category: 'drinks', featured: 1, image: 'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=400&auto=format&fit=crop&q=80' },
    { name: 'Palm Wine', description: 'Fresh tapped palm wine served chilled', price: 2000, category: 'drinks', featured: 0, image: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=400&auto=format&fit=crop&q=80' },
    { name: 'Chapman', description: 'Classic Nigerian cocktail with fruit juice and bitters', price: 1800, category: 'drinks', featured: 0, image: 'https://images.unsplash.com/photo-1536935338788-846bb9981813?w=400&auto=format&fit=crop&q=80' },
    { name: 'Moi Moi', description: 'Steamed bean pudding with peppers and spices', price: 2500, category: 'sides', featured: 0, image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=400&auto=format&fit=crop&q=80' },
    { name: 'Dodo (Fried Plantain)', description: 'Sweet ripe plantain fried to golden perfection', price: 1200, category: 'sides', featured: 0, image: 'https://images.unsplash.com/photo-1601050690597-df0568f70950?w=400&auto=format&fit=crop&q=80' },
    { name: 'Pepper Soup', description: 'Spicy catfish pepper soup with scent leaf', price: 5000, category: 'swallow', featured: 0, image: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?w=400&auto=format&fit=crop&q=80' },
    { name: 'Asun (Peppered Goat)', description: 'Smoky goat meat tossed in pepper and onions', price: 5800, category: 'grills', featured: 0, image: 'https://images.unsplash.com/photo-1544025162-d76694265947?w=400&auto=format&fit=crop&q=80' },
    { name: 'Ofada Rice & Ayamase', description: 'Local ofada rice with green pepper stew', price: 4200, category: 'rice', featured: 0, image: 'https://images.unsplash.com/photo-1512058564366-18510be2db19?w=400&auto=format&fit=crop&q=80' },
    { name: 'Akara & Pap', description: 'Crispy bean cakes with warm fermented corn pap', price: 1800, category: 'sides', featured: 0, image: 'https://images.unsplash.com/photo-1585238342024-78d387f4a707?w=400&auto=format&fit=crop&q=80' },
    { name: 'Fresh Orange Juice', description: 'Freshly squeezed oranges, no added sugar', price: 1400, category: 'drinks', featured: 0, image: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=400&auto=format&fit=crop&q=80' }
  ];
  const tx = db.transaction(rows => rows.forEach(r => insert.run(r)));
  tx(seed);
  console.log('✅ Seeded menu items');
}

// Seed reviews if empty
const reviewCount = db.prepare('SELECT COUNT(*) as c FROM reviews').get().c;
if (reviewCount === 0) {
  const ins = db.prepare('INSERT INTO reviews (name, location, rating, comment, approved) VALUES (?, ?, ?, ?, 1)');
  ins.run('Adeola O.', 'Lekki, Lagos', 5, "The jollof rice tasted exactly like my mum's. Delivery was faster than I expected.");
  ins.run('Chidi M.', 'Yaba, Lagos', 5, 'Ordered suya for a small party and everyone kept asking where I got it from.');
  ins.run('Fatima B.', 'Ikeja, Lagos', 5, 'The zobo is so refreshing! I order it every week now.');
}

module.exports = db;