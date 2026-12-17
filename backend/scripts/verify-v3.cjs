const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const jpeg = require('jpeg-js');
const a = require('../dist/smartcard/apduBuilder');
const { MockCardSimulator } = require('../dist/smartcard/mockCardSimulator');
const { encodeCustomerData } = require('../dist/smartcard/cardCodec');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'park-v3-'));
const root = path.resolve(__dirname, '../..');
const script = path.join(root, 'applet/apdu-test-scripts/04_full_v3_pbkdf2_avatar_rbac.jcsh');
const profile = {
  cardId: 'PK-20261216-0001',
  fullName: 'Nguyễn An',
  phone: '0912345678',
  birthDate: '2002-01-01',
  expiryDate: '2099-12-31',
  identityNumber: '012345678901',
  gender: 1,
  themeId: 1,
  balance: 100000,
  points: 30,
  tier: 1,
  status: 1,
  gamesPlayed: 0,
  keyVersion: 1,
  txCounter: 1,
};
const pixels = Buffer.alloc(112 * 112 * 4);
for (let i = 0; i < pixels.length; i += 4) {
  const x = (i / 4) % 112,
    y = Math.floor(i / 448);
  pixels[i] = x * 2;
  pixels[i + 1] = y * 2;
  pixels[i + 2] = (x * y) % 256;
  pixels[i + 3] = 255;
}
const photo = Buffer.from(jpeg.encode({ data: pixels, width: 112, height: 112 }, 60).data);
const padded = Buffer.alloc(Math.ceil(photo.length / 16) * 16);
photo.copy(padded);
const oldPin = '123456',
  nextPin = '654321',
  puk = '99999999';

