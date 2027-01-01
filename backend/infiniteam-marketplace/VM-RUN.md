# Infiniteam Marketplace — jalan di VM Leeseo (lokal saja)

- Folder: `~/workspace/infiniteam-marketplace/`
- URL lokal: http://127.0.0.1:4000 (bind 127.0.0.1 saja, tidak publik, tanpa tunnel)
- Service: `infiniteam-marketplace.service` (systemd, enabled, MemoryMax 512M)
- Log: `~/workspace/infiniteam-marketplace/server.log`
- Database: PostgreSQL 16 lokal, database `infiniteam`, role `infiniteam` (password acak, hanya di `.env` chmod 600)
- `.env` dibuat dari `.env.example` dengan PORT=4000, HOST=127.0.0.1, SEED_DEMO_USERS=true, Midtrans kosong (sandbox belum dikonfigurasi)

## Restart / status

```bash
systemctl restart infiniteam-marketplace
systemctl status infiniteam-marketplace
tail -f ~/workspace/infiniteam-marketplace/server.log
```

Catatan: unit systemd ada di `/etc/systemd/system/infiniteam-marketplace.service` — kalau VM diganti/rebuild, unit ini hilang dan perlu dibuat ulang (isi unit: WorkingDirectory folder ini, ExecStart `node src/server.js`, After postgresql.service). PostgreSQL juga harus jalan (`systemctl start postgresql`).

## Catatan install di VM ini

`npm install` biasa gagal di postinstall Prisma (unduhan engine dari binaries.prisma.sh putus lewat egress proxy). Yang berhasil:

```bash
npm install --ignore-scripts
# unduh engine manual pakai curl --retry ke .prisma-engines/ dan
# node_modules/@prisma/engines/ + node_modules/prisma/
# (schema-engine, query-engine, libquery_engine-debian-openssl-3.0.x.so.node)
PRISMA_SCHEMA_ENGINE_BINARY=$PWD/.prisma-engines/schema-engine npx prisma generate
PRISMA_SCHEMA_ENGINE_BINARY=$PWD/.prisma-engines/schema-engine npm run db:deploy
npm run db:seed
```

Perubahan kode dari zip asli: `src/server.js` sekarang bind ke `process.env.HOST || '127.0.0.1'` (sebelumnya semua interface). Set `HOST=0.0.0.0` kalau memang mau dibuka ke jaringan.
