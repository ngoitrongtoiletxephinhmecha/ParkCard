import React, { useState } from 'react';
import { Menu, RefreshCw, Layers, Terminal } from 'lucide-react';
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
        className={`px-3 rounded-md text-xs font-medium transition-colors ${
          mode === id ? 'bg-ink text-white' : 'text-stone-600 hover:text-ink'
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
    <header className="sticky top-0 z-20 bg-white border-b border-line">
      <div className="h-16 px-4 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMenu}
            className="lg:hidden w-10 h-10 -ml-2 rounded-lg flex items-center justify-center text-stone-600 hover:text-ink hover:bg-ground-alt"
            aria-label="Mở menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Trạng thái đầu đọc */}
          <div className="flex items-center gap-2 min-w-0 text-sm">
            {!backendOnline ? (
              <>
                <Dot tone="error" />
                <span className="text-ink">Mất kết nối máy chủ</span>
              </>
            ) : reader?.cardPresent && reader?.appletSelected ? (
              <>
                <Dot tone="ok" />
                <span className="text-ink truncate max-w-[220px]" title={reader.activeReader ?? undefined}>
                  {readerName || 'Đầu đọc đã kết nối'}
                </span>
              </>
            ) : (
              <>
                <Dot tone="warn" />
                <span className="text-ink truncate max-w-[220px]">
                  {readerName ? `${readerName}: chờ applet` : 'Chưa có đầu đọc'}
                </span>
              </>
            )}
          </div>

          {reader?.cardPresent && cardStatus && (
            <div className="hidden md:flex items-center gap-2 pl-3 border-l border-line">
              <span className="text-sm font-mono text-ink">
                {reader.publicPeek?.isFormatted ? reader.publicPeek.cardId : 'Thẻ trắng'}
              </span>
              {isLocked ? (
                <StatusBadge tone="error">PIN bị khoá</StatusBadge>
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
              onClick={handleReconnect}
              loading={busy}
              icon={<RefreshCw className="w-4 h-4" />}
              className="hidden md:inline-flex"
              title="Gửi lệnh SELECT applet"
            >
              Kết nối lại
            </Button>
            <Button
              onClick={() => setDeckOpen((o) => !o)}
              aria-expanded={deckOpen}
              icon={<Layers className="w-4 h-4" />}
              className={deckOpen ? 'bg-ground-alt border-stone-400' : ''}
            >
              <span className="hidden sm:inline">Khay thẻ</span>
              <span className="tabular text-stone-500">{cardDeck?.slots.length ?? 0}</span>
            </Button>
            <Button
              onClick={() => {
                setInspectorTab('apdu');
                setDrawerOpen(true);
              }}
              icon={<Terminal className="w-4 h-4" />}
              aria-label="Mở nhật ký APDU"
            >
              <span className="hidden sm:inline">APDU</span>
            </Button>
          </div>
        )}
      </div>

      {isAdmin && deckOpen && (
        <div className="px-4 lg:px-8 pb-4">
          <CardDeckBar allowDelete compact />
        </div>
      )}

      {isAdmin && backendOnline && mode === 'pcsc' && !reader?.cardPresent && reader?.lastError && (
        <div className="px-4 lg:px-8 py-3 border-t border-line bg-ground-alt flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2 text-ink">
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
