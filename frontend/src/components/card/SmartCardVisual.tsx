import React, { useState } from 'react';
import { RotateCw, Wifi, Sparkles, ShieldCheck } from 'lucide-react';
import { CardDesignConfig, CustomerCardData } from '../../types/parksmart';

export interface CardThemePreset {
  id: number;
  name: string;
  gradient: string;
  border: string;
  badgeBg: string;
  accentText: string;
}

export const CARD_THEMES: CardThemePreset[] = [
  {
    id: 1,
    name: 'Ocean Breeze (Standard)',
    gradient: 'from-sky-600 via-blue-700 to-slate-900',
    border: 'border-sky-400/40',
    badgeBg: 'bg-sky-400/20 text-sky-100 border-sky-300/40',
    accentText: 'text-sky-200',
  },
  {
    id: 2,
    name: 'Cyber Titanium (Silver)',
    gradient: 'from-slate-600 via-slate-800 to-zinc-950',
    border: 'border-slate-300/40',
    badgeBg: 'bg-slate-300/20 text-slate-100 border-slate-200/40',
    accentText: 'text-slate-200',
  },
  {
    id: 3,
    name: 'Imperial Gold (Gold VIP)',
    gradient: 'from-amber-500 via-orange-700 to-stone-950',
    border: 'border-amber-300/50',
    badgeBg: 'bg-amber-300/25 text-amber-50 border-amber-200/50',
    accentText: 'text-amber-200',
  },
  {
    id: 4,
    name: 'Royal Nebula (Unlimited)',
    gradient: 'from-fuchsia-600 via-violet-800 to-indigo-950',
    border: 'border-fuchsia-300/50',
    badgeBg: 'bg-fuchsia-400/25 text-fuchsia-100 border-fuchsia-300/50',
    accentText: 'text-fuchsia-200',
  },
  {
    id: 5,
    name: 'Tropical Lagoon',
    gradient: 'from-emerald-500 via-teal-700 to-slate-950',
    border: 'border-emerald-300/40',
    badgeBg: 'bg-emerald-300/20 text-emerald-50 border-emerald-200/40',
    accentText: 'text-emerald-200',
  },
  {
    id: 6,
    name: 'Crimson Coaster',
    gradient: 'from-rose-600 via-red-800 to-slate-950',
    border: 'border-rose-300/40',
    badgeBg: 'bg-rose-300/20 text-rose-50 border-rose-200/40',
    accentText: 'text-rose-200',
  },
];

const TIER_NAMES: Record<number, string> = {
  1: 'STANDARD PASS',
  2: 'SILVER EXPLORER',
  3: 'GOLD VIP',
  4: 'UNLIMITED ROYAL',
};

interface SmartCardVisualProps {
  profile: Partial<CustomerCardData>;
  design: CardDesignConfig;
  flipped?: boolean;
  onFlipChange?: (flipped: boolean) => void;
  interactive?: boolean;
  forceSide?: 'front' | 'back';
}

/**
 * Sinh ma trận SVG giả lập mã QR định danh duy nhất từ chuỗi Card ID
 */
const DeterministicQrSvg: React.FC<{ value: string }> = ({ value }) => {
  const seedStr = value || 'PK-2026-0001';
  const size = 11;
  const cells: boolean[] = [];
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const isFinder =
        (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
      if (isFinder) {
        cells.push(true);
      } else {
        hash ^= (r * 31 + c * 17) & 0xff;
        hash = Math.imul(hash, 16777619);
        cells.push((hash & 1) === 1);
      }
    }
  }

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full p-1 bg-white rounded-md">
      {cells.map((filled, idx) => {
        if (!filled) return null;
        const r = Math.floor(idx / size);
        const c = idx % size;
        return <rect key={idx} x={c} y={r} width={0.92} height={0.92} fill="#0f172a" />;
      })}
    </svg>
  );
};

