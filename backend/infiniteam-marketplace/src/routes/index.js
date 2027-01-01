import express from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { HttpError, asyncRoute, safeUser, asNumber } from '../lib/http.js';
import { requireAuth, optionalAuth, allowRoles, COOKIE_NAME, hashToken } from '../middleware/auth.js';
import { createSnapTransaction, mapMidtransStatus, verifyMidtransSignature } from '../services/midtrans.js';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.resolve(__dirname, '../../web/uploads');
const staff = ['ADMIN', 'CS'];
const adminOnly = ['ADMIN'];
const customerRoles = ['DISTRIBUTOR', 'AFFILIATOR', 'CUSTOMER'];
const cookieOptions = () => ({
  httpOnly: true,
  secure: process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
  maxAge: Number(process.env.SESSION_TTL_DAYS || 7) * 24 * 60 * 60 * 1000,
});
const clearCookieOptions = () => ({ ...cookieOptions(), maxAge: undefined });
const money = (n) => Math.round(Number(n));
const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const priceFieldForRole = (role) => ({ DISTRIBUTOR: 'distributorPrice', AFFILIATOR: 'affiliatorPrice', CUSTOMER: 'customerPrice' }[role] || null);
// Public catalog pricing: guests (and staff browsing the storefront) only ever see the customer price.
const catalogRole = (req) => (customerRoles.includes(req.user?.role) ? req.user.role : 'CUSTOMER');
const serializeProduct = (p, role) => {
  const field = priceFieldForRole(role);
  return {
    id: p.id, sku: p.sku, name: p.name, slug: p.slug, description: p.description,
    imageUrl: p.imageUrl, images: p.images, stock: p.stock, status: p.status,
    isFeatured: p.isFeatured, category: p.category,
    price: field ? asNumber(p[field]) : null,
    lowStock: p.stock <= p.lowStockThreshold,
    createdAt: p.createdAt,
  };
};
const serializeAdminProduct = (p) => ({
  id: p.id, sku: p.sku, name: p.name, slug: p.slug, description: p.description,
  imageUrl: p.imageUrl, images: p.images, stock: p.stock, status: p.status,
  isFeatured: p.isFeatured, categoryId: p.categoryId, category: p.category,
  prices: {
    distributor: asNumber(p.distributorPrice),
    affiliator: asNumber(p.affiliatorPrice),
    customer: asNumber(p.customerPrice),
  }, lowStockThreshold: p.lowStockThreshold,
});
const orderInclude = {
  items: true,
  payment: true,
  shipment: { include: { events: { orderBy: { occurredAt: 'desc' } } } },
  user: { select: { id: true, name: true, email: true, phone: true, role: true } },
};
const serializeOrder = (o) => ({
  id: o.id, orderNumber: o.orderNumber, status: o.status, roleSnapshot: o.roleSnapshot,
  subtotal: asNumber(o.subtotal), shippingCost: asNumber(o.shippingCost), grandTotal: asNumber(o.grandTotal),
  recipientName: o.recipientName, recipientPhone: o.recipientPhone, recipientEmail: o.recipientEmail,
  address: o.address, city: o.city, postalCode: o.postalCode, notes: o.notes,
  createdAt: o.createdAt, user: o.user,
  items: o.items.map((i) => ({ id: i.id, productId: i.productId, sku: i.skuSnapshot, name: i.nameSnapshot, imageUrl: i.imageSnapshot, unitPrice: asNumber(i.unitPrice), quantity: i.quantity, lineTotal: asNumber(i.lineTotal) })),
  payment: o.payment ? { provider: o.payment.provider, status: o.payment.status, amount: asNumber(o.payment.amount), redirectUrl: o.payment.redirectUrl, paymentType: o.payment.paymentType, paidAt: o.payment.paidAt } : null,
  shipment: o.shipment ? { courier: o.shipment.courier, service: o.shipment.service, trackingNumber: o.shipment.trackingNumber, status: o.shipment.status, estimatedAt: o.shipment.estimatedAt, events: o.shipment.events } : null,
});

async function writeAudit(actorId, action, entity, entityId, metadata = undefined) {
  await prisma.activityLog.create({ data: { actorId, action, entity, entityId, metadata } }).catch((error) => {
    console.error('Activity log error:', error.message);
  });
}

