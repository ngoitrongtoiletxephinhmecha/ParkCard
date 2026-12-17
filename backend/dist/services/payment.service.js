"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.payosSignature = payosSignature;
exports.activeOrder = activeOrder;
exports.createOrder = createOrder;
exports.webhook = webhook;
exports.getOrder = getOrder;
exports.credit = credit;
const node_crypto_1 = require("node:crypto");
const qrcode_1 = __importDefault(require("qrcode"));
const prisma_1 = require("../db/prisma");
const validation_1 = require("../utils/validation");
const card_service_1 = require("./card.service");
function setting(name) {
    const value = process.env[name]?.trim();
    if (!value)
        throw new card_service_1.SmartCardError('Chưa cấu hình ' + name + ' trên máy chủ.', 503);
    return value;
}
function same(a, b) {
    if (typeof b !== 'string')
        return false;
    const x = Buffer.from(a), y = Buffer.from(b);
    return x.length === y.length && (0, node_crypto_1.timingSafeEqual)(x, y);
}
function payosSignature(data) {
    const canonical = Object.keys(data)
        .sort()
        .map((k) => {
        const v = data[k];
        return k + '=' + (v == null || v === 'undefined' || v === 'null' ? '' : v);
    })
        .join('&');
    return (0, node_crypto_1.createHmac)('sha256', setting('PAYOS_CHECKSUM_KEY')).update(canonical).digest('hex');
}
async function gateway(url, init) {
    try {
        const r = await fetch(url, { ...init, signal: AbortSignal.timeout(8000), redirect: 'error' });
        if (r.ok)
            return await r.json();
    }
    catch {
        /* Never log provider headers or credentials. */
    }
    throw new card_service_1.SmartCardError('Chưa kết nối được cổng thanh toán. Vui lòng thử lại.', 502);
}
async function payos(path, body) {
    const json = await gateway('https://api-merchant.payos.vn/v2/payment-requests' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
            'x-client-id': setting('PAYOS_CLIENT_ID'),
            'x-api-key': setting('PAYOS_API_KEY'),
            'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (json.code !== '00' || !json.data)
        throw new card_service_1.SmartCardError('payOS từ chối yêu cầu.', 502);
    return json.data;
}
async function activeOrder() {
    const cardId = await card_service_1.cardService.activeId();
    // A payment may have arrived while the kiosk was closed. Resume paid receipts first.
    const received = await prisma_1.prisma.paymentOrder.findFirst({
        where: { cardId, status: { in: ['PAID', 'CREDITING'] } },
        orderBy: { createdAt: 'asc' },
    });
    if (received)
        return received;
    return prisma_1.prisma.paymentOrder.findFirst({
        where: { cardId, status: 'PENDING', expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
    });
}
async function createOrder(amount) {
    (0, validation_1.validateAmount)(amount);
    const snapshot = await card_service_1.cardService.readCardData();
    const { cardId, txCounter } = snapshot.profile;
    (0, validation_1.validateProfile)(snapshot.profile);
    (0, validation_1.check)(snapshot.profile.status !== 2, 'Thẻ đang tạm ngưng.');
    await card_service_1.cardService.assertCardAuthenticRsa('TOPUP_CREATE', { cardId, amount, txCounter });
    if (!snapshot.dbSync.inSync || !snapshot.profile.crcValid)
        throw new card_service_1.SmartCardError('Cần đối soát thẻ.', 409);
    (0, validation_1.check)(snapshot.profile.balance <= 2147483647 - amount, 'Số dư sau khi nạp vượt giới hạn.');
    const provider = process.env.PAYMENT_PROVIDER || 'sepay';
    const orderCode = 'PKNAP' + (0, node_crypto_1.randomBytes)(5).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + 15 * 60000);
    let transferContent = orderCode;
    let providerOrderId = null;
    let bankCode, accountNo, accountName, qrUrl;
    if (provider === 'sepay') {
        bankCode = setting('PAYMENT_BANK_CODE');
        accountNo = setting('PAYMENT_ACCOUNT_NO');
        accountName = setting('PAYMENT_ACCOUNT_NAME');
        (0, validation_1.check)(/^\d{4,24}$/.test(accountNo), 'Cấu hình số tài khoản không hợp lệ.');
        if (!process.env.SEPAY_API_TOKEN?.trim())
            setting('SEPAY_WEBHOOK_SECRET');
        qrUrl =
            'https://qr.sepay.vn/img?' +
                new URLSearchParams({
                    bank: bankCode,
                    acc: accountNo,
                    amount: String(amount),
                    des: transferContent,
                });
    }
    else if (provider === 'payos') {
        const url = process.env.PAYOS_RETURN_URL || 'http://localhost:5173/';
        const fields = {
            amount,
            description: orderCode,
            orderCode: (0, node_crypto_1.randomInt)(100000000, 999999999),
            cancelUrl: url,
            returnUrl: url,
        };
        providerOrderId = String(fields.orderCode);
        const data = await payos('', {
            ...fields,
            signature: payosSignature(fields),
            expiredAt: Math.floor(+expiresAt / 1000),
        });
        (0, validation_1.check)(data.orderCode === fields.orderCode && data.amount === amount && data.qrCode && data.accountNumber, 'Dữ liệu payOS không khớp.');
        bankCode = String(data.bin);
        accountName = data.accountName;
        accountNo = String(data.accountNumber);
        transferContent = data.description || orderCode;
        qrUrl = await qrcode_1.default.toDataURL(data.qrCode, { width: 320, margin: 4 });
    }
    else
        throw new card_service_1.SmartCardError('PAYMENT_PROVIDER phải là sepay hoặc payos.', 503);
    return prisma_1.prisma.paymentOrder.create({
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
async function markPaid(order, ref, amount) {
    if (order.status !== 'PENDING' || !ref || !Number.isSafeInteger(amount) || amount < order.amount)
        return;
    await prisma_1.prisma.paymentOrder.updateMany({
        where: { id: order.id, status: 'PENDING', expiresAt: { gt: new Date() } },
        data: { status: 'PAID', paidAt: new Date(), bankTxId: String(ref) },
    });
}
function sepayCode(content) {
    const codes = String(content)
        .toUpperCase()
        .match(/PKNAP[A-F0-9]{10}(?![A-F0-9])/g);
    return codes?.length === 1 ? codes[0] : null;
}
async function sepayReceipt(order, account, bank, content, amount, reference) {
    const normalize = (s) => String(s)
        .replace(/\s/g, '')
        .toUpperCase()
        .replace(/^MBBANK$/, 'MB');
    if (order.provider !== 'sepay' ||
        String(account) !== order.accountNo ||
        normalize(bank) !== normalize(order.bankCode) ||
        sepayCode(content) !== order.transferContent)
        return;
    await markPaid(order, reference, Number(amount));
}
async function webhook(provider, auth, payload) {
    if (provider === 'sepay') {
        if (!same('Apikey ' + setting('SEPAY_WEBHOOK_SECRET'), auth))
            throw new card_service_1.SmartCardError('Sai API key.', 401);
        const orderCode = sepayCode(payload.content);
        if (!orderCode || payload.transferType !== 'in')
            return;
        const order = await prisma_1.prisma.paymentOrder.findUnique({ where: { orderCode } });
        if (order)
            await sepayReceipt(order, payload.accountNumber, payload.gateway, payload.content, payload.transferAmount, payload.referenceCode || payload.id);
    }
    else if (provider === 'payos') {
        const { data, signature } = payload;
        if (!data || !same(payosSignature(data), signature))
            throw new card_service_1.SmartCardError('Sai chữ ký payOS.', 401);
        if (payload.code !== '00' || !payload.success || data.code !== '00' || data.currency !== 'VND')
            return;
        const order = await prisma_1.prisma.paymentOrder.findUnique({
            where: { providerOrderId: String(data.orderCode) },
        });
        if (order?.provider === 'payos' && String(data.accountNumber) === order.accountNo) {
            await markPaid(order, data.reference, data.amount);
        }
    }
    else
        throw new card_service_1.SmartCardError('Cổng thanh toán không hợp lệ.', 404);
}
async function getOrder(orderCode, poll = false) {
    const order = await prisma_1.prisma.paymentOrder.findUnique({ where: { orderCode } });
    if (!order || order.cardId !== (await card_service_1.cardService.activeId()))
        throw new card_service_1.SmartCardError('Không tìm thấy đơn của thẻ này.', 404);
    if (!poll || order.status !== 'PENDING')
        return order;
    if (+order.expiresAt <= Date.now()) {
        await prisma_1.prisma.paymentOrder.updateMany({
            where: { orderCode, status: 'PENDING' },
            data: { status: 'EXPIRED' },
        });
    }
    else if (order.provider === 'payos') {
        const data = await payos('/' + order.providerOrderId);
        if (String(data.orderCode) === order.providerOrderId &&
            data.status === 'PAID' &&
            data.amount === order.amount) {
            await markPaid(order, data.transactions?.[0]?.reference || data.id, data.amountPaid);
        }
    }
    else if (process.env.SEPAY_API_TOKEN?.trim()) {
        const query = new URLSearchParams({
            q: order.transferContent,
            transfer_type: 'in',
            amount_in_min: String(order.amount),
        });
        const result = await gateway('https://userapi.sepay.vn/v2/transactions?' + query, {
            headers: { Authorization: 'Bearer ' + setting('SEPAY_API_TOKEN') },
        });
        if (result.status !== 'success' || !Array.isArray(result.data))
            throw new card_service_1.SmartCardError('Thiếu dữ liệu SePay.', 502);
        for (const row of result.data) {
            await sepayReceipt(order, row.account_number, row.bank_brand_name, row.transaction_content, row.amount_in, row.reference_number || row.id);
        }
    }
    return prisma_1.prisma.paymentOrder.findUniqueOrThrow({ where: { orderCode } });
}
async function credit(orderCode) {
    const order = await getOrder(orderCode);
    if (order.status === 'CREDITED')
        return card_service_1.cardService.readCardData();
    if (order.status !== 'PAID')
        throw new card_service_1.SmartCardError('Đơn chưa được xác nhận thanh toán.', 402);
    const before = await card_service_1.cardService.readCardData();
    const claim = await prisma_1.prisma.paymentOrder.updateMany({
        where: { orderCode, status: 'PAID' },
        data: { status: 'CREDITING' },
    });
    if (!claim.count)
        throw new card_service_1.SmartCardError('Đơn đang được xử lý.', 409);
    try {
        return await card_service_1.cardService.topUpBalance(order.amount, undefined, false, {
            cardId: order.cardId,
            orderCode,
            complete: async (tx) => {
                await tx.paymentOrder.update({
                    where: { orderCode, status: 'CREDITING' },
                    data: { status: 'CREDITED', creditedAt: new Date() },
                });
            },
        });
    }
    catch (error) {
        // Leave ambiguous writes quarantined until an operator reconciles the actual card.
        const after = await card_service_1.cardService.readCardData().catch(() => null);
        if (after?.rawBuffer.equals(before.rawBuffer) && after.dbSync.inSync) {
            await prisma_1.prisma.paymentOrder.updateMany({
                where: { orderCode, status: 'CREDITING' },
                data: { status: 'PAID' },
            });
        }
        throw error;
    }
}