export const SmartCardFrontFace: React.FC<{
  profile: Partial<CustomerCardData>;
  design: CardDesignConfig;
}> = ({ profile, design }) => {
  const theme =
    CARD_THEMES.find((t) => t.id === (design.themeId || profile.themeId || 3)) || CARD_THEMES[2];
  const tierLabel = TIER_NAMES[profile.tier || 3] || 'PARKSMART MEMBER';
  const cardId = profile.cardId || 'PK-2026-0001';
  const fullName = profile.fullName || 'NGUYỄN MINH ANH';
  const balance = Number(profile.balance ?? 0);
  const points = Number(profile.points ?? 0);
  const expiry = profile.expiryDate || '2027-12-31';

  return (
    <div
      className={`relative w-full aspect-[1.586/1] rounded-2xl overflow-hidden border ${theme.border} bg-gradient-to-br ${theme.gradient} p-5 flex flex-col justify-between text-white shadow-2xl select-none`}
    >
      {/* Họa tiết nền tùy chỉnh */}
      {design.patternStyle === 'aurora' && (
        <div className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-white/15 blur-2xl" />
      )}
      {design.patternStyle === 'circuit' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            backgroundImage:
              'radial-gradient(circle at 2px 2px, rgba(255,255,255,0.7) 1px, transparent 0)',
            backgroundSize: '18px 18px',
          }}
        />
      )}
      {design.patternStyle === 'waves' && (
        <div className="pointer-events-none absolute -bottom-24 -left-12 w-80 h-52 rounded-full border-[18px] border-white/10" />
      )}
      {design.patternStyle === 'stars' && (
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle, rgba(255,255,255,0.9) 1px, transparent 1px)',
            backgroundSize: '26px 26px',
          }}
        />
      )}

      {/* Hiệu ứng ánh kim Hologram */}
      {design.holoFinish && (
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/10 to-cyan-200/15 mix-blend-overlay" />
      )}

      {/* Hàng đầu: Thương hiệu & Hạng thẻ */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-200" />
            <span className="font-extrabold tracking-wider text-sm uppercase">PARKSMART</span>
          </div>
          <p className={`text-[9px] tracking-[0.18em] uppercase font-medium ${theme.accentText}`}>
            {design.parkSubtitle || 'WONDERLAND RESORT & THEME PARK'}
          </p>
        </div>

        <span
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider border backdrop-blur-sm ${theme.badgeBg}`}
        >
          {tierLabel}
        </span>
      </div>

      {/* Hàng giữa: Chip đồng ISO 7816 + Biểu tượng NFC + Số dư nhanh */}
      <div className="relative z-10 flex items-center justify-between my-1">
        <div className="flex items-center gap-3">
          {design.showChip && (
            <div className="w-11 h-8 rounded-md bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-600 border border-amber-100/70 shadow-inner p-1 grid grid-cols-3 gap-0.5">
              <div className="border border-amber-800/40 rounded-[2px]" />
              <div className="border border-amber-800/40 rounded-[2px]" />
              <div className="border border-amber-800/40 rounded-[2px]" />
              <div className="border border-amber-800/40 rounded-[2px] col-span-3" />
            </div>
          )}
          {design.showContactless && <Wifi className="w-5 h-5 rotate-90 text-white/80" />}
        </div>

        <div className="text-right">
          <div className="text-[9px] uppercase tracking-wider text-white/70">Số dư khả dụng</div>
          <div className="font-mono font-bold text-sm sm:text-base tracking-tight">
            {balance.toLocaleString('vi-VN')} ₫
          </div>
        </div>
      </div>

      {/* Hàng cuối: Mã thẻ, Chủ thẻ, Điểm & Hạn dùng */}
      <div className="relative z-10 space-y-1.5">
        <div className="font-mono text-xs sm:text-sm tracking-[0.2em] text-white/95 drop-shadow">
          {cardId}
        </div>

        <div className="flex items-end justify-between gap-2 pt-1 border-t border-white/15">
          <div className="min-w-0">
            <div className="text-[8px] uppercase tracking-widest text-white/65">
              {design.customTagline || 'CHỦ THẺ THÀNH VIÊN'}
            </div>
            <div className="font-bold text-xs sm:text-sm uppercase tracking-wide truncate">
              {fullName}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 text-right">
            <div>
              <div className="text-[8px] uppercase text-white/65">Điểm</div>
              <div className="font-mono text-xs font-semibold text-amber-200">
                {points.toLocaleString('vi-VN')}
              </div>
            </div>
            <div>
              <div className="text-[8px] uppercase text-white/65">Hạn thẻ</div>
              <div className="font-mono text-xs font-semibold">{expiry.slice(2)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SmartCardBackFace: React.FC<{
  profile: Partial<CustomerCardData>;
  design: CardDesignConfig;
}> = ({ profile, design }) => {
  const cardId = profile.cardId || 'PK-2026-0001';
  const crc = profile.crc16 || 'A5C3';

  return (
    <div className="relative w-full aspect-[1.586/1] rounded-2xl overflow-hidden border border-slate-600/70 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 flex flex-col justify-between text-slate-200 shadow-2xl select-none">
      {/* Dải từ đen chuẩn ISO 7811 */}
      <div className="w-full h-9 bg-zinc-950 mt-4 border-y border-slate-700/60" />

      {/* Dải chữ ký + CRC-16 + QR định danh */}
      <div className="px-5 py-2 flex items-center justify-between gap-4">
        <div className="flex-1 space-y-1.5">
          <div className="h-7 rounded bg-slate-200/95 px-2.5 flex items-center justify-between text-slate-900 font-mono text-[11px]">
            <span className="italic font-serif text-slate-600">Authorized Signature</span>
            <span className="font-bold">CRC:{crc}</span>
          </div>
          <p className="text-[9px] text-slate-400 leading-snug">
            Thẻ thông minh chuẩn Java Card 2.2.2 lưu trữ định danh 128-byte. Vui lòng bảo mật mã
            PIN cá nhân (khóa tự động sau 3 lần nhập sai).
          </p>
        </div>

        {design.showQrBack && (
          <div className="w-16 h-16 shrink-0 rounded-lg p-0.5 bg-white/95 shadow">
            <DeterministicQrSvg value={cardId} />
          </div>
        )}
      </div>

      {/* Dòng thông số kỹ thuật Applet AID */}
      <div className="px-5 pb-3.5 pt-1 border-t border-slate-800 flex items-center justify-between text-[9px] font-mono text-slate-400">
        <span className="flex items-center gap-1 text-cyan-300">
          <ShieldCheck className="w-3 h-3" />
          AID: 11 22 33 44 55 01
        </span>
        <span>EEPROM 128B • ISO/IEC 7816</span>
      </div>
    </div>
  );
};

/**
 * Component hiển thị thẻ thông minh chuẩn tỉ lệ ISO ID-1 (1.586:1) hỗ trợ lật 3D 2 mặt
 */
export const SmartCardVisual: React.FC<SmartCardVisualProps> = ({
  profile,
  design,
  flipped: controlledFlipped,
  onFlipChange,
  interactive = true,
  forceSide,
}) => {
  const [internalFlipped, setInternalFlipped] = useState(false);
  const isFlipped = controlledFlipped ?? internalFlipped;

  const toggleFlip = () => {
    if (!interactive) return;
    const next = !isFlipped;
    setInternalFlipped(next);
    onFlipChange?.(next);
  };

  if (forceSide === 'front') {
    return <SmartCardFrontFace profile={profile} design={design} />;
  }
  if (forceSide === 'back') {
    return <SmartCardBackFace profile={profile} design={design} />;
  }

  return (
    <div className="space-y-3">
      <div
        onClick={toggleFlip}
        className={`perspective-1000 w-full ${interactive ? 'cursor-pointer group' : ''}`}
      >
        <div
          className={`relative w-full aspect-[1.586/1] transition-transform duration-500 preserve-3d ${
            isFlipped ? 'rotate-y-180' : ''
          }`}
        >
          <div className="absolute inset-0 backface-hidden">
            <SmartCardFrontFace profile={profile} design={design} />
          </div>
          <div className="absolute inset-0 backface-hidden rotate-y-180">
            <SmartCardBackFace profile={profile} design={design} />
          </div>
        </div>
      </div>

      {interactive && (
        <div className="flex items-center justify-between gap-3 text-xs text-stone-500">
          <span>ISO ID-1, 85,6 × 54 mm</span>
          <button
            type="button"
            onClick={toggleFlip}
            className="inline-flex items-center gap-1 h-8 px-2 -mr-2 rounded-lg font-medium text-stone-600 hover:text-ink hover:bg-ground-alt"
          >
            <RotateCw className="w-4 h-4" />
            {isFlipped ? 'Xem mặt trước' : 'Xem mặt sau'}
          </button>
        </div>
      )}
    </div>
  );
};
