# Infiniteam.id — Full-stack Marketplace

Ini adalah proyek aplikasi full-stack, bukan hanya `index.html`. Frontend dilayani oleh Express, sedangkan autentikasi, otorisasi, perhitungan harga, stok, pesanan, pembayaran, dan tracking diproses melalui REST API dan PostgreSQL.

## Stack

- **Frontend:** HTML, CSS, JavaScript modular (tanpa framework berat), UI editorial terang terinspirasi struktur storefront Colta.
- **Backend:** Node.js 22 + Express 5.
- **Database:** PostgreSQL 16.
- **ORM & migration:** Prisma ORM 6.
- **Authentication:** session token acak dalam cookie HttpOnly, hash token disimpan di database, password di-hash dengan bcrypt.
- **Validation/security:** Zod, Helmet, CORS allowlist, rate limit untuk login, origin check, batas ukuran request.
- **Payment:** Midtrans Snap server-side, signature notification verification; transfer manual memerlukan verifikasi Admin.
- **Shipping:** input kurir/resi dan event tracking manual; adapter API kurir dapat ditambahkan setelah provider dipilih.

## Menjalankan dengan Docker (cara termudah)

Prasyarat: Docker Desktop atau Docker Engine + Docker Compose.

1. Ekstrak paket ini.
2. Buka terminal di folder `infiniteam-marketplace`.
3. Jalankan:

```bash
docker compose up --build
```

4. Buka `http://localhost:4000`.

Untuk deployment pada domain brand `infiniteam.id`, atur `APP_ORIGIN=https://infiniteam.id` di environment production, arahkan DNS domain ke server, aktifkan HTTPS/reverse proxy, dan set `COOKIE_SECURE=true`. Penggantian nama di source code ini tidak otomatis membeli domain, mengubah DNS, atau menerbitkan sertifikat SSL.

Docker Compose akan:
- Menyalakan PostgreSQL.
- Menginstal dependency Node.
- Membuat Prisma Client.
- Menjalankan migrasi database.
- Mengisi kategori, produk demo, dan akun demo.
- Menjalankan web + API pada port 4000.

Untuk berhenti: `Ctrl+C`; untuk menjalankan di latar: `docker compose up -d`.

## Jika mengganti instalasi/database lama Arunika

Jika kamu sudah menjalankan versi lama dan ingin mempertahankan data di database Arunika, backup database terlebih dahulu, lalu jalankan `scripts/rebrand-from-arunika.sql` satu kali pada database tersebut sebelum menjalankan versi Infiniteam. Script ini memperbarui email akun demo/domain, SKU, nomor order, label nama demo, dan menghapus sesi lama agar semua pengguna login kembali. Jangan jalankan pada database baru.

## Menjalankan tanpa Docker

Prasyarat: Node.js 20+, npm, dan PostgreSQL 14+.

```bash
cp .env.example .env
# Sesuaikan DATABASE_URL dengan PostgreSQL lokal
npm install
npx prisma generate
npm run db:deploy
npm run db:seed
npm run dev
```

Buka `http://localhost:4000`.

Untuk pengembangan skema setelah perubahan Prisma:

```bash
npm run db:migrate
```

## Akun demo lokal

Semua akun seed menggunakan password:

```text
Infiniteam#2027
```

| Role | Email | Password |
|---|---|---|
| Admin | admin@infiniteam.id | Infiniteam#2027 |
| Customer Service | cs@infiniteam.id | Infiniteam#2027 |
| Distributor | distributor@infiniteam.id | Infiniteam#2027 |
| Affiliator | affiliator@infiniteam.id | Infiniteam#2027 |
| Customer | customer@infiniteam.id | Infiniteam#2027 |

Akun demo hanya dibuat jika `SEED_DEMO_USERS=true` dan `NODE_ENV` bukan `production`. Jangan gunakan password demo di produksi. Untuk membuat admin pertama di server produksi, set environment `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_USERNAME` (opsional), `ADMIN_PASSWORD` (minimal 14 karakter), kemudian jalankan `npm run admin:create`. Matikan seed demo di produksi.

## Struktur folder

