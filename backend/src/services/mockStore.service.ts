/**
 * mockStore.service.ts
 * Kho dữ liệu mẫu giàu nghiệp vụ cho Giai đoạn 1 (Phân hệ 2, 3, 4 & Thiết kế mặt thẻ).
 * Thiết kế theo chuẩn Repository/Service để Giai đoạn 3 chuyển sang SQLite/Prisma mượt mà không đổi API.
 */

import { CardTierCode, TIER_LABELS } from '../smartcard/cardCodec';

export type ParkZone = 'FAMILY' | 'ADVENTURE' | 'THRILL' | 'CYBER' | 'WATER' | 'VIP_ONLY';

export const ZONE_LABELS: Record<ParkZone, string> = {
  FAMILY: 'Khu Gia Đình & Lễ Hội',
  ADVENTURE: 'Khu Rừng Phiêu Lưu',
  THRILL: 'Khu Cảm Giác Mạnh',
  CYBER: 'Đấu Trường Công Nghệ VR',
  WATER: 'Công Viên Nước Nhiệt Đới',
  VIP_ONLY: 'Khu Đặc Quyền Hoàng Gia VIP',
};

export interface GameItem {
  id: string;
  code: string;
  name: string;
  zone: ParkZone;
  zoneName: string;
  price: number;
  rewardPoints: number;
  minTier: CardTierCode;
  minHeightCm: number;
  durationMin: number;
  waitMinutes: number;
  status: 'OPEN' | 'MAINTENANCE' | 'FULL';
  description: string;
}

export interface TicketPackageItem {
  id: string;
  tier: CardTierCode;
  name: string;
  price: number;
  discountPercent: number;
  pointsMultiplier: number;
  allowedZones: ParkZone[];
  validityDays: number;
  badgeColor: string;
  perks: string[];
  active: boolean;
}

export interface GameTapLog {
  id: string;
  timestamp: string;
  cardId: string;
  memberName: string;
  tier: CardTierCode;
  gameId: string;
  gameName: string;
  zone: ParkZone;
  originalPrice: number;
  chargedAmount: number;
  pointsEarned: number;
  balanceAfter: number;
  allowed: boolean;
  reason: string;
  source: 'REAL_CARD' | 'SAMPLE_CARD';
}

export interface GateCheckInLog {
  id: string;
  timestamp: string;
  cardId: string;
  memberName: string;
  tierName: string;
  gateId: string;
  gateName: string;
  direction: 'CHECK_IN' | 'CHECK_OUT';
  status: 'SUCCESS' | 'DENIED';
  note: string;
}

export interface RideBookingItem {
  id: string;
  cardId: string;
  memberName: string;
  gameId: string;
  gameName: string;
  zoneName: string;
  slotTime: string;
  fastPass: boolean;
  qrCode: string;
  status: 'CONFIRMED' | 'CHECKED_IN' | 'CANCELLED';
  createdAt: string;
}

export interface GiftItem {
  id: string;
  name: string;
  category: string;
  pointsCost: number;
  stock: number;
  badge: string;
  description: string;
}

export interface GiftRedemptionLog {
  id: string;
  timestamp: string;
  cardId: string;
  memberName: string;
  giftId: string;
  giftName: string;
  pointsSpent: number;
  pointsAfter: number;
}

export interface CardImageLayout {
  mode: 'badge' | 'full';
  posX: number;
  posY: number;
  size: 'sm' | 'md' | 'lg';
  shape: 'rounded' | 'circle';
  overlayDim: number;
}

export interface CardDesignConfig {
  cardId: string;
  themeId: number;
  parkSubtitle: string;
  customTagline: string;
  patternStyle: 'aurora' | 'circuit' | 'waves' | 'stars';
  showChip: boolean;
  showContactless: boolean;
  showQrBack: boolean;
  holoFinish: boolean;
  showAvatar?: boolean;
  avatarDataUrl?: string | null;
  imageLayout?: CardImageLayout;
}

export interface RegisteredCardPublicKey {
  cardId: string;
  modulusHex: string;
  exponentHex: string;
  fingerprintSha256: string;
  registeredAt: string;
}

