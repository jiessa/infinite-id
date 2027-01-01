const $ = (selector, root = document) => root.querySelector(selector);
const money = (value) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
const fmtDate = (value) => new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' }).format(new Date(value));
const esc = (value = '') => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const roleName = (role) => ({ ADMIN: 'Administrator', CS: 'Customer Service', DISTRIBUTOR: 'Distributor', AFFILIATOR: 'Affiliator', CUSTOMER: 'Customer' }[role] || role);
const imgFallback = 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=900&q=80';
const state = { user: null, page: 'home', adminPage: 'overview', products: [], categories: [], cart: [], orders: [], selectedOrder: null, settings: { whatsapp: null }, search: '', category: '', sort: 'featured' };

async function api(path, options = {}) {
  const headers = { ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...options.headers };
  const response = await fetch(`/api${path}`, { credentials: 'same-origin', ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Permintaan gagal (${response.status}).`);
    error.status = response.status;
    error.details = data.details;
    throw error;
  }
  return data;
}
function toast(message, error = false) {
  const root = $('#toast-root');
  root.innerHTML = `<div class="toast ${error ? 'error' : ''}">${esc(message)}</div>`;
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => { root.innerHTML = ''; }, 3200);
}
function showLogin() {
  state.user = null;
  $('#app').innerHTML = `
    <main class="login-screen">
      <section class="login-visual">
        <img src="https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1500&q=90" alt="Interior bernuansa hangat">
        <div class="login-brand-overlay"><div class="eyebrow" style="color:#fff">Pilihan untuk setiap ruang</div><h1 class="serif">INFINITEAM</h1><p>Temukan hal baik untuk keseharian.</p></div>
      </section>
      <section class="login-panel"><div class="login-inner">
        <div class="brand brand-login"><img class="brand-logo brand-logo-login" src="/assets/logo.png" alt="INFINITEAM"><span class="brand-name">INFINITEAM<small>Marketplace multi-role</small></span></div>
        <div class="eyebrow">Selamat datang kembali</div><h2>Masuk ke akun Anda.</h2>
        <p class="login-intro">Katalog dan harga akan menyesuaikan dengan jenis akun yang diberikan kepada Anda.</p>
        <form id="login-form">
          <div class="form-group"><label for="identity">Email / Username</label><input id="identity" name="identity" required autocomplete="username" placeholder="nama@email.id"></div>
          <div class="form-group"><label for="password">Kata sandi</label><input id="password" name="password" type="password" required autocomplete="current-password" placeholder="Masukkan kata sandi"></div>
          <div class="login-meta"><span>Gunakan akun yang diberikan Customer Service.</span><a href="${csLink()}" target="_blank" rel="noreferrer">Butuh bantuan?</a></div>
          <button class="btn" type="submit">Masuk <span>→</span></button>
        </form>
        <div class="login-divider"></div>
        <div class="login-help">Belum memiliki akun? Hubungi Customer Service untuk pendaftaran.<a class="btn btn-outline" href="${csLink()}" target="_blank" rel="noreferrer">Hubungi CS via WhatsApp ↗</a></div>
        ${location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? `<div class="demo-access"><p>AKUN DEMO PENGEMBANGAN · Password: <b>Infiniteam#2027</b></p><div class="demo-buttons"><button type="button" data-action="demo-login" data-email="admin@infiniteam.id">Admin</button><button type="button" data-action="demo-login" data-email="cs@infiniteam.id">CS</button><button type="button" data-action="demo-login" data-email="distributor@infiniteam.id">Distributor</button><button type="button" data-action="demo-login" data-email="affiliator@infiniteam.id">Affiliator</button><button type="button" data-action="demo-login" data-email="customer@infiniteam.id">Customer</button></div></div>` : ''}
      </div></section>
    </main>`;
}
function csLink() { const phone = state.settings.whatsapp || '6281234567890'; return `https://wa.me/${encodeURIComponent(phone)}?text=${encodeURIComponent('Halo Customer Service Infiniteam.id, saya ingin bertanya tentang akun marketplace.')}`; }

async function start() {
  try { const settings = await api('/public/settings'); state.settings = settings.data || state.settings; } catch {}
  try {
    const result = await api('/auth/me');
    state.user = result.user;
    await enterApp();
  } catch { showLogin(); }
}
async function enterApp() {
  if (!state.user) return showLogin();
  if (state.user.mustChangePassword) return renderChangePassword();
  if (['ADMIN', 'CS'].includes(state.user.role)) {
    state.page = 'admin'; state.adminPage = 'overview'; await renderAdmin();
  } else {
    state.page = 'home'; await loadStoreData(); renderHome();
  }
}
async function loadStoreData() {
  const [products, categories, cart] = await Promise.all([api('/products'), api('/categories'), api('/cart')]);
  state.products = products.data || [];
  state.categories = categories.data || [];
  state.cart = cart.data || [];
}
function header() {
  const count = state.cart.reduce((n, item) => n + item.quantity, 0);
  return `<div class="announcement">PENGALAMAN BELANJA YANG LEBIH PERSONAL · HARGA KHUSUS SESUAI JENIS AKUN</div>
    <header class="site-header"><div class="header-inner">
      <a class="brand" href="#" data-action="home"><img class="brand-logo" src="/assets/logo.png" alt="INFINITEAM"><span class="brand-name">INFINITEAM<small>Everyday, thoughtfully</small></span></a>
      <nav class="nav"><a href="#koleksi" data-action="catalog">Semua Produk</a>${state.categories.slice(0, 3).map((c) => `<a href="#" data-action="category" data-slug="${esc(c.slug)}">${esc(c.name)}</a>`).join('')}</nav>
      <div class="header-actions"><button class="icon-btn" data-action="catalog">⌕ <span>Cari</span></button><button class="icon-btn" data-action="account">♙ <span>Akun</span></button><button class="icon-btn" data-action="cart">♧ <span>Tas</span></button><span class="cart-count">${count}</span></div>
    </div></header><div class="role-note"><span>Masuk sebagai <b>${esc(state.user.name)}</b> · ${roleName(state.user.role)}</span><span>Harga khusus akun Anda</span></div>`;
}
function footer() {
  return `<footer class="site-footer"><div class="shell"><div class="footer-grid">
    <div class="footer-brand"><a class="brand" href="#" data-action="home"><img class="brand-logo" src="/assets/logo.png" alt="INFINITEAM"><span class="brand-name">INFINITEAM<small>Everyday, thoughtfully</small></span></a><p class="serif">Hal-hal baik untuk menemani keseharian.</p><span class="eyebrow">Dibuat untuk hidup yang lebih nyaman.</span></div>
    <div class="footer-col"><h4>Jelajahi</h4><a href="#" data-action="catalog">Semua Produk</a>${state.categories.map((c) => `<a href="#" data-action="category" data-slug="${esc(c.slug)}">${esc(c.name)}</a>`).join('')}</div>
    <div class="footer-col"><h4>Akun Saya</h4><a href="#" data-action="orders">Riwayat Pesanan</a><a href="#" data-action="orders">Lacak Pesanan</a><a href="#" data-action="account">Profil Saya</a></div>
    <div class="footer-col"><h4>Bantuan</h4><p>Senin – Sabtu<br>08.00 – 17.00 WIB</p><p>Customer Service<br>cs@infiniteam.id</p><a href="${csLink()}" target="_blank" rel="noreferrer">WhatsApp Customer Service ↗</a></div>
  </div><div class="footer-bottom"><span>© ${new Date().getFullYear()} Infiniteam.id.</span><span>Marketplace multi-role · Asia/Jakarta</span></div></div></footer>`;
}
function productCard(p) {
  return `<article class="product-card"><div class="product-image" data-action="detail" data-id="${p.id}"><img loading="lazy" src="${esc(p.imageUrl || imgFallback)}" alt="${esc(p.name)}" onerror="this.src='${imgFallback}'">${p.isFeatured ? '<span class="product-flag">Pilihan</span>' : ''}<button class="quick-add" data-action="add-cart" data-id="${p.id}" ${p.stock < 1 ? 'disabled' : ''}>${p.stock < 1 ? 'Stok habis' : '+ Tambahkan ke tas'}</button></div><div class="product-info"><div class="product-info-top"><h3>${esc(p.name)}</h3><span class="product-price">${money(p.price)}</span></div><div class="product-meta">${esc(p.category?.name || 'Koleksi Infiniteam')} · ${p.stock > 0 ? `Tersedia ${p.stock}` : 'Stok habis'}</div></div></article>`;
}
function productSection(title, eyebrow, products, action = true) {
  return `<section class="section"><div class="shell"><div class="section-head"><div><div class="eyebrow">${eyebrow}</div><h2 class="serif">${title}</h2></div>${action ? '<a href="#koleksi" class="text-link" data-action="catalog">Jelajahi semua produk ↗</a>' : ''}</div><div class="product-grid">${products.length ? products.map(productCard).join('') : '<div class="empty">Produk akan ditampilkan di sini.</div>'}</div></div></section>`;
}
function renderHome() {
  state.page = 'home';
  const featured = state.products.filter((p) => p.isFeatured).slice(0, 4);
  const newest = [...state.products].slice(0, 4);
  const categories = state.categories.slice(0, 3);
  $('#app').innerHTML = `${header()}<main>
    <section class="hero shell"><div class="hero-frame"><div class="hero-copy"><div class="eyebrow">A thoughtful way of living</div><h1 class="serif">Ritual kecil, hidup lebih berarti.</h1><p>Temukan pilihan produk untuk menemani keseharian, menghadirkan rasa nyaman di setiap ruang dan rutinitas.</p><button class="btn" data-action="catalog">Jelajahi koleksi <span>→</span></button></div><div class="hero-media"><img src="https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1500&q=90" alt="Ruang dengan nuansa natural"><span class="hero-tag">Curated for everyday living</span></div></div></section>
    ${productSection('Trending Now.', 'Pilihan yang sedang diminati', featured.length ? featured : state.products.slice(0, 4))}
    <section class="shell"><div class="story"><div class="story-image"><img src="https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=1400&q=85" alt="Detail interior dan produk natural"></div><div class="story-copy"><div class="eyebrow">The Infiniteam journal</div><h2 class="serif">Ruang yang baik dimulai dari hal sederhana.</h2><p>Kami percaya pilihan yang tepat tidak harus berlebihan. Temukan produk pilihan yang mengutamakan fungsi, kenyamanan, dan karakter.</p><button class="text-link" data-action="catalog">Kenali koleksi kami ↗</button></div></div></section>
    <section class="section"><div class="shell"><div class="section-head"><div><div class="eyebrow">Explore by mood</div><h2 class="serif">Temukan kategorinya.</h2></div></div><div class="category-grid">${categories.map((c, i) => `<a class="category-tile" href="#" data-action="category" data-slug="${esc(c.slug)}"><img src="${esc(c.imageUrl || state.products.find(p => p.category?.id === c.id)?.imageUrl || imgFallback)}" alt="${esc(c.name)}"><span class="category-name">${esc(c.name)}</span></a>`).join('')}</div></div></section>
    ${productSection('New Arrivals.', 'Baru hadir di Infiniteam', newest)}
    <div class="shell"><div class="benefit-strip"><div class="benefit">Pilihan produk terkurasi</div><div class="benefit">Pembayaran aman dan terverifikasi</div><div class="benefit">Dukungan pelanggan</div></div></div>
    ${productSection('Best in Categories.', 'Temukan pilihan untuk Anda', state.products.slice(2, 6))}
  </main>${footer()}`;
}
async function renderCatalog() {
  state.page = 'catalog';
  const query = new URLSearchParams();
  if (state.search) query.set('q', state.search);
  if (state.category) query.set('category', state.category);
  if (state.sort) query.set('sort', state.sort);
  const [products] = await Promise.all([api(`/products?${query.toString()}`)]);
  state.products = products.data || [];
  $('#app').innerHTML = `${header()}<main class="shell page-content"><div class="page-title"><div><div class="eyebrow">Koleksi Infiniteam</div><h1 class="serif">Semua produk.</h1></div><p class="muted">Harga ditampilkan sesuai akun ${roleName(state.user.role)}.</p></div>
    <div class="catalog-tools"><input class="field" id="catalog-search" placeholder="Cari produk atau SKU..." value="${esc(state.search)}"><select id="catalog-category"><option value="">Semua kategori</option>${state.categories.map((c) => `<option value="${esc(c.slug)}" ${state.category === c.slug ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><select id="catalog-sort"><option value="featured" ${state.sort === 'featured' ? 'selected' : ''}>Pilihan</option><option value="newest" ${state.sort === 'newest' ? 'selected' : ''}>Terbaru</option><option value="price-low" ${state.sort === 'price-low' ? 'selected' : ''}>Harga terendah</option><option value="price-high" ${state.sort === 'price-high' ? 'selected' : ''}>Harga tertinggi</option></select></div>
    <div class="product-grid">${state.products.length ? state.products.map(productCard).join('') : '<div class="empty">Produk tidak ditemukan.</div>'}</div></main>${footer()}`;
}
async function renderCart() {
  state.page = 'cart';
  const result = await api('/cart'); state.cart = result.data || [];
  const subtotal = result.subtotal || 0;
  $('#app').innerHTML = `${header()}<main class="shell page-content"><div class="page-title"><div><div class="eyebrow">Pilihan Anda</div><h1 class="serif">Tas belanja.</h1></div></div>
    ${state.cart.length ? `<div class="cart-layout"><section>${state.cart.map((item) => `<div class="cart-row"><img src="${esc(item.product.imageUrl || imgFallback)}" alt="${esc(item.product.name)}"><div><h3>${esc(item.product.name)}</h3><div class="muted" style="font-size:9px">${money(item.unitPrice)} / produk</div><div class="qty"><button data-action="cart-qty" data-id="${item.product.id}" data-qty="${item.quantity - 1}">−</button><span>${item.quantity}</span><button data-action="cart-qty" data-id="${item.product.id}" data-qty="${item.quantity + 1}">+</button></div></div><div style="text-align:right"><b style="font-size:11px">${money(item.lineTotal)}</b><br><button class="mini-btn" style="margin-top:12px" data-action="remove-cart" data-id="${item.product.id}">Hapus</button></div></div>`).join('')}</section><aside class="summary-box"><div class="eyebrow">Ringkasan belanja</div><h3>Subtotal</h3><div class="summary-line"><span>${state.cart.reduce((n, i) => n + i.quantity, 0)} produk</span><b>${money(subtotal)}</b></div><div class="summary-line"><span>Pengiriman</span><span>Dihitung saat checkout</span></div><button class="btn" style="width:100%;margin-top:18px" data-action="checkout">Lanjut ke checkout →</button><button class="btn btn-outline" style="width:100%;margin-top:9px" data-action="catalog">Lanjut belanja</button></aside></div>` : '<div class="empty"><h2 class="serif">Tas belanja masih kosong.</h2><p>Temukan pilihan yang ingin Anda bawa pulang.</p><button class="btn" data-action="catalog">Jelajahi produk</button></div>'}</main>${footer()}`;
}
async function renderCheckout() {
  state.page = 'checkout';
  const result = await api('/cart'); state.cart = result.data || [];
  if (!state.cart.length) return renderCart();
  const total = (result.subtotal || 0) + 15000;
  $('#app').innerHTML = `${header()}<main class="shell page-content"><div class="page-title"><div><div class="eyebrow">Satu langkah lagi</div><h1 class="serif">Checkout.</h1></div></div><form id="checkout-form" class="checkout-layout"><section><div class="form-panel"><h3 class="serif" style="font-size:24px;margin:0 0 20px">Informasi pengiriman</h3><div class="form-grid">
      <div class="form-group"><label>Nama penerima</label><input name="recipientName" required value="${esc(state.user.name)}"></div><div class="form-group"><label>Nomor telepon</label><input name="recipientPhone" required value="${esc(state.user.phone || '')}" placeholder="08xxxxxxxxxx"></div>
      <div class="form-group full"><label>Email</label><input name="recipientEmail" type="email" required value="${esc(state.user.email)}"></div><div class="form-group full"><label>Alamat lengkap</label><textarea name="address" required placeholder="Nama jalan, nomor rumah, RT/RW..."></textarea></div>
      <div class="form-group"><label>Kota / Kabupaten</label><input name="city" required></div><div class="form-group"><label>Kode pos</label><input name="postalCode" required></div><div class="form-group full"><label>Catatan (opsional)</label><textarea name="notes" placeholder="Instruksi pengiriman"></textarea></div>
    </div><h3 class="serif" style="font-size:22px;margin:22px 0 8px">Metode pembayaran</h3><label class="payment-choice"><input type="radio" name="paymentProvider" value="MIDTRANS" checked> Midtrans Snap <span class="muted">· Online payment</span></label><label class="payment-choice"><input type="radio" name="paymentProvider" value="MANUAL"> Transfer manual <span class="muted">· Menunggu verifikasi admin</span></label><p class="muted" style="font-size:9px;line-height:1.7">Pembayaran online hanya aktif setelah kredensial Midtrans sandbox/production dikonfigurasi di server.</p></div></section>
    <aside class="summary-box"><div class="eyebrow">Pesanan Anda</div><h3>Ringkasan</h3>${state.cart.map((i) => `<div class="summary-line"><span>${esc(i.product.name)} × ${i.quantity}</span><b>${money(i.lineTotal)}</b></div>`).join('')}<div class="summary-line"><span>Subtotal</span><b>${money(result.subtotal)}</b></div><div class="summary-line"><span>Pengiriman</span><b>${money(15000)}</b></div><div class="summary-line summary-total"><span>Total</span><b>${money(total)}</b></div><button class="btn" style="width:100%;margin-top:15px" type="submit">Buat pesanan · ${money(total)}</button></aside></form></main>${footer()}`;
}
async function renderOrders() {
  state.page = 'orders';
  const result = await api('/orders'); state.orders = result.data || [];
  $('#app').innerHTML = `${header()}<main class="shell page-content"><div class="page-title"><div><div class="eyebrow">Akun saya</div><h1 class="serif">Riwayat pesanan.</h1></div></div>${state.orders.length ? state.orders.map((o) => `<div class="order-card"><div><h3>${esc(o.orderNumber)} <span class="status-pill">${esc(o.status.replaceAll('_', ' '))}</span></h3><p>${fmtDate(o.createdAt)} · ${o.items.map((i) => `${esc(i.name)} (${i.quantity})`).join(', ')}</p><p>Pembayaran: ${esc(o.payment?.status || 'PENDING')} · Kurir: ${esc(o.shipment?.courier || 'Belum dipilih')}</p></div><div style="text-align:right"><b>${money(o.grandTotal)}</b><br>${o.payment?.status === 'PENDING' && o.payment?.provider === 'MIDTRANS' ? `<button class="mini-btn" style="margin-top:12px" data-action="pay-order" data-id="${o.id}">Bayar sekarang</button><br>` : ''}<button class="mini-btn" style="margin-top:12px" data-action="track-order" data-id="${o.id}">Lihat detail / tracking</button></div></div>`).join('') : '<div class="empty"><h2 class="serif">Belum ada pesanan.</h2><button class="btn" data-action="catalog">Mulai belanja</button></div>'}</main>${footer()}`;
}
async function renderTracking(orderId) {
  state.page = 'tracking';
  const order = (await api(`/orders/${orderId}`)).data;
  const events = order.shipment?.events || [];
  $('#app').innerHTML = `${header()}<main class="shell page-content"><div class="page-title"><div><div class="eyebrow">Perjalanan paket Anda</div><h1 class="serif">Detail pesanan.</h1></div></div><div class="track-layout"><aside class="summary-box"><div class="eyebrow">Nomor pesanan</div><h3>${esc(order.orderNumber)}</h3><div class="summary-line"><span>Status pesanan</span><b>${esc(order.status)}</b></div><div class="summary-line"><span>Pembayaran</span><b>${esc(order.payment?.status || 'PENDING')}</b></div><div class="summary-line"><span>Kurir</span><b>${esc(order.shipment?.courier || 'Belum ditentukan')}</b></div><div class="summary-line"><span>Nomor resi</span><b>${esc(order.shipment?.trackingNumber || '-')}</b></div><div class="summary-line"><span>Total</span><b>${money(order.grandTotal)}</b></div><button class="btn btn-outline" data-action="orders" style="width:100%;margin-top:15px">Kembali ke pesanan</button></aside><section class="panel"><div class="eyebrow">Pembaruan pengiriman</div><h3>${esc(order.shipment?.status || 'UNFULFILLED')}</h3>${events.length ? `<div class="timeline">${events.map((event) => `<div class="timeline-item"><h4>${esc(event.description)}</h4><p>${esc(event.location || '')} · ${fmtDate(event.occurredAt)}</p></div>`).join('')}</div>` : '<p class="muted" style="font-size:10px">Belum ada pembaruan pengiriman.</p>'}</section></div></main>${footer()}`;
}
function renderAccount() {
  state.page = 'account';
  $('#app').innerHTML = `${header()}<main class="shell page-content"><div class="page-title"><div><div class="eyebrow">Akun saya</div><h1 class="serif">Profil Anda.</h1></div></div><div class="account-box"><div class="account-row"><span>Nama</span><b>${esc(state.user.name)}</b></div><div class="account-row"><span>Email</span><b>${esc(state.user.email)}</b></div><div class="account-row"><span>Telepon</span><b>${esc(state.user.phone || '-')}</b></div><div class="account-row"><span>Jenis akun</span><b>${roleName(state.user.role)}</b></div><div style="display:flex;gap:9px;margin-top:22px;flex-wrap:wrap"><button class="btn btn-outline" data-action="orders">Riwayat pesanan</button><button class="btn" data-action="logout">Keluar akun</button></div></div></main>${footer()}`;
}
function renderChangePassword() {
  $('#app').innerHTML = `<main class="login-screen"><section class="login-visual"><img src="https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1500&q=90" alt="Interior hangat"><div class="login-brand-overlay"><h1 class="serif">INFINITEAM</h1><p>Amankan akun Anda.</p></div></section><section class="login-panel"><div class="login-inner"><div class="eyebrow">Keamanan akun</div><h2>Ganti kata sandi sementara.</h2><p class="login-intro">Untuk melanjutkan, buat kata sandi baru minimal 10 karakter.</p><form id="change-password-form"><div class="form-group"><label>Kata sandi saat ini</label><input type="password" name="currentPassword" required></div><div class="form-group"><label>Kata sandi baru</label><input type="password" name="newPassword" minlength="10" required></div><button class="btn" type="submit">Simpan kata sandi</button></form></div></section></main>`;
}

// Admin workspace
const adminMenus = [['overview', 'Ringkasan'], ['products', 'Produk'], ['categories', 'Kategori Produk'], ['inventory', 'Inventaris / Stok'], ['pricing', 'Harga per Role'], ['users', 'Pengguna'], ['orders', 'Pesanan'], ['payments', 'Pembayaran'], ['shipping', 'Pengiriman / Resi'], ['activity', 'Log Aktivitas']];
function adminShell(content) {
  $('#app').innerHTML = `<div class="admin-shell"><aside class="admin-sidebar"><div class="admin-brand"><a class="brand brand-admin" href="#" data-action="admin-page" data-page="overview"><img class="brand-logo brand-logo-admin" src="/assets/logo.png" alt="INFINITEAM"><span class="brand-name">INFINITEAM<small>ADMIN WORKSPACE</small></span></a><div class="eyebrow">DASHBOARD ADMIN / CS</div></div><div class="admin-nav-label">Workspace</div><nav class="admin-nav">${adminMenus.filter(([key]) => key !== 'activity' || state.user.role === 'ADMIN').map(([key, label]) => `<button class="${state.adminPage === key ? 'active' : ''}" data-action="admin-page" data-page="${key}">${label}</button>`).join('')}</nav><div class="admin-sidebar-bottom"><b>${esc(state.user.name)}</b><p>${roleName(state.user.role)}</p><button class="mini-btn" data-action="logout">Keluar</button></div></aside><section><header class="admin-topbar"><strong>${adminMenus.find(([key]) => key === state.adminPage)?.[1] || 'Ringkasan'}</strong><span class="user-chip">${roleName(state.user.role)}</span></header><main class="admin-main-content">${content}</main></section></div>`;
}
function adminHead(title, description, action = '') {
  return `<div class="admin-page-head"><div><div class="eyebrow">Infiniteam.id · Pengelolaan</div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}
async function renderAdmin() {
  if (!state.user || !['ADMIN', 'CS'].includes(state.user.role)) return showLogin();
  const page = state.adminPage;
  if (page === 'overview') {
    const { data } = await api('/admin/dashboard');
    const stats = [['Penjualan terbayar', money(data.totalSales)], ['Total pesanan', data.totalOrders], ['Perlu perhatian', data.pendingOrders], ['Produk aktif', data.totalProducts], ['Customer', data.customers], ['Distributor', data.distributors], ['Affiliator', data.affiliators]];
    adminShell(`${adminHead(`Selamat datang, ${esc(state.user.name)}.`, 'Ringkasan aktivitas marketplace Anda.')}<div class="stats-grid">${stats.map(([label, value]) => `<div class="stat"><div class="stat-label">${label}</div><div class="stat-number">${value}</div></div>`).join('')}</div><div class="admin-panels"><section class="panel"><h3>Pesanan terbaru</h3>${data.recentOrders.length ? data.recentOrders.slice(0, 7).map((o) => `<div class="recent-row"><div><b>${esc(o.orderNumber)} · ${esc(o.recipientName)}</b><br><span>${fmtDate(o.createdAt)} · ${esc(o.roleSnapshot)}</span></div><div style="text-align:right"><b>${money(o.grandTotal)}</b><br><span>${esc(o.status)}</span></div></div>`).join('') : '<p class="muted">Belum ada pesanan.</p>'}</section><section class="panel"><h3>Stok perlu perhatian</h3>${data.lowStock.length ? data.lowStock.map((p) => `<div class="low-stock-row"><div><b>${esc(p.name)}</b><br><span>${esc(p.sku)}</span></div><strong style="color:var(--red)">${p.stock} tersisa</strong></div>`).join('') : '<p class="muted">Tidak ada produk dengan stok rendah.</p>'}</section></div>`);
    return;
  }
  if (page === 'products' || page === 'inventory' || page === 'pricing') {
    const { data } = await api('/admin/products');
    const rows = data || [];
    const title = page === 'products' ? 'Produk.' : page === 'inventory' ? 'Inventaris.' : 'Harga per role.';
    const action = page === 'products' ? '<button class="btn btn-small" data-action="new-product">+ Tambah produk</button>' : '';
    let table = '';
    if (page === 'products') table = `<table><thead><tr><th>Produk</th><th>Kategori</th><th>Stok</th><th>Harga customer</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rows.map((p) => `<tr><td><div class="table-product"><img src="${esc(p.imageUrl || imgFallback)}" alt=""><div><b>${esc(p.name)}</b><small>${esc(p.sku)}</small></div></div></td><td>${esc(p.category?.name || '-')}</td><td>${p.stock}</td><td>${money(p.prices.customer)}</td><td>${esc(p.status)}</td><td><div class="table-actions"><button class="mini-btn" data-action="edit-product" data-id="${p.id}">Edit</button><button class="mini-btn" data-action="archive-product" data-id="${p.id}">Arsipkan</button></div></td></tr>`).join('')}</tbody></table>`;
    if (page === 'inventory') table = `<table><thead><tr><th>Produk</th><th>Stok saat ini</th><th>Ambang rendah</th><th>Perbarui stok</th></tr></thead><tbody>${rows.map((p) => `<tr><td><b>${esc(p.name)}</b><br><small>${esc(p.sku)}</small></td><td>${p.stock}</td><td>${p.lowStockThreshold}</td><td><form data-form="stock-form" data-id="${p.id}" class="inline-form"><input class="field" type="number" min="0" name="stock" value="${p.stock}" style="width:95px;padding:8px"><button class="mini-btn">Simpan</button></form></td></tr>`).join('')}</tbody></table>`;
    if (page === 'pricing') table = `<table><thead><tr><th>Produk</th><th>Distributor</th><th>Affiliator</th><th>Customer</th><th>Aksi</th></tr></thead><tbody>${rows.map((p) => `<tr><td><b>${esc(p.name)}</b><br><small>${esc(p.sku)}</small></td><td><input class="field" type="number" min="0" id="dist-${p.id}" value="${p.prices.distributor}" style="width:118px;padding:8px" ></td><td><input class="field" type="number" min="0" id="aff-${p.id}" value="${p.prices.affiliator}" style="width:118px;padding:8px" ></td><td><input class="field" type="number" min="0" id="cust-${p.id}" value="${p.prices.customer}" style="width:118px;padding:8px" ></td><td><button class="mini-btn" data-action="save-prices" data-id="${p.id}">Simpan</button></td></tr>`).join('')}</tbody></table>`;
    adminShell(`${adminHead(title, page === 'products' ? 'Kelola produk dan informasi katalog.' : page === 'inventory' ? 'Perbarui jumlah stok produk.' : 'Atur tiga harga jual secara independen.', action)}<div class="admin-toolbar"><input class="field" id="admin-search" placeholder="Cari produk..."><span class="muted">${rows.length} produk</span></div><div class="table-wrap">${table}</div>`);
    return;
  }
  if (page === 'users') {
    const { data } = await api('/admin/users');
    const action = '<button class="btn btn-small" data-action="new-user">+ Buat akun</button>'; 
    adminShell(`${adminHead('Pengguna.', 'Akun pelanggan dibuat oleh Admin atau Customer Service.', action)}<div class="notice">Tidak ada pendaftaran mandiri. Kata sandi sementara dibuat oleh server dan hanya ditampilkan satu kali setelah akun dibuat.</div><div class="table-wrap"><table><thead><tr><th>Nama</th><th>Email</th><th>Telepon</th><th>Role</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${data.map((u) => `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.email)}</td><td>${esc(u.phone || '-')}</td><td>${roleName(u.role)}</td><td>${u.isActive ? 'Aktif' : 'Nonaktif'}</td><td><button class="mini-btn" data-action="toggle-user" data-id="${u.id}" data-active="${u.isActive}">${u.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button></td></tr>`).join('')}</tbody></table></div>`);
    return;
  }
  if (page === 'categories') {
    const { data } = await api('/categories');
    adminShell(`${adminHead('Kategori produk.', 'Kategori yang digunakan dalam katalog.', '<button class="btn btn-small" data-action="new-category">+ Tambah kategori</button>')}<div class="table-wrap"><table><thead><tr><th>Nama kategori</th><th>Slug</th><th>Status</th></tr></thead><tbody>${data.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.slug)}</td><td>${c.isActive ? 'Aktif' : 'Nonaktif'}</td></tr>`).join('')}</tbody></table></div>`);
    return;
  }
  if (page === 'orders' || page === 'payments' || page === 'shipping') {
    const { data } = await api('/admin/orders');
    let orders = data || [];
    if (page === 'payments') orders = orders.filter((o) => o.payment?.status !== 'PAID');
    if (page === 'shipping') orders = orders.filter((o) => o.payment?.status === 'PAID');
    const heading = page === 'orders' ? 'Pesanan.' : page === 'payments' ? 'Pembayaran.' : 'Pengiriman / Resi.';
    adminShell(`${adminHead(heading, 'Pantau pesanan dan proses operasional marketplace.')}<div class="table-wrap"><table><thead><tr><th>Nomor</th><th>Pelanggan</th><th>Role</th><th>Total</th><th>Pembayaran</th><th>Pesanan</th><th>Pengiriman</th><th>Aksi</th></tr></thead><tbody>${orders.map((o) => `<tr><td><b>${esc(o.orderNumber)}</b><br><small>${fmtDate(o.createdAt)}</small></td><td>${esc(o.recipientName)}</td><td>${roleName(o.roleSnapshot)}</td><td>${money(o.grandTotal)}</td><td>${esc(o.payment?.status || '-')}</td><td>${esc(o.status)}</td><td>${esc(o.shipment?.status || '-')}</td><td><div class="table-actions"><button class="mini-btn" data-action="manage-order" data-id="${o.id}">Kelola</button>${page === 'payments' && o.payment?.provider !== 'MIDTRANS' ? `<button class="mini-btn" data-action="confirm-payment" data-id="${o.id}">Verifikasi</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`);
    return;
  }
  if (page === 'activity') {
    const { data } = await api('/admin/activity');
    adminShell(`${adminHead('Log aktivitas.', 'Riwayat tindakan administratif.')}<div class="table-wrap"><table><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Entitas</th><th>ID</th></tr></thead><tbody>${data.map((log) => `<tr><td>${fmtDate(log.createdAt)}</td><td>${esc(log.actor?.name || 'System')}</td><td>${esc(log.action)}</td><td>${esc(log.entity)}</td><td>${esc(log.entityId || '-')}</td></tr>`).join('')}</tbody></table></div>`);
    return;
  }
}

function modal(content) { $('#modal-root')?.remove(); document.body.insertAdjacentHTML('beforeend', `<div id="modal-root" class="modal-backdrop"><div class="modal">${content}</div></div>`); }
function productForm(existing = null) {
  api('/categories').then(({ data }) => modal(`<div class="eyebrow">Katalog</div><h2>${existing ? 'Ubah produk.' : 'Tambah produk.'}</h2><form id="product-form" data-id="${existing?.id || ''}"><div class="admin-form-grid"><input type="hidden" name="id" value="${existing?.id || ''}">
    <div class="form-group"><label>Nama produk</label><input name="name" value="${esc(existing?.name || '')}" required></div><div class="form-group"><label>SKU</label><input name="sku" value="${esc(existing?.sku || '')}" required></div>
    <div class="form-group full"><label>Deskripsi</label><textarea name="description" required>${esc(existing?.description || '')}</textarea></div><div class="form-group full"><label>URL gambar</label><input name="imageUrl" value="${esc(existing?.imageUrl || '')}" placeholder="https://..."></div>
    <div class="form-group"><label>Kategori</label><select name="categoryId"><option value="">Tanpa kategori</option>${data.map((c) => `<option value="${c.id}" ${existing?.categoryId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div><div class="form-group"><label>Stok</label><input name="stock" type="number" min="0" value="${existing?.stock ?? 0}" required></div>
    <div class="form-group"><label>Harga Distributor</label><input name="distributorPrice" type="number" min="0" value="${existing?.prices?.distributor ?? ''}" required></div><div class="form-group"><label>Harga Affiliator</label><input name="affiliatorPrice" type="number" min="0" value="${existing?.prices?.affiliator ?? ''}" required></div><div class="form-group"><label>Harga Customer</label><input name="customerPrice" type="number" min="0" value="${existing?.prices?.customer ?? ''}" required></div>
  </div><div class="admin-form-actions"><button type="button" class="mini-btn" data-action="close-modal">Batal</button><button class="btn btn-small">Simpan produk</button></div></form>`)).catch((e) => toast(e.message, true));
}
function userForm() {
  modal(`<div class="eyebrow">Akun baru</div><h2>Buat akun pengguna.</h2><form id="user-form"><div class="admin-form-grid"><div class="form-group"><label>Nama lengkap</label><input name="name" required></div><div class="form-group"><label>Email</label><input name="email" type="email" required></div><div class="form-group"><label>Username (opsional)</label><input name="username"></div><div class="form-group"><label>Nomor telepon</label><input name="phone"></div><div class="form-group"><label>Role</label><select name="role"><option value="CUSTOMER">Customer</option><option value="AFFILIATOR">Affiliator</option><option value="DISTRIBUTOR">Distributor</option></select></div><div class="form-group"><label>Kota</label><input name="city"></div><div class="form-group full"><label>Alamat</label><textarea name="address"></textarea></div></div><div class="notice">Server akan membuat kata sandi sementara. Pengguna wajib menggantinya saat login pertama.</div><div class="admin-form-actions"><button type="button" class="mini-btn" data-action="close-modal">Batal</button><button class="btn btn-small">Buat akun</button></div></form>`);
}
async function manageOrder(id) {
  const { data: o } = await api(`/orders/${id}`);
  const paid = o.payment?.status === 'PAID';
  modal(`<div class="eyebrow">${esc(o.orderNumber)}</div><h2>Kelola pesanan.</h2><div class="notice">${esc(o.recipientName)} · ${money(o.grandTotal)} · Pembayaran ${esc(o.payment?.status || '-')}</div>
    <form id="manage-order-form" data-id="${o.id}"><div class="form-group"><label>Status pesanan</label><select name="status">${['PENDING_PAYMENT', 'PAID', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => `<option value="${s}" ${o.status === s ? 'selected' : ''} ${s === 'PAID' ? 'disabled' : ''}>${s}</option>`).join('')}</select></div><p class="muted" style="font-size:9px">Status PAID tidak dapat diubah manual melalui formulir ini. Gunakan verifikasi payment gateway atau verifikasi transfer.</p><div class="admin-form-actions"><button type="button" class="mini-btn" data-action="close-modal">Tutup</button><button class="btn btn-small" ${['DELIVERED', 'CANCELLED'].includes(o.status) ? 'disabled' : ''}>Simpan status</button></div></form>
    <hr style="border:0;border-top:1px solid var(--line);margin:22px 0"><div class="eyebrow">Informasi pengiriman ${paid ? '' : '· Menunggu pembayaran lunas'}</div>
    <form id="shipment-form" data-id="${o.id}"><div class="admin-form-grid"><div class="form-group"><label>Kurir</label><input name="courier" value="${esc(o.shipment?.courier || '')}" required ${!paid ? 'disabled' : ''}></div><div class="form-group"><label>Layanan</label><input name="service" value="${esc(o.shipment?.service || '')}" ${!paid ? 'disabled' : ''}></div><div class="form-group"><label>Nomor resi</label><input name="trackingNumber" value="${esc(o.shipment?.trackingNumber || '')}" ${!paid ? 'disabled' : ''}></div><div class="form-group"><label>Status pengiriman</label><select name="status" ${!paid ? 'disabled' : ''}>${['UNFULFILLED', 'READY_TO_SHIP', 'IN_TRANSIT', 'AT_DESTINATION', 'DELIVERED', 'RETURNED'].map((s) => `<option value="${s}" ${o.shipment?.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div><div class="form-group full"><label>Catatan tracking</label><input name="description" required placeholder="Contoh: Paket diterima oleh kurir" ${!paid ? 'disabled' : ''}></div><div class="form-group full"><label>Lokasi (opsional)</label><input name="location" ${!paid ? 'disabled' : ''}></div></div><div class="admin-form-actions"><button class="btn btn-small" ${!paid ? 'disabled' : ''}>Simpan pembaruan pengiriman</button></div></form>`);
}

// Global interactions
let searchTimer;
document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.matches('form')) return;
  event.preventDefault();
  try {
    if (form.id === 'login-form') {
      const fd = new FormData(form);
      const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ identity: fd.get('identity'), password: fd.get('password') }) });
      state.user = result.user; toast(`Selamat datang, ${result.user.name}.`); await enterApp(); return;
    }
    if (form.id === 'change-password-form') {
      const fd = new FormData(form);
      await api('/auth/change-password', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
      const result = await api('/auth/me'); state.user = result.user; toast('Kata sandi berhasil diperbarui.'); await enterApp(); return;
    }
    if (form.id === 'checkout-form') {
      const fd = new FormData(form);
      const payload = Object.fromEntries(fd);
      const result = await api('/orders', { method: 'POST', body: JSON.stringify(payload) });
      document.querySelector('#modal-root')?.remove();
      const order = result.data;
      if (order.payment?.redirectUrl) {
        modal(`<div style="text-align:center"><div class="eyebrow">Pesanan berhasil dibuat</div><h2>Menunggu pembayaran.</h2><p style="font-size:11px;line-height:1.8;color:var(--muted)">Nomor pesanan <b>${esc(order.orderNumber)}</b><br>Total ${money(order.grandTotal)}</p><div class="notice">Anda akan diarahkan ke halaman pembayaran Midtrans.</div><a class="btn" style="width:100%" href="${esc(order.payment.redirectUrl)}" target="_blank" rel="noopener">Lanjutkan pembayaran ↗</a><button class="mini-btn" style="margin-top:12px" data-action="orders">Lihat pesanan</button></div>`);
      } else {
        modal(`<div style="text-align:center"><div class="eyebrow">Pesanan berhasil dibuat</div><h2>Terima kasih.</h2><p style="font-size:11px;line-height:1.8;color:var(--muted)">Nomor pesanan <b>${esc(order.orderNumber)}</b><br>Total ${money(order.grandTotal)}</p><div class="notice warn">${esc(result.paymentWarning || 'Pembayaran masih menunggu verifikasi.')}</div><button class="btn" style="width:100%" data-action="orders">Lihat pesanan</button></div>`);
      }
      await api('/cart').then((x) => { state.cart = x.data || []; });
      return;
    }
    if (form.id === 'product-form') {
      const fd = new FormData(form); const data = Object.fromEntries(fd);
      ['stock', 'distributorPrice', 'affiliatorPrice', 'customerPrice'].forEach((k) => data[k] = Number(data[k]));
      if (!data.categoryId) delete data.categoryId;
      if (form.dataset.id) await api(`/admin/products/${form.dataset.id}`, { method: 'PATCH', body: JSON.stringify(data) });
      else await api('/admin/products', { method: 'POST', body: JSON.stringify(data) });
      $('#modal-root')?.remove(); toast('Produk berhasil disimpan.'); await renderAdmin(); return;
    }
    if (form.id === 'user-form') {
      const fd = new FormData(form); const data = Object.fromEntries(fd);
      if (!data.username) delete data.username;
      const result = await api('/admin/users', { method: 'POST', body: JSON.stringify(data) });
      modal(`<div class="eyebrow">Akun berhasil dibuat</div><h2>${esc(result.data.name)}.</h2><div class="notice">Simpan informasi ini sekarang. Kata sandi sementara hanya ditampilkan satu kali.</div><div class="account-row"><span>Email</span><b>${esc(result.data.email)}</b></div><div class="account-row"><span>Kata sandi sementara</span><b>${esc(result.temporaryPassword)}</b></div><div class="admin-form-actions"><button class="btn btn-small" data-action="copy-temp" data-value="${esc(result.temporaryPassword)}">Salin kata sandi</button><button class="mini-btn" data-action="close-modal">Tutup</button></div>`);
      toast('Akun dibuat. Kirim kredensial melalui kanal aman.'); return;
    }
    if (form.id === 'manage-order-form') {
      const fd = new FormData(form); const status = fd.get('status');
      await api(`/admin/orders/${form.dataset.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      $('#modal-root')?.remove(); toast('Status pesanan diperbarui.'); await renderAdmin(); return;
    }
    if (form.id === 'shipment-form') {
      const fd = new FormData(form); const data = Object.fromEntries(fd);
      await api(`/admin/orders/${form.dataset.id}/shipment`, { method: 'PUT', body: JSON.stringify(data) });
      $('#modal-root')?.remove(); toast('Tracking pengiriman diperbarui.'); await renderAdmin(); return;
    }
    if (form.dataset.form === 'stock-form') {
      const fd = new FormData(form);
      await api(`/admin/products/${form.dataset.id}/stock`, { method: 'PATCH', body: JSON.stringify({ stock: Number(fd.get('stock')) }) });
      toast('Stok berhasil diperbarui.'); await renderAdmin(); return;
    }
  } catch (error) { toast(error.message, true); }
});

document.addEventListener('change', async (event) => {
  try {
    if (event.target.id === 'catalog-category') { state.category = event.target.value; await renderCatalog(); }
    if (event.target.id === 'catalog-sort') { state.sort = event.target.value; await renderCatalog(); }
  } catch (error) { toast(error.message, true); }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'catalog-search') {
    state.search = event.target.value;
    clearTimeout(searchTimer);
    const cursor = event.target.selectionStart;
    searchTimer = setTimeout(async () => { try { await renderCatalog(); const next = $('#catalog-search'); next?.focus(); next?.setSelectionRange(cursor, cursor); } catch (e) { toast(e.message, true); } }, 280);
  }
  if (event.target.id === 'admin-search') {
    const term = event.target.value.toLowerCase();
    document.querySelectorAll('.table-wrap tbody tr').forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(term); });
  }
});

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;
  try {
    if (action === 'demo-login') {
      const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ identity: button.dataset.email, password: 'Infiniteam#2027' }) });
      state.user = result.user; await enterApp(); return;
    }
    if (action === 'logout') {
      await api('/auth/logout', { method: 'POST' }).catch(() => {}); state.user = null; showLogin(); return;
    }
    if (action === 'home') { event.preventDefault(); await loadStoreData(); state.page = 'home'; renderHome(); return; }
    if (action === 'catalog') { event.preventDefault(); state.page = 'catalog'; await renderCatalog(); return; }
    if (action === 'category') { event.preventDefault(); state.category = button.dataset.slug || ''; state.search = ''; state.page = 'catalog'; await renderCatalog(); return; }
    if (action === 'add-cart') {
      await api('/cart/items', { method: 'POST', body: JSON.stringify({ productId: id, quantity: 1 }) });
      state.cart = (await api('/cart')).data || []; toast('Produk ditambahkan ke keranjang.');
      $('#modal-root')?.remove();
      if (state.page === 'cart') await renderCart(); else if (state.page === 'catalog') await renderCatalog(); else renderHome(); return;
    }
    if (action === 'detail') {
      const { data: p } = await api(`/products/${id}`);
      modal(`<div class="eyebrow">Detail produk</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:22px;align-items:start"><img src="${esc(p.imageUrl || imgFallback)}" alt="${esc(p.name)}" style="width:100%;aspect-ratio:4/5;object-fit:cover"><div><h2>${esc(p.name)}</h2><b style="font-size:16px">${money(p.price)}</b><p style="font-size:10px;line-height:1.9;color:var(--muted)">${esc(p.description)}</p><p class="muted" style="font-size:9px">${esc(p.category?.name || '')} · Stok ${p.stock}</p><button class="btn" data-action="add-cart" data-id="${p.id}" ${p.stock < 1 ? 'disabled' : ''}>Tambahkan ke tas</button></div></div><div class="admin-form-actions"><button class="mini-btn" data-action="close-modal">Tutup</button></div>`); return;
    }
    if (action === 'edit-product') {
      const { data } = await api('/admin/products'); const p = data.find((x) => x.id === id); if (!p) throw new Error('Produk tidak ditemukan.'); productForm(p); return;
    }
    if (action === 'archive-product') {
      if (!confirm('Arsipkan produk ini? Produk tidak akan tampil di katalog, tetapi riwayat order tetap aman.')) return;
      await api(`/admin/products/${id}`, { method: 'DELETE' }); toast('Produk diarsipkan.'); await renderAdmin(); return;
    }
    if (action === 'toggle-user') {
      await api(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify({ isActive: button.dataset.active !== 'true' }) });
      toast('Status akun diperbarui.'); await renderAdmin(); return;
    }
    if (action === 'cart') { await renderCart(); return; }
    if (action === 'cart-qty') {
      const qty = Number(button.dataset.qty);
      if (qty < 1) await api(`/cart/items/${id}`, { method: 'DELETE' });
      else await api(`/cart/items/${id}`, { method: 'PATCH', body: JSON.stringify({ quantity: qty }) });
      await renderCart(); return;
    }
    if (action === 'remove-cart') { await api(`/cart/items/${id}`, { method: 'DELETE' }); await renderCart(); toast('Produk dihapus.'); return; }
    if (action === 'checkout') { await renderCheckout(); return; }
    if (action === 'orders') { $('#modal-root')?.remove(); await renderOrders(); return; }
    if (action === 'pay-order') {
      const result = await api(`/orders/${id}/payments/midtrans`, { method: 'POST' });
      window.open(result.redirectUrl, '_blank', 'noopener');
      toast('Halaman pembayaran Midtrans dibuka.'); return;
    }
    if (action === 'track-order') { await renderTracking(id); return; }
    if (action === 'account') { renderAccount(); return; }
    if (action === 'admin-page') { state.adminPage = button.dataset.page; await renderAdmin(); return; }
    if (action === 'new-product') { productForm(); return; }
    if (action === 'new-user') { userForm(); return; }
    if (action === 'new-category') {
      modal(`<div class="eyebrow">Katalog</div><h2>Tambah kategori.</h2><form id="category-form"><div class="form-group"><label>Nama kategori</label><input name="name" required></div><div class="form-group"><label>URL gambar (opsional)</label><input name="imageUrl"></div><div class="admin-form-actions"><button type="button" class="mini-btn" data-action="close-modal">Batal</button><button class="btn btn-small">Simpan</button></div></form>`); return;
    }
    if (action === 'save-prices') {
      const data = { distributorPrice: Number($(`#dist-${id}`).value), affiliatorPrice: Number($(`#aff-${id}`).value), customerPrice: Number($(`#cust-${id}`).value) };
      await api(`/admin/products/${id}/prices`, { method: 'PATCH', body: JSON.stringify(data) }); toast('Harga semua role diperbarui.'); return;
    }
    if (action === 'manage-order') { await manageOrder(id); return; }
    if (action === 'confirm-payment') {
      const reference = prompt('Masukkan nomor referensi/bukti transfer yang telah diverifikasi:');
      if (!reference) return;
      await api(`/admin/orders/${id}/payment/confirm`, { method: 'POST', body: JSON.stringify({ reference }) }); toast('Pembayaran berhasil diverifikasi.'); await renderAdmin(); return;
    }
    if (action === 'close-modal') { $('#modal-root')?.remove(); return; }
    if (action === 'copy-temp') { await navigator.clipboard.writeText(button.dataset.value); toast('Kata sandi disalin.'); return; }
  } catch (error) { toast(error.message, true); }
});

document.addEventListener('submit', async (event) => {
  if (event.target.id !== 'category-form') return;
  event.preventDefault();
  try {
    const fd = new FormData(event.target); const data = Object.fromEntries(fd);
    if (!data.imageUrl) delete data.imageUrl;
    await api('/admin/categories', { method: 'POST', body: JSON.stringify(data) });
    $('#modal-root')?.remove(); toast('Kategori ditambahkan.'); await renderAdmin();
  } catch (error) { toast(error.message, true); }
});

start().catch((error) => { console.error(error); showLogin(); toast('Aplikasi belum dapat terhubung ke server.', true); });
