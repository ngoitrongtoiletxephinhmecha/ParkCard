/**
 * pcscBridge.ts
 * Cầu nối giao tiếp thẻ thông minh qua chuẩn Windows PC/SC (tự động ưu tiên đầu đọc JAVACOS của JCIDE)
 * kết hợp chế độ dự phòng CARD_MODE=mock, Khay Nhiều Thẻ Ảo (Multi-Card Slot Deck)
 * và hàng đợi tuần tự (Sequential APDU Mutex Queue).
 */

import {
  APPLET_AID_HEX,
  BuiltApdu,
  DecodedStatusWord,
  ParsedCardStatus,
  buildClearCard,
  buildGetStatus,
  buildLogoutPin,
  buildReadData,
  buildSelectApplet,
  buildSetupPin,
  buildVerifyPin,
  buildWriteData,
  decodeStatusWord,
  fromHex,
  parseCardStatusBytes,
  toSpacedHex,
} from './apduBuilder';
import { PublicCardPeek, decodePublicPeek } from './cardCodec';
import { CardSlotSummary, MockCardSimulator } from './mockCardSimulator';
import { parsePinHistoryHashes } from '../utils/cardValidator';

export type CardMode = 'pcsc' | 'mock';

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

export interface TransmitResult {
  data: Buffer;
  dataHex: string;
  sw1: number;
  sw2: number;
  status: DecodedStatusWord;
  logEntry: ApduLogEntry;
}

export interface ReaderStatusSnapshot {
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
  activeSlotId: string | null;
  cardStatus: ParsedCardStatus | null;
  publicPeek: PublicCardPeek | null;
  lastError: string | null;
}

interface ManagedCardSlot {
  slotId: string;
  label: string;
  simulator: MockCardSimulator;
}

// Hằng số chuẩn Microsoft WinSCard API (winscard.h)
const SCARD_S_SUCCESS = 0x00000000;
const SCARD_SCOPE_SYSTEM = 0x00000002;
const SCARD_SHARE_SHARED = 0x00000002;
const SCARD_PROTOCOL_T0 = 0x00000001;
const SCARD_PROTOCOL_T1 = 0x00000002;
const SCARD_LEAVE_CARD = 0x00000000;
const SCARD_E_NO_READERS_AVAILABLE = 0x8010002e;
const SCARD_E_NO_SERVICE = 0x8010001d;
const SCARD_W_RESET_CARD = 0x80100068;
const SCARD_W_REMOVED_CARD = 0x80100069;
const SCARD_E_INVALID_HANDLE = 0x80100003;

/**
 * Driver kết nối trực tiếp C:\Windows\System32\WinSCard.dll qua Koffi FFI (Zero node-gyp)
 */
class WinSCardNativeDriver {
  private available = false;
  private is64Bit = process.arch === 'x64' || process.arch === 'arm64';
  private hContext: bigint = 0n;
  private hCard: bigint = 0n;
  private activeProtocol = SCARD_PROTOCOL_T1;
  private connectedReader: string | null = null;
  private currentAtr: string | null = null;

  private fnEstablishContext: any;
  private fnReleaseContext: any;
  private fnIsValidContext: any;
  private fnListReadersA: any;
  private fnConnectA: any;
  private fnReconnect: any;
  private fnStatusA: any;
  private fnTransmit: any;
  private fnDisconnect: any;

