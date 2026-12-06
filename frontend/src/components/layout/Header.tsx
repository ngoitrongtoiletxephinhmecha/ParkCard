import React, { useState } from 'react';
import { Menu, RefreshCw, Layers, Terminal, Cpu } from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { api } from '../../services/api';
import { CardDeckBar } from '../card/CardDeckBar';
import { Button, Dot, StatusBadge } from '../ui';

export const ModeSwitch: React.FC<{
  mode: string;
  onChange: (m: 'pcsc' | 'mock') => void;
}> = ({ mode, onChange }) => (
  <div className="segmented" role="group" aria-label="Chế độ đầu đọc">
    {(
      [
        ['pcsc', 'PC/SC'],
        ['mock', 'Mock'],
      ] as const
    ).map(([id, label]) => (
      <button
        key={id}
        type="button"
        onClick={() => onChange(id)}
        aria-pressed={mode === id}
        className={`px-3 rounded-lg text-xs font-semibold transition-all ${
          mode === id
            ? 'bg-white text-indigo-700 shadow-sm border border-slate-200/80'
            : 'text-slate-600 hover:text-ink'
        }`}
      >
        {label}
      </button>
    ))}
  </div>
);

export const Header: React.FC<{ onOpenMenu: () => void }> = ({ onOpenMenu }) => {
  const {
    authSession,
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
  const readerName = (reader?.activeReader || '').replace(/\s*\[.*\]\s*$/, '');

  const handleReconnect = async () => {
    setBusy(true);
    try {
      const res = await api.connectApplet();
      await refreshReaderAndLogs(true);
      notify('success', res.message);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('error', 'Chưa kết nối được thẻ', err?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/90">
      <div className="h-16 px-4 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMenu}
            className="lg:hidden w-10 h-10 -ml-2 rounded-xl flex items-center justify-center text-slate-600 hover:text-ink hover:bg-slate-100"
            aria-label="Mở menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {!backendOnline ? (
            <StatusBadge tone="error">Mất kết nối máy chủ</StatusBadge>
          ) : reader?.cardPresent && reader?.appletSelected ? (
            <StatusBadge tone="ok">
              <Cpu className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="truncate max-w-[220px]" title={reader.activeReader ?? undefined}>
                {readerName || 'Đầu đọc đã kết nối'}
              </span>
            </StatusBadge>
          ) : (
            <StatusBadge tone="warn">
              <span className="truncate max-w-[220px]">
                {readerName ? `${readerName}: chờ thẻ` : 'Chưa có đầu đọc'}
              </span>
            </StatusBadge>
          )}

          {reader?.cardPresent && cardStatus && (
            <div className="hidden md:flex items-center gap-2 pl-3 border-l border-slate-200">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-mono text-xs font-semibold text-ink">
                {reader.publicPeek?.isFormatted ? reader.publicPeek.cardId : 'Thẻ trắng'}
              </span>
              {isLocked ? (
                <StatusBadge tone="error">Đã khoá PIN (6983)</StatusBadge>
              ) : cardStatus.pinValidated ? (
                <StatusBadge tone="ok">
                  Đã mở PIN{unlockedCard?.profile.fullName ? ` · ${unlockedCard.profile.fullName}` : ''}
                </StatusBadge>
              ) : (
                <StatusBadge tone="neutral">PIN đóng · còn {tries}/3 lượt</StatusBadge>
              )}
            </div>
          )}
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <ModeSwitch mode={mode} onChange={switchMode} />
            </div>
            <Button
              size="sm"
              onClick={handleReconnect}
              loading={busy}
              icon={<RefreshCw className="w-4 h-4" />}
              className="hidden md:inline-flex"
              title="Gửi lệnh SELECT applet"
            >
              Kết nối lại
            </Button>
            <Button
              size="sm"
              onClick={() => setDeckOpen((o) => !o)}
              aria-expanded={deckOpen}
              icon={<Layers className="w-4 h-4 text-indigo-600" />}
              className={deckOpen ? 'border-indigo-300 bg-indigo-50/70 text-indigo-700' : ''}
            >
              <span className="hidden sm:inline">Khay thẻ</span>
              <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-xs tabular">
                {cardDeck?.slots.length ?? 0}
              </span>
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setInspectorTab('apdu');
                setDrawerOpen(true);
              }}
              icon={<Terminal className="w-4 h-4 text-slate-600" />}
              aria-label="Mở nhật ký APDU"
            >
              <span className="hidden sm:inline">APDU</span>
            </Button>
          </div>
        )}
      </div>

      {isAdmin && deckOpen && (
        <div className="px-4 lg:px-8 pb-4 pt-1 bg-slate-50/60 border-t border-slate-100">
          <CardDeckBar allowDelete compact />
        </div>
      )}

      {isAdmin && backendOnline && mode === 'pcsc' && !reader?.cardPresent && reader?.lastError && (
        <div className="px-4 lg:px-8 py-2.5 border-t border-amber-200/80 bg-amber-50/70 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2 text-amber-900 font-medium">
            <Dot tone="warn" />
            {reader.lastError}
          </span>
          <button type="button" onClick={() => switchMode('mock')} className="link text-sm">
            Chuyển sang chế độ Mock
          </button>
        </div>
      )}
    </header>
  );
};
