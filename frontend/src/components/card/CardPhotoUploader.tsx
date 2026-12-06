import React, { useRef } from 'react';
import { Upload, Trash2, UserCircle2, Maximize2, Move } from 'lucide-react';
import { CardImageLayout } from '../../types/parksmart';
import { DEFAULT_IMAGE_LAYOUT } from './SmartCardVisual';
import { Button } from '../ui';

interface CardPhotoUploaderProps {
  value?: string | null;
  onChange: (dataUrl: string | null) => void;
  layout?: CardImageLayout;
  onLayoutChange?: (next: CardImageLayout) => void;
  label?: string;
}

const PRESET_PORTRAITS: Array<{ name: string; mode: 'badge' | 'full'; svg: string }> = [
  {
    name: 'Chân dung Nam',
    mode: 'badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4F46E5"/><stop offset="100%" stop-color="#0EA5E9"/></linearGradient></defs><rect width="120" height="120" fill="url(#g1)"/><circle cx="60" cy="46" r="22" fill="#FDE68A"/><path d="M38 42c2-14 14-22 24-21 12 1 20 9 20 21-6-5-14-7-22-7s-16 2-22 7z" fill="#1E293B"/><path d="M22 120c4-24 20-36 38-36s34 12 38 36H22z" fill="#FFFFFF" fill-opacity="0.92"/></svg>`,
  },
  {
    name: 'Chân dung Nữ',
    mode: 'badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#EC4899"/><stop offset="100%" stop-color="#8B5CF6"/></linearGradient></defs><rect width="120" height="120" fill="url(#g2)"/><path d="M30 52c0-20 13-32 30-32s30 12 30 32v24H30V52z" fill="#312E81"/><circle cx="60" cy="48" r="20" fill="#FDE68A"/><path d="M24 120c5-23 19-34 36-34s31 11 36 34H24z" fill="#FFF1F2"/></svg>`,
  },
  {
    name: 'VIP Gold',
    mode: 'badge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g3" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F59E0B"/><stop offset="100%" stop-color="#B45309"/></linearGradient></defs><rect width="120" height="120" fill="url(#g3)"/><polygon points="36,26 48,36 60,20 72,36 84,26 80,42 40,42" fill="#FEF08A"/><circle cx="60" cy="54" r="19" fill="#FFEDD5"/><path d="M24 120c5-22 19-33 36-33s31 11 36 33H24z" fill="#1E293B"/></svg>`,
  },
  {
    name: 'Nền Đêm Lễ Hội (Phủ thẻ)',
    mode: 'full',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 302"><defs><linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1E1B4B"/><stop offset="50%" stop-color="#4C1D95"/><stop offset="100%" stop-color="#BE185D"/></linearGradient></defs><rect width="480" height="302" fill="url(#bg1)"/><circle cx="380" cy="70" r="55" fill="#FBBF24" fill-opacity="0.28"/><circle cx="380" cy="175" r="78" fill="none" stroke="#38BDF8" stroke-width="5" stroke-opacity="0.5"/><circle cx="380" cy="175" r="52" fill="none" stroke="#F472B6" stroke-width="3" stroke-opacity="0.5"/><path d="M0 245 Q130 165 250 235 T480 205 L480 302 L0 302 Z" fill="#0F172A" fill-opacity="0.65"/><circle cx="95" cy="60" r="3" fill="#FEF08A"/><circle cx="160" cy="40" r="2.5" fill="#7DD3FC"/><circle cx="270" cy="85" r="3.5" fill="#F9A8D4"/></svg>`,
  },
  {
    name: 'Nền Đảo Nhiệt Đới (Phủ thẻ)',
    mode: 'full',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 302"><defs><linearGradient id="bg2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0284C7"/><stop offset="55%" stop-color="#0D9488"/><stop offset="100%" stop-color="#064E3B"/></linearGradient></defs><rect width="480" height="302" fill="url(#bg2)"/><circle cx="390" cy="78" r="46" fill="#FDE047" fill-opacity="0.55"/><path d="M0 210 Q120 175 240 210 T480 205 L480 302 L0 302 Z" fill="#0EA5E9" fill-opacity="0.45"/><path d="M0 242 Q140 212 280 245 T480 232 L480 302 L0 302 Z" fill="#022C22" fill-opacity="0.55"/></svg>`,
  },
];

