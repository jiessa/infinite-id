import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const demoPassword = 'Infiniteam#2027';
const image = (id, width = 900) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=85`;

async function main() {
  const categories = [
    { name: 'Perawatan Diri', slug: 'perawatan-diri', imageUrl: image('photo-1608248543803-ba4f8c70ae0b'), sortOrder: 1 },
    { name: 'Aroma & Relaksasi', slug: 'aroma-relaksasi', imageUrl: image('photo-1608571423902-eed4a5ad8108'), sortOrder: 2 },
    { name: 'Rumah & Lifestyle', slug: 'rumah-lifestyle', imageUrl: image('photo-1600210492486-724fe5c67fb0'), sortOrder: 3 },
    { name: 'Aksesori', slug: 'aksesori', imageUrl: image('photo-1490312278390-ab64016e0aa9'), sortOrder: 4 },
  ];
  for (const category of categories) await prisma.category.upsert({ where: { slug: category.slug }, update: category, create: category });
  const categoryMap = Object.fromEntries((await prisma.category.findMany()).map((c) => [c.slug, c.id]));

  const users = [
    { name: 'Administrator Infiniteam', email: 'admin@infiniteam.id', username: 'admin', role: 'ADMIN' },
    { name: 'Sari Customer Service', email: 'cs@infiniteam.id', username: 'cs', role: 'CS' },
    { name: 'Mitra Distributor', email: 'distributor@infiniteam.id', username: 'distributor', role: 'DISTRIBUTOR' },
    { name: 'Mitra Affiliator', email: 'affiliator@infiniteam.id', username: 'affiliator', role: 'AFFILIATOR' },
    { name: 'Pelanggan Infiniteam', email: 'customer@infiniteam.id', username: 'customer', role: 'CUSTOMER' },
  ];
  if (process.env.SEED_DEMO_USERS === 'true' && process.env.NODE_ENV !== 'production') {
    const passwordHash = await bcrypt.hash(demoPassword, 12);
    for (const user of users) await prisma.user.upsert({
      where: { email: user.email },
      update: { name: user.name, username: user.username, role: user.role, isActive: true },
      create: { ...user, passwordHash, isActive: true, mustChangePassword: false },
    });
  }

  const products = [
    { sku: 'INF-SER-001', name: 'Serum Botanical Radiance', description: 'Serum perawatan harian dengan nuansa botanical untuk rutinitas yang terasa lebih sederhana.', imageUrl: image('photo-1608248543803-ba4f8c70ae0b'), distributorPrice: 65000, affiliatorPrice: 79000, customerPrice: 95000, stock: 38, categoryId: categoryMap['perawatan-diri'], isFeatured: true },
    { sku: 'INF-ARO-002', name: 'Essential Oil Calm', description: 'Aroma lembut untuk menemani waktu istirahat dan ritual relaksasi di rumah.', imageUrl: image('photo-1608571423902-eed4a5ad8108'), distributorPrice: 42000, affiliatorPrice: 55000, customerPrice: 69000, stock: 7, categoryId: categoryMap['aroma-relaksasi'], isFeatured: true },
    { sku: 'INF-HOM-003', name: 'Linen Room Mist', description: 'Room mist dengan karakter aroma bersih dan ringan untuk ruang personal.', imageUrl: image('photo-1603006905003-be475563bc59'), distributorPrice: 48000, affiliatorPrice: 62000, customerPrice: 79000, stock: 24, categoryId: categoryMap['rumah-lifestyle'] },
    { sku: 'INF-SET-004', name: 'Daily Care Set', description: 'Paket pilihan untuk melengkapi rutinitas perawatan sehari-hari.', imageUrl: image('photo-1556229010-6c3f2c9ca5f8'), distributorPrice: 99000, affiliatorPrice: 114000, customerPrice: 135000, stock: 16, categoryId: categoryMap['perawatan-diri'], isFeatured: true },
    { sku: 'INF-HOM-005', name: 'Ceramic Candle Holder', description: 'Aksen keramik minimal untuk sudut ruang yang hangat.', imageUrl: image('photo-1602874801007-bd458bb1b8b6'), distributorPrice: 58000, affiliatorPrice: 74000, customerPrice: 92000, stock: 12, categoryId: categoryMap['rumah-lifestyle'] },
    { sku: 'INF-ACC-006', name: 'Everyday Pouch', description: 'Pouch serbaguna untuk menyimpan barang penting dalam keseharian.', imageUrl: image('photo-1544816155-12df9643f363'), distributorPrice: 35000, affiliatorPrice: 47000, customerPrice: 59000, stock: 31, categoryId: categoryMap['aksesori'] },
    { sku: 'INF-ARO-007', name: 'Reed Diffuser Amber', description: 'Diffuser dengan karakter aroma hangat untuk ruang keluarga atau kamar.', imageUrl: image('photo-1602928321679-560bb453f190'), distributorPrice: 72000, affiliatorPrice: 89000, customerPrice: 109000, stock: 4, categoryId: categoryMap['aroma-relaksasi'] },
    { sku: 'INF-HOM-008', name: 'Woven Storage Basket', description: 'Keranjang anyaman untuk membantu menjaga ruang tetap rapi.', imageUrl: image('photo-1595428774223-ef52624120d2'), distributorPrice: 85000, affiliatorPrice: 104000, customerPrice: 129000, stock: 19, categoryId: categoryMap['rumah-lifestyle'] },
  ];
  for (const item of products) {
    const { name, ...rest } = item;
    await prisma.product.upsert({
      where: { sku: item.sku },
      update: { ...rest, name, slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` },
      create: { ...rest, name, slug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, status: 'ACTIVE' },
    });
  }
  console.log('Seed selesai.');
  if (process.env.SEED_DEMO_USERS === 'true' && process.env.NODE_ENV !== 'production') {
    console.log(`Akun demo: admin@infiniteam.id, cs@infiniteam.id, distributor@infiniteam.id, affiliator@infiniteam.id, customer@infiniteam.id`);
    console.log(`Password demo: ${demoPassword}`);
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
