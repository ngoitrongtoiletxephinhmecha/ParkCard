import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../services/api';
import {
  ApduLogEntry,
  AuthSession,
  CardDeckOverview,
  CardDesignConfig,
  CardMode,
  FullCardPayload,
  ReaderStatusSnapshot,
} from '../types/parksmart';

export interface ToastNotice {
  id: number;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  detail?: string;
}

interface CardContextValue {
  authSession: AuthSession | null;
  authInitializing: boolean;
  loginAsAdmin: (username: string, password: string) => Promise<void>;
  finishFirstPin: (oldPin: string, newPin: string) => Promise<void>;
  loginAsUserCard: (pin: string) => Promise<void>;
  logoutSession: () => Promise<void>;
  reader: ReaderStatusSnapshot | null;
  cardDeck: CardDeckOverview | null;
  insertDeckSlot: (slotId: string) => Promise<void>;
  createBlankDeckSlot: (autoInsert?: boolean) => Promise<void>;
  ejectDeckSlot: () => Promise<void>;
  deleteDeckSlot: (slotId: string) => Promise<void>;
  backendOnline: boolean;
  unlockedCard: FullCardPayload | null;
  setUnlockedCard: React.Dispatch<React.SetStateAction<FullCardPayload | null>>;
  draftDesign: CardDesignConfig;
  setDraftDesign: React.Dispatch<React.SetStateAction<CardDesignConfig>>;
  apduLogs: ApduLogEntry[];
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  inspectorTab: 'apdu' | 'memory';
  setInspectorTab: (tab: 'apdu' | 'memory') => void;
  refreshReaderAndLogs: (verbose?: boolean) => Promise<void>;
  switchMode: (mode: CardMode) => Promise<void>;
  notify: (type: ToastNotice['type'], title: string, detail?: string) => void;
  toasts: ToastNotice[];
  dismissToast: (id: number) => void;
}

const DEFAULT_DESIGN: CardDesignConfig = {
  cardId: 'PK-20261216-0001',
  themeId: 3,
  parkSubtitle: 'WONDERLAND RESORT & THEME PARK',
  customTagline: 'SMART ACCESS • E-WALLET • REWARDS',
  patternStyle: 'aurora',
  showChip: true,
  showContactless: true,
  showQrBack: true,
  holoFinish: true,
  showAvatar: true,
  avatarDataUrl: null,
  imageLayout: {
    mode: 'badge',
    posX: 84,
    posY: 50,
    size: 'md',
    shape: 'rounded',
    overlayDim: 38,
  },
};

const CardContext = createContext<CardContextValue | undefined>(undefined);

