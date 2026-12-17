"use strict";
/**
 * seed.ts
 * Khởi tạo dữ liệu mẫu ban đầu cho CSDL SQLite (Prisma ORM) ở Giai đoạn 3:
 * - Tài khoản Admin mặc định (băm mật khẩu scrypt với salt riêng)
 * - 4 Gói vé phân quyền khu vực
 * - 6 Trò chơi giải trí cảm giác mạnh & công nghệ
 * - 5 Quà tặng tích điểm
 * - Hồ sơ thẻ thành viên mẫu + Khóa công khai RSA-1024 + Lịch sử giao dịch, cổng & đặt chỗ
 */
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashAdminPassword = hashAdminPassword;
exports.verifyAdminPassword = verifyAdminPassword;
exports.ensureDatabaseSeeded = ensureDatabaseSeeded;
const node_crypto_1 = __importDefault(require("node:crypto"));
const prisma_1 = require("./prisma");
const cardCodec_1 = require("../smartcard/cardCodec");
function hashAdminPassword(password) {
    const salt = node_crypto_1.default.randomBytes(16);
    return ['scrypt', salt.toString('hex'), node_crypto_1.default.scryptSync(password, salt, 64).toString('hex')].join('$');
}
function verifyAdminPassword(password, hash) {
    if (!/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(hash))
        return false;
    const [, salt, digest] = hash.split('$');
    return node_crypto_1.default.timingSafeEqual(node_crypto_1.default.scryptSync(password, Buffer.from(salt, 'hex'), 64), Buffer.from(digest, 'hex'));
}
async function ensureDatabaseSeeded() {
    // 1. Tài khoản Quản trị viên
    const adminUser = process.env.ADMIN_USERNAME || 'admin';
    const adminPass = process.env.ADMIN_PASSWORD || 'admin123';
    const existingAdmin = await prisma_1.prisma.adminAccount.findUnique({
        where: { username: adminUser },
    });
    if (existingAdmin && !existingAdmin.passwordHash.startsWith('scrypt$')) {
        const legacy = node_crypto_1.default.createHash('sha256').update('parksmart-admin-salt::' + adminPass).digest('hex');
        if (legacy === existingAdmin.passwordHash) {
            await prisma_1.prisma.adminAccount.update({ where: { username: adminUser }, data: { passwordHash: hashAdminPassword(adminPass) } });
        }
    }
    if (!existingAdmin) {
        await prisma_1.prisma.adminAccount.create({
            data: {
                username: adminUser,
                passwordHash: hashAdminPassword(adminPass),
                displayName: 'Quản Trị Viên ParkSmart',
            },
        });
    }
    // 2. Gói vé (TicketPackage)
    const pkgCount = await prisma_1.prisma.ticketPackage.count();
    if (pkgCount === 0) {
        await prisma_1.prisma.ticketPackage.createMany({
            data: [
                {
                    id: 'PKG-STD',
                    tier: 1,
                    name: 'Standard Pass',
                    price: 150000,
                    discountPercent: 0,
                    pointsMultiplier: 1.0,
                    allowedZonesJson: JSON.stringify(['FAMILY', 'ADVENTURE', 'WATER']),
                    validityDays: 180,
                    badgeColor: 'sky',
                    perksJson: JSON.stringify([
                        'Vào cổng Khu Gia Đình, Phiêu Lưu & Công Viên Nước',
                        'Ví điện tử trả theo lượt trò chơi lẻ',
                        'Tích điểm đổi quà tiêu chuẩn x1.0',
                    ]),
                    active: true,
                },
                {
                    id: 'PKG-SLV',
                    tier: 2,
                    name: 'Silver Explorer',
                    price: 350000,
                    discountPercent: 10,
                    pointsMultiplier: 1.25,
                    allowedZonesJson: JSON.stringify(['FAMILY', 'ADVENTURE', 'WATER', 'THRILL', 'CYBER']),
                    validityDays: 365,
                    badgeColor: 'slate',
                    perksJson: JSON.stringify([
                        'Mở khóa thêm Khu Cảm Giác Mạnh & Đấu Trường VR',
                        'Giảm 10% giá vé mọi trò chơi trả phí',
                        'Nhân hệ số điểm thưởng tích lũy x1.25',
                    ]),
                    active: true,
                },
                {
                    id: 'PKG-GLD',
                    tier: 3,
                    name: 'Gold VIP',
                    price: 650000,
                    discountPercent: 25,
                    pointsMultiplier: 1.5,
                    allowedZonesJson: JSON.stringify([
                        'FAMILY',
                        'ADVENTURE',
                        'WATER',
                        'THRILL',
                        'CYBER',
                        'VIP_ONLY',
                    ]),
                    validityDays: 365,
                    badgeColor: 'amber',
                    perksJson: JSON.stringify([
                        'Toàn quyền truy cập cả 6 phân khu bao gồm VIP Lounge',
                        'Giảm 25% mọi trò chơi & Miễn phí làn ưu tiên FastPass',
                        'Nhân hệ số điểm thưởng tích lũy x1.5',
                    ]),
                    active: true,
                },
                {
                    id: 'PKG-ROY',
                    tier: 4,
                    name: 'Unlimited Royal',
                    price: 1200000,
                    discountPercent: 100,
                    pointsMultiplier: 2.0,
                    allowedZonesJson: JSON.stringify([
                        'FAMILY',
                        'ADVENTURE',
                        'WATER',
                        'THRILL',
                        'CYBER',
                        'VIP_ONLY',
                    ]),
                    validityDays: 730,
                    badgeColor: 'violet',
                    perksJson: JSON.stringify([
                        'Chơi KHÔNG GIỚI HẠN (Miễn phí 100% lượt quẹt trò chơi)',
                        'Đặc quyền Safari Đêm, VIP Lounge & Làn FastPass riêng',
                        'Nhân đôi điểm thưởng tích lũy x2.0',
                    ]),
                    active: true,
                },
            ],
        });
    }
    // 3. Trò chơi (GameAttraction)
    const gameCount = await prisma_1.prisma.gameAttraction.count();
    if (gameCount === 0) {
        await prisma_1.prisma.gameAttraction.createMany({
            data: [
                {
                    id: 'GAME-01',
                    code: 'DRG-COASTER',
                    name: 'Tàu Lượn Siêu Tốc Rồng Thép',
                    zone: 'THRILL',
                    price: 80000,
                    rewardPoints: 80,
                    minTier: 2,
                    minHeightCm: 140,
                    durationMin: 4,
                    waitMinutes: 15,
                    status: 'OPEN',
                    description: 'Đường ray xoắn kép 360 độ tốc độ 105 km/h đầy phấn khích.',
                },
                {
                    id: 'GAME-02',
                    code: 'SKY-DROP80',
                    name: 'Tháp Rơi Tự Do SkyDrop 80m',
                    zone: 'THRILL',
                    price: 75000,
                    rewardPoints: 75,
                    minTier: 2,
                    minHeightCm: 135,
                    durationMin: 3,
                    waitMinutes: 10,
                    status: 'OPEN',
                    description: 'Ngắm toàn cảnh công viên từ độ cao 80m trước cú thả rơi không trọng lực.',
                },
                {
                    id: 'GAME-03',
                    code: 'SUN-WHEEL',
                    name: 'Vòng Quay Mặt Trời Panorama',
                    zone: 'FAMILY',
                    price: 50000,
                    rewardPoints: 50,
                    minTier: 1,
                    minHeightCm: 0,
                    durationMin: 15,
                    waitMinutes: 5,
                    status: 'OPEN',
                    description: 'Cabin kính điều hòa ngắm trọn hoàng hôn cho cả gia đình.',
                },
                {
                    id: 'GAME-04',
                    code: 'CYBER-VR6D',
                    name: 'Đấu Trường Thực Tế Ảo CyberVR 6D',
                    zone: 'CYBER',
                    price: 90000,
                    rewardPoints: 95,
                    minTier: 2,
                    minHeightCm: 120,
                    durationMin: 8,
                    waitMinutes: 12,
                    status: 'OPEN',
                    description: 'Giả lập chuyển động 6 trục kết hợp kính VR độ phân giải 8K.',
                },
                {
                    id: 'GAME-05',
                    code: 'TSUNAMI-BAY',
                    name: 'Vịnh Sóng Thần & Ống Trượt Vũ Trụ',
                    zone: 'WATER',
                    price: 65000,
                    rewardPoints: 65,
                    minTier: 1,
                    minHeightCm: 110,
                    durationMin: 20,
                    waitMinutes: 8,
                    status: 'OPEN',
                    description: 'Tổ hợp hồ tạo sóng nhân tạo 9 cấp độ và máng trượt phao đôi.',
                },
                {
                    id: 'GAME-06',
                    code: 'ROYAL-SAFARI',
                    name: 'Du Thuyền Safari Đêm & VIP Lounge',
                    zone: 'VIP_ONLY',
                    price: 120000,
                    rewardPoints: 150,
                    minTier: 3,
                    minHeightCm: 0,
                    durationMin: 25,
                    waitMinutes: 0,
                    status: 'OPEN',
                    description: 'Trải nghiệm du thuyền ánh sáng ban đêm dành riêng cho hạng thẻ Gold VIP trở lên.',
                },
            ],
        });
    }
    // 4. Kho Quà Tặng (GiftCatalog)
    const giftCount = await prisma_1.prisma.giftCatalog.count();
    if (giftCount === 0) {
        await prisma_1.prisma.giftCatalog.createMany({
            data: [
                {
                    id: 'GIFT-01',
                    name: 'Combo Bắp Phô Mai & Nước Khổng Lồ',
                    category: 'Ẩm thực',
                    pointsCost: 300,
                    stock: 48,
                    badge: 'Đổi nhiều nhất',
                    description: 'Đổi trực tiếp tại mọi quầy Food Court trong công viên.',
                },
                {
                    id: 'GIFT-02',
                    name: 'Gấu Bông Linh Vật Rồng Nhí ParkSmart',
                    category: 'Lưu niệm',
                    pointsCost: 500,
                    stock: 25,
                    badge: 'Hot',
                    description: 'Phiên bản bông mềm cao cấp 35cm có gắn huy hiệu công viên.',
                },
                {
                    id: 'GIFT-03',
                    name: 'Vé Ưu Tiên FastPass 3 Trò Bất Kỳ',
                    category: 'Đặc quyền',
                    pointsCost: 650,
                    stock: 30,
                    badge: 'VIP',
                    description: 'Bỏ qua hàng chờ tại 3 trò chơi cảm giác mạnh bất kỳ trong ngày.',
                },
                {
                    id: 'GIFT-04',
                    name: 'Bình Giữ Nhiệt Neon Limited 750ml',
                    category: 'Lưu niệm',
                    pointsCost: 850,
                    stock: 16,
                    badge: 'Limited',
                    description: 'In khắc laser logo ParkSmart phát sáng trong đêm.',
                },
                {
                    id: 'GIFT-05',
                    name: 'Áo Hoodie Hologram ParkSmart Collection',
                    category: 'Thời trang',
                    pointsCost: 1500,
                    stock: 10,
                    badge: 'Cao cấp',
                    description: 'Chất nỉ cotton cao cấp phiên bản kỷ niệm giới hạn.',
                },
            ],
        });
    }
    // Chuyển mã ba hồ sơ mẫu cũ, khóa ngoại được cập nhật theo ON UPDATE CASCADE.
    for (const [oldId, cardId] of [['0001', '0001'], ['0042', '0002'], ['0099', '0003']]) {
        const old = 'PK-2026-' + oldId;
        const target = 'PK-20261216-' + cardId;
        if (!await prisma_1.prisma.cardMember.findUnique({ where: { cardId: target } })) {
            await prisma_1.prisma.cardMember.updateMany({ where: { cardId: old }, data: { cardId: target } });
        }
    }
    const legacyMembers = await prisma_1.prisma.cardMember.findMany({ where: { slotId: { not: null } }, orderBy: { createdAt: 'asc' } });
    for (const member of legacyMembers) {
        if (!/^PK-\d{4}-\d{4}$/.test(member.cardId))
            continue;
        const day = new Date(+member.createdAt + 7 * 3600000).toISOString().slice(0, 10).replaceAll('-', '');
        const prefix = 'PK-' + day + '-';
        const last = await prisma_1.prisma.cardMember.findFirst({ where: { cardId: { startsWith: prefix } }, orderBy: { cardId: 'desc' } });
        const seq = Number(last?.cardId.slice(-4) || 0) + 1;
        await prisma_1.prisma.cardMember.update({ where: { id: member.id }, data: { cardId: prefix + String(seq).padStart(4, '0') } });
    }
    // 5. Hồ sơ Thẻ Thành Viên Mẫu & Lịch sử giao dịch khởi điểm
    const memberCount = await prisma_1.prisma.cardMember.count();
    if (memberCount === 0) {
        const buf1 = (0, cardCodec_1.encodeCustomerData)({
            cardId: 'PK-20261216-0001',
            fullName: 'Nguyễn Minh Anh',
            birthDate: '2003-08-15',
            phone: '0908123456',
            balance: 850000,
            points: 1250,
            expiryDate: '2027-12-31',
            tier: 3,
            status: 1,
            themeId: 3,
            gender: 2,
            gamesPlayed: 14,
            identityNumber: '079203008899',
            keyVersion: 1,
            txCounter: 1,
        });
        const crc1 = (0, cardCodec_1.computeCrc16)(buf1, 0, 126).toString(16).toUpperCase().padStart(4, '0');
        const buf2 = (0, cardCodec_1.encodeCustomerData)({
            cardId: 'PK-20261216-0002',
            fullName: 'Trần Quốc Bảo',
            birthDate: '2002-04-10',
            phone: '0933445566',
            balance: 210000,
            points: 340,
            expiryDate: '2027-06-30',
            tier: 1,
            status: 1,
            themeId: 1,
            gender: 1,
            gamesPlayed: 4,
            identityNumber: '079202004455',
            keyVersion: 1,
            txCounter: 1,
        });
        const crc2 = (0, cardCodec_1.computeCrc16)(buf2, 0, 126).toString(16).toUpperCase().padStart(4, '0');
        await prisma_1.prisma.cardMember.create({
            data: {
                cardId: 'PK-20261216-0001',
                slotId: 'SLOT-01',
                fullName: 'Nguyễn Minh Anh',
                birthDate: '2003-08-15',
                phone: '0908123456',
                identityNumber: '079203008899',
                gender: 2,
                tier: 3,
                status: 1,
                balance: 850000,
                points: 1250,
                gamesPlayed: 14,
                expiryDate: '2027-12-31',
                themeId: 3,
                keyWrapVersion: 1,
                txCounter: 1,
                lastSyncedCrc: crc1,
                customTagline: 'GOLD VIP MEMBER • FASTPASS PRIORITY',
            },
        });
        await prisma_1.prisma.cardMember.create({
            data: {
                cardId: 'PK-20261216-0002',
                slotId: 'SLOT-02',
                fullName: 'Trần Quốc Bảo',
                birthDate: '2002-04-10',
                phone: '0933445566',
                identityNumber: '079202004455',
                gender: 1,
                tier: 1,
                status: 1,
                balance: 210000,
                points: 340,
                gamesPlayed: 4,
                expiryDate: '2027-06-30',
                themeId: 1,
                keyWrapVersion: 1,
                txCounter: 1,
                lastSyncedCrc: crc2,
            },
        });
        await prisma_1.prisma.cardMember.create({
            data: {
                cardId: 'PK-20261216-0003',
                fullName: 'Phạm Ngọc Khánh Vy',
                birthDate: '2001-09-12',
                phone: '0918889999',
                identityNumber: '079201009988',
                gender: 2,
                tier: 4,
                status: 3,
                balance: 1500000,
                points: 2850,
                gamesPlayed: 29,
                expiryDate: '2028-12-31',
                themeId: 4,
                txCounter: 1,
            },
        });
        await prisma_1.prisma.cardTransaction.createMany({
            data: [
                {
                    cardId: 'PK-20261216-0001',
                    memberName: 'Nguyễn Minh Anh',
                    tier: 3,
                    type: 'GAME_TAP',
                    gameId: 'GAME-01',
                    gameName: 'Tàu Lượn Siêu Tốc Rồng Thép',
                    zone: 'THRILL',
                    originalPrice: 80000,
                    amountDelta: -60000,
                    balanceBefore: 910000,
                    balanceAfter: 850000,
                    pointsDelta: 120,
                    pointsAfter: 1250,
                    cardTxCounter: 1,
                    syncStatus: 'COMMITTED',
                    source: 'REAL_CARD',
                    reason: 'Hợp lệ — Giảm 25% đặc quyền Gold VIP',
                },
                {
                    cardId: 'PK-20261216-0002',
                    memberName: 'Trần Quốc Bảo',
                    tier: 1,
                    type: 'GAME_DENIED',
                    gameId: 'GAME-06',
                    gameName: 'Du Thuyền Safari Đêm & VIP Lounge',
                    zone: 'VIP_ONLY',
                    originalPrice: 120000,
                    amountDelta: 0,
                    balanceBefore: 210000,
                    balanceAfter: 210000,
                    pointsDelta: 0,
                    pointsAfter: 340,
                    cardTxCounter: 1,
                    syncStatus: 'DENIED',
                    source: 'REAL_CARD',
                    reason: 'Từ chối phân quyền — Gói Standard Pass chưa mở khóa khu VIP_ONLY',
                },
            ],
        });
        await prisma_1.prisma.gateLog.create({
            data: {
                cardId: 'PK-20261216-0001',
                memberName: 'Nguyễn Minh Anh',
                tierName: cardCodec_1.TIER_LABELS[3],
                gateId: 'G-MAIN-01',
                gateName: 'Cổng Chính Quảng Trường Ánh Sáng',
                direction: 'CHECK_IN',
                status: 'SUCCESS',
                note: 'Nhận diện làn FastPass VIP thành công',
            },
        });
        await prisma_1.prisma.rideBooking.create({
            data: {
                cardId: 'PK-20261216-0001',
                memberName: 'Nguyễn Minh Anh',
                gameId: 'GAME-01',
                gameName: 'Tàu Lượn Siêu Tốc Rồng Thép',
                zoneName: 'Khu Cảm Giác Mạnh',
                slotTime: '19:00 - 19:30',
                fastPass: true,
                qrCode: 'FASTPASS-PK20260001-DRG',
                status: 'CONFIRMED',
            },
        });
    }
}
if (require.main === module) {
    ensureDatabaseSeeded()
        .then(async () => {
        // eslint-disable-next-line no-console
        console.log('[Prisma Seed] Đã khởi tạo thành công toàn bộ dữ liệu mẫu vào SQLite!');
        await prisma_1.prisma.$disconnect();
    })
        .catch(async (err) => {
        // eslint-disable-next-line no-console
        console.error('[Prisma Seed] Lỗi:', err);
        await prisma_1.prisma.$disconnect();
        process.exit(1);
    });
}