const loginSchema = z.object({ identity: z.string().min(3).max(160), password: z.string().min(1).max(200) });
const productSchema = z.object({
  sku: z.string().min(2).max(60), name: z.string().min(2).max(160),
  description: z.string().min(1).max(10000), imageUrl: z.string().max(2000).optional().nullable(),
  images: z.array(z.string().max(2000)).max(12).optional(), categoryId: z.string().optional().nullable(),
  distributorPrice: z.coerce.number().nonnegative(), affiliatorPrice: z.coerce.number().nonnegative(), customerPrice: z.coerce.number().nonnegative(),
  stock: z.coerce.number().int().nonnegative(), lowStockThreshold: z.coerce.number().int().nonnegative().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(), isFeatured: z.boolean().optional(),
});
const userSchema = z.object({
  name: z.string().min(2).max(120), email: z.string().email().max(160), username: z.string().min(3).max(40).optional().nullable(),
  phone: z.string().max(40).optional().nullable(), address: z.string().max(1000).optional().nullable(), city: z.string().max(100).optional().nullable(),
  postalCode: z.string().max(20).optional().nullable(), role: z.enum(customerRoles), isActive: z.boolean().optional(),
});

// Authentication: every account is provisioned by Admin/CS. There is no public registration endpoint.
router.post('/auth/login', asyncRoute(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Email/username dan kata sandi wajib diisi.', parsed.error.flatten());
  const identity = parsed.data.identity.toLowerCase();
  const user = await prisma.user.findFirst({ where: { OR: [{ email: identity }, { username: identity }] } });
  if (!user || !user.isActive || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    throw new HttpError(401, 'Email/username atau kata sandi tidak tepat.');
  }
  const token = crypto.randomBytes(36).toString('base64url');
  const expiresAt = new Date(Date.now() + Number(process.env.SESSION_TTL_DAYS || 7) * 86400000);
  await prisma.session.create({ data: { tokenHash: hashToken(token), userId: user.id, expiresAt } });
  res.cookie(COOKIE_NAME, token, cookieOptions());
  await writeAudit(user.id, 'LOGIN', 'User', user.id);
  res.json({ user: safeUser(user), expiresAt });
}));

router.post('/auth/logout', requireAuth, asyncRoute(async (req, res) => {
  await prisma.session.delete({ where: { id: req.sessionId } });
  res.clearCookie(COOKIE_NAME, clearCookieOptions());
  res.json({ message: 'Anda telah keluar.' });
}));

router.get('/auth/me', requireAuth, (req, res) => res.json({ user: safeUser(req.user) }));

router.post('/auth/change-password', requireAuth, asyncRoute(async (req, res) => {
  const schema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(10).max(200) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Kata sandi baru minimal 10 karakter.', parsed.error.flatten());
  const valid = await bcrypt.compare(parsed.data.currentPassword, req.user.passwordHash);
  if (!valid) throw new HttpError(400, 'Kata sandi saat ini tidak tepat.');
  await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(parsed.data.newPassword, 12), mustChangePassword: false } });
  await prisma.session.deleteMany({ where: { userId: req.user.id, NOT: { id: req.sessionId } } });
  res.json({ message: 'Kata sandi berhasil diperbarui.' });
}));

// Categories and role-safe catalog. Public read-only: guests see customer prices only;
// logged-in distributor/affiliator/customer keep their role price. Cart/orders stay requireAuth.
router.get('/categories', optionalAuth, asyncRoute(async (req, res) => {
  const categories = await prisma.category.findMany({ where: { isActive: true }, orderBy: { sortOrder: 'asc' } });
  res.json({ data: categories });
}));

router.post('/admin/categories', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = z.object({ name: z.string().min(2).max(80), imageUrl: z.string().max(2000).optional().nullable(), sortOrder: z.coerce.number().int().optional() }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Data kategori tidak valid.', parsed.error.flatten());
  const category = await prisma.category.create({ data: { ...parsed.data, slug: slugify(parsed.data.name) } });
  await writeAudit(req.user.id, 'CREATE_CATEGORY', 'Category', category.id);
  res.status(201).json({ data: category });
}));

router.patch('/admin/categories/:id', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = z.object({ name: z.string().min(2).max(80).optional(), imageUrl: z.string().max(2000).nullable().optional(), sortOrder: z.coerce.number().int().optional(), isActive: z.boolean().optional() }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Data kategori tidak valid.', parsed.error.flatten());
  const data = { ...parsed.data }; if (data.name) data.slug = slugify(data.name);
  const category = await prisma.category.update({ where: { id: req.params.id }, data });
  await writeAudit(req.user.id, 'UPDATE_CATEGORY', 'Category', category.id);
  res.json({ data: category });
}));