  constructor() {
    if (process.platform !== 'win32') return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const koffi = require('koffi');
      const winscard = koffi.load('winscard.dll');

      this.fnEstablishContext = winscard.func(
        'int32 __stdcall SCardEstablishContext(uint32 dwScope, void *pv1, void *pv2, void *phContext)'
      );
      this.fnReleaseContext = winscard.func(
        'int32 __stdcall SCardReleaseContext(uintptr_t hContext)'
      );
      this.fnIsValidContext = winscard.func(
        'int32 __stdcall SCardIsValidContext(uintptr_t hContext)'
      );
      this.fnListReadersA = winscard.func(
        'int32 __stdcall SCardListReadersA(uintptr_t hContext, const char *mszGroups, void *mszReaders, void *pcchReaders)'
      );
      this.fnConnectA = winscard.func(
        'int32 __stdcall SCardConnectA(uintptr_t hContext, const char *szReader, uint32 dwShareMode, uint32 dwPreferredProtocols, void *phCard, void *pdwActiveProtocol)'
      );
      this.fnReconnect = winscard.func(
        'int32 __stdcall SCardReconnect(uintptr_t hCard, uint32 dwShareMode, uint32 dwPreferredProtocols, uint32 dwInitialization, void *pdwActiveProtocol)'
      );
      this.fnStatusA = winscard.func(
        'int32 __stdcall SCardStatusA(uintptr_t hCard, void *mszReaderNames, void *pcchReaderLen, void *pdwState, void *pdwProtocol, void *pbAtr, void *pcbAtrLen)'
      );
      this.fnTransmit = winscard.func(
        'int32 __stdcall SCardTransmit(uintptr_t hCard, const void *pioSendPci, const void *pbSendBuffer, uint32 cbSendLength, void *pioRecvPci, void *pbRecvBuffer, void *pcbRecvLength)'
      );
      this.fnDisconnect = winscard.func(
        'int32 __stdcall SCardDisconnect(uintptr_t hCard, uint32 dwDisposition)'
      );

      this.available = true;
    } catch {
      this.available = false;
    }
  }

  private readHandle(buf: Buffer): bigint {
    return this.is64Bit ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0));
  }

  private ensureContext(): { ok: boolean; errorCode: number } {
    if (!this.available) return { ok: false, errorCode: -1 };
    if (this.hContext !== 0n) {
      const valid = this.fnIsValidContext(this.hContext) >>> 0;
      if (valid === SCARD_S_SUCCESS) {
        return { ok: true, errorCode: 0 };
      }
      this.hContext = 0n;
    }

    const ctxBuf = Buffer.alloc(8, 0);
    let rc = this.fnEstablishContext(0, null, null, ctxBuf) >>> 0;
    if (rc !== SCARD_S_SUCCESS) {
      rc = this.fnEstablishContext(SCARD_SCOPE_SYSTEM, null, null, ctxBuf) >>> 0;
    }
    if (rc === SCARD_S_SUCCESS) {
      this.hContext = this.readHandle(ctxBuf);
      return { ok: true, errorCode: 0 };
    }
    return { ok: false, errorCode: rc };
  }

  public listReaders(): { serviceRunning: boolean; readers: string[]; error: string | null } {
    const ctx = this.ensureContext();
    if (!ctx.ok) {
      if (ctx.errorCode === SCARD_E_NO_SERVICE) {
        return {
          serviceRunning: false,
          readers: [],
          error:
            'Dịch vụ Windows Smart Card (SCardSvr) chưa chạy hoặc chưa bật Simulator trong JCIDE.',
        };
      }
      return {
        serviceRunning: false,
        readers: [],
        error: `Không thể khởi tạo ngữ cảnh PC/SC (Mã: 0x${ctx.errorCode.toString(16).toUpperCase()}).`,
      };
    }

    const lenBuf = Buffer.alloc(4, 0);
    const rc1 = this.fnListReadersA(this.hContext, null, null, lenBuf) >>> 0;
    if (rc1 === SCARD_E_NO_READERS_AVAILABLE) {
      return { serviceRunning: true, readers: [], error: null };
    }
    if (rc1 !== SCARD_S_SUCCESS) {
      this.releaseAll();
      return {
        serviceRunning: rc1 !== SCARD_E_NO_SERVICE,
        readers: [],
        error:
          rc1 === SCARD_E_NO_SERVICE
            ? 'Chưa phát hiện dịch vụ Smart Card. Hãy mở JCIDE và chạy Simulator:Default.'
            : null,
      };
    }

    const cch = lenBuf.readUInt32LE(0);
    if (cch <= 2) {
      return { serviceRunning: true, readers: [], error: null };
    }

    const multiStrBuf = Buffer.alloc(cch + 2, 0);
    const rc2 = this.fnListReadersA(this.hContext, null, multiStrBuf, lenBuf) >>> 0;
    if (rc2 !== SCARD_S_SUCCESS) {
      return { serviceRunning: true, readers: [], error: null };
    }

    const raw = multiStrBuf.subarray(0, lenBuf.readUInt32LE(0)).toString('utf8');
    const readers = raw
      .split('\0')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    return { serviceRunning: true, readers, error: null };
  }

  public ensureConnectedToPreferredReader(readers: string[]): {
    connected: boolean;
    readerName: string | null;
    atr: string | null;
    wasNewConnection: boolean;
    error: string | null;
  } {
    if (readers.length === 0) {
      this.disconnectCard();
      return {
        connected: false,
        readerName: null,
        atr: null,
        wasNewConnection: false,
        error: null,
      };
    }

    const preferred =
      readers.find((r) => r.toUpperCase().includes('JAVACOS')) || readers[0];

    if (this.hCard !== 0n && this.connectedReader === preferred) {
      const statusCheck = this.readCardAtr();
      if (statusCheck.ok) {
        return {
          connected: true,
          readerName: this.connectedReader,
          atr: this.currentAtr,
          wasNewConnection: false,
          error: null,
        };
      }
      if (statusCheck.rc === SCARD_W_RESET_CARD) {
        const protoBuf = Buffer.alloc(4, 0);
        const rcReconn =
          this.fnReconnect(
            this.hCard,
            SCARD_SHARE_SHARED,
            SCARD_PROTOCOL_T0 | SCARD_PROTOCOL_T1,
            SCARD_LEAVE_CARD,
            protoBuf
          ) >>> 0;
        if (rcReconn === SCARD_S_SUCCESS) {
          this.activeProtocol = protoBuf.readUInt32LE(0) || SCARD_PROTOCOL_T1;
          this.readCardAtr();
          return {
            connected: true,
            readerName: this.connectedReader,
            atr: this.currentAtr,
            wasNewConnection: true,
            error: null,
          };
        }
      }
      this.disconnectCard();
    } else if (this.hCard !== 0n && this.connectedReader !== preferred) {
      this.disconnectCard();
    }

    const ctx = this.ensureContext();
    if (!ctx.ok) {
      return {
        connected: false,
        readerName: preferred,
        atr: null,
        wasNewConnection: false,
        error: 'Không thể khởi tạo ngữ cảnh PC/SC.',
      };
    }

    const hCardBuf = Buffer.alloc(8, 0);
    const protoBuf = Buffer.alloc(4, 0);
    const rc =
      this.fnConnectA(
        this.hContext,
        preferred,
        SCARD_SHARE_SHARED,
        SCARD_PROTOCOL_T0 | SCARD_PROTOCOL_T1,
        hCardBuf,
        protoBuf
      ) >>> 0;

    if (rc !== SCARD_S_SUCCESS) {
      return {
        connected: false,
        readerName: preferred,
        atr: null,
        wasNewConnection: false,
        error: `Đã thấy đầu đọc "${preferred}" nhưng chưa cắm thẻ ảo trong JCIDE (Mã: 0x${rc
          .toString(16)
          .toUpperCase()}).`,
      };
    }

    this.hCard = this.readHandle(hCardBuf);
    this.activeProtocol = protoBuf.readUInt32LE(0) || SCARD_PROTOCOL_T1;
    this.connectedReader = preferred;
    this.readCardAtr();

    return {
      connected: true,
      readerName: preferred,
      atr: this.currentAtr,
      wasNewConnection: true,
      error: null,
    };
  }

  private readCardAtr(): { ok: boolean; rc: number } {
    if (this.hCard === 0n) return { ok: false, rc: SCARD_E_INVALID_HANDLE };
    const readerNameBuf = Buffer.alloc(256, 0);
    const readerLenBuf = Buffer.alloc(4, 0);
    readerLenBuf.writeUInt32LE(256, 0);
    const stateBuf = Buffer.alloc(4, 0);
    const protoBuf = Buffer.alloc(4, 0);
    const atrBuf = Buffer.alloc(36, 0);
    const atrLenBuf = Buffer.alloc(4, 0);
    atrLenBuf.writeUInt32LE(36, 0);

    const rc =
      this.fnStatusA(
        this.hCard,
        readerNameBuf,
        readerLenBuf,
        stateBuf,
        protoBuf,
        atrBuf,
        atrLenBuf
      ) >>> 0;

    if (rc === SCARD_S_SUCCESS) {
      const atrLen = Math.min(36, atrLenBuf.readUInt32LE(0));
      this.currentAtr = atrBuf.subarray(0, atrLen).toString('hex').toUpperCase();
      const proto = protoBuf.readUInt32LE(0);
      if (proto === SCARD_PROTOCOL_T0 || proto === SCARD_PROTOCOL_T1) {
        this.activeProtocol = proto;
      }
      return { ok: true, rc: 0 };
    }
    return { ok: false, rc };
  }

  public transmitRaw(apdu: Buffer): Buffer {
    if (this.hCard === 0n) {
      throw new Error('Chưa kết nối tới thẻ thông minh trên đầu đọc PC/SC.');
    }

    const sendPci = Buffer.alloc(8, 0);
    sendPci.writeUInt32LE(this.activeProtocol, 0);
    sendPci.writeUInt32LE(8, 4);

    const recvBuf = Buffer.alloc(516, 0);
    const recvLenBuf = Buffer.alloc(4, 0);
    recvLenBuf.writeUInt32LE(recvBuf.length, 0);

    let rc =
      this.fnTransmit(
        this.hCard,
        sendPci,
        apdu,
        apdu.length,
        null,
        recvBuf,
        recvLenBuf
      ) >>> 0;

    if (rc === SCARD_W_RESET_CARD) {
      const protoBuf = Buffer.alloc(4, 0);
      const rcReconn =
        this.fnReconnect(
          this.hCard,
          SCARD_SHARE_SHARED,
          SCARD_PROTOCOL_T0 | SCARD_PROTOCOL_T1,
          SCARD_LEAVE_CARD,
          protoBuf
        ) >>> 0;
      if (rcReconn === SCARD_S_SUCCESS) {
        this.activeProtocol = protoBuf.readUInt32LE(0) || SCARD_PROTOCOL_T1;
        sendPci.writeUInt32LE(this.activeProtocol, 0);
        recvLenBuf.writeUInt32LE(recvBuf.length, 0);
        rc =
          this.fnTransmit(
            this.hCard,
            sendPci,
            apdu,
            apdu.length,
            null,
            recvBuf,
            recvLenBuf
          ) >>> 0;
      }
    }

    if (rc !== SCARD_S_SUCCESS) {
      if (rc === SCARD_W_REMOVED_CARD || rc === SCARD_E_INVALID_HANDLE) {
        this.disconnectCard();
      }
      throw new Error(`Lỗi truyền APDU qua PC/SC (Mã WinSCard: 0x${rc.toString(16).toUpperCase()}).`);
    }

    const actualLen = recvLenBuf.readUInt32LE(0);
    return Buffer.from(recvBuf.subarray(0, actualLen));
  }

  public disconnectCard(): void {
    if (this.hCard !== 0n) {
      try {
        this.fnDisconnect(this.hCard, SCARD_LEAVE_CARD);
      } catch {
        // Ignore cleanup errors
      }
      this.hCard = 0n;
    }
    this.connectedReader = null;
    this.currentAtr = null;
  }

  public releaseAll(): void {
    this.disconnectCard();
    if (this.hContext !== 0n) {
      try {
        this.fnReleaseContext(this.hContext);
      } catch {
        // Ignore cleanup errors
      }
      this.hContext = 0n;
    }
  }
}