export const CardProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [authInitializing, setAuthInitializing] = useState<boolean>(true);
  const [reader, setReader] = useState<ReaderStatusSnapshot | null>(null);
  const [cardDeck, setCardDeck] = useState<CardDeckOverview | null>(null);
  const [backendOnline, setBackendOnline] = useState<boolean>(true);
  const [unlockedCard, setUnlockedCard] = useState<FullCardPayload | null>(null);
  const [draftDesign, setDraftDesign] = useState<CardDesignConfig>(DEFAULT_DESIGN);
  const [apduLogs, setApduLogs] = useState<ApduLogEntry[]>([]);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [inspectorTab, setInspectorTab] = useState<'apdu' | 'memory'>('apdu');
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastNotice['type'], title: string, detail?: string) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [{ id, type, title, detail }, ...prev.slice(0, 3)]);
      setTimeout(() => dismissToast(id), 5000);
    },
    [dismissToast],
  );

  // Khôi phục phiên đăng nhập khi F5 trình duyệt
  useEffect(() => {
    const initAuth = async () => {
      const existingToken = getStoredToken();
      if (!existingToken) {
        setAuthInitializing(false);
        return;
      }
      try {
        const meRes = await api.getMe();
        setAuthSession(meRes.session);
        if (meRes.session.role === 'USER' && !meRes.session.mustChangePin) {
          try {
            const dataRes = await api.readCardData();
            setUnlockedCard(dataRes.data);
          } catch {
            // Nếu thẻ chưa mở phiên PIN (VD vừa đổi mode), buộc đăng nhập lại bằng PIN
            setStoredToken(null);
            setAuthSession(null);
          }
        }
      } catch {
        setStoredToken(null);
        setAuthSession(null);
      } finally {
        setAuthInitializing(false);
      }
    };
    initAuth();
  }, []);

  const refreshReaderAndLogs = useCallback(
    async (verbose = false) => {
      try {
        const [statusRes, deckRes] = await Promise.all([
          api.getReaderStatus(verbose),
          authSession?.mustChangePin ? Promise.resolve(null) : api.getCardDeck(),
        ]);
        setBackendOnline(true);
        const currentId = statusRes.data.publicPeek?.cardId;
        if (authSession?.role === 'USER' && authSession.cardId !== currentId) {
          setStoredToken(null);
          setAuthSession(null);
          setUnlockedCard(null);
          setDrawerOpen(false);
        }
        setReader(statusRes.data);
        if (deckRes) setCardDeck(deckRes.data);

        // Chỉ gọi API lấy nhật ký APDU khi đang đăng nhập với quyền ADMIN
        if (authSession?.role === 'ADMIN' && getStoredToken()) {
          const logsRes = await api.getApduLogs();
          setApduLogs(logsRes.data);
        } else {
          setApduLogs([]);
        }

        if (!statusRes.data.cardPresent || !statusRes.data.cardStatus?.pinValidated) {
          setUnlockedCard((prev) => (prev && !statusRes.data.cardStatus?.pinValidated ? null : prev));
        }
      } catch {
        setBackendOnline(false);
      }
    },
    [authSession],
  );

  const insertDeckSlot = useCallback(
    async (slotId: string) => {
      try {
        const res = await api.insertCardSlot(slotId);
        setCardDeck(res.data.deck);
        setReader(res.data.readerStatus);
        setUnlockedCard(null);
        if (authSession?.role === 'ADMIN' && getStoredToken()) {
          const logs = await api.getApduLogs();
          setApduLogs(logs.data);
        }
        notify('info', res.message);
      } catch (err: any) {
        notify('error', 'Không thể đút thẻ vào đầu đọc', err?.message);
      }
    },
    [authSession, notify],
  );

  const createBlankDeckSlot = useCallback(
    async (autoInsert = true) => {
      try {
        const res = await api.createBlankCardSlot(autoInsert);
        setCardDeck(res.data.deck);
        setReader(res.data.readerStatus);
        if (autoInsert) {
          setUnlockedCard(null);
        }
        notify('success', res.message);
      } catch (err: any) {
        notify('error', 'Không thể tạo phôi thẻ trắng mới', err?.message);
      }
    },
    [notify],
  );

  const ejectDeckSlot = useCallback(async () => {
    try {
      const res = await api.ejectCardSlot();
      setCardDeck(res.data.deck);
      setReader(res.data.readerStatus);
      setUnlockedCard(null);
      notify('info', res.message);
    } catch (err: any) {
      notify('error', 'Không thể rút thẻ', err?.message);
    }
  }, [notify]);

  const deleteDeckSlot = useCallback(
    async (slotId: string) => {
      try {
        const res = await api.deleteCardSlot(slotId);
        setCardDeck(res.data.deck);
        setReader(res.data.readerStatus);
        setUnlockedCard(null);
        notify('info', res.message);
      } catch (err: any) {
        notify('error', 'Không thể xóa phôi thẻ', err?.message);
      }
    },
    [notify],
  );

  const loginAsAdmin = useCallback(
    async (username: string, password: string) => {
      const res = await api.adminLogin(username, password);
      setStoredToken(res.token);
      setAuthSession(res.session);
      notify('success', res.message);
      const logsRes = await api.getApduLogs();
      setApduLogs(logsRes.data);
    },
    [notify],
  );

  const loginAsUserCard = useCallback(
    async (pin: string) => {
      const res = await api.userCardLogin(pin);
      setStoredToken(res.token);
      setAuthSession(res.session);
      setUnlockedCard(res.cardData);
      const statusRes = await api.getReaderStatus(false);
      setReader(statusRes.data);
      notify('success', res.message);
    },
    [notify],
  );

  const logoutSession = useCallback(async () => {
    try {
      await api.logoutSession();
    } catch {
      // Ignore network errors on logout
    }
    setStoredToken(null);
    setAuthSession(null);
    setUnlockedCard(null);
    setDrawerOpen(false);
    setApduLogs([]);
    await refreshReaderAndLogs(false);
    notify('info', 'Đã đăng xuất và khóa phiên thẻ an toàn.');
  }, [notify, refreshReaderAndLogs]);

  const switchMode = useCallback(
    async (mode: CardMode) => {
      try {
        const res = await api.setCardMode(mode);
        setReader(res.data);
        setUnlockedCard(null);
        if (authSession?.role === 'ADMIN' && getStoredToken()) {
          const logs = await api.getApduLogs();
          setApduLogs(logs.data);
        }
        notify('info', res.message);
      } catch (err: any) {
        notify('error', 'Không thể chuyển chế độ thẻ', err?.message);
      }
    },
    [authSession, notify],
  );

  useEffect(() => {
    if (authInitializing) return;
    refreshReaderAndLogs(false);
    const timer = setInterval(() => {
      refreshReaderAndLogs(false);
    }, 3500);
    return () => clearInterval(timer);
  }, [authInitializing, refreshReaderAndLogs]);

  useEffect(() => {
    if (unlockedCard?.design) {
      setDraftDesign(unlockedCard.design);
    }
  }, [unlockedCard]);

  return (
    <CardContext.Provider
      value={{
        authSession,
        authInitializing,
        loginAsAdmin,
        loginAsUserCard,
        finishFirstPin: async (oldPin, newPin) => {
          const res = await api.changePin(oldPin, newPin);
          if (!res.session || !res.token) throw new Error('Cần đăng nhập lại.');
          setStoredToken(res.token);
          setAuthSession(res.session);
          const card = await api.readCardData();
          setUnlockedCard(card.data);
        },
        logoutSession,
        reader,
        cardDeck,
        insertDeckSlot,
        createBlankDeckSlot,
        ejectDeckSlot,
        deleteDeckSlot,
        backendOnline,
        unlockedCard,
        setUnlockedCard,
        draftDesign,
        setDraftDesign,
        apduLogs,
        drawerOpen,
        setDrawerOpen,
        inspectorTab,
        setInspectorTab,
        refreshReaderAndLogs,
        switchMode,
        notify,
        toasts,
        dismissToast,
      }}
    >
      {children}
    </CardContext.Provider>
  );
};

export function useCardContext(): CardContextValue {
  const ctx = useContext(CardContext);
  if (!ctx) {
    throw new Error('useCardContext must be used inside CardProvider');
  }
  return ctx;
}
