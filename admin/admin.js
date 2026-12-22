(function () {
    const API = 'http://localhost:3001';
    const page = document.currentScript.dataset.page;

    // ================================================================
    // LOGIN PAGE
    // ================================================================
    if (page === 'login') {
        const form = document.getElementById('loginForm');
        const emailEl = document.getElementById('email');
        const passEl = document.getElementById('password');
        const btn = document.getElementById('loginBtn');
        const errEl = document.getElementById('errorMsg');

        // If already logged in, go to dashboard
        if (localStorage.getItem('admin_token')) {
            window.location.href = 'dashboard.html';
            return;
        }

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            errEl.textContent = '';
            btn.disabled = true;
            btn.querySelector('span').textContent = 'Signing in…';

            try {
                const res = await fetch(`${API}/api/admin/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: emailEl.value.trim(), password: passEl.value })
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Login failed');

                localStorage.setItem('admin_token', data.token);
                localStorage.setItem('admin_user', JSON.stringify(data.user));
                window.location.href = 'dashboard.html';
            } catch (err) {
                errEl.textContent = err.message;
                btn.disabled = false;
                btn.querySelector('span').textContent = 'Sign In';
            }
        });
        return;
    }

    // ================================================================
    // DASHBOARD PAGE
    // ================================================================
    const token = localStorage.getItem('admin_token');
    if (!token) { window.location.href = 'login.html'; return; }

    const user = JSON.parse(localStorage.getItem('admin_user') || '{}');
    document.getElementById('adminName').textContent = user.name || 'Admin';
    document.getElementById('adminEmail').textContent = user.email || '';
    document.getElementById('adminAvatar').textContent = (user.name || 'A')[0].toUpperCase();

    // Auth helper
    async function api(path, opts = {}) {
        const res = await fetch(`${API}${path}`, {
            ...opts,
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
                ...(opts.headers || {})
            }
        });
        if (res.status === 401) {
            localStorage.clear();
            window.location.href = 'login.html';
            throw new Error('Session expired');
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Request failed');
        return data;
    }

    // Logout
    document.getElementById('logoutBtn').addEventListener('click', () => {
        if (confirm('Logout from admin panel?')) {
            localStorage.clear();
            window.location.href = 'login.html';
        }
    });

    // Tab switching
    const tabLinks = document.querySelectorAll('.sidebar-nav a');
    const panels = document.querySelectorAll('.tab-panel');
    const pageTitle = document.getElementById('pageTitle');

    tabLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const tab = link.dataset.tab;
            tabLinks.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
            panels.forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));
            pageTitle.textContent = link.textContent.trim().replace(/\d+/g, '').trim();

            if (tab === 'overview') loadStats();
            if (tab === 'orders') loadOrders();
            if (tab === 'menu') loadMenu();
            if (tab === 'reviews') loadReviews();
            if (tab === 'subscribers') loadSubscribers();
        });
    });

    document.getElementById('refreshBtn').addEventListener('click', () => {
        const active = document.querySelector('.sidebar-nav a.active').dataset.tab;
        if (active === 'overview') loadStats();
        if (active === 'orders') loadOrders();
        if (active === 'menu') loadMenu();
        if (active === 'reviews') loadReviews();
        if (active === 'subscribers') loadSubscribers();
    });

    // ==================== STATS / OVERVIEW ====================
    async function loadStats() {
        try {
            const { stats } = await api('/api/admin/stats');
            document.getElementById('statTotalOrders').textContent = stats.totalOrders;
            document.getElementById('statPendingOrders').textContent = stats.pendingOrders;
            document.getElementById('statTodayOrders').textContent = stats.todayOrders;
            document.getElementById('statTodayRevenue').textContent = '₦' + stats.todayRevenue.toLocaleString();
            document.getElementById('statDeliveredOrders').textContent = stats.deliveredOrders;
            document.getElementById('statTotalRevenue').textContent = '₦' + stats.totalRevenue.toLocaleString();
            document.getElementById('statMenuCount').textContent = stats.menuCount;
            document.getElementById('statSubscribers').textContent = stats.subscribers;
            document.getElementById('pendingBadge').textContent = stats.pendingOrders;
            document.getElementById('reviewsBadge').textContent = stats.pendingReviews;

            const { orders } = await api('/api/admin/orders');
            const recent = orders.slice(0, 5);
            const recentEl = document.getElementById('recentOrders');
            if (!recent.length) {
                recentEl.innerHTML = '<p style="color:#888;">No orders yet.</p>';
            } else {
                recentEl.innerHTML = recent.map(o => `
                    <div class="recent-order-row">
                        <div>
                            <div class="name">#${o.id} · ${o.customer_name}</div>
                            <div class="meta">${o.customer_phone} · ${new Date(o.created_at).toLocaleString()}</div>
                        </div>
                        <div style="text-align:right;">
                            <div class="name">₦${o.total.toLocaleString()}</div>
                            <span class="status-badge status-${o.status}">${o.status.replace('_', ' ')}</span>
                        </div>
                    </div>
                `).join('');
            }
        } catch (err) { console.error(err); }
    }

    // ==================== ORDERS ====================
    async function loadOrders() {
        const search = document.getElementById('orderSearch').value.trim();
        const status = document.getElementById('orderStatusFilter').value;
        const params = new URLSearchParams();
        if (search) params.set('search', search);
        if (status && status !== 'all') params.set('status', status);

        const listEl = document.getElementById('ordersList');
        listEl.innerHTML = 'Loading…';

        try {
            const { orders } = await api(`/api/admin/orders?${params.toString()}`);
            if (!orders.length) { listEl.innerHTML = '<p style="color:#888;">No orders match.</p>'; return; }

            listEl.innerHTML = orders.map(o => `
                <div class="order-card ${o.status}">
                    <div class="order-head">
                        <div>
                            <strong class="order-id">#${o.id}</strong> · ${o.customer_name}
                            <div class="order-meta">
                                📞 ${o.customer_phone}<br>
                                📍 ${o.delivery_address}<br>
                                🕒 ${new Date(o.created_at).toLocaleString()}
                            </div>
                        </div>
                        <div style="text-align:right;">
                            <div class="order-total">₦${o.total.toLocaleString()}</div>
                            <span class="status-badge status-${o.status}">${o.status.replace('_', ' ')}</span>
                        </div>
                    </div>
                    <ul class="order-items-list">
                        ${o.items.map(i => `<li>• ${i.name} × ${i.quantity} — ₦${(i.price * i.quantity).toLocaleString()}</li>`).join('')}
                    </ul>
                    <div style="font-size:0.82rem; color:#6B5A4A; margin-bottom:0.6rem;">
                        Subtotal: ₦${o.subtotal.toLocaleString()} · Delivery: ₦${o.delivery_fee.toLocaleString()}
                        ${o.discount ? ' · Discount: -₦' + o.discount.toLocaleString() : ''}
                        ${o.promo_code ? ' · Promo: ' + o.promo_code : ''}
                    </div>
                    <div class="order-actions">
                        <select data-order="${o.id}" class="status-select">
                            ${['pending', 'preparing', 'on_the_way', 'delivered', 'cancelled'].map(s =>
                `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s.replace('_', ' ')}</option>`).join('')}
                        </select>
                        <button class="delete-btn" data-delete="${o.id}"><i class="fas fa-trash"></i> Delete</button>
                    </div>
                </div>
            `).join('');

            // Status change
            document.querySelectorAll('.status-select').forEach(sel => {
                sel.addEventListener('change', async () => {
                    try {
                        await api(`/api/admin/orders/${sel.dataset.order}/status`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: sel.value })
                        });
                        loadOrders();
                        loadStats();
                    } catch (e) { alert(e.message); }
                });
            });

            // Delete
            document.querySelectorAll('.delete-btn[data-delete]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    if (!confirm('Delete this order permanently?')) return;
                    try {
                        await api(`/api/admin/orders/${btn.dataset.delete}`, { method: 'DELETE' });
                        loadOrders();
                        loadStats();
                    } catch (e) { alert(e.message); }
                });
            });
        } catch (err) { listEl.innerHTML = `<p style="color:#C62828;">${err.message}</p>`; }
    }

    document.getElementById('applyOrderFilter').addEventListener('click', loadOrders);

    // ==================== MENU ====================
    async function loadMenu() {
        const listEl = document.getElementById('menuList');
        listEl.innerHTML = 'Loading…';
        try {
            const { items } = await api('/api/admin/menu');
            listEl.innerHTML = items.map(it => `
                <div class="admin-menu-card">
                    <img src="${it.image || 'https://via.placeholder.com/300x180?text=No+Image'}" alt="${it.name}">
                    <h3>${it.name}</h3>
                    <div class="price">₦${it.price.toLocaleString()}</div>
                    <div class="meta">${it.category}</div>
                    <div class="tags">
                        ${it.featured ? '<span class="tag tag-featured">Bestseller</span>' : ''}
                        ${!it.available ? '<span class="tag tag-hidden">Hidden</span>' : ''}
                    </div>
                    <div class="card-actions">
                        <button class="edit-btn" data-edit="${it.id}"><i class="fas fa-pen"></i> Edit</button>
                        ${it.available
                    ? `<button class="hide-btn" data-hide="${it.id}"><i class="fas fa-eye-slash"></i> Hide</button>`
                    : `<button class="restore-btn" data-restore="${it.id}"><i class="fas fa-eye"></i> Restore</button>`}
                    </div>
                </div>
            `).join('');

            // Edit
            document.querySelectorAll('[data-edit]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const it = items.find(x => x.id == btn.dataset.edit);
                    openMenuModal(it);
                });
            });

            // Hide
            document.querySelectorAll('[data-hide]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    if (!confirm('Hide this item from the menu?')) return;
                    try {
                        await api(`/api/admin/menu/${btn.dataset.hide}`, { method: 'DELETE' });
                        loadMenu();
                    } catch (e) { alert(e.message); }
                });
            });

            // Restore
            document.querySelectorAll('[data-restore]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        await api(`/api/admin/menu/${btn.dataset.restore}/restore`, { method: 'PATCH' });
                        loadMenu();
                    } catch (e) { alert(e.message); }
                });
            });
        } catch (err) { listEl.innerHTML = `<p style="color:#C62828;">${err.message}</p>`; }
    }

    // ==================== MENU MODAL ====================
    const menuModal = document.getElementById('menuModal');
    const menuForm = document.getElementById('menuForm');
    const menuIdInput = document.getElementById('menuId');
    const modalTitle = document.getElementById('modalTitle');

    function openMenuModal(item = null) {
        if (item) {
            modalTitle.textContent = 'Edit Menu Item';
            menuIdInput.value = item.id;
            document.getElementById('menuName').value = item.name;
            document.getElementById('menuDescription').value = item.description || '';
            document.getElementById('menuPrice').value = item.price;
            document.getElementById('menuCategory').value = item.category;
            document.getElementById('menuImage').value = item.image || '';
            document.getElementById('menuFeatured').checked = !!item.featured;
        } else {
            modalTitle.textContent = 'Add Menu Item';
            menuIdInput.value = '';
            menuForm.reset();
        }
        menuModal.classList.add('open');
    }

    document.getElementById('addMenuItemBtn').addEventListener('click', () => openMenuModal(null));
    document.getElementById('cancelMenuBtn').addEventListener('click', () => menuModal.classList.remove('open'));

    menuForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
            name: document.getElementById('menuName').value.trim(),
            description: document.getElementById('menuDescription').value.trim(),
            price: Number(document.getElementById('menuPrice').value),
            category: document.getElementById('menuCategory').value,
            image: document.getElementById('menuImage').value.trim(),
            featured: document.getElementById('menuFeatured').checked ? 1 : 0
        };
        try {
            if (menuIdInput.value) {
                await api(`/api/admin/menu/${menuIdInput.value}`, {
                    method: 'PATCH',
                    body: JSON.stringify(payload)
                });
            } else {
                await api('/api/admin/menu', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });
            }
            menuModal.classList.remove('open');
            loadMenu();
        } catch (err) { alert(err.message); }
    });

    // ==================== REVIEWS ====================
    async function loadReviews() {
        const listEl = document.getElementById('reviewsList');
        listEl.innerHTML = 'Loading…';
        try {
            const { reviews } = await api('/api/admin/reviews');
            if (!reviews.length) { listEl.innerHTML = '<p style="color:#888;">No reviews yet.</p>'; return; }

            listEl.innerHTML = reviews.map(r => `
                <div class="review-admin-card">
                    <div class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
                    <div class="comment">"${r.comment}"</div>
                    <div class="author">— ${r.name} ${r.location ? '(' + r.location + ')' : ''}</div>
                    <div style="font-size:0.75rem; color:#888; margin-top:0.2rem;">
                        ${r.approved ? '✅ Approved' : '⏳ Pending approval'} · ${new Date(r.created_at).toLocaleDateString()}
                    </div>
                    <div class="actions">
                        ${!r.approved ? `<button class="approve-btn" data-approve="${r.id}">Approve</button>` : ''}
                        <button class="delete-btn" data-delrev="${r.id}">Delete</button>
                    </div>
                </div>
            `).join('');

            document.querySelectorAll('[data-approve]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    try {
                        await api(`/api/admin/reviews/${btn.dataset.approve}/approve`, { method: 'PATCH' });
                        loadReviews(); loadStats();
                    } catch (e) { alert(e.message); }
                });
            });

            document.querySelectorAll('[data-delrev]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    if (!confirm('Delete this review?')) return;
                    try {
                        await api(`/api/admin/reviews/${btn.dataset.delrev}`, { method: 'DELETE' });
                        loadReviews(); loadStats();
                    } catch (e) { alert(e.message); }
                });
            });
        } catch (err) { listEl.innerHTML = `<p style="color:#C62828;">${err.message}</p>`; }
    }

    // ==================== SUBSCRIBERS ====================
    async function loadSubscribers() {
        const listEl = document.getElementById('subscribersList');
        listEl.innerHTML = 'Loading…';
        try {
            const { subscribers } = await api('/api/admin/newsletter');
            if (!subscribers.length) { listEl.innerHTML = '<p style="color:#888;">No subscribers yet.</p>'; return; }
            listEl.innerHTML = subscribers.map(s => `
                <div class="subscriber-row">
                    <span>${s.email}</span>
                    <span style="color:#888; font-size:0.8rem;">${new Date(s.created_at).toLocaleDateString()}</span>
                </div>
            `).join('');
        } catch (err) { listEl.innerHTML = `<p style="color:#C62828;">${err.message}</p>`; }
    }

    // ==================== INIT ====================
    loadStats();
})();