/**
 * Cầu nối thống nhất quản lý Khay Nhiều Thẻ Ảo (Multi-Card Deck), hàng đợi APDU tuần tự
 * và đồng bộ nạp đổi phôi thẻ trên cả Mock Mode lẫn JCIDE PC/SC!
 */
export class PcscBridge {
  private mode: CardMode;
  private winSCard: WinSCardNativeDriver;
  private adminMasterKey: string;
  private cardDeck: ManagedCardSlot[] = [];
  private activeSlotId: string | null = 'SLOT-01';
  private nextSlotSeq = 4;

  private appletSelected = false;
  private swappingSlot = false;
  private apduLogs: ApduLogEntry[] = [];
  private logCounter = 1;
  private queue: Promise<any> = Promise.resolve();

  constructor() {
    const envMode = (process.env.CARD_MODE || 'pcsc').toLowerCase();
    this.mode = envMode === 'mock' ? 'mock' : 'pcsc';
    this.adminMasterKey = process.env.ADMIN_MASTER_KEY || '99999999';
    this.winSCard = new WinSCardNativeDriver();

    // Khởi tạo sẵn 3 phôi thẻ độc lập trong Khay Đựng Thẻ để test nhiều thẻ ngay lập tức!
    this.cardDeck = [
      {
        slotId: 'SLOT-01',
        label: 'Thẻ #1 (VIP Mẫu)',
        simulator: new MockCardSimulator(this.adminMasterKey, {
          slotIndex: 1,
          pin: '123456',
          profile: {
            cardId: 'PK-2026-0001',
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
            keyVersion: 0,
            txCounter: 1,
          },
        }),
      },
      {
        slotId: 'SLOT-02',
        label: 'Thẻ #2 (Standard Mẫu)',
        simulator: new MockCardSimulator(this.adminMasterKey, {
          slotIndex: 2,
          pin: '111111',
          profile: {
            cardId: 'PK-2026-0042',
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
            keyVersion: 0,
            txCounter: 1,
          },
        }),
      },
      {
        slotId: 'SLOT-03',
        label: 'Phôi Thẻ Trắng #3',
        simulator: new MockCardSimulator(this.adminMasterKey, {
          slotIndex: 3,
          blank: true,
        }),
      },
    ];
  }

