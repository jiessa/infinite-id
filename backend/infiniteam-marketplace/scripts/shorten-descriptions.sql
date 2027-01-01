-- Opsional: pendekkan deskripsi produk yang sudah ada di database live. Jalankan sekali di VPS:
-- psql "$DATABASE_URL" -f scripts/shorten-descriptions.sql
UPDATE "Product" SET description='Serum perawatan harian.' WHERE sku='INF-SER-001';
UPDATE "Product" SET description='Essential oil untuk diffuser.' WHERE sku='INF-ARO-002';
UPDATE "Product" SET description='Room mist aroma ringan.' WHERE sku='INF-HOM-003';
UPDATE "Product" SET description='Paket perawatan harian.' WHERE sku='INF-SET-004';
UPDATE "Product" SET description='Tempat lilin keramik.' WHERE sku='INF-HOM-005';
UPDATE "Product" SET description='Pouch serbaguna.' WHERE sku='INF-ACC-006';
UPDATE "Product" SET description='Reed diffuser aroma amber.' WHERE sku='INF-ARO-007';
UPDATE "Product" SET description='Keranjang anyaman untuk penyimpanan.' WHERE sku='INF-HOM-008';
