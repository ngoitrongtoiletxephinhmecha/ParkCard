import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import type { PaymentOrder } from '@prisma/client';
import { prisma } from '../db/prisma';
import { check, validateAmount, validateProfile } from '../utils/validation';
import { cardService, SmartCardError } from './card.service';

function setting(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new SmartCardError('Chưa cấu hình ' + name + ' trên máy chủ.', 503);
  return value;
}
function same(a: string, b: unknown) {
  if (typeof b !== 'string') return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function payosSignature(data: Record<string, unknown>) {
  const canonical = Object.keys(data)
    .sort()
    .map((k) => {
      const v = data[k];
      return k + '=' + (v == null || v === 'undefined' || v === 'null' ? '' : v);
    })
    .join('&');
  return createHmac('sha256', setting('PAYOS_CHECKSUM_KEY')).update(canonical).digest('hex');
}

async function gateway(url: string, init: RequestInit) {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (r.ok) return await r.json();
  } catch {
    /* Never log provider headers or credentials. */
  }
  throw new SmartCardError('Chưa kết nối được cổng thanh toán. Vui lòng thử lại.', 502);
}

async function payos(path: string, body?: object) {
  const json = await gateway('https://api-merchant.payos.vn/v2/payment-requests' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'x-client-id': setting('PAYOS_CLIENT_ID'),
      'x-api-key': setting('PAYOS_API_KEY'),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (json.code !== '00' || !json.data) throw new SmartCardError('payOS từ chối yêu cầu.', 502);
  return json.data;
}

export async function activeOrder() {
  const cardId = await cardService.activeId();
  // A payment may have arrived while the kiosk was closed. Resume paid receipts first.
  const received = await prisma.paymentOrder.findFirst({
    where: { cardId, status: { in: ['PAID', 'CREDITING'] } },
    orderBy: { createdAt: 'asc' },
  });
  if (received) return received;
  return prisma.paymentOrder.findFirst({
    where: { cardId, status: 'PENDING', expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createOrder(amount: number) {
  validateAmount(amount);
  const snapshot = await cardService.readCardData();
  const { cardId, txCounter } = snapshot.profile;
  validateProfile(snapshot.profile);
  check(snapshot.profile.status !== 2, 'Thẻ đang tạm ngưng.');
  await cardService.assertCardAuthenticRsa('TOPUP_CREATE', { cardId, amount, txCounter });
  if (!snapshot.dbSync.inSync || !snapshot.profile.crcValid)
    throw new SmartCardError('Cần đối soát thẻ.', 409);
  check(snapshot.profile.balance <= 2147483647 - amount, 'Số dư sau khi nạp vượt giới hạn.');
  const provider = process.env.PAYMENT_PROVIDER || 'sepay';
  const orderCode = 'PKNAP' + randomBytes(5).toString('hex').toUpperCase();
  const expiresAt = new Date(Date.now() + 15 * 60000);
  let transferContent = orderCode;
  let providerOrderId: string | null = null;
  let bankCode: string, accountNo: string, accountName: string, qrUrl: string;
  if (provider === 'sepay') {
    bankCode = setting('PAYMENT_BANK_CODE');
    accountNo = setting('PAYMENT_ACCOUNT_NO');
    accountName = setting('PAYMENT_ACCOUNT_NAME');
    check(/^\d{4,24}$/.test(accountNo), 'Cấu hình số tài khoản không hợp lệ.');
    if (!process.env.SEPAY_API_TOKEN?.trim()) setting('SEPAY_WEBHOOK_SECRET');
    qrUrl =
      'https://qr.sepay.vn/img?' +
      new URLSearchParams({
        bank: bankCode,
        acc: accountNo,
        amount: String(amount),
        des: transferContent,
      });
  } else if (provider === 'payos') {
    const url = process.env.PAYOS_RETURN_URL || 'http://localhost:5173/';
    const fields = {
      amount,
      description: orderCode,
      orderCode: randomInt(100000000, 999999999),
      cancelUrl: url,
      returnUrl: url,
    };
    providerOrderId = String(fields.orderCode);
    const data = await payos('', {
      ...fields,
      signature: payosSignature(fields),
      expiredAt: Math.floor(+expiresAt / 1000),
    });
    check(
      data.orderCode === fields.orderCode && data.amount === amount && data.qrCode && data.accountNumber,
      'Dữ liệu payOS không khớp.',
    );
    bankCode = String(data.bin);
    accountName = data.accountName;
    accountNo = String(data.accountNumber);
    transferContent = data.description || orderCode;
    qrUrl = await QRCode.toDataURL(data.qrCode, { width: 320, margin: 4 });
  } else throw new SmartCardError('PAYMENT_PROVIDER phải là sepay hoặc payos.', 503);
  return prisma.paymentOrder.create({
    data: {
      orderCode,
      cardId,
      amount,
      provider,
      bankCode,
      accountName,
      accountNo,
      transferContent,
      qrUrl,
      providerOrderId,
      expiresAt,
    },
  });
}

async function markPaid(order: PaymentOrder, ref: unknown, amount: number) {
  if (order.status !== 'PENDING' || !ref || !Number.isSafeInteger(amount) || amount < order.amount)
    return;
  await prisma.paymentOrder.updateMany({
    where: { id: order.id, status: 'PENDING', expiresAt: { gt: new Date() } },
    data: { status: 'PAID', paidAt: new Date(), bankTxId: String(ref) },
  });
}

function sepayCode(content: unknown) {
  const codes = String(content)
    .toUpperCase()
    .match(/PKNAP[A-F0-9]{10}(?![A-F0-9])/g);
  return codes?.length === 1 ? codes[0] : null;
}

async function sepayReceipt(
  order: PaymentOrder,
  account: string,
  bank: string,
  content: string,
  amount: number,
  reference: string,
) {
  const normalize = (s: string) =>
    String(s)
      .replace(/\s/g, '')
      .toUpperCase()
      .replace(/^MBBANK$/, 'MB');
  if (
    order.provider !== 'sepay' ||
    String(account) !== order.accountNo ||
    normalize(bank) !== normalize(order.bankCode) ||
    sepayCode(content) !== order.transferContent
  )
    return;
  await markPaid(order, reference, Number(amount));
}

export async function webhook(provider: string, auth: string | undefined, payload: any) {
  if (provider === 'sepay') {
    if (!same('Apikey ' + setting('SEPAY_WEBHOOK_SECRET'), auth))
      throw new SmartCardError('Sai API key.', 401);
    const orderCode = sepayCode(payload.content);
    if (!orderCode || payload.transferType !== 'in') return;
    const order = await prisma.paymentOrder.findUnique({ where: { orderCode } });
    if (order)
      await sepayReceipt(
        order,
        payload.accountNumber,
        payload.gateway,
        payload.content,
        payload.transferAmount,
        payload.referenceCode || payload.id,
      );
  } else if (provider === 'payos') {
    const { data, signature } = payload;
    if (!data || !same(payosSignature(data), signature))
      throw new SmartCardError('Sai chữ ký payOS.', 401);
    if (payload.code !== '00' || !payload.success || data.code !== '00' || data.currency !== 'VND')
      return;
    const order = await prisma.paymentOrder.findUnique({
      where: { providerOrderId: String(data.orderCode) },
    });
    if (order?.provider === 'payos' && String(data.accountNumber) === order.accountNo) {
      await markPaid(order, data.reference, data.amount);
    }
  } else throw new SmartCardError('Cổng thanh toán không hợp lệ.', 404);
}

export async function getOrder(orderCode: string, poll = false) {
  const order = await prisma.paymentOrder.findUnique({ where: { orderCode } });
  if (!order || order.cardId !== (await cardService.activeId()))
    throw new SmartCardError('Không tìm thấy đơn của thẻ này.', 404);
  if (!poll || order.status !== 'PENDING') return order;
  if (+order.expiresAt <= Date.now()) {
    await prisma.paymentOrder.updateMany({
      where: { orderCode, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
  } else if (order.provider === 'payos') {
    const data = await payos('/' + order.providerOrderId);
    if (
      String(data.orderCode) === order.providerOrderId &&
      data.status === 'PAID' &&
      data.amount === order.amount
    ) {
      await markPaid(order, data.transactions?.[0]?.reference || data.id, data.amountPaid);
    }
  } else if (process.env.SEPAY_API_TOKEN?.trim()) {
    const query = new URLSearchParams({
      q: order.transferContent,
      transfer_type: 'in',
      amount_in_min: String(order.amount),
    });
    const result = await gateway('https://userapi.sepay.vn/v2/transactions?' + query, {
      headers: { Authorization: 'Bearer ' + setting('SEPAY_API_TOKEN') },
    });
    if (result.status !== 'success' || !Array.isArray(result.data))
      throw new SmartCardError('Thiếu dữ liệu SePay.', 502);
    for (const row of result.data) {
      await sepayReceipt(
        order,
        row.account_number,
        row.bank_brand_name,
        row.transaction_content,
        row.amount_in,
        row.reference_number || row.id,
      );
    }
  }
  return prisma.paymentOrder.findUniqueOrThrow({ where: { orderCode } });
}

export async function credit(orderCode: string) {
  const order = await getOrder(orderCode);
  if (order.status === 'CREDITED') return cardService.readCardData();
  if (order.status !== 'PAID') throw new SmartCardError('Đơn chưa được xác nhận thanh toán.', 402);
  const before = await cardService.readCardData();
  const claim = await prisma.paymentOrder.updateMany({
    where: { orderCode, status: 'PAID' },
    data: { status: 'CREDITING' },
  });
  if (!claim.count) throw new SmartCardError('Đơn đang được xử lý.', 409);
  try {
    return await cardService.topUpBalance(order.amount, undefined, false, {
      cardId: order.cardId,
      orderCode,
      complete: async (tx) => {
        await tx.paymentOrder.update({
          where: { orderCode, status: 'CREDITING' },
          data: { status: 'CREDITED', creditedAt: new Date() },
        });
      },
    });
  } catch (error) {
    // Leave ambiguous writes quarantined until an operator reconciles the actual card.
    const after = await cardService.readCardData().catch(() => null);
    if (after?.rawBuffer.equals(before.rawBuffer) && after.dbSync.inSync) {
      await prisma.paymentOrder.updateMany({
        where: { orderCode, status: 'CREDITING' },
        data: { status: 'PAID' },
      });
    }
    throw error;
  }
}