  public getMode(): CardMode {
    return this.mode;
  }

  public setMode(newMode: CardMode): void {
    if (this.mode !== newMode) {
      this.mode = newMode;
      this.appletSelected = false;
    }
  }

  private getActiveMockSlot(): ManagedCardSlot | null {
    if (!this.activeSlotId) return null;
    return this.cardDeck.find((s) => s.slotId === this.activeSlotId) || null;
  }

  public getActiveSlotSummary(): CardSlotSummary | null {
    const slot = this.getActiveMockSlot();
    if (!slot) return null;
    return slot.simulator.toSummary(slot.slotId, slot.label, true);
  }

  public getActiveSlotPinHistory(): string[] {
    const slot = this.getActiveMockSlot();
    if (!slot) return [];
    return slot.simulator.getPinHistoryHashes();
  }

  /**
   * Trả về danh sách tất cả các thẻ trong Khay Thẻ Ảo
   */
  public getDeckOverview(): {
    mode: CardMode;
    activeSlotId: string | null;
    slots: CardSlotSummary[];
  } {
    return {
      mode: this.mode,
      activeSlotId: this.activeSlotId,
      slots: this.cardDeck.map((s) =>
        s.simulator.toSummary(s.slotId, s.label, s.slotId === this.activeSlotId)
      ),
    };
  }

  public getInitialDeckPublicKeys(): Array<{
    cardId: string;
    modulusHex: string;
    exponentHex: string;
  }> {
    const out: Array<{ cardId: string; modulusHex: string; exponentHex: string }> = [];
    for (const s of this.cardDeck) {
      const sum = s.simulator.toSummary(s.slotId, s.label, false);
      const pk = s.simulator.getPublicKeyComponents();
      if (!sum.isBlank && sum.cardId && pk) {
        out.push({
          cardId: sum.cardId,
          modulusHex: pk.modulusHex,
          exponentHex: pk.exponentHex,
        });
      }
    }
    return out;
  }

