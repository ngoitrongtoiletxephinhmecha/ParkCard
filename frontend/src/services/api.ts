import type { Portrait, AvatarDump, PaymentOrder } from '../types/parksmart';
import {
  ApduLogEntry,
  AuthSession,
  CardDeckOverview,
  CardDesignConfig,
  CardMode,
  CardSlotSummary,
  CiphertextEepromDump,
  CustomerCardData,
  DbCardMemberItem,
  DbCardTransactionItem,
  FullCardPayload,
  GameItem,
  GameTapLog,
  GateCheckInLog,
  GiftItem,
  GiftRedemptionLog,
  ParsedCardStatus,
  ReaderStatusSnapshot,
  RideBookingItem,
  RsaChallengeReport,
  RsaPublicKeyResponse,
  TicketPackageItem,
} from '../types/parksmart';

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const TOKEN_STORAGE_KEY = 'parksmart_auth_token';

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiRequestError extends Error {
  public statusCode?: number;
  public swHex?: string;
  public triesRemaining?: number;
  public isLocked?: boolean;

  constructor(
    message: string,
    extra?: { statusCode?: number; swHex?: string; triesRemaining?: number; isLocked?: boolean },
  ) {
    super(message);
    this.statusCode = extra?.statusCode;
    this.swHex = extra?.swHex;
    this.triesRemaining = extra?.triesRemaining;
    this.isLocked = extra?.isLocked;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });

  const json = await res.json().catch(() => ({
    ok: false,
    message: `Lỗi kết nối Backend Bridge (${res.status}). Hãy đảm bảo server đang chạy ở cổng 3001.`,
  }));

  if (!res.ok || json.ok === false) {
    throw new ApiRequestError(json.message || 'Yêu cầu thất bại.', {
      statusCode: res.status,
      swHex: json.swHex,
      triesRemaining: json.triesRemaining,
      isLocked: json.isLocked,
    });
  }

  return json as T;
}

