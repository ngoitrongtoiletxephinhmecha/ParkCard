import React, { useState } from 'react';
import { Plus, LogOut, Trash2 } from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { Button, Dot } from '../ui';

interface CardDeckBarProps {
  allowDelete?: boolean;
  compact?: boolean;
}

export const CardDeckBar: React.FC<CardDeckBarProps> = ({ allowDelete = false }) => {
  const { cardDeck, reader, insertDeckSlot, createBlankDeckSlot, ejectDeckSlot, deleteDeckSlot } =
    useCardContext();
  const [busy, setBusy] = useState(false);

  if (!cardDeck) return null;

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-label="Khay thẻ">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-line">
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-ink">Khay thẻ ({cardDeck.slots.length})</h2>
          <p className="text-xs text-stone-500">
            Chọn một thẻ để đặt vào đầu đọc
            {reader?.mode === 'pcsc' ? ' · đồng bộ với JCIDE' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {reader?.mode === 'mock' && cardDeck.activeSlotId && (
            <Button size="sm" disabled={busy} onClick={() => handleAction(ejectDeckSlot)} icon={<LogOut className="w-4 h-4" />}>
              Rút thẻ
            </Button>
          )}
          <Button
            size="sm"
            disabled={busy}
            onClick={() => handleAction(() => createBlankDeckSlot(true))}
            icon={<Plus className="w-4 h-4" />}
          >
            Thêm thẻ trắng
          </Button>
        </div>
      </header>

      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-px bg-line">
        {cardDeck.slots.map((slot) => {
          const active = slot.isActiveInReader;
          return (
            <li key={slot.slotId} className="relative bg-white">
              <button
                type="button"
                disabled={busy || active}
                aria-pressed={active}
                onClick={() => handleAction(() => insertDeckSlot(slot.slotId))}
                className={`w-full h-full text-left px-4 py-3 transition-colors disabled:cursor-default ${
                  active ? 'bg-action-soft' : 'hover:bg-ground'
                }`}
              >
                <div className="flex items-center gap-2 text-xs text-stone-500">
                  <span className="font-mono">{slot.slotId}</span>
                  {active && (
                    <span className="flex items-center gap-1 text-ink font-medium">
                      <Dot tone="info" /> Trong đầu đọc
                    </span>
                  )}
                  {slot.pinLocked && (
                    <span className="flex items-center gap-1 text-ink font-medium">
                      <Dot tone="error" /> PIN bị khoá
                    </span>
                  )}
                </div>
                {slot.isBlank ? (
                  <div className="mt-1 text-sm text-ink">{slot.label} · chưa phát hành</div>
                ) : (
                  <>
                    <div className="mt-1 text-sm font-medium text-ink truncate pr-8">{slot.fullName}</div>
                    <div className="text-xs text-stone-500 truncate">
                      <span className="font-mono">{slot.cardId}</span> · {slot.tierName} ·{' '}
                      <span className="tabular">{slot.balance.toLocaleString('vi-VN')} ₫</span>
                    </div>
                  </>
                )}
              </button>
              {allowDelete && cardDeck.slots.length > 1 && (
                <button
                  type="button"
                  aria-label={`Xoá ${slot.slotId} khỏi khay`}
                  title="Xoá khỏi khay"
                  onClick={() => handleAction(() => deleteDeckSlot(slot.slotId))}
                  className="absolute top-2 right-2 w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
