# Deploy INFINITEAM Marketplace di VPS

Marketplace multi-role (Admin/CS/Distributor/Affiliator/Customer), login-first.
Stack: Node.js + Express, PostgreSQL + Prisma, frontend statis di `web/`.

## Kebutuhan
- Node.js 20+ dan npm
- PostgreSQL 14+ (16 disarankan)
- Domain + HTTPS (reverse proxy Nginx/Caddy) untuk produksi

## Langkah

```bash
unzip infiniteam-marketplace-vps.zip -d infiniteam-marketplace
cd infiniteam-marketplace
npm install
cp .env.example .env
nano .env        # isi sesuai server kamu, lihat di bawah
npx prisma generate
npm run db:deploy   # prisma migrate deploy
npm run db:seed     # data awal: kategori, produk demo, akun demo
npm start
```

Default jalan di `http://127.0.0.1:4000` (bind localhost saja).
Kalau mau dibuka langsung tanpa reverse proxy, set `HOST=0.0.0.0` di `.env`
(tidak disarankan untuk produksi; lebih aman di belakang Nginx + HTTPS).

## Isi .env yang wajib diganti

```ini
NODE_ENV=production
PORT=4000
HOST=127.0.0.1
APP_ORIGIN=https://domain-kamu.id
DATABASE_URL=postgresql://user:password@localhost:5432/infiniteam?schema=public
COOKIE_SECURE=true
TRUST_PROXY=true
CS_WHATSAPP=628xxxxxxxxxx
MIDTRANS_SERVER_KEY=...
MIDTRANS_CLIENT_KEY=...
MIDTRANS_SIGNATURE_SECRET_KEY=...
MIDTRANS_IS_PRODUCTION=true
SEED_DEMO_USERS=false
```

- `DATABASE_URL`: buat database + user PostgreSQL sendiri, password kuat.
- `CS_WHATSAPP`: nomor CS asli (format 62..., tanpa +).
- Midtrans: isi key dari dashboard Midtrans kalau pembayaran online mau aktif.
  Kosong = checkout Midtrans nonaktif, transfer manual tetap jalan.
  Webhook Midtrans arahkan ke `https://domain-kamu.id/api/...` sesuai README.
- `SEED_DEMO_USERS=false` di produksi supaya akun demo tidak dibuat ulang.

## Jalankan permanen (pilih satu)

PM2:
```bash
npm install -g pm2
pm2 start src/server.js --name infiniteam-marketplace
pm2 save && pm2 startup
```

systemd (`/etc/systemd/system/infiniteam-marketplace.service`):
```ini
[Unit]
Description=INFINITEAM Marketplace
After=network.target postgresql.service

[Service]
WorkingDirectory=/var/www/infiniteam-marketplace
ExecStart=/usr/bin/node src/server.js
Restart=on-failure
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```
Lalu `systemctl daemon-reload && systemctl enable --now infiniteam-marketplace`.

## Reverse proxy Nginx (contoh)

```nginx
server {
    server_name domain-kamu.id;
    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
Pasang HTTPS pakai certbot, lalu pastikan `APP_ORIGIN`, `COOKIE_SECURE=true`,
dan `TRUST_PROXY=true` sudah sesuai.

## Setelah jalan — wajib

1. Login akun demo (lihat README) lalu **ganti semua password demo**, atau
   buat admin asli: `ADMIN_NAME=... ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create`
   (password minimal 14 karakter), lalu nonaktifkan akun demo.
2. Ganti nomor `CS_WHATSAPP` dari contoh ke nomor asli.
3. Isi key Midtrans kalau mau pembayaran online; tes webhook-nya.
4. Backup PostgreSQL berkala (pg_dump) dan folder `web/uploads/`.
5. Jangan commit `.env` ke git. Password database hanya ada di `.env` server.

## Alternatif Docker

Ada `docker-compose.yml` + `Dockerfile` bawaan:
```bash
docker compose up -d --build
```
Ganti `POSTGRES_PASSWORD` di compose sebelum dipakai di server publik.
