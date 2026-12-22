require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret';
const DELIVERY_FEE = Number(process.env.DELIVERY_FEE || 1000);
const FREE_DELIVERY_THRESHOLD = Number(process.env.FREE_DELIVERY_THRESHOLD || 15000);
const PROMO_CODE = (process.env.PROMO_CODE || 'NAIJA10').toUpperCase();
const PROMO_DISCOUNT = Number(process.env.PROMO_DISCOUNT || 10);

// ===== MIDDLEWARE =====
// FIXED: helmet CSP allows external images (Unsplash, admin photos, etc.)
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https:", "http:"],
            scriptSrc: ["'self'", "'unsafe-inline'", "https:"],
            styleSrc: ["'self'", "'unsafe-inline'", "https:", "fonts.googleapis.com"],
            fontSrc: ["'self'", "https:", "fonts.gstatic.com", "data:"],
            connectSrc: ["'self'", "https:", "http:"],
            frameSrc: ["'self'"]
        }
    },
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// ===== STATIC FILES =====
app.use('/admin', express.static(path.join(__dirname, '..', 'admin')));
app.use('/frontend', express.static(path.join(__dirname, '..', 'frontend')));
app.use('/assets', express.static(path.join(__dirname, '..', 'assets')));
app.use('/', express.static(path.join(__dirname, '..', 'frontend')));

// ===== RATE LIMITS =====
const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    message: { error: 'Too many requests. Try again later.' }
});
app.use('/api/', generalLimiter);

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    message: { error: 'Too many login attempts. Try again in 15 minutes.' }
});

// ===== AUTH HELPERS =====
function signToken(user) {
    return jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: '7d' }
    );
}

function authRequired(req, res, next) {
    const h = req.headers.authorization;
    if (!h || !h.startsWith('Bearer ')) return res.status(401).json({ error: 'Authentication required' });
    try {
        req.user = jwt.verify(h.split(' ')[1], JWT_SECRET);
        next();
    } catch {
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
}

function adminRequired(req, res, next) {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    next();
}

// ===== HEALTH =====
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'Blacky Restaurant API', time: new Date().toISOString() });
});

// ==================== AUTH ====================
app.post('/api/auth/register', authLimiter, async (req, res) => {
    const { name, email, phone, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Name, email, password required' });
    if (password.length < 6) return res.status(400).json({ error: 'Password too short (min 6)' });

    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
    if (exists) return res.status(409).json({ error: 'Email already registered' });

    const hash = await bcrypt.hash(password, 10);
    const r = db.prepare('INSERT INTO users (name, email, phone, password) VALUES (?, ?, ?, ?)')
        .run(name, email.toLowerCase(), phone || null, hash);

    const user = db.prepare('SELECT id, name, email, phone, role FROM users WHERE id = ?').get(r.lastInsertRowid);
    res.status(201).json({ user, token: signToken(user) });
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const { password: _, ...safe } = user;
    res.json({ user: safe, token: signToken(safe) });
});

// Admin login endpoint
app.post('/api/admin/login', authLimiter, async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    if (user.role !== 'admin') return res.status(403).json({ error: 'This account is not an admin' });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    const { password: _, ...safe } = user;
    res.json({ user: safe, token: signToken(safe) });
});

