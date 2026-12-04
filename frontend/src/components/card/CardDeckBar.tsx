import React, { useState } from 'react';
import { Plus, LogOut, Trash2 } from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { Button, Dot } from '../ui';

interface CardDeckBarProps {
  allowDelete?: boolean;
  compact?: boolean;
}

export const CardDeckBar: React.FC<CardDeckBarProps> = ({ allowDelete = false, compact = false }) => {
  const { cardDeck, reader, insertDeckSlot, createBlankDeckSlot, ejectDeckSlot, deleteDeckSlot } =
    useCardContext();
  const [busy, setBusy] = useState(false);

  if (!cardDeck) return null;

  const canDelete = allowDelete && cardDeck.slots.length > 1;
  const padHeader = compact ? 'px-4 py-3' : 'px-6 py-4';
  const padSlot = compact ? 'px-4 py-3.5' : 'px-6 py-4';

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel overflow-hidden" aria-label="Khay thẻ">
      <header className={`flex flex-wrap items-center justify-between gap-3 ${padHeader} border-b border-line`}>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <h2 className={`${compact ? 'text-sm' : 'text-base'} font-medium text-ink`}>Khay thẻ ảo</h2>
            <span className="text-xs text-stone-500 tabular">{cardDeck.slots.length} thẻ</span>
          </div>
          <p className={`mt-0.5 ${compact ? 'text-xs' : 'text-sm'} text-stone-500`}>
            Chọn một thẻ để đưa vào đầu đọc{reader?.mode === 'pcsc' ? ' · tự động đồng bộ với JCIDE' : ''}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {reader?.mode === 'mock' && cardDeck.activeSlotId && (
            <Button
              size={compact ? 'sm' : 'md'}
              disabled={busy}
              onClick={() => handleAction(ejectDeckSlot)}
              icon={<LogOut className="w-4 h-4" />}
            >
              Rút thẻ
            </Button>
          )}
          <Button
            size={compact ? 'sm' : 'md'}
            disabled={busy}
            onClick={() => handleAction(() => createBlankDeckSlot(true))}
            icon={<Plus className="w-4 h-4" />}
          >
            Thêm thẻ trắng
          </Button>
        </div>
      </header>

      <div className="overflow-hidden bg-ground">
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 -mr-px -mb-px">
          {cardDeck.slots.map((slot) => {
            const active = slot.isActiveInReader;
            return (
              <li key={slot.slotId} className="relative bg-white border-r border-b border-line">
                <button
                  type="button"
                  disabled={busy || active}
                  aria-pressed={active}
                  onClick={() => handleAction(() => insertDeckSlot(slot.slotId))}
                  className={`w-full h-full flex flex-col justify-between text-left ${padSlot} transition-colors disabled:cursor-default ${
                    active ? 'bg-action-soft' : 'hover:bg-ground'
                  }`}
                >
                  <div className={`flex items-center justify-between gap-2 text-xs ${canDelete ? 'pr-8' : ''}`}>
                    <span className="font-mono text-stone-500">{slot.slotId}</span>
                    {active && slot.pinLocked ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                        <Dot tone="error" /> Trong đầu đọc · Đã khoá PIN
                      </span>
                    ) : active ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                        <Dot tone="info" /> Trong đầu đọc
                      </span>
                    ) : slot.pinLocked ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                        <Dot tone="error" /> Đã khoá PIN
                      </span>
                    ) : (
                      <span className="text-stone-400">Bấm để cắm thẻ</span>
                    )}
                  </div>

                  <div className="mt-2 min-w-0">
                    {slot.isBlank ? (
                      <>
                        <div className="text-sm font-medium text-ink truncate">{slot.label}</div>
                        <div className="mt-0.5 text-xs text-stone-500 truncate">
                          Chưa phát hành · sẵn sàng ghi 128 byte
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-sm font-medium text-ink truncate">{slot.fullName}</div>
                        <div className="mt-0.5 text-xs text-stone-500 truncate">
                          <span className="font-mono text-stone-600">{slot.cardId}</span> · {slot.tierName} ·{' '}
                          <span className="tabular text-ink font-medium">
                            {slot.balance.toLocaleString('vi-VN')} ₫
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </button>
                {canDelete && (
                  <button
                    type="button"
                    aria-label={`Xoá ${slot.slotId} khỏi khay`}
                    title="Xoá khỏi khay"
                    onClick={() => handleAction(() => deleteDeckSlot(slot.slotId))}
                    className="absolute top-2.5 right-2.5 w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};