function apdus() {
  const sim = new MockCardSimulator(puk, { blank: true });
  const lines = [
    '# ParkSmart v3.0 - ONLY run on a disposable blank test applet. Ends with a blocked PUK.',
    '/select 112233445501',
  ];
  function run(cmd, sw = '9000') {
    lines.push(
      '',
      '# SW ' + sw + ' ' + cmd.commandName,
      '/send ' + cmd.buffer.toString('hex').toUpperCase(),
    );
    const rx = sim.transmit(cmd.buffer);
    assert.equal(rx.subarray(-2).toString('hex').toUpperCase(), sw, cmd.commandName);
    return rx.subarray(0, -2);
  }
  assert.equal(run(a.buildGetStatus()).length, 14);
  run(a.buildSetupPin(oldPin), '6982');
  run(a.buildVerifyAdmin(puk));
  run(a.buildSetupPin(oldPin));
  const data = encodeCustomerData(profile);
  run(a.buildWriteData(encodeCustomerData({ ...profile, fullName: 'An😀' })), '6A80');
  run(a.buildWriteData(data));
  run(a.buildWriteData(encodeCustomerData({ ...profile, balance: 100001 })), '6A80');
  run(a.buildWriteData(encodeCustomerData({ ...profile, balance: 20100001 })), '6A80');
  run(a.buildWriteData(encodeCustomerData({ ...profile, balance: 102000 })));
  run(a.buildWriteData(data));
  const len = Buffer.alloc(2);
  len.writeUInt16BE(photo.length);
  run(a.buildWriteAvatar(0, 0, len));
  run(a.buildWriteAvatar(2), '6985');
  for (let i = 0; i < padded.length; i += 192)
    run(a.buildWriteAvatar(1, i / 192, padded.subarray(i, i + 192)));
  run(a.buildWriteAvatar(2));
  const before = run(a.buildReadCiphertext());
  const encrypted = Buffer.from(sim.avatar);
  const readPhoto = () => {
    const chunks = [];
    for (let i = 0; i < padded.length; i += 192)
      chunks.push(run(a.buildReadAvatar(1, i / 192, Math.min(192, padded.length - i))));
    assert.deepEqual(Buffer.concat(chunks).subarray(0, photo.length), photo);
  };
  run(a.buildReadAvatar(0));
  run(a.buildReadAvatar(2, 0, 208));
  run(a.buildLogoutPin());
  run(a.buildVerifyPin(oldPin));
  assert.equal(run(a.buildGetStatus())[10], 1);
  run(a.buildReadData(), '6986');
  run(a.buildReadAvatar(0), '6986');
  run(a.buildChangePin(oldPin, oldPin), '6984');
  run(a.buildChangePin(oldPin, nextPin));
  run(a.buildChangePin(nextPin, oldPin), '6A89');
  assert.deepEqual(run(a.buildReadData()), data);
  run(a.buildReadCiphertext(), '6982');
  run(a.buildWriteData(data), '6982');
  run(a.buildWriteData(encodeCustomerData({ ...profile, balance: 900000 }), true), '6982');
  readPhoto();
  run(a.buildVerifyAdmin(puk));
  const after = run(a.buildReadCiphertext());
  assert.notDeepEqual(before.subarray(18, 34), after.subarray(18, 34));
  assert.deepEqual(before.subarray(34), after.subarray(34));
  assert.deepEqual(encrypted, sim.avatar);
  run(a.buildVerifyPin(nextPin));
  const updated = encodeCustomerData({ ...profile, phone: '0987654321', txCounter: 2 });
  run(a.buildWriteData(updated, true));
  run(a.buildGetPubKeyModulus());
  run(a.buildGetPubKeyExponent());
  run(a.buildSignChallengeLoad(Buffer.alloc(16, 5)));
  assert.equal(run(a.buildSignChallengeRead()).length, 128);
  for (const sw of ['63C2', '63C1', '6983']) run(a.buildVerifyPin('000000'), sw);
  run(a.buildUnblockPin(puk, oldPin));
  run(a.buildVerifyPin(oldPin));
  run(a.buildReadData(), '6986');
  run(a.buildChangePin(oldPin, nextPin), '6A89');
  run(a.buildChangePin(oldPin, '483901'));
  run(a.buildChangePin('483901', nextPin), '6A89');
  assert.deepEqual(run(a.buildReadData()), updated);
  readPhoto();
  run(a.buildChangeAdminKey(puk, '88888888'));
  run(a.buildVerifyAdmin('88888888'));
  assert.deepEqual(run(a.buildReadData()), updated);
  run(a.buildChangeAdminKey('88888888', puk));
  run(a.buildGenRsaKeyPair(puk));
  run(a.buildClearCard(puk));
  assert.equal(run(a.buildGetStatus())[13], 0);
  for (const sw of ['63C4', '63C3', '63C2', '63C1', '6983']) run(a.buildVerifyAdmin('00000000'), sw);
  run(a.buildVerifyAdmin(puk), '6983');
  assert.equal(run(a.buildGetStatus())[12], 0);
  if (process.argv.includes('--script')) fs.writeFileSync(script, lines.join('\n') + '\n');
  else assert.equal(fs.readFileSync(script, 'utf8').replaceAll('\r', ''), lines.join('\n') + '\n');
  console.log('Mock APDUs passed, JPEG bytes', photo.length);

  const jar = process.env.JCARDSIM_JAR || path.join(os.tmpdir(), 'parksmart-jcardsim-2.2.2.jar');
  if (!fs.existsSync(jar)) {
    console.warn('SKIP Java Card: set JCARDSIM_JAR to run the applet on jCardSim 2.2.2');
    return;
  }
  execFileSync(
    'javac',
    ['-cp', jar, '-d', tmp, 'applet/src/parkcard/ParkCardApplet.java', 'applet/test/VerifyV3.java'],
    { cwd: root },
  );
  const output = execFileSync('java', ['-cp', tmp + path.delimiter + jar, 'VerifyV3', script], {
    encoding: 'utf8',
  });
  const [, salt, dek, wrapped] = output.match(/KDF (\w+) (\w+) (\w+)/);
  const key = crypto.pbkdf2Sync(oldPin, Buffer.from(salt, 'hex'), 100, 16, 'sha1');
  const cipher = crypto.createCipheriv('aes-128-ecb', key, null);
  cipher.setAutoPadding(false);
  assert.equal(
    Buffer.concat([cipher.update(Buffer.from(dek, 'hex')), cipher.final()])
      .toString('hex')
      .toUpperCase(),
    wrapped,
  );
  console.log('PBKDF2 Java/Node matched.', output.trim().split('\n').at(-1));
}
apdus();
async function apiTests() {
  const file = path.join(tmp, 'test.db').replaceAll('\\', '/');
  Object.assign(process.env, {
    DATABASE_URL: 'file:' + file,
    PRISMA_TEST_DB_URL: 'file:' + file,
    MOCK_KEY_FILE: path.join(tmp, 'test.key'),
    ADMIN_MASTER_KEY: puk,
    ADMIN_USERNAME: 'test-admin',
    ADMIN_PASSWORD: 'test-password',
    CARD_MODE: 'mock',
    PAYMENT_PROVIDER: 'sepay',
    PAYMENT_ACCOUNT_NO: '123456789',
    PAYMENT_ACCOUNT_NAME: 'PARK TEST',
    PAYMENT_BANK_CODE: 'MB',
    SEPAY_API_TOKEN: '',
    SEPAY_WEBHOOK_SECRET: 'test-only',
    PAYOS_CLIENT_ID: 'test',
    PAYOS_API_KEY: 'test',
    PAYOS_CHECKSUM_KEY: 'test-key',
  });
  fs.writeFileSync(file, '');
  execFileSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate'],
    { cwd: path.join(root, 'backend') },
  );
  const { app } = require('../dist/server');
  const { prisma } = require('../dist/db/prisma');
  const { ensureDatabaseSeeded, hashAdminPassword, verifyAdminPassword } = require('../dist/db/seed');
  const { cardService } = require('../dist/services/card.service');
  const { pcscBridge } = require('../dist/smartcard/pcscBridge');
  const { payosSignature } = require('../dist/services/payment.service');
  const server = app.listen(0, '127.0.0.1');
  const fetchReal = global.fetch;
  global.fetch = async () => {
    throw new Error('No external network in verify-v3');
  };
  try {
    await ensureDatabaseSeeded();
    await cardService.initializeDeckFromDatabase();
    const h = hashAdminPassword('pw');
    assert.notEqual(h, hashAdminPassword('pw'));
    assert(verifyAdminPassword('pw', h) && !verifyAdminPassword('bad', h));
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    let token = '';
    async function req(
      route,
      body,
      status = 200,
      method = body ? 'POST' : 'GET',
      auth = 'Bearer ' + token,
    ) {
      const response = await fetchReal(base + route, {
        method,
        body: body && JSON.stringify(body),
        headers: { 'content-type': 'application/json', authorization: auth },
      });
      const json = await response.json();
      assert.equal(response.status, status, route + ' ' + response.status + ' ' + json.message);
      return json;
    }
    const admin = (await req('/auth/admin-login', { username: 'test-admin', password: 'test-password' }))
      .token;
    token = admin;
    const blank = await req('/card/deck/create-blank', {}, 201);
    const slotId = blank.data.slot.slotId;
    const cardId = (await req('/card/next-id')).data;
    assert.match(cardId, /^PK-\d{8}-\d{4}$/);
    const design = { avatarDataUrl: 'data:image/jpeg;base64,' + photo.toString('base64'), showAvatar: true,
      imageLayout: { mode: 'full', size: 'md', shape: 'circle', posX: 22, posY: 50, overlayDim: 38 } };
    const issue = { ...profile, design, cardId, initialBalance: 100000, avatar: photo.toString('base64') };
    await req('/card/issue', { ...issue, phone: 'abc' }, 400);
    await req('/card/issue', { ...issue, avatar: '////' }, 400);
    await req('/card/issue', issue);
    const connect = await req('/card/connect', {});
    assert(connect.data.lastRsaCheck.valid);
    const login = await req('/auth/user-card-login', { pin: oldPin });
    assert(login.session.mustChangePin && !login.cardData);
    token = login.token;
    for (const route of ['/card/data', '/games', '/visitor/overview', '/payment/topup/create']) {
      assert.equal(
        (await req(route, route.includes('create') ? { amount: 2000 } : undefined, 403)).code,
        'MUST_CHANGE_PIN',
      );
    }
    assert.equal((await req('/card/pin/change', { oldPin, newPin: oldPin }, 400)).swHex, '6984');
    token = (await req('/card/pin/change', { oldPin, newPin: nextPin })).token;
    const savedDesign = (await req('/card/data')).data.design;
    assert.deepEqual(savedDesign.imageLayout, design.imageLayout);
    assert.equal(savedDesign.avatarDataUrl, design.avatarDataUrl);
    assert.equal((await req('/card/pin/change', { oldPin: nextPin, newPin: oldPin }, 400)).swHex, '6A89');
    await req('/card/topup', { amount: 2000 }, 403);
    await req('/card/data', { balance: 400000 }, 403, 'PUT');
    await req('/card/data', { identityNumber: '079203008899' }, 409, 'PUT');
    const edited = await req('/card/data', {
      phone: '0987654321', design: { ...design, showAvatar: false },
    }, 200, 'PUT');
    assert.equal(edited.data.design.showAvatar, false);
    assert.deepEqual(edited.data.design.imageLayout, design.imageLayout);
    assert((await req('/card/avatar')).data.integrityOk);
    await req('/payment/topup/create', { amount: 1999 }, 400);
    const order = (await req('/payment/topup/create', { amount: 2000 })).data;
    const url = '/payment/topup/' + order.orderCode;
    assert.equal((await req('/payment/topup/current')).data.orderCode, order.orderCode);
    await req(url + '/credit', {}, 402);
    const receipt = {
      accountNumber: order.accountNo,
      gateway: 'MBBank',
      content: order.transferContent,
      id: 111,
      referenceCode: 'TEST01',
      transferType: 'in',
      transferAmount: 2000,
    };
    const hook = (data, auth = 'Apikey test-only', status = 200) =>
      req('/payment/webhook/sepay', data, status, 'POST', auth);
    await hook(receipt, 'bad', 401);
    await hook({ ...receipt, transferType: 'out' });
    await hook({ ...receipt, accountNumber: '0000' });
    await hook({ ...receipt, transferAmount: 100 });
    await req(url + '/credit', {}, 402);
    await hook(receipt);
    assert.equal((await req(url + '/status')).data.status, 'PAID');
    assert.equal((await req('/payment/topup/current')).data.status, 'PAID');
    await Promise.all([req(url + '/credit', {}), req(url + '/credit', {})]);
    await hook(receipt);
    assert.equal((await req(url + '/status')).data.status, 'CREDITED');
    assert.equal((await req('/payment/topup/current')).data, null);
    assert.equal((await req('/card/data')).data.profile.balance, 102000);
    assert.equal(await prisma.cardTransaction.count({ where: { cardId, type: 'TOPUP' } }), 1);
    await req('/payment/orders', undefined, 403);
    const duplicate = (await req('/payment/topup/create', { amount: 2000 })).data;
    await hook({ ...receipt, content: duplicate.transferContent }, 'Apikey test-only', 409);
    await req('/payment/topup/' + duplicate.orderCode + '/credit', {}, 402);
    await prisma.paymentOrder.update({
      where: { orderCode: duplicate.orderCode },
      data: { expiresAt: new Date(0) },
    });
    assert.equal(
      (await req('/payment/topup/' + duplicate.orderCode + '/status')).data.status,
      'EXPIRED',
    );
    token = admin;
    assert.equal((await req('/payment/orders')).data.length, 2);
    // A valid JPEG with a COM segment fills all 32 APDUs, including the last block.
    const comment = Buffer.alloc(6144 - photo.length);
    comment.writeUInt16BE(0xfffe);
    comment.writeUInt16BE(comment.length - 2, 2);
    const full = Buffer.concat([photo.subarray(0, 2), comment, photo.subarray(2)]);
    const saved = await req('/card/avatar', { avatar: full.toString('base64') }, 200, 'PUT');
    assert.equal(saved.data.chunks, 32);
    assert.equal(saved.data.avatar, 'data:image/jpeg;base64,' + full.toString('base64'));
    await req(
      '/card/avatar',
      { avatar: Buffer.concat([full, Buffer.alloc(1)]).toString('base64') },
      400,
      'PUT',
    );
    assert((await req('/card/topup', { amount: 10000, simulateDbFailure: true }, 500)).rolledBack);
    assert.equal((await req('/card/data')).data.profile.balance, 102000);
    assert((await req('/card/crypto/avatar-eeprom')).data.ciphertextHex);
    const member = await prisma.cardMember.findUniqueOrThrow({ where: { cardId } });
    const wrong = await prisma.cardMember.findFirst({
      where: { cardId: { not: cardId }, publicKeyMod: { not: null } },
    });
    await prisma.cardMember.update({ where: { cardId }, data: { publicKeyMod: wrong.publicKeyMod } });
    await req('/card/topup', { amount: 2000 }, 403);
    await req('/games/tap', { gameId: 'GAME-01', useConnectedCard: true }, 403);
    await req('/games/tap', { gameId: 'GAME-03', useConnectedCard: true }, 403);
    await req('/visitor/redeem', { giftId: 'GIFT-01', useConnectedCard: true }, 403);
    await req('/auth/user-card-login', { pin: nextPin }, 403);
    await req('/card/connect', {}, 403);
    await req('/card/deck/insert/' + slotId, {}, 403);
    assert.equal(
      (await prisma.cardMember.findUnique({ where: { cardId } })).publicKeyMod,
      wrong.publicKeyMod,
    );
    await prisma.cardMember.update({ where: { cardId }, data: { publicKeyMod: member.publicKeyMod } });
    await cardService.initializeDeckFromDatabase();
    await req('/card/deck/insert/' + slotId, {});
    token = (await req('/auth/user-card-login', { pin: nextPin })).token;
    assert((await req('/card/avatar')).data.integrityOk);
    process.env.PAYMENT_PROVIDER = 'payos';
    global.fetch = async (u, init) => {
      assert(u.startsWith('https://api-merchant.payos.vn/'));
      const fields = JSON.parse(init.body);
      return Response.json({
        code: '00',
        data: {
          ...fields,
          qrCode: 'mock-vietqr',
          bin: '970422',
          accountName: 'TEST',
          accountNumber: '11223344',
        },
      });
    };
    const pay = (await req('/payment/topup/create', { amount: 5000 })).data;
    const data = {
      code: '00',
      accountNumber: pay.accountNo,
      orderCode: Number(pay.providerOrderId),
      amount: 5000,
      currency: 'VND',
      reference: 'TEST02',
    };
    const event = { data, success: true, code: '00', signature: payosSignature(data) };
    await req('/payment/webhook/payos', { ...event, signature: 'wrong' }, 401);
    await req('/payment/webhook/payos', event);
    await req('/payment/topup/' + pay.orderCode + '/credit', {});
    assert.equal((await req('/card/data')).data.profile.balance, 107000);
    const pollPay = (await req('/payment/topup/create', { amount: 2000 })).data;
    global.fetch = async () =>
      Response.json({
        code: '00',
        data: {
          orderCode: Number(pollPay.providerOrderId),
          amount: 2000,
          amountPaid: 2000,
          status: 'PAID',
          transactions: [{ reference: 'TEST04' }],
        },
      });
    assert.equal((await req('/payment/topup/' + pollPay.orderCode + '/status')).data.status, 'PAID');
    process.env.PAYMENT_PROVIDER = 'sepay';
    process.env.SEPAY_API_TOKEN = 'test-token';
    const poll = (await req('/payment/topup/create', { amount: 5000 })).data;
    global.fetch = async (u) => {
      assert(u.startsWith('https://userapi.sepay.vn/v2/transactions?'));
      return Response.json({
        status: 'success',
        data: [
          {
            account_number: poll.accountNo,
            bank_brand_name: 'MB',
            amount_in: 5000,
            transaction_content: poll.transferContent,
            reference_number: 'TEST03',
          },
        ],
      });
    };
    assert.equal((await req('/payment/topup/' + poll.orderCode + '/status')).data.status, 'PAID');
    assert((await req('/games/tap', { gameId: 'GAME-03' })).allowed);
    await prisma.giftCatalog.update({ where: { id: 'GIFT-01' }, data: { pointsCost: 10 } });
    await req('/visitor/redeem', { giftId: 'GIFT-01' });
    const user = token;
    token = admin;
    await req('/card/pin/unblock', { adminKey: puk, newPin: oldPin });
    token = user;
    assert.equal((await req('/card/data', undefined, 403)).code, 'MUST_CHANGE_PIN');
    token = (await req('/auth/user-card-login', { pin: oldPin })).token;
    assert.equal((await req('/card/pin/change', { oldPin, newPin: nextPin }, 400)).swHex, '6A89');
    token = (await req('/card/pin/change', { oldPin, newPin: '483901' })).token;
    assert((await req('/card/avatar')).data.integrityOk);
    assert.equal((await req('/card/data')).data.profile.balance, 57000);
    assert((await req('/card/my-transactions')).data.every((t) => t.cardId === cardId));
    assert.equal((await pcscBridge.getReaderStatusSnapshot()).cardStatus.adminValid, false);
    console.log(
      'HTTP + SQLite: issue, PIN, RBAC, RSA, rollback, restart, SePay, payOS, idempotency passed',
    );
  } finally {
    global.fetch = fetchReal;
    server.close();
    await prisma.$disconnect();
  }
}
apiTests().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