  /**
   * Khôi phục toàn bộ các phôi thẻ đã phát hành từ CSDL SQLite vào Khay Thẻ Ảo khi khởi động Backend
   */
  public hydrateDeckFromDbMembers(
    members: Array<{
      slotId: string | null;
      cardId: string;
      fullName: string;
      birthDate: string;
      phone: string;
      balance: number;
      points: number;
      expiryDate: string;
      tier: number;
      status: number;
      themeId: number;
      gender: number;
      gamesPlayed: number;
      identityNumber: string;
      keyWrapVersion: number;
      txCounter: number;
      mockPinBackup: string;
      pinTriesRemaining?: number;
      pinHistoryJson?: string;
    }>
  ): Array<{ cardId: string; slotId: string; modulusHex: string; exponentHex: string }> {
    const rebuilt: ManagedCardSlot[] = [];
    const generatedKeys: Array<{
      cardId: string;
      slotId: string;
      modulusHex: string;
      exponentHex: string;
    }> = [];

    let maxSeq = 2;
    for (const m of members) {
      if (!m.slotId) continue;
      const numMatch = m.slotId.match(/(\d+)/);
      if (numMatch) {
        maxSeq = Math.max(maxSeq, Number.parseInt(numMatch[1], 10));
      }

      const sim = new MockCardSimulator(this.adminMasterKey, {
        slotIndex: rebuilt.length + 1,
        pin: m.mockPinBackup || '123456',
        profile: {
          cardId: m.cardId,
          fullName: m.fullName,
          birthDate: m.birthDate,
          phone: m.phone,
          balance: m.balance,
          points: m.points,
          expiryDate: m.expiryDate,
          tier: ([1, 2, 3, 4].includes(m.tier) ? m.tier : 1) as 1 | 2 | 3 | 4,
          status: ([0, 1, 2, 3].includes(m.status) ? m.status : 1) as 0 | 1 | 2 | 3,
          themeId: m.themeId || 1,
          gender: ([0, 1, 2].includes(m.gender) ? m.gender : 0) as 0 | 1 | 2,
          gamesPlayed: m.gamesPlayed || 0,
          identityNumber: m.identityNumber || '',
          keyVersion: m.keyWrapVersion || 1,
          txCounter: m.txCounter || 1,
        },
      });

      if (typeof m.pinTriesRemaining === 'number') {
        sim.syncFromRealCardState({
          pinTriesRemaining: Math.max(0, Math.min(3, m.pinTriesRemaining)),
        });
      }
      if (m.pinHistoryJson) {
        sim.setPinHistoryHashes(parsePinHistoryHashes(m.pinHistoryJson));
      }

      rebuilt.push({
        slotId: m.slotId,
        label: `Thẻ ${m.cardId}`,
        simulator: sim,
      });

      const pk = sim.getPublicKeyComponents();
      if (pk) {
        generatedKeys.push({
          cardId: m.cardId,
          slotId: m.slotId,
          modulusHex: pk.modulusHex,
          exponentHex: pk.exponentHex,
        });
      }
    }

    // Luôn đảm bảo có sẵn 1 phôi thẻ trắng cuối khay để tiện phát hành thẻ mới
    const blankSeq = maxSeq + 1;
    const blankSlotId = `SLOT-${String(blankSeq).padStart(2, '0')}`;
    rebuilt.push({
      slotId: blankSlotId,
      label: `Phôi Thẻ Trắng #${blankSeq}`,
      simulator: new MockCardSimulator(this.adminMasterKey, {
        slotIndex: blankSeq,
        blank: true,
      }),
    });

    this.nextSlotSeq = blankSeq + 1;
    if (rebuilt.length > 0) {
      this.cardDeck = rebuilt;
      if (!this.activeSlotId || !this.cardDeck.some((s) => s.slotId === this.activeSlotId)) {
        this.activeSlotId = this.cardDeck[0].slotId;
      }
      this.appletSelected = false;
    }

    return generatedKeys;
  }

  /**
   * Đồng bộ trạng thái thẻ thật JCIDE ngược vào slot đang active trong Khay Thẻ
   */
  public syncActiveSlotState(opts: {
    blank?: boolean;
    pin?: string;
    raw128?: Buffer;
    pinTriesRemaining?: number;
    pinHistoryHashes?: string[];
  }): void {
    let slot = this.getActiveMockSlot();
    if (!slot && this.cardDeck.length > 0) {
      this.activeSlotId = this.cardDeck[0].slotId;
      slot = this.cardDeck[0];
    }
    if (!slot) return;
    if (this.mode !== 'pcsc') {
      if (opts.pinHistoryHashes !== undefined) {
        slot.simulator.setPinHistoryHashes(opts.pinHistoryHashes);
      }
      return;
    }
    slot.simulator.syncFromRealCardState(opts);
  }

  /**
   * Thêm 1 phôi thẻ trắng mới tinh vào Khay Thẻ và tùy chọn đút ngay vào đầu đọc!
   */
  public async createBlankSlot(autoInsert: boolean = true): Promise<CardSlotSummary> {
    const seq = this.nextSlotSeq++;
    const slotId = `SLOT-${String(seq).padStart(2, '0')}`;
    const label = `Phôi Thẻ #${seq}`;
    const newSlot: ManagedCardSlot = {
      slotId,
      label,
      simulator: new MockCardSimulator(this.adminMasterKey, {
        slotIndex: seq,
        blank: true,
      }),
    };
    this.cardDeck.push(newSlot);

    if (autoInsert) {
      await this.insertSlot(slotId);
    }

    return newSlot.simulator.toSummary(slotId, label, this.activeSlotId === slotId);
  }

  /**
   * Rút thẻ cũ ra và đút phôi thẻ `slotId` vào đầu đọc (Hỗ trợ cả Mock & nạp đổi xuống JCIDE PC/SC!)
   */
  public async insertSlot(slotId: string): Promise<{
    slot: CardSlotSummary;
    syncedToJcide: boolean;
  }> {
    const target = this.cardDeck.find((s) => s.slotId === slotId);
    if (!target) {
      throw new Error(`Không tìm thấy phôi thẻ ${slotId} trong khay.`);
    }

    const summaryBeforeSwap = target.simulator.toSummary(target.slotId, target.label, true);
    const savedTries = summaryBeforeSwap.pinInitialized ? summaryBeforeSwap.pinTriesRemaining : 3;

    const previous = this.getActiveMockSlot();
    if (previous) {
      previous.simulator.resetSession();
    }
    target.simulator.resetSession();
    this.activeSlotId = slotId;
    this.appletSelected = false;

    let syncedToJcide = false;

    // Nếu đang ở chế độ PC/SC và JCIDE đang chạy, nạp luôn dữ liệu & trạng thái lượt thử PIN của phôi thẻ vào chip JCIDE!
    if (this.mode === 'pcsc') {
      const scan = this.winSCard.listReaders();
      if (scan.readers.length > 0) {
        const conn = this.winSCard.ensureConnectedToPreferredReader(scan.readers);
        if (conn.connected) {
          this.swappingSlot = true;
          try {
            if (summaryBeforeSwap.isBlank) {
              await this.execute(buildClearCard(this.adminMasterKey));
              syncedToJcide = true;
            } else {
              const pinAscii = target.simulator.getPinAsciiForSwap() || '123456';
              const raw128 = target.simulator.getRawCustomerData();
              await this.execute(buildSetupPin(pinAscii, this.adminMasterKey));
              await this.execute(buildWriteData(raw128));
              await this.execute(buildLogoutPin());

              // Khôi phục chính xác số lượt thử PIN còn lại (ví dụ 2/3, 1/3 hoặc 0/3 đã khóa SW 6983) trên OwnerPIN của JCIDE
              const wrongCount = Math.max(0, Math.min(3, 3 - savedTries));
              if (wrongCount > 0) {
                const wrongPin = pinAscii === '0000' ? '9999' : '0000';
                for (let i = 0; i < wrongCount; i++) {
                  await this.execute(buildVerifyPin(wrongPin), { silentLog: true });
                }
              }

              target.simulator.syncFromRealCardState({ pinTriesRemaining: savedTries });
              syncedToJcide = true;
            }
          } finally {
            this.swappingSlot = false;
          }
        }
      }
    }

    return {
      slot: target.simulator.toSummary(target.slotId, target.label, true),
      syncedToJcide,
    };
  }

