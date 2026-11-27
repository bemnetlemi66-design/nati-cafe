import crypto from 'node:crypto';
import type { Order, PaymentMethod } from '../src/types.ts';

const EPHEMERAL_WEBHOOK_SECRET = crypto.randomBytes(32).toString('hex');

export function getWebhookSecret(): string {
  return process.env.PAYMENT_WEBHOOK_SECRET || EPHEMERAL_WEBHOOK_SECRET;
}

export interface PaymentInitResult {
  provider: PaymentMethod;
  mode: 'live' | 'sandbox';
  paymentReference: string;
  gatewayTxId: string;
  checkoutUrl?: string;
  ussdPrompt: string;
  instructions: string;
  verificationSignature: string;
}

export function isProviderConfigured(provider: PaymentMethod): boolean {
  if (provider === 'telebirr') {
    return Boolean(
      process.env.TELEBIRR_API_URL &&
        process.env.TELEBIRR_APP_ID &&
        process.env.TELEBIRR_APP_KEY &&
        process.env.TELEBIRR_SHORT_CODE
    );
  }
  return Boolean(
    process.env.CBEBIRR_API_URL &&
      process.env.CBEBIRR_MERCHANT_ID &&
      process.env.CBEBIRR_API_KEY
  );
}

export function signGatewayPayload(data: string): string {
  return crypto
    .createHmac('sha256', getWebhookSecret())
    .update(data)
    .digest('hex');
}

export function verifyGatewaySignature(data: string, signature: string): boolean {
  try {
    const expected = signGatewayPayload(data);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export async function initiateGatewayPayment(
  order: Order,
  provider: PaymentMethod,
  appBaseUrl: string
): Promise<PaymentInitResult> {
  const paymentReference = `${provider === 'telebirr' ? 'TB' : 'CBE'}-${order.order_number}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const gatewayTxId = `TX-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;

  if (provider === 'telebirr' && isProviderConfigured('telebirr')) {
    const apiUrl = process.env.TELEBIRR_API_URL!;
    const notifyUrl = `${appBaseUrl}/api/payments/webhook/telebirr`;
    const payload = {
      appid: process.env.TELEBIRR_APP_ID,
      merch_order_id: order.order_number,
      merch_code: process.env.TELEBIRR_SHORT_CODE,
      title: `Nati Cafe Order ${order.order_number}`,
      total_amount: order.total_etb.toFixed(2),
      trans_currency: 'ETB',
      notify_url: notifyUrl,
      nonce_str: crypto.randomBytes(16).toString('hex'),
      timestamp: Math.floor(Date.now() / 1000).toString(),
    };

    const sign = crypto
      .createHmac('sha256', process.env.TELEBIRR_APP_KEY!)
      .update(JSON.stringify(payload))
      .digest('hex');

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-APP-Key': process.env.TELEBIRR_APP_KEY!,
      },
      body: JSON.stringify({ ...payload, sign }),
    });

    if (!response.ok) {
      throw new Error(`Telebirr gateway rejected initiation (${response.status})`);
    }
    const json = (await response.json()) as {
      toPayUrl?: string;
      prepay_id?: string;
    };

    return {
      provider: 'telebirr',
      mode: 'live',
      paymentReference,
      gatewayTxId: json.prepay_id || gatewayTxId,
      checkoutUrl: json.toPayUrl,
      ussdPrompt: `*127*${process.env.TELEBIRR_SHORT_CODE}*${order.total_etb.toFixed(0)}#`,
      instructions: 'Complete payment in the Telebirr app or dial the USSD prompt. Your order updates automatically upon gateway confirmation.',
      verificationSignature: signGatewayPayload(`${order.order_number}:${paymentReference}:${order.total_etb.toFixed(2)}`),
    };
  }

  if (provider === 'cbebirr' && isProviderConfigured('cbebirr')) {
    const apiUrl = process.env.CBEBIRR_API_URL!;
    const notifyUrl = `${appBaseUrl}/api/payments/webhook/cbebirr`;
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.CBEBIRR_API_KEY!}`,
      },
      body: JSON.stringify({
        merchantId: process.env.CBEBIRR_MERCHANT_ID,
        orderReference: order.order_number,
        amount: order.total_etb,
        currency: 'ETB',
        callbackUrl: notifyUrl,
      }),
    });

    if (!response.ok) {
      throw new Error(`CBE Birr gateway rejected initiation (${response.status})`);
    }
    const json = (await response.json()) as {
      checkoutUrl?: string;
      transactionId?: string;
    };

    return {
      provider: 'cbebirr',
      mode: 'live',
      paymentReference,
      gatewayTxId: json.transactionId || gatewayTxId,
      checkoutUrl: json.checkoutUrl,
      ussdPrompt: `*847# · Merchant ${process.env.CBEBIRR_MERCHANT_ID}`,
      instructions: 'Authorize the CBE Birr payment request on your phone. Order status updates as soon as CBE confirms.',
      verificationSignature: signGatewayPayload(`${order.order_number}:${paymentReference}:${order.total_etb.toFixed(2)}`),
    };
  }

  // Sandbox verification gateway when merchant keys are not yet configured in environment secrets.
  // Note: payment_status remains strictly 'Pending' until an explicit signed provider webhook/verification confirms it.
  return {
    provider,
    mode: 'sandbox',
    paymentReference,
    gatewayTxId,
    ussdPrompt:
      provider === 'telebirr'
        ? `*127*1*${paymentReference}*${order.total_etb.toFixed(0)}#`
        : `*847*2*${paymentReference}*${order.total_etb.toFixed(0)}#`,
    instructions:
      provider === 'telebirr'
        ? 'Telebirr Sandbox Gateway active (configure TELEBIRR_* secrets for live Ethio Telecom API). Order stays Pending until the Telebirr callback confirms the transaction.'
        : 'CBE Birr Sandbox Gateway active (configure CBEBIRR_* secrets for live Commercial Bank of Ethiopia API). Order stays Pending until the CBE Birr callback confirms the transaction.',
    verificationSignature: signGatewayPayload(`${order.order_number}:${paymentReference}:${order.total_etb.toFixed(2)}`),
  };
}
