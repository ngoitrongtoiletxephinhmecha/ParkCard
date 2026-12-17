import React, { useState } from 'react';
import { Plus, LogOut, Trash2, Layers, Lock, CheckCircle2, Sparkles } from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { Button } from '../ui';

interface CardDeckBarProps {
  allowDelete?: boolean;
  compact?: boolean;
}

const TIER_STRIPE: Record<number, { bar: string; pill: string }> = {
  1: { bar: 'from-sky-500 to-blue-600', pill: 'bg-sky-50 text-sky-700 border-sky-200' },
  2: { bar: 'from-slate-500 to-slate-700', pill: 'bg-slate-100 text-slate-700 border-slate-200' },
  3: { bar: 'from-amber-400 to-orange-500', pill: 'bg-amber-50 text-amber-800 border-amber-200' },
  4: { bar: 'from-fuchsia-500 to-indigo-600', pill: 'bg-violet-50 text-violet-700 border-violet-200' },
};

export const CardDeckBar: React.FC<CardDeckBarProps> = ({ allowDelete = false, compact = false }) => {
  const { authSession, cardDeck, reader, insertDeckSlot, createBlankDeckSlot, ejectDeckSlot, deleteDeckSlot } =
    useCardContext();
  const [busy, setBusy] = useState(false);

  if (!cardDeck || reader?.mode !== 'mock') return null;
  const isAdmin = authSession?.role === 'ADMIN';

  const canDelete = isAdmin && allowDelete && cardDeck.slots.length > 1;

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel overflow-hidden" aria-label="Khay thẻ ảo">
      <header
        className={`flex flex-wrap items-center justify-between gap-3 ${
          compact ? 'px-4 py-3' : 'px-6 py-4'
        } border-b border-slate-100 bg-slate-50/60`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-ink">Khay thẻ thông minh</h2>
              <span className="inline-flex items-center h-5 px-2 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold tabular">
                {cardDeck.slots.length} thẻ
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Bấm chọn một thẻ để đưa vào đầu đọc

            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {reader?.mode === 'mock' && cardDeck.activeSlotId && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => handleAction(ejectDeckSlot)}
              icon={<LogOut className="w-4 h-4" />}
            >
              Rút thẻ
            </Button>
          )}
          {isAdmin && <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => handleAction(() => createBlankDeckSlot(true))}
            icon={<Plus className="w-4 h-4 text-indigo-600" />}
          >
            Thêm phôi thẻ trắng
          </Button>}
        </div>
      </header>

      <div className={`${compact ? 'p-3' : 'p-4 sm:p-5'} bg-slate-50/40`}>
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {cardDeck.slots.map((slot) => {
            const active = slot.isActiveInReader;
            const tierStyle = TIER_STRIPE[slot.tier] || TIER_STRIPE[1];

            return (
              <li key={slot.slotId} className="relative flex">
                <button
                  type="button"
                  disabled={busy || active}
                  aria-pressed={active}
                  onClick={() => handleAction(() => insertDeckSlot(slot.slotId))}
                  className={`group relative w-full rounded-xl overflow-hidden text-left transition-all duration-150 flex flex-col justify-between ${
                    slot.isBlank
                      ? active
                        ? 'border-2 border-indigo-500 bg-indigo-50/50 shadow-md'
                        : 'border-2 border-dashed border-slate-300 bg-white hover:border-indigo-400 hover:bg-indigo-50/20'
                      : slot.pinLocked
                        ? active
                          ? 'border-2 border-rose-500 bg-rose-50/40 shadow-md ring-2 ring-rose-500/15'
                          : 'border border-rose-200 bg-rose-50/25 hover:border-rose-400 hover:shadow-sm'
                        : active
                          ? 'border-2 border-indigo-600 bg-indigo-50/45 shadow-[0_4px_16px_-4px_rgba(79,70,229,0.22)]'
                          : 'border border-slate-200/95 bg-white hover:border-indigo-300 hover:shadow-md'
                  } disabled:cursor-default`}
                >
                  {/* Dải màu hạng thẻ trên đỉnh mỗi thẻ mini */}
                  {!slot.isBlank && (
                    <div
                      className={`h-1.5 w-full bg-gradient-to-r ${
                        slot.pinLocked ? 'from-rose-500 to-red-600' : tierStyle.bar
                      }`}
                    />
                  )}

                  <div className={`p-3.5 flex-1 flex flex-col justify-between gap-2.5 ${canDelete ? 'pr-10' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {/* Mô phỏng Chip đồng ISO-7816 mini */}
                        {slot.isBlank ? (
                          <span className="w-6 h-4 rounded-[4px] border border-dashed border-slate-400 bg-slate-100 shrink-0" />
                        ) : (
                          <span className="w-6 h-4 rounded-[4px] bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-500 border border-amber-500/60 shadow-inner shrink-0" />
                        )}
                        <span className="font-mono text-xs font-semibold text-slate-500">{slot.slotId}</span>
                      </div>

                      {active && slot.pinLocked ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-semibold">
                          <Lock className="w-3 h-3" /> Đang cắm · Khoá PIN
                        </span>
                      ) : active ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-xs font-semibold shadow-sm">
                          <CheckCircle2 className="w-3 h-3" /> Trong đầu đọc
                        </span>
                      ) : slot.pinLocked ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-xs font-semibold">
                          <Lock className="w-3 h-3" /> Đã khoá PIN
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-slate-400 group-hover:text-indigo-600 transition-colors">
                          Cắm vào đọc →
                        </span>
                      )}
                    </div>

                    {slot.isBlank ? (
                      <div>
                        <div className="text-sm font-semibold text-slate-700 truncate flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span>{slot.label}</span>
                        </div>
                        <div className="mt-1 text-xs text-slate-500 truncate">
                          Chưa phát hành · EEPROM 128 byte trống
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="text-sm font-bold text-ink truncate">{isAdmin ? slot.fullName : slot.label}</div>
                        <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1.5 min-w-0 truncate">
                            <span className="font-mono text-slate-500">{slot.cardId}</span>
                            <span
                              className={`px-1.5 py-0.2 rounded border text-[11px] font-semibold ${tierStyle.pill}`}
                            >
                              {slot.tierName}
                            </span>
                          </span>
                          <span className="font-bold text-emerald-700 tabular shrink-0">
                            {isAdmin ? slot.balance.toLocaleString('vi-VN') + ' ₫' : '••••'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </button>

                {canDelete && (
                  <button
                    type="button"
                    aria-label={`Xoá ${slot.slotId} khỏi khay`}
                    title="Xoá khỏi khay"
                    onClick={() => handleAction(() => deleteDeckSlot(slot.slotId))}
                    className="absolute top-3 right-2 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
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