router.delete('/admin/categories/:id', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const category = await prisma.category.findUnique({ where: { id: req.params.id }, include: { _count: { select: { products: true } } } });
  if (!category) throw new HttpError(404, 'Kategori tidak ditemukan.');
  if (category._count.products > 0) throw new HttpError(409, 'Kategori masih digunakan produk. Nonaktifkan kategori atau pindahkan produknya terlebih dahulu.');
  await prisma.category.delete({ where: { id: category.id } });
  res.json({ message: 'Kategori dihapus.' });
}));

router.get('/products', optionalAuth, asyncRoute(async (req, res) => {
  const { q, category, sort = 'featured', take = '48' } = req.query;
  const where = { status: 'ACTIVE' };
  if (q) where.OR = [{ name: { contains: String(q), mode: 'insensitive' } }, { sku: { contains: String(q), mode: 'insensitive' } }];
  if (category) where.category = { slug: String(category) };
  const priceSortField = priceFieldForRole(catalogRole(req));
  const orderBy = sort === 'newest' ? { createdAt: 'desc' } : sort === 'price-low' ? { [priceSortField]: 'asc' } : sort === 'price-high' ? { [priceSortField]: 'desc' } : [{ isFeatured: 'desc' }, { createdAt: 'desc' }];
  const products = await prisma.product.findMany({ where, include: { category: true }, orderBy, take: Math.min(Math.max(Number(take) || 48, 1), 100) });
  res.json({ data: products.map((p) => serializeProduct(p, catalogRole(req))) });
}));

router.get('/products/:id', optionalAuth, asyncRoute(async (req, res) => {
  const product = await prisma.product.findFirst({ where: { OR: [{ id: req.params.id }, { slug: req.params.id }], status: 'ACTIVE' }, include: { category: true } });
  if (!product) throw new HttpError(404, 'Produk tidak ditemukan.');
  res.json({ data: serializeProduct(product, catalogRole(req)) });
}));

// Cart prices are computed on the server every time; no client-supplied price is accepted.
async function getOrCreateCart(userId) {
  return prisma.cart.upsert({ where: { userId }, create: { userId }, update: {} });
}
router.get('/cart', requireAuth, asyncRoute(async (req, res) => {
  const cart = await getOrCreateCart(req.user.id);
  const items = await prisma.cartItem.findMany({ where: { cartId: cart.id }, include: { product: { include: { category: true } } } });
  const data = items.filter((i) => i.product.status === 'ACTIVE').map((i) => {
    const field = priceFieldForRole(req.user.role);
    const unitPrice = field ? asNumber(i.product[field]) : 0;
    return { product: serializeProduct(i.product, req.user.role), quantity: i.quantity, unitPrice, lineTotal: unitPrice * i.quantity };
  });
  res.json({ data, subtotal: data.reduce((s, i) => s + i.lineTotal, 0) });
}));

