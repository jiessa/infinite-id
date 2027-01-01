import crypto from 'node:crypto';
import { HttpError } from '../lib/http.js';

const isProduction = () => process.env.MIDTRANS_IS_PRODUCTION === 'true';
const snapBase = () => isProduction()
  ? 'https://app.midtrans.com/snap/v1/transactions'
  : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

export async function createSnapTransaction(order, user, items) {
  const serverKey = process.env.MIDTRANS_SERVER_KEY;
  if (!serverKey) return { configured: false };

  const auth = Buffer.from(`${serverKey}:`).toString('base64');
  const payload = {
    transaction_details: {
      order_id: order.orderNumber,
      gross_amount: Math.round(Number(order.grandTotal)),
    },
    customer_details: {
      first_name: order.recipientName,
      email: order.recipientEmail,
      phone: order.recipientPhone,
      billing_address: {
        first_name: order.recipientName,
        phone: order.recipientPhone,
        address: order.address,
        city: order.city,
        postal_code: order.postalCode,
        country_code: 'IDN',
      },
    },
    item_details: [
      ...items.map((item) => ({
        id: item.skuSnapshot,
        name: item.nameSnapshot.slice(0, 50),
        price: Math.round(Number(item.unitPrice)),
        quantity: item.quantity,
      })),
      ...(Number(order.shippingCost) > 0 ? [{ id: 'SHIPPING', name: 'Ongkos kirim', price: Math.round(Number(order.shippingCost)), quantity: 1 }] : []),
    ],
  };

  const response = await fetch(snapBase(), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.token || !data.redirect_url) {
    throw new HttpError(502, 'Midtrans belum dapat membuat sesi pembayaran.', data);
  }
  return { configured: true, token: data.token, redirectUrl: data.redirect_url };
}

export function verifyMidtransSignature(notification) {
  // Midtrans uses Signature Secret Key for HTTP notification signatures.
  // This is distinct from the Server Key used to create Snap transactions.
  const key = process.env.MIDTRANS_SIGNATURE_SECRET_KEY;
  const actual = String(notification?.signature_key || '');
  if (!key || !actual) return false;
  const raw = `${notification.order_id}${notification.status_code}${notification.gross_amount}${key}`;
  const expected = crypto.createHash('sha512').update(raw).digest('hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

export function mapMidtransStatus(notification) {
  const status = String(notification.transaction_status || '').toLowerCase();
  const fraud = String(notification.fraud_status || '').toLowerCase();
  if (notification.status_code === '200' && (status === 'settlement' || (status === 'capture' && (!fraud || fraud === 'accept')))) return 'PAID';
  if (status === 'pending' || status === 'capture') return 'PENDING';
  if (status === 'expire') return 'EXPIRED';
  if (status === 'cancel' || status === 'deny' || status === 'failure') return 'FAILED';
  if (status === 'refund' || status === 'partial_refund') return 'REFUNDED';
  return null;
}
