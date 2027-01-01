export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

export function parseId(value, label = 'ID') {
  if (typeof value !== 'string' || value.length < 8) {
    throw new HttpError(400, `${label} tidak valid.`);
  }
  return value;
}

export function asNumber(value) {
  return Number(value ?? 0);
}

export function safeUser(user) {
  if (!user) return null;
  const { passwordHash, ...data } = user;
  return data;
}