router.post('/cart/items', requireAuth, asyncRoute(async (req, res) => {
  const parsed = z.object({ productId: z.string().min(8), quantity: z.coerce.number().int().min(1).max(999) }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Produk atau jumlah tidak valid.');
  const product = await prisma.product.findUnique({ where: { id: parsed.data.productId } });
  if (!product || product.status !== 'ACTIVE') throw new HttpError(404, 'Produk tidak tersedia.');
  if (product.stock < parsed.data.quantity) throw new HttpError(409, `Stok hanya tersedia ${product.stock}.`);
  const cart = await getOrCreateCart(req.user.id);
  const existing = await prisma.cartItem.findUnique({ where: { cartId_productId: { cartId: cart.id, productId: product.id } } });
  const totalQuantity = (existing?.quantity || 0) + parsed.data.quantity;
  if (totalQuantity > product.stock) throw new HttpError(409, `Stok hanya tersedia ${product.stock}.`);
  await prisma.cartItem.upsert({
    where: { cartId_productId: { cartId: cart.id, productId: product.id } },
    create: { cartId: cart.id, productId: product.id, quantity: parsed.data.quantity },
    update: { quantity: totalQuantity },
  });
  res.status(201).json({ message: 'Produk ditambahkan ke keranjang.' });
}));

router.patch('/cart/items/:productId', requireAuth, asyncRoute(async (req, res) => {
  const parsed = z.object({ quantity: z.coerce.number().int().min(1).max(999) }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Jumlah tidak valid.');
  const product = await prisma.product.findUnique({ where: { id: req.params.productId } });
  if (!product || product.stock < parsed.data.quantity) throw new HttpError(409, 'Jumlah melebihi stok tersedia.');
  const cart = await getOrCreateCart(req.user.id);
  await prisma.cartItem.update({ where: { cartId_productId: { cartId: cart.id, productId: product.id } }, data: { quantity: parsed.data.quantity } });
  res.json({ message: 'Keranjang diperbarui.' });
}));

router.delete('/cart/items/:productId', requireAuth, asyncRoute(async (req, res) => {
  const cart = await getOrCreateCart(req.user.id);
  await prisma.cartItem.deleteMany({ where: { cartId: cart.id, productId: req.params.productId } });
  res.json({ message: 'Produk dihapus dari keranjang.' });
}));

// Orders: prices/role/stock are reloaded and validated inside a database transaction.
router.post('/orders', requireAuth, asyncRoute(async (req, res) => {
  const schema = z.object({
    recipientName: z.string().min(2).max(120), recipientPhone: z.string().min(8).max(40), recipientEmail: z.string().email(),
    address: z.string().min(8).max(2000), city: z.string().min(2).max(100), postalCode: z.string().min(3).max(20),
    notes: z.string().max(1000).optional(), paymentProvider: z.enum(['MIDTRANS', 'MANUAL']).default('MIDTRANS'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Data checkout belum lengkap.', parsed.error.flatten());
  const cart = await prisma.cart.findUnique({ where: { userId: req.user.id }, include: { items: { include: { product: true } } } });
  if (!cart?.items.length) throw new HttpError(400, 'Keranjang masih kosong.');

  const field = priceFieldForRole(req.user.role);
  if (!field) throw new HttpError(403, 'Akun staf tidak dapat membuat pesanan pelanggan.');
  const shippingCost = Math.max(0, Number(process.env.SHIPPING_FLAT_RATE || 15000));
  const orderNumber = `INF-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const order = await prisma.$transaction(async (tx) => {
    const lineItems = [];
    for (const item of cart.items) {
      if (item.product.status !== 'ACTIVE') throw new HttpError(409, `${item.product.name} sedang tidak tersedia.`);
      const changed = await tx.product.updateMany({ where: { id: item.productId, status: 'ACTIVE', stock: { gte: item.quantity } }, data: { stock: { decrement: item.quantity } } });
      if (changed.count !== 1) throw new HttpError(409, `Stok ${item.product.name} tidak mencukupi.`);
      const unitPrice = asNumber(item.product[field]);
      lineItems.push({ productId: item.productId, skuSnapshot: item.product.sku, nameSnapshot: item.product.name, imageSnapshot: item.product.imageUrl, unitPrice, quantity: item.quantity, lineTotal: unitPrice * item.quantity });
    }
    const subtotal = lineItems.reduce((sum, item) => sum + item.lineTotal, 0);
    const created = await tx.order.create({
      data: {
        orderNumber, userId: req.user.id, roleSnapshot: req.user.role, subtotal, shippingCost, grandTotal: subtotal + shippingCost,
        recipientName: parsed.data.recipientName, recipientPhone: parsed.data.recipientPhone, recipientEmail: parsed.data.recipientEmail,
        address: parsed.data.address, city: parsed.data.city, postalCode: parsed.data.postalCode, notes: parsed.data.notes,
        items: { create: lineItems },
        payment: { create: { provider: parsed.data.paymentProvider, status: 'PENDING', amount: subtotal + shippingCost } },
        shipment: { create: { status: 'UNFULFILLED', events: { create: { status: 'UNFULFILLED', description: 'Pesanan dibuat. Menunggu pembayaran.' } } } },
      }, include: { items: true, payment: true, shipment: { include: { events: true } }, user: { select: { id: true, name: true, email: true, phone: true, role: true } } },
    });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    return created;
  }, { isolationLevel: 'Serializable' });

  let paymentWarning = null;
  if (parsed.data.paymentProvider === 'MIDTRANS') {
    try {
      const snap = await createSnapTransaction(order, req.user, order.items);
      if (snap.configured) {
        await prisma.payment.update({ where: { orderId: order.id }, data: { snapToken: snap.token, redirectUrl: snap.redirectUrl } });
      } else {
        paymentWarning = 'Midtrans belum dikonfigurasi. Pesanan dibuat dengan status menunggu pembayaran.';
      }
    } catch (error) {
      paymentWarning = error.message;
    }
  }
  await writeAudit(req.user.id, 'CREATE_ORDER', 'Order', order.id, { orderNumber: order.orderNumber, total: Number(order.grandTotal) });
  const fresh = await prisma.order.findUnique({ where: { id: order.id }, include: orderInclude });
  res.status(201).json({ data: serializeOrder(fresh), paymentWarning });
}));

router.get('/orders', requireAuth, asyncRoute(async (req, res) => {
  const where = staff.includes(req.user.role) ? {} : { userId: req.user.id };
  const orders = await prisma.order.findMany({ where, include: orderInclude, orderBy: { createdAt: 'desc' }, take: 100 });
  res.json({ data: orders.map(serializeOrder) });
}));

router.get('/orders/:id', requireAuth, asyncRoute(async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: orderInclude });
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  if (!staff.includes(req.user.role) && order.userId !== req.user.id) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  res.json({ data: serializeOrder(order) });
}));

// Retry payment-token creation when a Midtrans key was added after an order was created.
router.post('/orders/:id/payments/midtrans', requireAuth, asyncRoute(async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { items: true, payment: true, user: true } });
  if (!order || (!staff.includes(req.user.role) && order.userId !== req.user.id)) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  if (order.payment?.status !== 'PENDING') throw new HttpError(409, 'Pembayaran pesanan ini tidak lagi menunggu pembayaran.');
  if (order.payment.snapToken && order.payment.redirectUrl) return res.json({ redirectUrl: order.payment.redirectUrl, snapToken: order.payment.snapToken });
  const snap = await createSnapTransaction(order, order.user, order.items);
  if (!snap.configured) throw new HttpError(503, 'Midtrans belum dikonfigurasi pada server.');
  await prisma.payment.update({ where: { orderId: order.id }, data: { provider: 'MIDTRANS', snapToken: snap.token, redirectUrl: snap.redirectUrl } });
  res.json({ redirectUrl: snap.redirectUrl, snapToken: snap.token });
}));

// Midtrans server-to-server notification. Never trust browser redirects as proof of payment.
router.post('/payments/midtrans/notification', asyncRoute(async (req, res) => {
  const notification = req.body;
  if (!verifyMidtransSignature(notification)) throw new HttpError(401, 'Signature not valid.');
  const mapped = mapMidtransStatus(notification);
  const order = await prisma.order.findUnique({ where: { orderNumber: String(notification.order_id) }, include: { payment: true } });
  if (!order || !order.payment) throw new HttpError(404, 'Order tidak ditemukan.');
  if (Math.abs(Number(notification.gross_amount) - asNumber(order.payment.amount)) > 0.01) throw new HttpError(409, 'Nominal notifikasi tidak sesuai dengan total pesanan.');
  if (mapped) {
    await prisma.$transaction(async (tx) => {
      const current = await tx.payment.findUnique({ where: { orderId: order.id } });
      if (current.status === 'PENDING') {
        await tx.payment.update({ where: { orderId: order.id }, data: {
          status: mapped,
          transactionId: notification.transaction_id ? String(notification.transaction_id) : undefined,
          paymentType: notification.payment_type ? String(notification.payment_type) : undefined,
          paidAt: mapped === 'PAID' ? new Date() : undefined,
        } });
        if (mapped === 'PAID') await tx.order.update({ where: { id: order.id }, data: { status: 'PAID' } });
        if (mapped === 'FAILED' || mapped === 'EXPIRED') {
          await tx.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
          const lines = await tx.orderItem.findMany({ where: { orderId: order.id, productId: { not: null } } });
          for (const line of lines) await tx.product.update({ where: { id: line.productId }, data: { stock: { increment: line.quantity } } });
        }
      }
    });
  }
  res.json({ message: 'Notification diterima.' });
}));

// Admin / CS dashboard and operational resources.
router.get('/admin/dashboard', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const [ordersCount, pendingCount, productsCount, customersCount, distributorsCount, affiliatorsCount, paidAgg, lowStock, recentOrders] = await Promise.all([
    prisma.order.count(), prisma.order.count({ where: { status: { in: ['PENDING_PAYMENT', 'PAID', 'PROCESSING', 'PACKED'] } } }),
    prisma.product.count({ where: { status: 'ACTIVE' } }), prisma.user.count({ where: { role: 'CUSTOMER', isActive: true } }),
    prisma.user.count({ where: { role: 'DISTRIBUTOR', isActive: true } }), prisma.user.count({ where: { role: 'AFFILIATOR', isActive: true } }),
    prisma.order.aggregate({ where: { payment: { status: 'PAID' } }, _sum: { grandTotal: true } }),
    prisma.product.findMany({ where: { status: 'ACTIVE', stock: { lte: 5 } }, orderBy: { stock: 'asc' }, take: 8, select: { id: true, name: true, sku: true, stock: true } }),
    prisma.order.findMany({ take: 8, orderBy: { createdAt: 'desc' }, include: orderInclude }),
  ]);
  res.json({ data: {
    totalSales: asNumber(paidAgg._sum.grandTotal), totalOrders: ordersCount, pendingOrders: pendingCount, totalProducts: productsCount,
    customers: customersCount, distributors: distributorsCount, affiliators: affiliatorsCount,
    lowStock, recentOrders: recentOrders.map(serializeOrder),
  } });
}));

router.get('/admin/products', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const products = await prisma.product.findMany({ include: { category: true }, orderBy: { updatedAt: 'desc' } });
  res.json({ data: products.map(serializeAdminProduct) });
}));

router.post('/admin/products', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Data produk tidak valid.', parsed.error.flatten());
  const data = parsed.data;
  const created = await prisma.product.create({ data: {
    ...data, slug: `${slugify(data.name)}-${crypto.randomBytes(2).toString('hex')}`,
    images: data.images || [], lowStockThreshold: data.lowStockThreshold ?? 5,
  }, include: { category: true } });
  await writeAudit(req.user.id, 'CREATE_PRODUCT', 'Product', created.id, { sku: created.sku });
  res.status(201).json({ data: serializeAdminProduct(created) });
}));

router.patch('/admin/products/:id', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Data produk tidak valid.', parsed.error.flatten());
  const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!existing) throw new HttpError(404, 'Produk tidak ditemukan.');
  const data = { ...parsed.data };
  if (data.name && data.name !== existing.name) data.slug = `${slugify(data.name)}-${crypto.randomBytes(2).toString('hex')}`;
  const updated = await prisma.product.update({ where: { id: existing.id }, data, include: { category: true } });
  await writeAudit(req.user.id, 'UPDATE_PRODUCT', 'Product', updated.id);
  res.json({ data: serializeAdminProduct(updated) });
}));

router.delete('/admin/products/:id', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const product = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!product) throw new HttpError(404, 'Produk tidak ditemukan.');
  await prisma.product.update({ where: { id: product.id }, data: { status: 'ARCHIVED' } });
  await writeAudit(req.user.id, 'ARCHIVE_PRODUCT', 'Product', product.id);
  res.json({ message: 'Produk diarsipkan. Riwayat transaksi tetap tersimpan.' });
}));

router.patch('/admin/products/:id/prices', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = z.object({ distributorPrice: z.coerce.number().nonnegative(), affiliatorPrice: z.coerce.number().nonnegative(), customerPrice: z.coerce.number().nonnegative() }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Harga tidak valid.', parsed.error.flatten());
  const product = await prisma.product.update({ where: { id: req.params.id }, data: parsed.data, include: { category: true } });
  await writeAudit(req.user.id, 'UPDATE_ROLE_PRICES', 'Product', product.id, parsed.data);
  res.json({ data: serializeAdminProduct(product) });
}));

router.patch('/admin/products/:id/stock', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = z.object({ stock: z.coerce.number().int().min(0).max(1000000) }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Jumlah stok tidak valid.');
  const product = await prisma.product.update({ where: { id: req.params.id }, data: { stock: parsed.data.stock } });
  await writeAudit(req.user.id, 'UPDATE_STOCK', 'Product', product.id, parsed.data);
  res.json({ data: { id: product.id, stock: product.stock } });
}));

router.get('/admin/users', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const users = await prisma.user.findMany({ where: { role: { in: customerRoles } }, select: { id: true, name: true, email: true, username: true, phone: true, role: true, isActive: true, mustChangePassword: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
  res.json({ data: users });
}));

router.post('/admin/users', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = userSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Data pengguna tidak valid.', parsed.error.flatten());
  if (!customerRoles.includes(parsed.data.role)) throw new HttpError(403, 'Role tersebut tidak dapat dibuat melalui formulir customer.');
  const tempPassword = `Infiniteam-${crypto.randomBytes(4).toString('hex')}!`;
  const user = await prisma.user.create({ data: {
    ...parsed.data, username: parsed.data.username || null, phone: parsed.data.phone || null,
    address: parsed.data.address || null, city: parsed.data.city || null, postalCode: parsed.data.postalCode || null,
    isActive: parsed.data.isActive ?? true, passwordHash: await bcrypt.hash(tempPassword, 12),
    mustChangePassword: true, createdById: req.user.id,
  }, select: { id: true, name: true, email: true, username: true, role: true, isActive: true, mustChangePassword: true } });
  await writeAudit(req.user.id, 'CREATE_USER', 'User', user.id, { role: user.role });
  res.status(201).json({ data: user, temporaryPassword: tempPassword, warning: 'Kata sandi sementara ditampilkan satu kali. Sampaikan melalui kanal aman.' });
}));

router.patch('/admin/users/:id', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const schema = z.object({ name: z.string().min(2).max(120).optional(), phone: z.string().max(40).nullable().optional(), address: z.string().max(1000).nullable().optional(), city: z.string().max(100).nullable().optional(), postalCode: z.string().max(20).nullable().optional(), isActive: z.boolean().optional(), role: z.enum(customerRoles).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Data pengguna tidak valid.', parsed.error.flatten());
  if (parsed.data.role && req.user.role !== 'ADMIN') throw new HttpError(403, 'Hanya Admin yang dapat mengubah role pengguna.');
  const user = await prisma.user.update({ where: { id: req.params.id }, data: parsed.data, select: { id: true, name: true, email: true, phone: true, role: true, isActive: true } });
  await writeAudit(req.user.id, 'UPDATE_USER', 'User', user.id, parsed.data);
  res.json({ data: user });
}));

router.post('/admin/orders/:id/payment/confirm', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = z.object({ reference: z.string().min(4).max(120), note: z.string().max(500).optional() }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Referensi pembayaran wajib diisi.');
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { payment: true } });
  if (!order || !order.payment) throw new HttpError(404, 'Pesanan/pembayaran tidak ditemukan.');
  if (order.payment.provider === 'MIDTRANS') throw new HttpError(409, 'Pembayaran Midtrans harus diverifikasi melalui webhook resmi.');
  if (order.payment.status !== 'PENDING') throw new HttpError(409, 'Pembayaran ini tidak lagi berstatus menunggu verifikasi.');
  if (order.payment.status === 'PAID') throw new HttpError(409, 'Pembayaran sudah tercatat lunas.');
  await prisma.$transaction([
    prisma.payment.update({ where: { orderId: order.id }, data: { status: 'PAID', provider: 'MANUAL_VERIFIED', transactionId: parsed.data.reference, paidAt: new Date() } }),
    prisma.order.update({ where: { id: order.id }, data: { status: 'PAID' } }),
  ]);
  await writeAudit(req.user.id, 'MANUAL_PAYMENT_CONFIRMED', 'Order', order.id, parsed.data);
  res.json({ message: 'Pembayaran ditandai lunas setelah verifikasi manual.' });
}));

router.get('/admin/orders', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const orders = await prisma.order.findMany({ include: orderInclude, orderBy: { createdAt: 'desc' }, take: 200 });
  res.json({ data: orders.map(serializeOrder) });
}));

router.patch('/admin/orders/:id/status', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = z.object({ status: z.enum(['PAID', 'PROCESSING', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED']) }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Status pesanan tidak valid.');
  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  if (parsed.data.status === 'PAID') throw new HttpError(409, 'Status pembayaran hanya boleh diubah melalui webhook payment gateway atau verifikasi transfer.');
  if (order.status === 'DELIVERED' || order.status === 'CANCELLED') throw new HttpError(409, 'Pesanan yang sudah selesai/dibatalkan tidak dapat diubah.');
  const payment = await prisma.payment.findUnique({ where: { orderId: order.id } });
  const transitions = {
    PENDING_PAYMENT: ['CANCELLED'], PAID: ['PROCESSING'], PROCESSING: ['PACKED'],
    PACKED: [], SHIPPED: [], DELIVERED: [], CANCELLED: [],
  };
  if (!transitions[order.status]?.includes(parsed.data.status)) throw new HttpError(409, `Perubahan status dari ${order.status} ke ${parsed.data.status} tidak diizinkan.`);
  if (parsed.data.status === 'CANCELLED' && payment?.status === 'PAID') throw new HttpError(409, 'Pesanan yang sudah dibayar harus melalui proses refund, bukan pembatalan langsung.');
  if (['PROCESSING', 'PACKED'].includes(parsed.data.status) && payment?.status !== 'PAID') throw new HttpError(409, 'Pesanan harus lunas sebelum diproses.');
  if (parsed.data.status === 'SHIPPED' || parsed.data.status === 'DELIVERED') throw new HttpError(409, 'Gunakan formulir pengiriman agar riwayat tracking ikut diperbarui.');
  const updated = await prisma.$transaction(async (tx) => {
    if (parsed.data.status === 'CANCELLED') {
      if (payment?.status === 'PENDING') await tx.payment.update({ where: { orderId: order.id }, data: { status: 'FAILED' } });
      const lines = await tx.orderItem.findMany({ where: { orderId: order.id, productId: { not: null } } });
      for (const line of lines) await tx.product.update({ where: { id: line.productId }, data: { stock: { increment: line.quantity } } });
    }
    await tx.order.update({ where: { id: order.id }, data: { status: parsed.data.status } });
    return tx.order.findUnique({ where: { id: order.id }, include: orderInclude });
  });
  await writeAudit(req.user.id, 'UPDATE_ORDER_STATUS', 'Order', order.id, parsed.data);
  res.json({ data: serializeOrder(updated) });
}));

router.put('/admin/orders/:id/shipment', requireAuth, allowRoles(...staff), asyncRoute(async (req, res) => {
  const parsed = z.object({
    courier: z.string().min(2).max(80), service: z.string().max(80).optional(), trackingNumber: z.string().max(120).optional(),
    status: z.enum(['UNFULFILLED', 'READY_TO_SHIP', 'IN_TRANSIT', 'AT_DESTINATION', 'DELIVERED', 'RETURNED']),
    description: z.string().min(3).max(500), location: z.string().max(160).optional(), estimatedAt: z.string().datetime().optional().nullable(),
  }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, 'Data pengiriman tidak valid.', parsed.error.flatten());
  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  const paid = await prisma.payment.findUnique({ where: { orderId: order.id } });
  if (paid?.status !== 'PAID') throw new HttpError(409, 'Pesanan belum lunas; pengiriman belum dapat diproses.');
  const data = parsed.data;
  const shipment = await prisma.$transaction(async (tx) => {
    const saved = await tx.shipment.upsert({
      where: { orderId: order.id },
      create: { orderId: order.id, courier: data.courier, service: data.service, trackingNumber: data.trackingNumber, status: data.status, estimatedAt: data.estimatedAt ? new Date(data.estimatedAt) : null },
      update: { courier: data.courier, service: data.service, trackingNumber: data.trackingNumber, status: data.status, estimatedAt: data.estimatedAt ? new Date(data.estimatedAt) : null },
    });
    await tx.shipmentEvent.create({ data: { shipmentId: saved.id, status: data.status, description: data.description, location: data.location } });
    const orderStatus = data.status === 'DELIVERED' ? 'DELIVERED' : data.status === 'IN_TRANSIT' || data.status === 'AT_DESTINATION' ? 'SHIPPED' : data.status === 'READY_TO_SHIP' ? 'PACKED' : undefined;
    if (orderStatus) await tx.order.update({ where: { id: order.id }, data: { status: orderStatus } });
    return tx.shipment.findUnique({ where: { id: saved.id }, include: { events: { orderBy: { occurredAt: 'desc' } } } });
  });
  await writeAudit(req.user.id, 'UPDATE_SHIPMENT', 'Order', order.id, data);
  res.json({ data: shipment });
}));

router.get('/admin/activity', requireAuth, allowRoles('ADMIN'), asyncRoute(async (req, res) => {
  const logs = await prisma.activityLog.findMany({ take: 100, orderBy: { createdAt: 'desc' }, include: { actor: { select: { name: true, email: true, role: true } } } });
  res.json({ data: logs });
}));

router.get('/public/settings', (req, res) => {
  res.json({ data: { brandName: 'Infiniteam.id', currency: 'IDR', whatsapp: process.env.CS_WHATSAPP || null, timezone: 'Asia/Jakarta' } });
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: (req, file, cb) => {
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];
  cb(allowed.includes(file.mimetype) ? null : new HttpError(400, 'Format gambar harus JPEG, PNG, WebP, atau AVIF.'), allowed.includes(file.mimetype));
} });
router.post('/admin/uploads', requireAuth, allowRoles(...staff), upload.single('image'), asyncRoute(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'Pilih file gambar.');
  res.status(201).json({ url: `/uploads/${req.file.filename}` });
}));

router.get('/health', asyncRoute(async (req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: 'ok', database: 'connected', time: new Date().toISOString() });
}));

export default router;