app.get('/api/auth/me', authRequired, (req, res) => {
    const user = db.prepare('SELECT id, name, email, phone, role FROM users WHERE id = ?').get(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
});

// ==================== MENU (public) ====================
app.get('/api/menu', (req, res) => {
    const { category, featured, search } = req.query;
    let sql = 'SELECT * FROM menu_items WHERE available = 1';
    const params = [];

    if (category && category !== 'all') { sql += ' AND category = ?'; params.push(category); }
    if (featured === 'true') sql += ' AND featured = 1';
    if (search) { sql += ' AND (name LIKE ? OR description LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
    sql += ' ORDER BY id ASC';

    const items = db.prepare(sql).all(...params);
    res.json({ items, count: items.length });
});

app.get('/api/menu/:id', (req, res) => {
    const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(req.params.id);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    res.json({ item });
});

// ==================== PROMO ====================
app.post('/api/promo/validate', (req, res) => {
    const { code, subtotal } = req.body;
    if (!code) return res.status(400).json({ error: 'Code required' });
    if (code.toUpperCase() !== PROMO_CODE) return res.status(400).json({ error: 'Invalid promo code' });

    const discount = Math.round((Number(subtotal || 0) * PROMO_DISCOUNT) / 100);
    res.json({ code: PROMO_CODE, discountPercent: PROMO_DISCOUNT, discount });
});

// ==================== ORDERS (public create) ====================
app.post('/api/orders', (req, res) => {
    const { customer_name, customer_phone, delivery_address, items, promo_code, notes, user_id } = req.body;

    if (!customer_name || !customer_phone || !delivery_address)
        return res.status(400).json({ error: 'Name, phone and delivery address are required' });
    if (!Array.isArray(items) || items.length === 0)
        return res.status(400).json({ error: 'Order must contain at least one item' });
    if (!/^[0-9+\-\s()]{7,20}$/.test(customer_phone))
        return res.status(400).json({ error: 'Invalid phone number' });

    const enriched = [];
    for (const it of items) {
        const dbItem = db.prepare('SELECT id, name, price, available FROM menu_items WHERE id = ?').get(it.id);
        if (!dbItem) return res.status(400).json({ error: `Item ${it.id} not found` });
        if (!dbItem.available) return res.status(400).json({ error: `${dbItem.name} is unavailable` });
        const qty = Math.max(1, parseInt(it.quantity, 10) || 1);
        enriched.push({ id: dbItem.id, name: dbItem.name, price: dbItem.price, quantity: qty });
    }

    const subtotal = enriched.reduce((s, i) => s + i.price * i.quantity, 0);
    const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;

    let discount = 0, appliedPromo = null;
    if (promo_code && promo_code.toUpperCase() === PROMO_CODE) {
        discount = Math.round((subtotal * PROMO_DISCOUNT) / 100);
        appliedPromo = PROMO_CODE;
    }

    const total = subtotal + deliveryFee - discount;

    const insertOrder = db.prepare(`
    INSERT INTO orders (user_id, customer_name, customer_phone, delivery_address, subtotal, delivery_fee, discount, total, promo_code, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
    const insertItem = db.prepare(`
    INSERT INTO order_items (order_id, menu_item_id, name, price, quantity)
    VALUES (?, ?, ?, ?, ?)
  `);

    const tx = db.transaction(() => {
        const r = insertOrder.run(user_id || null, customer_name, customer_phone, delivery_address,
            subtotal, deliveryFee, discount, total, appliedPromo, notes || null);
        const orderId = r.lastInsertRowid;
        enriched.forEach(i => insertItem.run(orderId, i.id, i.name, i.price, i.quantity));
        return orderId;
    });

    const orderId = tx();
    const savedOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    const savedItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);

    res.status(201).json({
        message: 'Order placed successfully',
        order: { ...savedOrder, items: savedItems }
    });
});

app.get('/api/orders/:id', (req, res) => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    res.json({ order: { ...order, items } });
});

// ==================== ADMIN: DASHBOARD STATS ====================
app.get('/api/admin/stats', authRequired, adminRequired, (req, res) => {
    const today = new Date().toISOString().split('T')[0];
    const stats = {
        totalOrders: db.prepare('SELECT COUNT(*) c FROM orders').get().c,
        pendingOrders: db.prepare("SELECT COUNT(*) c FROM orders WHERE status = 'pending'").get().c,
        deliveredOrders: db.prepare("SELECT COUNT(*) c FROM orders WHERE status = 'delivered'").get().c,
        todayOrders: db.prepare("SELECT COUNT(*) c FROM orders WHERE date(created_at) = ?").get(today).c,
        todayRevenue: db.prepare("SELECT COALESCE(SUM(total),0) s FROM orders WHERE date(created_at) = ? AND status != 'cancelled'").get(today).s,
        totalRevenue: db.prepare("SELECT COALESCE(SUM(total),0) s FROM orders WHERE status != 'cancelled'").get().s,
        menuCount: db.prepare('SELECT COUNT(*) c FROM menu_items WHERE available = 1').get().c,
        pendingReviews: db.prepare('SELECT COUNT(*) c FROM reviews WHERE approved = 0').get().c,
        subscribers: db.prepare('SELECT COUNT(*) c FROM newsletter').get().c
    };
    res.json({ stats });
});

// ==================== ADMIN: ORDERS ====================
app.get('/api/admin/orders', authRequired, adminRequired, (req, res) => {
    const { status, search } = req.query;
    let sql = 'SELECT * FROM orders';
    const params = [];
    const clauses = [];

    if (status && status !== 'all') { clauses.push('status = ?'); params.push(status); }
    if (search) {
        clauses.push('(customer_name LIKE ? OR customer_phone LIKE ? OR delivery_address LIKE ?)');
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
    sql += ' ORDER BY id DESC';

    const orders = db.prepare(sql).all(...params);
    const withItems = orders.map(o => ({
        ...o,
        items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id)
    }));
    res.json({ orders: withItems });
});

app.patch('/api/admin/orders/:id/status', authRequired, adminRequired, (req, res) => {
    const { status } = req.body;
    const allowed = ['pending', 'preparing', 'on_the_way', 'delivered', 'cancelled'];
    if (!allowed.includes(status))
        return res.status(400).json({ error: `Status must be one of: ${allowed.join(', ')}` });

    const r = db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'Order not found' });

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
    res.json({ order });
});

app.delete('/api/admin/orders/:id', authRequired, adminRequired, (req, res) => {
    const r = db.prepare('DELETE FROM orders WHERE id = ?').run(req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'Order not found' });
    res.json({ message: 'Order deleted' });
});

// ==================== ADMIN: MENU MANAGEMENT ====================
app.get('/api/admin/menu', authRequired, adminRequired, (req, res) => {
    const items = db.prepare('SELECT * FROM menu_items ORDER BY id ASC').all();
    res.json({ items });
});

app.post('/api/admin/menu', authRequired, adminRequired, (req, res) => {
    const { name, description, price, category, image, featured } = req.body;
    if (!name || !price || !category)
        return res.status(400).json({ error: 'Name, price and category are required' });

    const r = db.prepare(`
    INSERT INTO menu_items (name, description, price, category, image, featured)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(name, description || '', price, category, image || '', featured ? 1 : 0);

    const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(r.lastInsertRowid);
    res.status(201).json({ item });
});

app.patch('/api/admin/menu/:id', authRequired, adminRequired, (req, res) => {
    const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Item not found' });

    const fields = ['name', 'description', 'price', 'category', 'image', 'featured', 'available'];
    const updates = [], values = [];
    fields.forEach(f => {
        if (req.body[f] !== undefined) { updates.push(`${f} = ?`); values.push(req.body[f]); }
    });
    if (!updates.length) return res.status(400).json({ error: 'No fields to update' });

    values.push(req.params.id);
    db.prepare(`UPDATE menu_items SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(req.params.id);
    res.json({ item });
});

app.delete('/api/admin/menu/:id', authRequired, adminRequired, (req, res) => {
    const r = db.prepare('UPDATE menu_items SET available = 0 WHERE id = ?').run(req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'Item not found' });
    res.json({ message: 'Item hidden' });
});

app.patch('/api/admin/menu/:id/restore', authRequired, adminRequired, (req, res) => {
    const r = db.prepare('UPDATE menu_items SET available = 1 WHERE id = ?').run(req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'Item not found' });
    res.json({ message: 'Item restored' });
});

// ==================== ADMIN: REVIEWS ====================
app.get('/api/admin/reviews', authRequired, adminRequired, (req, res) => {
    const reviews = db.prepare('SELECT * FROM reviews ORDER BY approved ASC, id DESC').all();
    res.json({ reviews });
});

app.patch('/api/admin/reviews/:id/approve', authRequired, adminRequired, (req, res) => {
    const r = db.prepare('UPDATE reviews SET approved = 1 WHERE id = ?').run(req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'Review not found' });
    res.json({ message: 'Review approved' });
});

app.delete('/api/admin/reviews/:id', authRequired, adminRequired, (req, res) => {
    const r = db.prepare('DELETE FROM reviews WHERE id = ?').run(req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'Review not found' });
    res.json({ message: 'Review deleted' });
});

// ==================== PUBLIC REVIEWS / NEWSLETTER ====================
app.get('/api/reviews', (req, res) => {
    const reviews = db.prepare('SELECT * FROM reviews WHERE approved = 1 ORDER BY id DESC').all();
    res.json({ reviews });
});

app.post('/api/reviews', (req, res) => {
    const { name, location, rating, comment } = req.body;
    if (!name || !comment) return res.status(400).json({ error: 'Name and comment required' });
    const r = Math.min(5, Math.max(1, Number(rating) || 5));
    const result = db.prepare('INSERT INTO reviews (name, location, rating, comment, approved) VALUES (?, ?, ?, ?, 0)')
        .run(name, location || '', r, comment);
    res.status(201).json({ message: 'Review submitted — pending approval', id: result.lastInsertRowid });
});

app.post('/api/newsletter', (req, res) => {
    const { email } = req.body;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return res.status(400).json({ error: 'Valid email required' });

    try {
        db.prepare('INSERT INTO newsletter (email) VALUES (?)').run(email.toLowerCase());
        res.status(201).json({ message: 'Subscribed!' });
    } catch (e) {
        if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Already subscribed' });
        throw e;
    }
});

app.get('/api/admin/newsletter', authRequired, adminRequired, (req, res) => {
    const list = db.prepare('SELECT * FROM newsletter ORDER BY id DESC').all();
    res.json({ subscribers: list });
});

// ==================== 404 + ERROR ====================
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
    console.error('❌ Server error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

// ==================== START ====================
app.listen(PORT, () => {
    console.log(`\n🚀 Blacky Restaurant API running on http://localhost:${PORT}`);
    console.log(`   Admin login page → http://localhost:${PORT}/admin/login.html`);
    console.log(`   Health:  http://localhost:${PORT}/api/health`);
    console.log(`   Menu:    http://localhost:${PORT}/api/menu\n`);
});