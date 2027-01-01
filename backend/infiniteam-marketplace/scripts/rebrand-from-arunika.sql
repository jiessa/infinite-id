-- OPTIONAL: Jalankan SATU KALI hanya jika database lama Arunika sudah berisi data.
-- Backup database terlebih dahulu. Script ini mempertahankan user, produk, order,
-- dan histori transaksi; hanya memperbarui identifier/label yang memakai nama lama.

BEGIN;

UPDATE "User"
SET
  email = REPLACE(email, '@arunika.id', '@infiniteam.id'),
  name = REPLACE(name, 'Arunika', 'Infiniteam'),
  "updatedAt" = NOW()
WHERE email LIKE '%@arunika.id'
   OR name LIKE '%Arunika%';

-- Cookie/session name berubah saat rebrand; pengguna perlu login kembali.
DELETE FROM "Session";

UPDATE "Product"
SET sku = REGEXP_REPLACE(sku, '^AR-', 'INF-')
WHERE sku LIKE 'AR-%';

UPDATE "OrderItem"
SET "skuSnapshot" = REGEXP_REPLACE("skuSnapshot", '^AR-', 'INF-')
WHERE "skuSnapshot" LIKE 'AR-%';

UPDATE "Order"
SET "orderNumber" = REGEXP_REPLACE("orderNumber", '^AR-', 'INF-')
WHERE "orderNumber" LIKE 'AR-%';

COMMIT;