  /**
   * Rút thẻ ra khỏi đầu đọc (Khe đọc trống)
   */
  public ejectActiveSlot(): void {
    const prev = this.getActiveMockSlot();
    if (prev) {
      prev.simulator.resetSession();
    }
    this.activeSlotId = null;
    this.appletSelected = false;
  }

  /**
   * Xóa 1 phôi thẻ khỏi Khay Thẻ
   */
  public deleteSlot(slotId: string): void {
    if (this.cardDeck.length <= 1) {
      throw new Error('Cần giữ lại ít nhất 1 phôi thẻ trong khay.');
    }
    const idx = this.cardDeck.findIndex((s) => s.slotId === slotId);
    if (idx === -1) {
      throw new Error('Không tìm thấy phôi thẻ cần xóa.');
    }
    this.cardDeck.splice(idx, 1);
    if (this.activeSlotId === slotId) {
      this.activeSlotId = this.cardDeck[0]?.slotId || null;
      this.appletSelected = false;
    }
  }

  public getLogs(limit: number = 100): ApduLogEntry[] {
    return this.apduLogs.slice(0, limit);
  }

  public clearLogs(): void {
    this.apduLogs = [];
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private transmitLowLevel(apduBuffer: Buffer): { response: Buffer; readerName: string } {
    if (this.mode === 'mock') {
      const slot = this.getActiveMockSlot();
      if (!slot) {
        this.appletSelected = false;
        throw new Error(
          'Hiện chưa có thẻ nào cắm trong đầu đọc. Hãy bấm chọn 1 thẻ trên Khay Thẻ Ảo để đút vào đầu đọc!'
        );
      }
      return {
        response: slot.simulator.transmit(apduBuffer),
        readerName: `${slot.simulator.getReaderName()} [${slot.slotId}]`,
      };
    }

    const scan = this.winSCard.listReaders();
    if (scan.readers.length === 0) {
      this.appletSelected = false;
      throw new Error(
        scan.error ||
          'Không tìm thấy đầu đọc JAVACOS Virtual Contact Reader 0. Hãy bật Simulator trong JCIDE (hoặc chuyển sang chế độ Mock).'
      );
    }

    const conn = this.winSCard.ensureConnectedToPreferredReader(scan.readers);
    if (!conn.connected || !conn.readerName) {
      this.appletSelected = false;
      throw new Error(conn.error || 'Chưa kết nối được vào thẻ ảo trên đầu đọc PC/SC.');
    }

    if (conn.wasNewConnection) {
      this.appletSelected = false;
    }

    let rawResp = this.winSCard.transmitRaw(apduBuffer);

    if (rawResp.length === 2 && rawResp[0] === 0x6c && apduBuffer.length === 5) {
      const fixedApdu = Buffer.from(apduBuffer);
      fixedApdu[4] = rawResp[1];
      rawResp = this.winSCard.transmitRaw(fixedApdu);
    }

    const chunks: Buffer[] = [];
    while (rawResp.length >= 2 && rawResp[rawResp.length - 2] === 0x61) {
      if (rawResp.length > 2) {
        chunks.push(rawResp.subarray(0, rawResp.length - 2));
      }
      const bytesAvailable = rawResp[rawResp.length - 1];
      const getRespApdu = Buffer.from([0x00, 0xc0, 0x00, 0x00, bytesAvailable]);
      rawResp = this.winSCard.transmitRaw(getRespApdu);
    }

    if (chunks.length > 0) {
      chunks.push(rawResp);
      rawResp = Buffer.concat(chunks);
    }

    return {
      response: rawResp,
      readerName: conn.readerName,
    };
  }

  private recordAndParse(
    built: BuiltApdu,
    rawResponse: Buffer,
    readerName: string,
    durationMs: number,
    silentLog: boolean = false
  ): TransmitResult {
    if (rawResponse.length < 2) {
      throw new Error('Phản hồi APDU từ thẻ không hợp lệ (< 2 bytes).');
    }
    const sw1 = rawResponse[rawResponse.length - 2];
    const sw2 = rawResponse[rawResponse.length - 1];
    const data = rawResponse.subarray(0, rawResponse.length - 2);
    const status = decodeStatusWord(sw1, sw2);

    const entry: ApduLogEntry = {
      id: `APDU-${String(this.logCounter++).padStart(4, '0')}`,
      timestamp: new Date().toISOString(),
      mode: this.mode,
      readerName,
      commandName: built.commandName,
      description: built.description,
      txHex: built.hex,
      rxDataHex: data.length > 0 ? toSpacedHex(data) : '',
      swHex: status.swHex,
      swCodeName: status.codeName,
      swMessage: status.message,
      ok: status.ok,
      durationMs,
    };

    if (!silentLog) {
      this.apduLogs.unshift(entry);
      if (this.apduLogs.length > 200) {
        this.apduLogs.length = 200;
      }
    }

    return {
      data,
      dataHex: entry.rxDataHex,
      sw1,
      sw2,
      status,
      logEntry: entry,
    };
  }

  private ensureAppletSelectedInternal(forceSelect: boolean = false, silent: boolean = false): void {
    if (this.appletSelected && !forceSelect) return;

    const selectCmd = buildSelectApplet(APPLET_AID_HEX);
    const t0 = performance.now();
    const { response, readerName } = this.transmitLowLevel(selectCmd.buffer);
    const elapsed = Math.round((performance.now() - t0) * 100) / 100;
    const res = this.recordAndParse(selectCmd, response, readerName, elapsed, silent);

    if (!res.status.ok) {
      this.appletSelected = false;
      throw new Error(res.status.message);
    }
    this.appletSelected = true;
  }

  public async execute(
    built: BuiltApdu,
    options: { skipAutoSelect?: boolean; silentLog?: boolean } = {}
  ): Promise<TransmitResult> {
    return this.enqueue(async () => {
      const isSelectCmd =
        built.buffer.length >= 2 && built.buffer[0] === 0x00 && built.buffer[1] === 0xa4;

      if (!isSelectCmd && !options.skipAutoSelect) {
        this.ensureAppletSelectedInternal(false, options.silentLog ?? false);
      }

      const t0 = performance.now();
      const { response, readerName } = this.transmitLowLevel(built.buffer);
      const elapsed = Math.round((performance.now() - t0) * 100) / 100;

      if (
        !isSelectCmd &&
        response.length === 2 &&
        (response[0] === 0x6e || (response[0] === 0x6d && built.buffer[1] <= 0x34))
      ) {
        this.ensureAppletSelectedInternal(true, options.silentLog ?? false);
        const retryStart = performance.now();
        const retry = this.transmitLowLevel(built.buffer);
        const retryElapsed = Math.round((performance.now() - retryStart) * 100) / 100;
        return this.recordAndParse(
          built,
          retry.response,
          retry.readerName,
          retryElapsed,
          options.silentLog ?? false
        );
      }

      const parsed = this.recordAndParse(
        built,
        response,
        readerName,
        elapsed,
        options.silentLog ?? false
      );
      if (isSelectCmd) {
        this.appletSelected = parsed.status.ok;
      }
      return parsed;
    });
  }

  public async executeRawHex(rawHex: string, label: string = 'RAW_APDU'): Promise<TransmitResult> {
    const buffer = fromHex(rawHex);
    const built: BuiltApdu = {
      commandName: label,
      description: 'Lệnh APDU tùy chỉnh gửi trực tiếp từ Web Inspector',
      buffer,
      hex: toSpacedHex(buffer),
    };
    return this.execute(built, { skipAutoSelect: true });
  }

  public async getReaderStatusSnapshot(silentPoll: boolean = true): Promise<ReaderStatusSnapshot> {
    return this.enqueue(async () => {
      if (this.mode === 'mock') {
        const activeSlot = this.getActiveMockSlot();
        if (!activeSlot) {
          return {
            mode: 'mock',
            driverName: 'In-Memory Multi-Card Deck Emulator',
            pcscServiceRunning: true,
            readers: ['MOCK Virtual Contact Reader 0'],
            activeReader: 'MOCK Virtual Contact Reader 0 (Khe đọc trống)',
            isJavacosReader: false,
            cardPresent: false,
            appletSelected: false,
            atr: null,
            appletAid: APPLET_AID_HEX,
            activeSlotId: null,
            cardStatus: null,
            publicPeek: null,
            lastError: 'Chưa cắm thẻ vào đầu đọc. Hãy chọn 1 thẻ trong Khay Thẻ Ảo để đút vào!',
          };
        }

        try {
          this.ensureAppletSelectedInternal(false, silentPoll);
          const stCmd = buildGetStatus();
          const stRaw = this.transmitLowLevel(stCmd.buffer);
          const stParsed = this.recordAndParse(
            stCmd,
            stRaw.response,
            stRaw.readerName,
            0.2,
            silentPoll
          );
          const cardStatus = stParsed.status.ok ? parseCardStatusBytes(stParsed.data) : null;

          let publicPeek: PublicCardPeek | null = null;
          if (cardStatus?.dataInitialized) {
            const peekCmd = buildReadData(true);
            const peekRaw = this.transmitLowLevel(peekCmd.buffer);
            const peekParsed = this.recordAndParse(
              peekCmd,
              peekRaw.response,
              peekRaw.readerName,
              0.2,
              silentPoll
            );
            if (peekParsed.status.ok) {
              publicPeek = decodePublicPeek(peekParsed.data);
            }
          }

          return {
            mode: 'mock',
            driverName: 'In-Memory Multi-Card Deck Emulator',
            pcscServiceRunning: true,
            readers: [activeSlot.simulator.getReaderName()],
            activeReader: `${activeSlot.simulator.getReaderName()} [${activeSlot.slotId}]`,
            isJavacosReader: false,
            cardPresent: true,
            appletSelected: true,
            atr: activeSlot.simulator.getAtr(),
            appletAid: APPLET_AID_HEX,
            activeSlotId: activeSlot.slotId,
            cardStatus,
            publicPeek,
            lastError: null,
          };
        } catch (err: any) {
          return {
            mode: 'mock',
            driverName: 'In-Memory Multi-Card Deck Emulator',
            pcscServiceRunning: true,
            readers: [activeSlot.simulator.getReaderName()],
            activeReader: activeSlot.simulator.getReaderName(),
            isJavacosReader: false,
            cardPresent: false,
            appletSelected: false,
            atr: null,
            appletAid: APPLET_AID_HEX,
            activeSlotId: activeSlot.slotId,
            cardStatus: null,
            publicPeek: null,
            lastError: err?.message || 'Lỗi trình giả lập thẻ.',
          };
        }
      }

      // Chế độ PC/SC thật (Windows WinSCard -> JAVACOS Virtual Contact Reader 0 -> JCIDE)
      const scan = this.winSCard.listReaders();
      if (scan.readers.length === 0) {
        this.appletSelected = false;
        return {
          mode: 'pcsc',
          driverName: 'Windows PC/SC (WinSCard Native Bridge)',
          pcscServiceRunning: scan.serviceRunning,
          readers: [],
          activeReader: null,
          isJavacosReader: false,
          cardPresent: false,
          appletSelected: false,
          atr: null,
          appletAid: APPLET_AID_HEX,
          activeSlotId: this.activeSlotId,
          cardStatus: null,
          publicPeek: null,
          lastError:
            scan.error ||
            'Chưa tìm thấy đầu đọc ảo JAVACOS. Hãy mở JCIDE -> chạy Simulator:Default (hoặc bật Mock để test nhanh).',
        };
      }

      const conn = this.winSCard.ensureConnectedToPreferredReader(scan.readers);
      const isJavacos = Boolean(conn.readerName && conn.readerName.toUpperCase().includes('JAVACOS'));

      if (!conn.connected) {
        this.appletSelected = false;
        return {
          mode: 'pcsc',
          driverName: 'Windows PC/SC (WinSCard Native Bridge)',
          pcscServiceRunning: true,
          readers: scan.readers,
          activeReader: conn.readerName,
          isJavacosReader: isJavacos,
          cardPresent: false,
          appletSelected: false,
          atr: null,
          appletAid: APPLET_AID_HEX,
          activeSlotId: this.activeSlotId,
          cardStatus: null,
          publicPeek: null,
          lastError: conn.error,
        };
      }

      if (conn.wasNewConnection) {
        this.appletSelected = false;
      }

      try {
        this.ensureAppletSelectedInternal(false, silentPoll);
        const stCmd = buildGetStatus();
        const t0 = performance.now();
        const stRaw = this.transmitLowLevel(stCmd.buffer);
        const stElapsed = Math.round((performance.now() - t0) * 100) / 100;
        const stParsed = this.recordAndParse(
          stCmd,
          stRaw.response,
          stRaw.readerName,
          stElapsed,
          silentPoll
        );
        const cardStatus = stParsed.status.ok ? parseCardStatusBytes(stParsed.data) : null;

        let publicPeek: PublicCardPeek | null = null;
        if (cardStatus?.dataInitialized) {
          const peekCmd = buildReadData(true);
          const peekRaw = this.transmitLowLevel(peekCmd.buffer);
          const peekParsed = this.recordAndParse(
            peekCmd,
            peekRaw.response,
            peekRaw.readerName,
            0.5,
            silentPoll
          );
          if (peekParsed.status.ok) {
            publicPeek = decodePublicPeek(peekParsed.data);
          }
        }

        if (!this.swappingSlot && cardStatus?.pinInitialized) {
          const activeSlot = this.getActiveMockSlot();
          if (activeSlot) {
            const activeSummary = activeSlot.simulator.toSummary(
              activeSlot.slotId,
              activeSlot.label,
              true
            );
            if (
              !activeSummary.isBlank &&
              (!publicPeek?.cardId || publicPeek.cardId === activeSummary.cardId)
            ) {
              activeSlot.simulator.syncFromRealCardState({
                pinTriesRemaining: cardStatus.pinTriesRemaining,
              });
            }
          }
        }

        return {
          mode: 'pcsc',
          driverName: 'Windows PC/SC (WinSCard Native Bridge)',
          pcscServiceRunning: true,
          readers: scan.readers,
          activeReader: conn.readerName,
          isJavacosReader: isJavacos,
          cardPresent: true,
          appletSelected: true,
          atr: conn.atr,
          appletAid: APPLET_AID_HEX,
          activeSlotId: this.activeSlotId,
          cardStatus,
          publicPeek,
          lastError: null,
        };
      } catch (err: any) {
        this.appletSelected = false;
        return {
          mode: 'pcsc',
          driverName: 'Windows PC/SC (WinSCard Native Bridge)',
          pcscServiceRunning: true,
          readers: scan.readers,
          activeReader: conn.readerName,
          isJavacosReader: isJavacos,
          cardPresent: true,
          appletSelected: false,
          atr: conn.atr,
          appletAid: APPLET_AID_HEX,
          activeSlotId: this.activeSlotId,
          cardStatus: null,
          publicPeek: null,
          lastError: err?.message || 'Chưa nạp hoặc chưa cài đặt Applet 112233445501 trên JCIDE.',
        };
      }
    });
  }
}

export const pcscBridge = new PcscBridge();
