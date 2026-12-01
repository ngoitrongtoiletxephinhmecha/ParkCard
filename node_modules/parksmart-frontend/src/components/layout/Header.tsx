import React, { useState } from 'react';
import {
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Lock,
  Cpu,
  TerminalSquare,
  WifiOff,
  LogOut,
  Layers,
} from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { api } from '../../services/api';
import { CardDeckBar } from '../card/CardDeckBar';

export const Header: React.FC = () => {
  const {
    authSession,
    logoutSession,
    reader,
    cardDeck,
    backendOnline,
    unlockedCard,
    refreshReaderAndLogs,
    switchMode,
    setDrawerOpen,
    setInspectorTab,
    notify,
  } = useCardContext();
  const [busy, setBusy] = useState(false);
  const [deckOpen, setDeckOpen] = useState(false);

  const isAdmin = authSession?.role === 'ADMIN';
  const mode = reader?.mode || 'pcsc';
  const cardStatus = reader?.cardStatus;
  const isLocked = Boolean(cardStatus?.pinLocked);
  const tries = cardStatus?.pinTriesRemaining ?? 3;

  const handleReconnect = async () => {
    setBusy(true);
    try {
      const res = await api.connectApplet();
      await refreshReaderAndLogs(true);
      notify('success', res.message);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('error', 'Kết nối thẻ chưa thành công', err?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="sticky top-0 z-20 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-6 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Cụm trạng thái đầu đọc & thẻ đang cắm */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!backendOnline ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
              <WifiOff className="w-3.5 h-3.5" />
              Mất kết nối Backend (:3001)
            </div>
          ) : reader?.cardPresent && reader?.appletSelected ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <Radio className="w-3.5 h-3.5" />
              <span className="truncate max-w-[240px]">
                {reader.activeReader || 'Đầu đọc đã kết nối'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-medium">
              <Cpu className="w-3.5 h-3.5" />
              <span className="truncate max-w-[280px]">
                {reader?.activeReader
                  ? `${reader.activeReader} (Chờ Applet)`
                  : 'Chưa thấy đầu đọc JAVACOS'}
              </span>
            </div>
          )}

          {reader?.cardPresent && cardStatus && (
            <div className="flex items-center gap-2 text-xs">
              {reader.publicPeek?.isFormatted ? (
                <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-cyan-300">
                  {reader.publicPeek.cardId} • {reader.publicPeek.tierName}
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-400">
                  Thẻ trắng
                </span>
              )}

              {isLocked ? (
                <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-300 font-semibold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  KHÓA PIN (0/3)
                </span>
              ) : cardStatus.pinValidated ? (
                <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  <Unlock className="w-3.5 h-3.5" />
                  PIN Mở ({tries}/3)
                  {unlockedCard?.profile.fullName ? ` • ${unlockedCard.profile.fullName}` : ''}
                </span>
              ) : (
                <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  PIN đóng ({tries}/3)
                </span>
              )}
            </div>
          )}
        </div>

        {/* Cụm bên phải: Công cụ Kỹ thuật (Chỉ ADMIN) + Nút Đổi Vai Trò / Đăng Xuất */}
        <div className="flex items-center gap-2">
          {isAdmin && (
            <>
              <div className="inline-flex rounded-xl bg-slate-900 p-1 border border-slate-800">
                <button
                  onClick={() => switchMode('pcsc')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    mode === 'pcsc'
                      ? 'bg-cyan-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  PC/SC
                </button>
                <button
                  onClick={() => switchMode('mock')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    mode === 'mock'
                      ? 'bg-violet-500 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Mock
                </button>
              </div>

              <button
                onClick={handleReconnect}
                disabled={busy}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin text-cyan-400' : ''}`} />
                SELECT
              </button>

              <button
                onClick={() => setDeckOpen((o) => !o)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition ${
                  deckOpen
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-300'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Khay Thẻ ({cardDeck?.slots.length ?? 0})
              </button>

              <button
                onClick={() => {
                  setInspectorTab('apdu');
                  setDrawerOpen(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-xs font-semibold text-cyan-300 transition"
              >
                <TerminalSquare className="w-3.5 h-3.5" />
                APDU Inspector
              </button>
            </>
          )}

          <button
            onClick={logoutSession}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-200 transition"
            title="Đăng xuất và quay về màn hình chọn Cổng Du Khách (USER) / Quản Trị (ADMIN)"
          >
            <LogOut className="w-3.5 h-3.5" />
            Đổi Vai Trò / Đăng Xuất
          </button>
        </div>
      </div>

      {isAdmin && deckOpen && (
        <div className="mt-3">
          <CardDeckBar allowDelete compact />
        </div>
      )}

      {isAdmin && backendOnline && mode === 'pcsc' && !reader?.cardPresent && reader?.lastError && (
        <div className="mt-2 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2 text-xs text-amber-200">
          <span className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            {reader.lastError}
          </span>
          <button
            onClick={() => switchMode('mock')}
            className="shrink-0 underline font-semibold text-amber-300 hover:text-white"
          >
            Dùng thử ngay với Mock Mode →
          </button>
        </div>
      )}
    </header>
  );
};