class MockParkStore {
  public packages: TicketPackageItem[] = [
    {
      id: 'PKG-STD',
      tier: 1,
      name: 'Standard Pass',
      price: 150000,
      discountPercent: 0,
      pointsMultiplier: 1.0,
      allowedZones: ['FAMILY', 'ADVENTURE', 'WATER'],
      validityDays: 180,
      badgeColor: 'sky',
      perks: [
        'Vào cổng Khu Gia Đình, Phiêu Lưu & Công Viên Nước',
        'Ví điện tử trả theo lượt trò chơi lẻ',
        'Tích điểm đổi quà tiêu chuẩn x1.0',
      ],
      active: true,
    },
    {
      id: 'PKG-SLV',
      tier: 2,
      name: 'Silver Explorer',
      price: 350000,
      discountPercent: 10,
      pointsMultiplier: 1.25,
      allowedZones: ['FAMILY', 'ADVENTURE', 'WATER', 'THRILL', 'CYBER'],
      validityDays: 365,
      badgeColor: 'slate',
      perks: [
        'Mở khóa thêm Khu Cảm Giác Mạnh & Đấu Trường VR',
        'Giảm 10% giá vé mọi trò chơi trả phí',
        'Nhân hệ số điểm thưởng tích lũy x1.25',
      ],
      active: true,
    },
    {
      id: 'PKG-GLD',
      tier: 3,
      name: 'Gold VIP',
      price: 650000,
      discountPercent: 25,
      pointsMultiplier: 1.5,
      allowedZones: ['FAMILY', 'ADVENTURE', 'WATER', 'THRILL', 'CYBER', 'VIP_ONLY'],
      validityDays: 365,
      badgeColor: 'amber',
      perks: [
        'Toàn quyền truy cập cả 6 phân khu bao gồm VIP Lounge',
        'Giảm 25% mọi trò chơi & Miễn phí làn ưu tiên FastPass',
        'Nhân hệ số điểm thưởng tích lũy x1.5',
      ],
      active: true,
    },
    {
      id: 'PKG-ROY',
      tier: 4,
      name: 'Unlimited Royal',
      price: 1200000,
      discountPercent: 100,
      pointsMultiplier: 2.0,
      allowedZones: ['FAMILY', 'ADVENTURE', 'WATER', 'THRILL', 'CYBER', 'VIP_ONLY'],
      validityDays: 730,
      badgeColor: 'violet',
      perks: [
        'Chơi KHÔNG GIỚI HẠN (Miễn phí 100% lượt quẹt trò chơi)',
        'Đặc quyền Safari Đêm, VIP Lounge & Làn FastPass riêng',
        'Nhân đôi điểm thưởng tích lũy x2.0',
      ],
      active: true,
    },
  ];

  public games: GameItem[] = [
    {
      id: 'GAME-01',
      code: 'DRG-COASTER',
      name: 'Tàu Lượn Siêu Tốc Rồng Thép',
      zone: 'THRILL',
      zoneName: ZONE_LABELS.THRILL,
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
      zoneName: ZONE_LABELS.THRILL,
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
      zoneName: ZONE_LABELS.FAMILY,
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
      zoneName: ZONE_LABELS.CYBER,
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
      zoneName: ZONE_LABELS.WATER,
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
      zoneName: ZONE_LABELS.VIP_ONLY,
      price: 120000,
      rewardPoints: 150,
      minTier: 3,
      minHeightCm: 0,
      durationMin: 25,
      waitMinutes: 0,
      status: 'OPEN',
      description: 'Trải nghiệm du thuyền ánh sáng ban đêm dành riêng cho hạng thẻ Gold VIP trở lên.',
    },
  ];

  public tapLogs: GameTapLog[] = [
    {
      id: 'TAP-1001',
      timestamp: new Date(Date.now() - 25 * 60_000).toISOString(),
      cardId: 'PK-20261216-0001',
      memberName: 'Nguyễn Minh Anh',
      tier: 3,
      gameId: 'GAME-01',
      gameName: 'Tàu Lượn Siêu Tốc Rồng Thép',
      zone: 'THRILL',
      originalPrice: 80000,
      chargedAmount: 60000,
      pointsEarned: 120,
      balanceAfter: 850000,
      allowed: true,
      reason: 'Hợp lệ — Giảm 25% đặc quyền Gold VIP',
      source: 'SAMPLE_CARD',
    },
    {
      id: 'TAP-1002',
      timestamp: new Date(Date.now() - 14 * 60_000).toISOString(),
      cardId: 'PK-20261216-0002',
      memberName: 'Trần Quốc Bảo',
      tier: 1,
      gameId: 'GAME-06',
      gameName: 'Du Thuyền Safari Đêm & VIP Lounge',
      zone: 'VIP_ONLY',
      originalPrice: 120000,
      chargedAmount: 0,
      pointsEarned: 0,
      balanceAfter: 210000,
      allowed: false,
      reason: 'Từ chối — Gói Standard Pass chưa mở khóa khu VIP_ONLY (cần từ Gold VIP)',
      source: 'SAMPLE_CARD',
    },
  ];

