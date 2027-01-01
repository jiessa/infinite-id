import crypto from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../lib/http.js';

export const COOKIE_NAME = 'infiniteam_session';
export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) throw new HttpError(401, 'Silakan masuk terlebih dahulu.');

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt <= new Date()) {
      if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
      throw new HttpError(401, 'Sesi telah berakhir. Silakan masuk kembali.');
    }
    if (!session.user.isActive) throw new HttpError(403, 'Akun dinonaktifkan. Hubungi Customer Service.');

    req.user = session.user;
    req.sessionId = session.id;
    next();
  } catch (error) {
    next(error);
  }
}

export const allowRoles = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new HttpError(403, 'Anda tidak memiliki izin untuk melakukan tindakan ini.'));
  }
  next();
};

export function originGuard(req, res, next) {
  const origin = req.get('origin');
  const allowed = process.env.APP_ORIGIN;
  if (origin && allowed && origin !== allowed) {
    return next(new HttpError(403, 'Origin tidak diizinkan.'));
  }
  next();
}

// Optional auth for public catalog: a valid session attaches the user (role pricing),
// otherwise the request continues as a guest (customer pricing). Never rejects.
export async function optionalAuth(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (token) {
      const session = await prisma.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
      if (session && session.expiresAt > new Date() && session.user.isActive) {
        req.user = session.user;
        req.sessionId = session.id;
      }
    }
  } catch {}
  next();
}
