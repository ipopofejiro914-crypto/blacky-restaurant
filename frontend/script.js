(function () {
    // ===== CONSTANTS =====
    const DELIVERY_FEE = 1000;
    const FREE_DELIVERY_THRESHOLD = 15000;

    // ===== STATE =====
    let menuItems = [];
    let cart = [];
    let currentFilter = 'all';
    let orderType = 'delivery';

    // ===== DOM ELEMENTS =====
    const menuGrid = document.getElementById('menuGrid');
    const cartPanel = document.getElementById('cartPanel');
    const cartOverlay = document.getElementById('cartOverlay');
    const cartIcon = document.getElementById('cartIcon');
    const closeCartBtn = document.getElementById('closeCartBtn');
    const cartItemsContainer = document.getElementById('cartItems');
    const cartCountSpan = document.getElementById('cartCount');
    const cartTotalSpan = document.getElementById('cartTotal');
    const cartSubtotalSpan = document.getElementById('cartSubtotal');
    const cartDeliverySpan = document.getElementById('cartDelivery');
    const filterBtns = document.querySelectorAll('.filter-btn');
    const exploreBtn = document.getElementById('exploreBtn');
    const checkoutBtn = document.getElementById('checkoutBtn');
    const clearCartBtn = document.getElementById('clearCartBtn');

    // ===== LOAD MENU FROM API =====
    async function loadMenuFromAPI() {
        try {
            const res = await fetch('/api/menu');
            const data = await res.json();
            menuItems = data.items || [];
            renderMenu(currentFilter);
        } catch (err) {
            console.error('Failed to load menu:', err);
            if (menuGrid) {
                menuGrid.innerHTML = '<p style="text-align:center; color:#C62828; padding:2rem;">Could not load menu. Is the server running?</p>';
            }
        }
    }

    // ===== RENDER MENU =====
    function renderMenu(filter = 'all') {
        if (!menuGrid) return;
        const filtered = filter === 'all'
            ? menuItems
            : menuItems.filter(item => item.category === filter);

        if (filtered.length === 0) {
            menuGrid.innerHTML = '<p style="text-align:center; color:#888; padding:2rem;">No dishes in this category.</p>';
            return;
        }

        menuGrid.innerHTML = filtered.map(item => `
            <div class="menu-item" data-id="${item.id}" data-category="${item.category}">
                <img src="${item.image}" alt="${item.name}" class="item-img" loading="lazy">
                <div class="item-name">${item.name}</div>
                <div class="item-desc">${item.description || ''}</div>
                <div class="item-price">₦${item.price.toLocaleString()}</div>
                <button class="add-to-cart-btn" data-id="${item.id}"><i class="fas fa-plus"></i> Add to Basket</button>
            </div>
        `).join('');

        document.querySelectorAll('.add-to-cart-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                addToCart(Number(btn.dataset.id));
            });
        });
    }

    // ===== ADD TO CART =====
    function addToCart(id) {
        const product = menuItems.find(item => item.id === id);
        if (!product) return;

        const existing = cart.find(item => item.id === id);
        if (existing) {
            existing.quantity += 1;
        } else {
            cart.push({ ...product, quantity: 1 });
        }
        updateCartUI();

        if (cartIcon) {
            cartIcon.style.transform = 'scale(1.2)';
            setTimeout(() => { cartIcon.style.transform = 'scale(1)'; }, 200);
        }
    }

    // ===== SHARED TOTALS HELPER =====
    function computeTotals() {
        const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
        let delivery = 0;
        if (orderType === 'delivery' && subtotal > 0 && subtotal < FREE_DELIVERY_THRESHOLD) {
            delivery = DELIVERY_FEE;
        }
        return { subtotal, delivery, total: subtotal + delivery };
    }

    // ===== UPDATE CART UI =====
    function updateCartUI() {
        const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
        if (cartCountSpan) cartCountSpan.textContent = totalItems;

        if (cartItemsContainer) {
            if (cart.length === 0) {
                cartItemsContainer.innerHTML = `<div style="text-align:center; color:#aaa; padding:2rem 0;">Your basket is empty</div>`;
            } else {
                cartItemsContainer.innerHTML = cart.map(item => `
                    <div class="cart-item" data-id="${item.id}">
                        <img src="${item.image}" alt="${item.name}" class="cart-item-img">
                        <div class="cart-item-info">
                            <div class="cart-item-name">${item.name}</div>
                            <div class="cart-item-price">₦${item.price.toLocaleString()}</div>
                            <div class="cart-item-qty">
                                <button class="qty-btn minus" data-id="${item.id}">−</button>
                                <span>${item.quantity}</span>
                                <button class="qty-btn plus" data-id="${item.id}">+</button>
                            </div>
                        </div>
                        <button class="remove-item" data-id="${item.id}"><i class="fas fa-trash-alt"></i></button>
                    </div>
                `).join('');
            }
        }

        const { subtotal, delivery, total } = computeTotals();
        if (cartSubtotalSpan) cartSubtotalSpan.textContent = `₦${subtotal.toLocaleString()}`;
        if (cartDeliverySpan) {
            cartDeliverySpan.textContent = subtotal === 0
                ? '₦0'
                : delivery === 0 ? 'FREE' : `₦${delivery.toLocaleString()}`;
        }
        if (cartTotalSpan) cartTotalSpan.textContent = `₦${total.toLocaleString()}`;

        document.querySelectorAll('.qty-btn.minus').forEach(btn => {
            btn.addEventListener('click', () => changeQuantity(Number(btn.dataset.id), -1));
        });
        document.querySelectorAll('.qty-btn.plus').forEach(btn => {
            btn.addEventListener('click', () => changeQuantity(Number(btn.dataset.id), 1));
        });
        document.querySelectorAll('.remove-item').forEach(btn => {
            btn.addEventListener('click', () => removeItem(Number(btn.dataset.id)));
        });
    }

    // ===== CHANGE QUANTITY =====
    function changeQuantity(id, delta) {
        const item = cart.find(i => i.id === id);
        if (!item) return;
        const newQty = item.quantity + delta;
        if (newQty <= 0) removeItem(id);
        else { item.quantity = newQty; updateCartUI(); }
    }

    // ===== REMOVE ITEM =====
    function removeItem(id) {
        cart = cart.filter(i => i.id !== id);
        updateCartUI();
    }

    // ===== OPEN / CLOSE CART =====
    function openCart() {
        if (!cartPanel) return;
        cartPanel.classList.add('open');
        if (cartOverlay) cartOverlay.classList.add('active');
        document.body.style.overflow = 'hidden';
    }
    function closeCart() {
        if (!cartPanel) return;
        cartPanel.classList.remove('open');
        if (cartOverlay) cartOverlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    // ===== FILTER BUTTONS =====
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentFilter = btn.dataset.filter;
            renderMenu(currentFilter);
        });
    });

    // ===== CART ICON EVENTS =====
    if (cartIcon) cartIcon.addEventListener('click', openCart);
    if (closeCartBtn) closeCartBtn.addEventListener('click', closeCart);
    if (cartOverlay) cartOverlay.addEventListener('click', closeCart);

    // ===== CLEAR CART =====
    if (clearCartBtn) {
        clearCartBtn.addEventListener('click', () => {
            if (cart.length && confirm('Clear all items from your basket?')) {
                cart = [];
                updateCartUI();
            }
        });
    }

    // ===== EXPLORE BUTTON =====
    if (exploreBtn) {
        exploreBtn.addEventListener('click', () => {
            const menu = document.getElementById('menu');
            if (menu) menu.scrollIntoView({ behavior: 'smooth' });
        });
    }

    // ================================================================
    // CHECKOUT MODAL
    // ================================================================
    const checkoutModal = document.getElementById('checkoutModal');
    const closeCheckoutBtn = document.getElementById('closeCheckoutBtn');
    const placeOrderBtn = document.getElementById('placeOrderBtn');

    function updateCheckoutTotals() {
        const { subtotal, delivery, total } = computeTotals();
        const coSubtotal = document.getElementById('coSubtotal');
        const coDeliveryFee = document.getElementById('coDeliveryFee');
        const coDeliveryLine = document.getElementById('coDeliveryLine');
        const coTotal = document.getElementById('coTotal');

        if (coSubtotal) coSubtotal.textContent = `₦${subtotal.toLocaleString()}`;
        if (coDeliveryFee) {
            if (orderType === 'pickup') coDeliveryFee.textContent = '₦0';
            else if (delivery === 0 && subtotal > 0) coDeliveryFee.textContent = 'FREE';
            else coDeliveryFee.textContent = `₦${delivery.toLocaleString()}`;
        }
        if (coDeliveryLine) coDeliveryLine.style.display = orderType === 'pickup' ? 'none' : 'flex';
        if (coTotal) coTotal.textContent = `₦${total.toLocaleString()}`;
    }

    if (checkoutModal && closeCheckoutBtn && placeOrderBtn) {
        const coTypeButtons = document.querySelectorAll('.co-type');
        const deliveryFields = document.getElementById('deliveryFields');
        const pickupFields = document.getElementById('pickupFields');

        function openCheckout() {
            if (cart.length === 0) {
                alert('Your basket is empty. Add some delicious Naija food first!');
                return;
            }
            updateCheckoutTotals();
            checkoutModal.classList.add('open');
            document.body.style.overflow = 'hidden';
            closeCart();
        }
        function closeCheckout() {
            checkoutModal.classList.remove('open');
            document.body.style.overflow = '';
        }

        if (checkoutBtn) checkoutBtn.addEventListener('click', openCheckout);
        closeCheckoutBtn.addEventListener('click', closeCheckout);
        checkoutModal.addEventListener('click', (e) => {
            if (e.target === checkoutModal) closeCheckout();
        });

        coTypeButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                coTypeButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                orderType = btn.dataset.type;
                if (deliveryFields) deliveryFields.style.display = orderType === 'delivery' ? 'block' : 'none';
                if (pickupFields) pickupFields.style.display = orderType === 'pickup' ? 'block' : 'none';
                updateCheckoutTotals();
                updateCartUI();
            });
        });

        document.querySelectorAll('.co-payment input[type="radio"]').forEach(radio => {
            radio.addEventListener('change', () => {
                document.querySelectorAll('.co-payment').forEach(p => p.classList.remove('selected'));
                const parent = radio.closest('.co-payment');
                if (parent) parent.classList.add('selected');
            });
        });

        placeOrderBtn.addEventListener('click', async () => {
            const name = document.getElementById('coName')?.value.trim() || '';
            const phone = document.getElementById('coPhone')?.value.trim() || '';
            const address = document.getElementById('coAddress')?.value.trim() || '';
            const notes = document.getElementById('coNotes')?.value.trim() || '';
            const pickupTime = document.getElementById('coPickupTime')?.value || 'ASAP';
            const payment = document.querySelector('input[name="payment"]:checked')?.value || 'cash';

            if (name.length < 2) return alert('Please enter your full name');
            if (!/^[0-9+\-\s()]{7,20}$/.test(phone)) return alert('Please enter a valid phone number');
            if (orderType === 'delivery' && !address) return alert('Please enter your delivery address');

            const payload = {
                customer_name: name,
                customer_phone: phone,
                delivery_address: orderType === 'delivery'
                    ? address
                    : `PICKUP at Warri, Delta, Nigeria (${pickupTime})`,
                items: cart.map(i => ({ id: i.id, quantity: i.quantity })),
                notes: `${orderType.toUpperCase()} | Payment: ${payment.toUpperCase()}${notes ? ' | ' + notes : ''}`,
                order_type: orderType,
                payment_method: payment
            };

            placeOrderBtn.disabled = true;
            placeOrderBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Placing order...';

            try {
                const res = await fetch('/api/orders', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Could not place order');

                closeCheckout();

                const methodLabel = payment === 'cash' ? 'Cash' : 'POS on delivery';
                alert(
                    `✅ Order #${data.order.id} placed!\n\n` +
                    `Type: ${orderType === 'delivery' ? 'Delivery' : 'Pickup'}\n` +
                    `Payment: ${methodLabel}\n` +
                    `Total: ₦${data.order.total.toLocaleString()}\n\n` +
                    (orderType === 'delivery'
                        ? 'Your rider will call you shortly.'
                        : 'We will call you when your order is ready for pickup.')
                );

                cart = [];
                updateCartUI();
            } catch (err) {
                alert('❌ ' + err.message);
            } finally {
                placeOrderBtn.disabled = false;
                placeOrderBtn.innerHTML = '<i class="fas fa-check-circle"></i> Place Order';
            }
        });
    } else if (checkoutBtn) {
        // Fallback if modal HTML is missing
        checkoutBtn.addEventListener('click', async () => {
            if (cart.length === 0) return alert('Your basket is empty.');
            const name = prompt('Full name:'); if (!name) return;
            const phone = prompt('Phone:'); if (!phone) return;
            const address = prompt('Address:'); if (!address) return;

            try {
                const res = await fetch('/api/orders', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        customer_name: name,
                        customer_phone: phone,
                        delivery_address: address,
                        items: cart.map(i => ({ id: i.id, quantity: i.quantity }))
                    })
                });
                const data = await res.json();
                if (!res.ok) return alert(data.error || 'Order failed');
                alert(`✅ Order #${data.order.id} placed! Total ₦${data.order.total.toLocaleString()}`);
                cart = [];
                updateCartUI();
                closeCart();
            } catch (err) {
                alert('Network error');
            }
        });
    }

    // ===== ESC KEY CLOSE =====
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (cartPanel && cartPanel.classList.contains('open')) closeCart();
            if (checkoutModal && checkoutModal.classList.contains('open')) {
                checkoutModal.classList.remove('open');
                document.body.style.overflow = '';
            }
        }
    });

    // ===== SMOOTH SCROLL =====
    document.querySelectorAll('.nav-links a').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const target = link.getAttribute('href')?.substring(1);
            if (!target) return;
            const element = document.getElementById(target);
            if (element) element.scrollIntoView({ behavior: 'smooth' });
        });
    });

    // ===== INITIALISE =====
    updateCartUI();
    loadMenuFromAPI();
    setInterval(loadMenuFromAPI, 30000);
})();