```text
infiniteam-marketplace/
├── prisma/
│   ├── schema.prisma
│   ├── seed.js
│   └── migrations/
├── src/
│   ├── lib/                 # Prisma client & HTTP helpers
│   ├── middleware/          # Session auth, role guard
│   ├── routes/              # REST API
│   ├── services/            # Midtrans
│   └── server.js
├── web/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── uploads/
├── prototype/              # Frontend demo lama, hanya referensi
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

## API utama

Semua endpoint di bawah memakai prefix `/api`. Endpoint terlindungi menggunakan cookie session.

### Authentication

- `POST /auth/login` — login dengan email/username + password.
- `POST /auth/logout` — hapus sesi aktif.
- `GET /auth/me` — identitas sesi aktif.
- `POST /auth/change-password` — ganti password.

Tidak ada endpoint public register. Akun customer dibuat melalui Admin/CS.

### Catalog & cart

- `GET /categories`
- `GET /products?q=&category=&sort=` — harga yang dikembalikan hanya harga role pengguna yang login.
- `GET /products/:id`
- `GET /cart`
- `POST /cart/items` — `{ "productId": "...", "quantity": 1 }`
- `PATCH /cart/items/:productId` — `{ "quantity": 2 }`
- `DELETE /cart/items/:productId`

### Orders & payments

- `POST /orders` — checkout. Server menghitung ulang harga role, subtotal, ongkir, dan stok dalam transaksi database.
- `GET /orders`
- `GET /orders/:id`
- `POST /orders/:id/payments/midtrans` — buat ulang sesi Snap jika diperlukan.
- `POST /payments/midtrans/notification` — webhook server-to-server Midtrans.

### Admin / CS

- `GET /admin/dashboard`
- `GET /admin/products`, `POST /admin/products`, `PATCH /admin/products/:id`, `DELETE /admin/products/:id`
- `PATCH /admin/products/:id/prices` — Admin only.
- `PATCH /admin/products/:id/stock` — Admin/CS.
- `GET /admin/users`, `POST /admin/users`, `PATCH /admin/users/:id` — Admin/CS; pembuatan akun tidak publik.
- `POST /admin/categories`, `PATCH /admin/categories/:id`, `DELETE /admin/categories/:id` — Admin only.
- `GET /admin/orders`
- `PATCH /admin/orders/:id/status`
- `POST /admin/orders/:id/payment/confirm` — Admin only, khusus verifikasi pembayaran manual yang sudah diperiksa.
- `PUT /admin/orders/:id/shipment` — Admin/CS, hanya setelah pembayaran lunas.
- `GET /admin/activity` — Admin only.
- `POST /admin/uploads` — Admin only, gambar maks 5 MB.

## Midtrans

1. Buat akun merchant Midtrans dan ambil **Server Key** serta **Client Key** untuk environment Sandbox.
2. Isi `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, dan `MIDTRANS_SIGNATURE_SECRET_KEY` di `.env`.
3. Pastikan `MIDTRANS_IS_PRODUCTION=false` untuk sandbox.
4. Set notification URL di dashboard Midtrans ke:
   `https://DOMAIN-ANDA/api/payments/midtrans/notification`
5. Untuk produksi, gunakan HTTPS, ganti ke production keys, set `MIDTRANS_IS_PRODUCTION=true`, dan ubah `COOKIE_SECURE=true`.

Server Key hanya dibaca backend dan tidak dikirim ke browser. Status pembayaran diubah lewat webhook dengan signature SHA-512 menggunakan Signature Secret Key (sejak 28 Oktober 2026); Server Key digunakan hanya untuk membuat sesi Snap, sedangkan Signature Secret Key dipakai untuk validasi webhook. Nominal webhook juga dicocokkan dengan nominal order; browser redirect bukan bukti pembayaran.

Dokumentasi resmi: [Midtrans Snap integration](https://docs.midtrans.com/docs/snap-snap-integration-guide), [Authorization & headers](https://docs.midtrans.com/docs/api-authorization-headers), [Access keys](https://docs.midtrans.com/docs/access-keys).

## Batasan integrasi yang masih perlu konfigurasi

- **Midtrans live:** source integrasi tersedia, tetapi transaksi riil memerlukan akun merchant aktif, keys, notification URL publik HTTPS, dan pengujian sandbox.
- **Kurir:** saat ini tracking dikelola manual oleh Admin/CS (kurir, layanan, resi, status, event). Belum ada koneksi API ekspedisi karena provider, akun, dan kredensial belum ditentukan.
- **Penyimpanan gambar:** upload saat ini disimpan di volume lokal Docker. Untuk deployment dengan beberapa instance, pindahkan ke object storage (S3-compatible/Cloudinary) dan tambahkan scanning/retention policy.
- **Email/WhatsApp:** nomor WhatsApp Customer Service dapat dikonfigurasi, tetapi pengiriman notifikasi otomatis belum terhubung ke provider pesan.
- **Operasional produksi:** sebelum go-live, siapkan HTTPS/reverse proxy, secrets manager, backup PostgreSQL, monitoring, log retention, kebijakan privasi/terms, uji beban, dan review keamanan independen.

## Catatan keamanan penting

- Browser tidak pernah mengirim harga. API membaca harga dari database berdasarkan role pada sesi server.
- Order menyimpan snapshot harga dan identitas produk pada saat checkout.
- Pengurangan stok dilakukan di transaksi database dengan pemeriksaan stok agar tidak oversell.
- Password menggunakan bcrypt; sesi memakai token acak yang disimpan sebagai hash di database.
- Tidak tersedia pendaftaran publik.
- Perubahan role hanya dapat dilakukan Admin.
- Pembayaran Midtrans diverifikasi melalui signature webhook.
- Pembatalan order pending mengembalikan stok; order yang sudah lunas tidak bisa dibatalkan melalui endpoint status biasa.

Ini adalah baseline full-stack yang perlu dijalankan dan diuji di environment kamu. Jangan deploy langsung ke produksi tanpa mengisi secret asli dan menyelesaikan checklist operasional di atas.