  public gateLogs: GateCheckInLog[] = [
    {
      id: 'GATE-901',
      timestamp: new Date(Date.now() - 95 * 60_000).toISOString(),
      cardId: 'PK-20261216-0001',
      memberName: 'Nguyễn Minh Anh',
      tierName: TIER_LABELS[3],
      gateId: 'G-MAIN-01',
      gateName: 'Cổng Chính Quảng Trường Ánh Sáng',
      direction: 'CHECK_IN',
      status: 'SUCCESS',
      note: 'Nhận diện làn FastPass VIP thành công',
    },
    {
      id: 'GATE-902',
      timestamp: new Date(Date.now() - 45 * 60_000).toISOString(),
      cardId: 'PK-20261216-0003',
      memberName: 'Lê Hoàng Nam',
      tierName: TIER_LABELS[2],
      gateId: 'G-WATER-02',
      gateName: 'Cổng Phân Khu Công Viên Nước',
      direction: 'CHECK_IN',
      status: 'SUCCESS',
      note: 'Đã cấp tủ đồ thông minh Locker #B14',
    },
  ];

  public bookings: RideBookingItem[] = [
    {
      id: 'BK-501',
      cardId: 'PK-20261216-0001',
      memberName: 'Nguyễn Minh Anh',
      gameId: 'GAME-01',
      gameName: 'Tàu Lượn Siêu Tốc Rồng Thép',
      zoneName: ZONE_LABELS.THRILL,
      slotTime: '19:00 - 19:30',
      fastPass: true,
      qrCode: 'FASTPASS-PK20260001-DRG',
      status: 'CONFIRMED',
      createdAt: new Date(Date.now() - 40 * 60_000).toISOString(),
    },
    {
      id: 'BK-502',
      cardId: 'PK-20261216-0001',
      memberName: 'Nguyễn Minh Anh',
      gameId: 'GAME-06',
      gameName: 'Du Thuyền Safari Đêm & VIP Lounge',
      zoneName: ZONE_LABELS.VIP_ONLY,
      slotTime: '20:00 - 20:30',
      fastPass: true,
      qrCode: 'FASTPASS-PK20260001-SAFARI',
      status: 'CONFIRMED',
      createdAt: new Date(Date.now() - 20 * 60_000).toISOString(),
    },
  ];

  public gifts: GiftItem[] = [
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
  ];

  public redemptionLogs: GiftRedemptionLog[] = [
    {
      id: 'RDM-301',
      timestamp: new Date(Date.now() - 60 * 60_000).toISOString(),
      cardId: 'PK-20261216-0001',
      memberName: 'Nguyễn Minh Anh',
      giftId: 'GIFT-01',
      giftName: 'Combo Bắp Phô Mai & Nước Khổng Lồ',
      pointsSpent: 300,
      pointsAfter: 1250,
    },
  ];

  public sampleVisitors = [
    {
      cardId: 'PK-20261216-0002',
      fullName: 'Trần Quốc Bảo',
      tier: 1 as CardTierCode,
      balance: 210000,
      points: 340,
      status: 1,
    },
    {
      cardId: 'PK-20261216-0003',
      fullName: 'Lê Hoàng Nam',
      tier: 2 as CardTierCode,
      balance: 480000,
      points: 690,
      status: 3,
    },
    {
      cardId: 'PK-20261216-0003',
      fullName: 'Phạm Ngọc Khánh Vy',
      tier: 4 as CardTierCode,
      balance: 1500000,
      points: 2850,
      status: 3,
    },
  ];

  public cardDesigns: Record<string, CardDesignConfig> = {
    'PK-20261216-0001': {
      cardId: 'PK-20261216-0001',
      themeId: 3,
      parkSubtitle: 'WONDERLAND RESORT & THEME PARK',
      customTagline: 'GOLD VIP MEMBER • FASTPASS PRIORITY',
      patternStyle: 'aurora',
      showChip: true,
      showContactless: true,
      showQrBack: true,
      holoFinish: true,
    },
  };

  public registeredPublicKeys: Record<string, RegisteredCardPublicKey> = {};

  private nextCardSeq = 3;

  public generateNextCardId(): string {
    const year = new Date().getFullYear();
    while (this.nextCardSeq === 42 || this.nextCardSeq === 18 || this.nextCardSeq === 99) {
      this.nextCardSeq++;
    }
    const id = `PK-${year}-${String(this.nextCardSeq).padStart(4, '0')}`;
    this.nextCardSeq++;
    return id;
  }
}

export const mockStore = new MockParkStore();