const QUICK_POSITIONS: Array<{ label: string; x: number; y: number }> = [
  { label: 'Phải giữa', x: 84, y: 50 },
  { label: 'Phải trên', x: 84, y: 28 },
  { label: 'Phải dưới', x: 84, y: 74 },
  { label: 'Chính giữa', x: 52, y: 50 },
  { label: 'Trái giữa', x: 18, y: 50 },
  { label: 'Trái dưới', x: 18, y: 74 },
];

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Thu gọn ảnh tải lên giữ nguyên tỷ lệ khung hình (tối đa 900x600 JPEG) để sắc nét cả khi phủ kín mặt thẻ lẫn đặt khung nhỏ
 */
function resizeCardImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không đọc được file ảnh.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ.'));
      img.onload = () => {
        const maxW = 900;
        const maxH = 600;
        let w = img.width;
        let h = img.height;
        if (w > maxW || h > maxH) {
          const ratio = Math.min(maxW / w, maxH / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const CardPhotoUploader: React.FC<CardPhotoUploaderProps> = ({
  value,
  onChange,
  layout,
  onLayoutChange,
  label = 'Hình ảnh tuỳ chỉnh trên mặt thẻ',
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const currentLayout: CardImageLayout = {
    ...DEFAULT_IMAGE_LAYOUT,
    ...(layout || {}),
  };

  const updateLayout = (patch: Partial<CardImageLayout>) => {
    onLayoutChange?.({
      ...currentLayout,
      ...patch,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const resized = await resizeCardImageToDataUrl(file);
      onChange(resized);
    } catch {
      // Ignore invalid image
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-700">{label}</div>
        {value && onLayoutChange && (
          <div className="segmented h-9" role="group" aria-label="Kiểu hiển thị hình trên thẻ">
            <button
              type="button"
              aria-pressed={currentLayout.mode === 'badge'}
              onClick={() =>
                updateLayout({
                  mode: 'badge',
                  posX: currentLayout.mode === 'full' ? 84 : currentLayout.posX,
                  posY: currentLayout.mode === 'full' ? 50 : currentLayout.posY,
                })
              }
              className={`px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                currentLayout.mode === 'badge'
                  ? 'bg-white text-indigo-700 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-ink'
              }`}
            >
              <Move className="w-3.5 h-3.5" />
              Vị trí tự chọn
            </button>
            <button
              type="button"
              aria-pressed={currentLayout.mode === 'full'}
              onClick={() => updateLayout({ mode: 'full', posX: 50, posY: 50 })}
              className={`px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
                currentLayout.mode === 'full'
                  ? 'bg-white text-indigo-700 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-ink'
              }`}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Bao trùm cả thẻ
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div
          className={`${
            currentLayout.mode === 'full' ? 'w-24 h-15 rounded-xl' : 'w-16 h-16 rounded-2xl'
          } border-2 border-white shadow-sm overflow-hidden bg-slate-200/70 flex items-center justify-center shrink-0 transition-all`}
          style={currentLayout.mode === 'full' ? { height: '60px' } : undefined}
        >
          {value ? (
            <img src={value} alt="Ảnh trên thẻ" className="w-full h-full object-cover" />
          ) : (
            <UserCircle2 className="w-9 h-9 text-slate-400" />
          )}
        </div>

        <div className="flex-1 min-w-[220px] space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => inputRef.current?.click()}
              icon={<Upload className="w-3.5 h-3.5 text-indigo-600" />}
            >
              Tải ảnh từ máy
            </Button>
            {value && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => onChange(null)}
                icon={<Trash2 className="w-3.5 h-3.5" />}
              >
                Gỡ ảnh
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500 shrink-0">Mẫu thử nhanh:</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESET_PORTRAITS.map((preset) => {
                const url = svgToDataUrl(preset.svg);
                const selected = value === url;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    title={preset.name}
                    onClick={() => {
                      onChange(url);
                      if (onLayoutChange) {
                        updateLayout(
                          preset.mode === 'full'
                            ? { mode: 'full', posX: 50, posY: 50 }
                            : { mode: 'badge', posX: 84, posY: 50 }
                        );
                      }
                    }}
                    className={`${
                      preset.mode === 'full' ? 'w-11 h-7' : 'w-7 h-7'
                    } rounded-lg overflow-hidden border transition-transform hover:scale-105 ${
                      selected ? 'ring-2 ring-indigo-600 border-white' : 'border-slate-300'
                    }`}
                  >
                    <img src={url} alt={preset.name} className="w-full h-full object-cover" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bảng tuỳ chỉnh chi tiết vị trí / độ phủ khi đã có ảnh */}
      {value && onLayoutChange && (
        <div className="pt-3 border-t border-slate-200/80 space-y-3">
          {currentLayout.mode === 'badge' ? (
            <>
              <div>
                <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                  Chọn nhanh vị trí (hoặc kéo trực tiếp ảnh trên thẻ 3D)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_POSITIONS.map((pos) => {
                    const active =
                      Math.abs(currentLayout.posX - pos.x) <= 3 &&
                      Math.abs(currentLayout.posY - pos.y) <= 3;
                    return (
                      <button
                        key={pos.label}
                        type="button"
                        onClick={() => updateLayout({ posX: pos.x, posY: pos.y })}
                        className={`h-7 px-2.5 rounded-lg border text-xs font-semibold transition-all ${
                          active
                            ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                        }`}
                      >
                        {pos.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                    <span>Toạ độ ngang (X)</span>
                    <span className="font-mono text-indigo-600">{currentLayout.posX}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={currentLayout.posX}
                    onChange={(e) => updateLayout({ posX: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="block">
                  <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                    <span>Toạ độ dọc (Y)</span>
                    <span className="font-mono text-indigo-600">{currentLayout.posY}%</span>
                  </div>
                  <input
                    type="range"
                    min={16}
                    max={84}
                    value={currentLayout.posY}
                    onChange={(e) => updateLayout({ posY: Number(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">Kích cỡ:</span>
                  {(
                    [
                      ['sm', 'Nhỏ'],
                      ['md', 'Vừa'],
                      ['lg', 'Lớn'],
                    ] as const
                  ).map(([sz, lbl]) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => updateLayout({ size: sz })}
                      className={`h-7 px-2.5 rounded-lg border text-xs font-semibold ${
                        currentLayout.size === sz
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-600">Khung viền:</span>
                  {(
                    [
                      ['rounded', 'Bo góc'],
                      ['circle', 'Hình tròn'],
                    ] as const
                  ).map(([sh, lbl]) => (
                    <button
                      key={sh}
                      type="button"
                      onClick={() => updateLayout({ shape: sh })}
                      className={`h-7 px-2.5 rounded-lg border text-xs font-semibold ${
                        currentLayout.shape === sh
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                  <span>Độ phủ tối làm nổi chữ</span>
                  <span className="font-mono text-indigo-600">{currentLayout.overlayDim}%</span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={75}
                  value={currentLayout.overlayDim}
                  onChange={(e) => updateLayout({ overlayDim: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>

              <label className="block">
                <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                  <span>Căn khung ngang</span>
                  <span className="font-mono text-indigo-600">{currentLayout.posX}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={currentLayout.posX}
                  onChange={(e) => updateLayout({ posX: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>

              <label className="block">
                <div className="flex justify-between text-[11px] font-semibold text-slate-600 mb-1">
                  <span>Căn khung dọc</span>
                  <span className="font-mono text-indigo-600">{currentLayout.posY}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={currentLayout.posY}
                  onChange={(e) => updateLayout({ posY: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
