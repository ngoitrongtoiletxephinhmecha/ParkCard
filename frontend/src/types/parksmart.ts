export type CardMode = 'pcsc' | 'mock';
export type UserRole = 'ADMIN' | 'USER';
export type CardStatusCode = 0 | 1 | 2 | 3;
export type CardTierCode = 1 | 2 | 3 | 4;
export type GenderCode = 0 | 1 | 2;
export type ParkZone = 'FAMILY' | 'ADVENTURE' | 'THRILL' | 'CYBER' | 'WATER' | 'VIP_ONLY';

export interface AuthSession {
  mustChangePin?: boolean;
  role: UserRole;
  subject: string;
  displayName: string;
  cardId?: string;
  exp: number;
}

export interface ParsedCardStatus {
  mustChangePin: boolean;
  adminValid: boolean;
  pukTriesRemaining: number;
  avatarInitialized: boolean;
  version: string;
  securityStage: number;
  pinInitialized: boolean;
  pinValidated: boolean;
  pinTriesRemaining: number;
  dataInitialized: boolean;
  pinLocked: boolean;
  aesEncrypted?: boolean;
  rsaReady?: boolean;
}

export interface CiphertextEepromDump {
  keyWrapVersion: number;
  ivHex: string;
  wrappedDekHex: string;
  ciphertextHex: string;
  isBlankCiphertext: boolean;
}

export interface RsaJwkInfo {
  kty: 'RSA';
  n: string;
  e: string;
  modulusBits: number;
  fingerprintSha256: string;
  pem: string;
}

export interface RsaPublicKeyResponse {
  cardId: string;
  modulusHex: string;
  exponentHex: string;
  jwk: RsaJwkInfo;
  isRegisteredInBackend: boolean;
}

export interface RsaChallengeReport {
  cardId: string;
  algorithm: string;
  challengeHex: string;
  signatureHex: string;
  modulusHex: string;
  exponentHex: string;
  jwk: RsaJwkInfo;
  signatureValid: boolean;
  registryStatus: 'MATCHED' | 'MISMATCHED' | 'UNREGISTERED';
  authentic: boolean;
  tamperedSimulation: boolean;
  elapsedMs: number;
  verdictMessage: string;
}

export interface PublicCardPeek {
  isFormatted: boolean;
  status: CardStatusCode;
  statusName: string;
  tier: CardTierCode;
  tierName: string;
  cardId: string;
}

export interface ReaderStatusSnapshot {
  lastRsaCheck?: RsaCheck;
  rsaChecks?: RsaCheck[];
  mode: CardMode;
  driverName: string;
  pcscServiceRunning: boolean;
  readers: string[];
  activeReader: string | null;
  isJavacosReader: boolean;
  cardPresent: boolean;
  appletSelected: boolean;
  atr: string | null;
  appletAid: string;
  activeSlotId?: string | null;
  cardStatus: ParsedCardStatus | null;
  publicPeek: PublicCardPeek | null;
  lastError: string | null;
}

export interface CardSlotSummary {
  slotId: string;
  label: string;
  isActiveInReader: boolean;
  isBlank: boolean;
  pinInitialized: boolean;
  pinLocked: boolean;
  pinTriesRemaining: number;
  cardId: string;
  fullName: string;
  tier: CardTierCode;
  tierName: string;
  balance: number;
  points: number;
  themeId: number;
}

export interface CardDeckOverview {
  mode: CardMode;
  activeSlotId: string | null;
  slots: CardSlotSummary[];
}

export interface CustomerCardData {
  cardId: string;
  fullName: string;
  birthDate: string;
  phone: string;
  balance: number;
  points: number;
  expiryDate: string;
  tier: CardTierCode;
  tierName?: string;
  status: CardStatusCode;
  statusName?: string;
  themeId: number;
  gender: GenderCode;
  gamesPlayed: number;
  identityNumber: string;
  keyVersion: number;
  txCounter: number;
  crc16?: string;
  crcValid?: boolean;
}

export interface MemorySegmentInfo {
  offset: string;
  size: number;
  field: string;
  hex: string;
  decodedValue: string;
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

export interface FullCardPayload {
  profile: CustomerCardData;
  rawHex: string;
  segments: MemorySegmentInfo[];
  design: CardDesignConfig;
  dbSync?: {
    inDatabase: boolean;
    dbBalance: number;
    dbPoints: number;
    dbTxCounter: number;
    inSync: boolean;
  };
}

export interface DbCardMemberItem {
  id: string;
  cardId: string;
  slotId: string | null;
  fullName: string;
  phone: string;
  tier: number;
  status: number;
  balance: number;
  points: number;
  gamesPlayed: number;
  txCounter: number;
  lastSyncedCrc: string;
  keyFingerprint: string | null;
  avatarDataUrl?: string | null;
  updatedAt: string;
}

export interface DbCardTransactionItem {
  id: string;
  cardId: string;
  memberName: string;
  tier: number;
  type: string;
  gameName?: string | null;
  giftName?: string | null;
  amountDelta: number;
  balanceBefore: number;
  balanceAfter: number;
  pointsDelta: number;
  pointsAfter: number;
  cardTxCounter: number;
  syncStatus: 'COMMITTED' | 'ROLLED_BACK' | 'DENIED' | string;
  source: string;
  reason: string;
  createdAt: string;
}

export interface ApduLogEntry {
  id: string;
  timestamp: string;
  mode: CardMode;
  readerName: string;
  commandName: string;
  description: string;
  txHex: string;
  rxDataHex: string;
  swHex: string;
  swCodeName: string;
  swMessage: string;
  ok: boolean;
  durationMs: number;
}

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

export interface RsaCheck {
  cardId: string;
  checkpoint: string;
  valid: boolean;
  at: string;
}
export interface Portrait {
  cardId: string;
  avatar: string | null;
  integrityOk: boolean;
  length: number;
  chunks: number;
}
export interface AvatarDump {
  length: number;
  chunks: number;
  padded: number;
  avatarIv: string;
  ciphertextHex: string;
}
export interface PaymentOrder {
  createdAt: string;
  bankTxId: string | null;
  cardId: string;
  orderCode: string;
  provider: string;
  amount: number;
  accountName: string;
  accountNo: string;
  bankCode: string;
  transferContent: string;
  expiresAt: string;
  qrUrl: string;
  status: 'PENDING' | 'PAID' | 'CREDITING' | 'CREDITED' | 'EXPIRED';
}
