import React, { useState } from 'react';
import {
  Layers,
  Plus,
  LogOut,
  CreditCard,
  ShieldAlert,
  Sparkles,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import { useCardContext } from '../../context/CardContext';

interface CardDeckBarProps {
  allowDelete?: boolean;
  compact?: boolean;
}

export const CardDeckBar: React.FC<CardDeckBarProps> = ({
  allowDelete = false,
  compact = false,
}) => {
  const {
    cardDeck,
    reader,
    insertDeckSlot,
    createBlankDeckSlot,
    ejectDeckSlot,
    deleteDeckSlot,
  } = useCardContext();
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
    <div
      className={`rounded-2xl bg-slate-900/95 border border-slate-800 ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      {/* Tiêu đề Khay Thẻ Ảo + Nút lấy thêm phôi trắng / Rút thẻ */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-cyan-400" />
          <span className="text-xs font-bold text-white">
            Khay Đựng Nhiều Thẻ Ảo — Bấm Chọn Thẻ Để Đút Vào Đầu Đọc ({cardDeck.slots.length} thẻ)
          </span>
          {reader?.mode === 'pcsc' && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              Đồng bộ trực tiếp với JCIDE
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {reader?.mode === 'mock' && cardDeck.activeSlotId && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleAction(ejectDeckSlot)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-slate-300 flex items-center gap-1 disabled:opacity-50"
            >
              <LogOut className="w-3 h-3" />
              Rút thẻ khỏi khe
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction(() => createBlankDeckSlot(true))}
            className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-[11px] font-bold text-emerald-300 flex items-center gap-1 transition disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Lấy thêm Phôi Thẻ Trắng mới
          </button>
        </div>
      </div>

      {/* Danh sách các thẻ trong Khay */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {cardDeck.slots.map((slot) => {
          const active = slot.isActiveInReader;
          return (
            <div
              key={slot.slotId}
              onClick={() => {
                if (!busy && !active) {
                  handleAction(() => insertDeckSlot(slot.slotId));
                }
              }}
              className={`relative p-3 rounded-xl border transition text-left flex items-start justify-between gap-2 ${
                active
                  ? 'bg-cyan-500/15 border-cyan-400 shadow-sm shadow-cyan-500/10 cursor-default'
                  : 'bg-slate-950/90 border-slate-800 hover:border-slate-600 cursor-pointer'
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                    {slot.slotId}
                  </span>

                  {active ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      <CheckCircle2 className="w-3 h-3" />
                      ĐANG CẮM
                    </span>
                  ) : (
                    <span className="text-[10px] text-cyan-400 font-medium">
                      Bấm để cắm vào →
                    </span>
                  )}

                  {slot.pinLocked && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                      <ShieldAlert className="w-3 h-3" />
                      KHÓA 6983
                    </span>
                  )}
                </div>

                {slot.isBlank ? (
                  <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5 pt-0.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{slot.label} (Chưa phát hành)</span>
                  </div>
                ) : (
                  <>
                    <div className="text-xs font-bold text-white truncate flex items-center gap-1.5 pt-0.5">
                      <CreditCard className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      <span className="truncate">{slot.fullName}</span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2">
                      <span className="text-cyan-300">{slot.cardId}</span>
                      <span>•</span>
                      <span>{slot.tierName}</span>
                      <span>•</span>
                      <span className="text-emerald-300">
                        {slot.balance.toLocaleString('vi-VN')} ₫
                      </span>
                    </div>
                  </>
                )}
              </div>

              {allowDelete && cardDeck.slots.length > 1 && (
                <button
                  type="button"
                  title="Xóa phôi thẻ này khỏi khay"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleAction(() => deleteDeckSlot(slot.slotId));
                  }}
                  className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-900 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
