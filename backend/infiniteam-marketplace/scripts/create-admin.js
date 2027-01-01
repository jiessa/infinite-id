import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_USERNAME, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error('Isi ADMIN_NAME, ADMIN_EMAIL, dan ADMIN_PASSWORD di environment sebelum menjalankan perintah ini.');
  }
  if (ADMIN_PASSWORD.length < 14) throw new Error('ADMIN_PASSWORD harus minimal 14 karakter.');
  const existing = await prisma.user.findFirst({ where: { OR: [{ email: ADMIN_EMAIL.toLowerCase() }, ...(ADMIN_USERNAME ? [{ username: ADMIN_USERNAME }] : [])] } });
  if (existing) throw new Error('Email/username sudah terdaftar. Perintah ini tidak mengubah akun yang sudah ada.');
  const user = await prisma.user.create({
    data: {
      name: ADMIN_NAME,
      email: ADMIN_EMAIL.toLowerCase(),
      username: ADMIN_USERNAME || null,
      role: 'ADMIN',
      isActive: true,
      mustChangePassword: false,
      passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12),
    },
    select: { id: true, name: true, email: true, role: true },
  });
  console.log('Admin berhasil dibuat:', user);
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
