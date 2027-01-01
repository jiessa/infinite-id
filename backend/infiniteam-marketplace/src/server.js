import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import routes from './routes/index.js';
import { prisma } from './lib/prisma.js';
import { HttpError } from './lib/http.js';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, '../web');
const port = Number(process.env.PORT || 4000);
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'"],
      frameAncestors: ["'self'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));

const allowedOrigin = process.env.APP_ORIGIN || `http://localhost:${port}`;
app.use(cors({ origin: allowedOrigin, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type'] }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());

app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Terlalu banyak percobaan masuk. Coba lagi 15 menit.' } }));
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const origin = req.get('origin');
    if (origin && origin !== allowedOrigin) return res.status(403).json({ error: 'Origin tidak diizinkan.' });
  }
  next();
});
app.use('/uploads', express.static(path.join(webDir, 'uploads'), { maxAge: '7d', immutable: true, fallthrough: false }));
app.use('/api', routes);
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));
app.use(express.static(webDir, { extensions: ['html'] }));
app.get('*splat', (req, res) => res.sendFile(path.join(webDir, 'index.html')));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message, details: error.details });
  }
  if (error?.code === 'P2002') return res.status(409).json({ error: 'Data sudah digunakan. Periksa SKU, email, username, atau slug.' });
  if (error?.code === 'P2025') return res.status(404).json({ error: 'Data tidak ditemukan.' });
  if (error?.name === 'MulterError') return res.status(400).json({ error: 'Upload gagal. Ukuran maksimal 5 MB.' });
  console.error(error);
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () => {
  console.log(`Infiniteam.id berjalan di http://localhost:${port}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
});

async function shutdown(signal) {
  console.log(`${signal} diterima. Menutup server...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