export const api = {
  nextId: () => request<{ data: string }>('/card/next-id'),
  avatar: () => request<{ data: Portrait }>('/card/avatar'),
  saveAvatar: (avatar: string) =>
    request<{ data: Portrait }>('/card/avatar', { method: 'PUT', body: JSON.stringify({ avatar }) }),
  avatarDump: () => request<{ data: AvatarDump }>('/card/crypto/avatar-eeprom'),
  transactions: () => request<{ data: DbCardTransactionItem[] }>('/card/my-transactions'),
  orders: () => request<{ data: PaymentOrder[] }>('/payment/orders'),
  currentOrder: () => request<{ data: PaymentOrder | null }>('/payment/topup/current'),
  createOrder: (amount: number) =>
    request<{ data: PaymentOrder }>('/payment/topup/create', {
      method: 'POST',
      body: JSON.stringify({ amount }),
    }),
  orderStatus: (code: string) =>
    request<{ data: PaymentOrder }>('/payment/topup/' + encodeURIComponent(code) + '/status'),
  creditOrder: (code: string) =>
    request<{ data: FullCardPayload }>('/payment/topup/' + encodeURIComponent(code) + '/credit', {
      method: 'POST',
    }),
  // === AUTHENTICATION & RBAC ===
  adminLogin: (username: string, password: string) =>
    request<{
      ok: true;
      message: string;
      token: string;
      session: AuthSession;
    }>('/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  userCardLogin: (pin: string) =>
    request<{
      ok: true;
      message: string;
      token: string;
      session: AuthSession;
      cardStatus: ParsedCardStatus | null;
      cardData: FullCardPayload | null;
    }>('/auth/user-card-login', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),

  getMe: () => request<{ ok: true; session: AuthSession }>('/auth/me'),

  logoutSession: () =>
    request<{ ok: true; message: string }>('/auth/logout', {
      method: 'POST',
    }),

  // === SMARTCARD & READER ===
  getReaderStatus: (verbose = false) =>
    request<{ ok: true; data: ReaderStatusSnapshot }>(
      `/card/reader-status${verbose ? '?verbose=1' : ''}`,
    ),

  setCardMode: (mode: CardMode) =>
    request<{ ok: true; message: string; data: ReaderStatusSnapshot }>('/card/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  connectApplet: () =>
    request<{ ok: true; message: string; data: ReaderStatusSnapshot }>('/card/connect', {
      method: 'POST',
    }),

  getCardDeck: () => request<{ ok: true; data: CardDeckOverview }>('/card/deck'),

  createBlankCardSlot: (autoInsert = true) =>
    request<{
      ok: true;
      message: string;
      data: { slot: CardSlotSummary; deck: CardDeckOverview; readerStatus: ReaderStatusSnapshot };
    }>('/card/deck/create-blank', {
      method: 'POST',
      body: JSON.stringify({ autoInsert }),
    }),

  insertCardSlot: (slotId: string) =>
    request<{
      ok: true;
      message: string;
      data: { slot: CardSlotSummary; deck: CardDeckOverview; readerStatus: ReaderStatusSnapshot };
    }>(`/card/deck/insert/${encodeURIComponent(slotId)}`, {
      method: 'POST',
    }),

  ejectCardSlot: () =>
    request<{
      ok: true;
      message: string;
      data: { deck: CardDeckOverview; readerStatus: ReaderStatusSnapshot };
    }>('/card/deck/eject', {
      method: 'POST',
    }),

  deleteCardSlot: (slotId: string) =>
    request<{
      ok: true;
      message: string;
      data: { deck: CardDeckOverview; readerStatus: ReaderStatusSnapshot };
    }>(`/card/deck/${encodeURIComponent(slotId)}`, {
      method: 'DELETE',
    }),

  issueCard: (payload: Record<string, unknown>) =>
    request<{ ok: true; message: string; data: FullCardPayload }>('/card/issue', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyPin: (pin: string) =>
    request<{
      ok: true;
      verified: boolean;
      swHex: string;
      message: string;
      cardStatus: ParsedCardStatus | null;
      cardData: FullCardPayload | null;
    }>('/card/pin/verify', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),

  changePin: (oldPin: string, newPin: string) =>
    request<{
      ok: true;
      token?: string;
      session?: AuthSession;
      swHex: string;
      message: string;
      cardStatus: ParsedCardStatus | null;
    }>('/card/pin/change', {
      method: 'POST',
      body: JSON.stringify({ oldPin, newPin }),
    }),

  unblockPin: (adminKey: string, newPin?: string) =>
    request<{ ok: true; swHex: string; message: string; cardStatus: ParsedCardStatus | null }>(
      '/card/pin/unblock',
      {
        method: 'POST',
        body: JSON.stringify({ adminKey, newPin }),
      },
    ),

  logoutPin: () =>
    request<{ ok: true; message: string; cardStatus: ParsedCardStatus | null }>('/card/pin/logout', {
      method: 'POST',
    }),

  readCardData: () => request<{ ok: true; data: FullCardPayload }>('/card/data'),

  updateCardData: (
    updates: Partial<CustomerCardData> & { pin?: string; design?: Partial<CardDesignConfig> },
  ) =>
    request<{ ok: true; message: string; data: FullCardPayload }>('/card/data', {
      method: 'PUT',
      body: JSON.stringify(updates),
    }),

  topUpCard: (amount: number, pin?: string, simulateDbFailure = false) =>
    request<{
      ok: true;
      message: string;
      data: FullCardPayload & { topUpAmount: number; bonusPoints: number };
    }>('/card/topup', {
      method: 'POST',
      body: JSON.stringify({ amount, pin, simulateDbFailure }),
    }),

  saveCardDesign: (cardId: string, design: Partial<CardDesignConfig>) =>
    request<{ ok: true; message: string; data: CardDesignConfig }>(
      `/card/design/${encodeURIComponent(cardId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(design),
      },
    ),

  factoryResetCard: (adminKey: string) =>
    request<{ ok: true; message: string; readerStatus: ReaderStatusSnapshot }>('/card/factory-reset', {
      method: 'POST',
      body: JSON.stringify({ adminKey }),
    }),

  // === GIAI ĐOẠN 2: AES-128 & RSA-1024 CRYPTO INSPECTOR ===
  getEepromCipherDump: () => request<{ ok: true; data: CiphertextEepromDump }>('/card/crypto/eeprom'),

  getRsaPublicKey: () => request<{ ok: true; data: RsaPublicKeyResponse }>('/card/crypto/public-key'),

  runRsaChallenge: (simulateTamper = false) =>
    request<{ ok: true; data: RsaChallengeReport }>('/card/crypto/challenge', {
      method: 'POST',
      body: JSON.stringify({ simulateTamper }),
    }),

  registerRsaPublicKey: () =>
    request<{ ok: true; message: string }>('/card/crypto/register-key', {
      method: 'POST',
    }),

  regenerateRsaKeyPair: (adminKey: string) =>
    request<{ ok: true; message: string }>('/card/crypto/regen-rsa', {
      method: 'POST',
      body: JSON.stringify({ adminKey }),
    }),

  sendRawApdu: (hex: string, label?: string) =>
    request<{
      ok: true;
      data: {
        rxDataHex: string;
        swHex: string;
        swCodeName: string;
        swMessage: string;
        commandOk: boolean;
        logEntry: ApduLogEntry;
      };
    }>('/card/apdu/raw', {
      method: 'POST',
      body: JSON.stringify({ hex, label }),
    }),

  getApduLogs: () => request<{ ok: true; data: ApduLogEntry[] }>('/card/apdu/logs?limit=120'),
  clearApduLogs: () => request<{ ok: true; message: string }>('/card/apdu/logs', { method: 'DELETE' }),

  // === SUBSYSTEM 2: GAME CONTROL ===
  getGamesCatalog: () =>
    request<{
      ok: true;
      data: {
        games: GameItem[];
        packages: TicketPackageItem[];
        zones: Record<string, string>;
        sampleVisitors: Array<{
          cardId: string;
          fullName: string;
          tier: number;
          balance: number;
          points: number;
          status: number;
        }>;
        tapLogs: GameTapLog[];
      };
    }>('/games'),

  tapGameTerminal: (payload: {
    gameId: string;
    useConnectedCard: boolean;
    sampleCardId?: string;
    pin?: string;
  }) =>
    request<{
      ok: true;
      allowed: boolean;
      log: GameTapLog;
      cardData?: FullCardPayload;
    }>('/games/tap', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // === SUBSYSTEM 3: VISITOR EXPERIENCE ===
  getVisitorOverview: () =>
    request<{
      ok: true;
      data: {
        gateLogs: GateCheckInLog[];
        bookings: RideBookingItem[];
        gifts: GiftItem[];
        redemptionLogs: GiftRedemptionLog[];
        games: GameItem[];
        sampleVisitors: Array<{
          cardId: string;
          fullName: string;
          tier: number;
          balance: number;
          points: number;
          status: number;
        }>;
      };
    }>('/visitor/overview'),

  gateCheckInOut: (payload: {
    gateId: string;
    gateName: string;
    direction: 'CHECK_IN' | 'CHECK_OUT';
    useConnectedCard: boolean;
    sampleCardId?: string;
    pin?: string;
  }) =>
    request<{ ok: true; log: GateCheckInLog; cardData?: FullCardPayload | null }>('/visitor/checkin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createBooking: (payload: {
    cardId: string;
    memberName: string;
    gameId: string;
    slotTime: string;
    fastPass: boolean;
  }) =>
    request<{ ok: true; message: string; data: RideBookingItem }>('/visitor/bookings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelBooking: (id: string) =>
    request<{ ok: true; message: string; data: RideBookingItem }>(`/visitor/bookings/${id}/cancel`, {
      method: 'PATCH',
    }),

  redeemGift: (payload: {
    giftId: string;
    useConnectedCard: boolean;
    sampleCardId?: string;
    pin?: string;
  }) =>
    request<{
      ok: true;
      message: string;
      log: GiftRedemptionLog;
      cardData?: FullCardPayload;
    }>('/visitor/redeem', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // === SUBSYSTEM 4: ADMIN OPS (SQLITE + PRISMA) ===
  getAdminDashboard: () =>
    request<{
      ok: true;
      data: {
        stats: {
          totalGames: number;
          openGames: number;
          totalPackages: number;
          totalMembers: number;
          totalGifts: number;
          totalTapTransactions: number;
          totalRevenueTap: number;
          rolledBackCount: number;
          activeCheckIns: number;
        };
        games: GameItem[];
        packages: TicketPackageItem[];
        gifts: GiftItem[];
        members: DbCardMemberItem[];
        transactions: DbCardTransactionItem[];
        zones: Record<string, string>;
      };
    }>('/admin/dashboard'),

  createGame: (payload: Partial<GameItem>) =>
    request<{ ok: true; message: string; data: GameItem }>('/admin/games', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateGame: (id: string, payload: Partial<GameItem>) =>
    request<{ ok: true; message: string; data: GameItem }>(`/admin/games/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteGame: (id: string) =>
    request<{ ok: true; message: string }>(`/admin/games/${id}`, {
      method: 'DELETE',
    }),

  createPackage: (payload: Partial<TicketPackageItem>) =>
    request<{ ok: true; message: string; data: TicketPackageItem }>('/admin/packages', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePackage: (id: string, payload: Partial<TicketPackageItem>) =>
    request<{ ok: true; message: string; data: TicketPackageItem }>(`/admin/packages/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deletePackage: (id: string) =>
    request<{ ok: true; message: string }>(`/admin/packages/${id}`, {
      method: 'DELETE',
    }),

  createGift: (payload: Partial<GiftItem>) =>
    request<{ ok: true; message: string; data: GiftItem }>('/admin/gifts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateGift: (id: string, payload: Partial<GiftItem>) =>
    request<{ ok: true; message: string; data: GiftItem }>(`/admin/gifts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteGift: (id: string) =>
    request<{ ok: true; message: string }>(`/admin/gifts/${id}`, {
      method: 'DELETE',
    }),
};
