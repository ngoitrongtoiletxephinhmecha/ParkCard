import React, { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { Download, Palette, Save, Sparkles, RotateCw } from 'lucide-react';
import {
  CARD_THEMES,
  SmartCardBackFace,
  SmartCardFrontFace,
  SmartCardVisual,
} from './SmartCardVisual';
import { CardDesignConfig, CustomerCardData } from '../../types/parksmart';
import { api } from '../../services/api';
import { useCardContext } from '../../context/CardContext';

interface CardDesignerProps {
  profile: Partial<CustomerCardData>;
}

export const CardDesigner: React.FC<CardDesignerProps> = ({ profile }) => {
  const { draftDesign, setDraftDesign, unlockedCard, setUnlockedCard, notify } = useCardContext();
  const [flipped, setFlipped] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saving, setSaving] = useState(false);

  // Vùng render tĩnh độ phân giải cao dành riêng cho xuất ảnh PNG cả 2 mặt
  const exportDualRef = useRef<HTMLDivElement>(null);
  const exportFrontRef = useRef<HTMLDivElement>(null);

  const handleExportPng = async (mode: 'front' | 'dual') => {
    const node = mode === 'front' ? exportFrontRef.current : exportDualRef.current;
    if (!node) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(node, {
        cacheBust: true,
        pixelRatio: 3,
      });
      const link = document.createElement('a');
      const cardCode = (profile.cardId || 'PARKSMART-CARD').replace(/[^a-zA-Z0-9-_]/g, '_');
      link.download = `${cardCode}_${mode === 'front' ? 'Front' : 'BothSides'}.png`;
      link.href = dataUrl;
      link.click();
      notify('success', 'Đã xuất ảnh PNG chất lượng cao (3x DPI)!', link.download);
    } catch (err: any) {
      notify('error', 'Xuất ảnh thẻ PNG thất bại', err?.message);
    } finally {
      setExporting(false);
    }
  };

  const handleSyncDesignToCard = async () => {
    setSaving(true);
    try {
      const cardId = profile.cardId || 'PK-2026-0001';
      await api.saveCardDesign(cardId, draftDesign);

      // Nếu phiên PIN thẻ đang mở, đồng bộ luôn mã Theme (byte [84]) xuống EEPROM 128-byte của thẻ thật!
      if (unlockedCard) {
        const res = await api.updateCardData({
          themeId: draftDesign.themeId,
          design: draftDesign,
        });
        setUnlockedCard(res.data);
        notify(
          'success',
          'Đã lưu thiết kế & đồng bộ Theme xuống byte [84] trên EEPROM thẻ thông minh!'
        );
      } else {
        notify(
          'info',
          'Đã lưu mẫu thiết kế mặt thẻ!',
          'Mở khóa PIN nếu muốn ghi mã Theme trực tiếp xuống khối 128-byte trên thẻ.'
        );
      }
    } catch (err: any) {
      notify('error', 'Không thể lưu thiết kế thẻ', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      {/* Cột trái: Bản xem trước lật 3D + Xuất PNG */}
      <div className="xl:col-span-5 space-y-4">
        <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              Mô phỏng 3D Mặt trước & Mặt sau
            </h3>
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="text-xs px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 flex items-center gap-1"
            >
              <RotateCw className="w-3.5 h-3.5" />
              {flipped ? 'Xem Mặt trước' : 'Xem Mặt sau'}
            </button>
          </div>

          <SmartCardVisual
            profile={{ ...profile, themeId: draftDesign.themeId }}
            design={draftDesign}
            flipped={flipped}
            onFlipChange={setFlipped}
          />

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => handleExportPng('front')}
              disabled={exporting}
              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Xuất PNG Mặt trước
            </button>
            <button
              type="button"
              onClick={() => handleExportPng('dual')}
              disabled={exporting}
              className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs transition disabled:opacity-50"
            >
              <Download className="w-4 h-4 text-cyan-400" />
              Xuất PNG Cả 2 Mặt
            </button>
          </div>
        </div>

        {/* Khung ẩn độ phân giải chuẩn phục vụ html-to-image */}
        <div className="fixed -left-[9999px] top-0 pointer-events-none" aria-hidden="true">
          <div ref={exportFrontRef} className="w-[460px] p-4 bg-slate-950">
            <SmartCardFrontFace
              profile={{ ...profile, themeId: draftDesign.themeId }}
              design={draftDesign}
            />
          </div>
          <div ref={exportDualRef} className="w-[480px] p-6 bg-slate-950 space-y-5">
            <div className="text-xs font-mono text-cyan-400 uppercase tracking-widest">
              PARKSMART CARD PRINT SHEET • {profile.cardId || 'PK-2026-0001'}
            </div>
            <SmartCardFrontFace
              profile={{ ...profile, themeId: draftDesign.themeId }}
              design={draftDesign}
            />
            <SmartCardBackFace
              profile={{ ...profile, themeId: draftDesign.themeId }}
              design={draftDesign}
            />
          </div>
        </div>
      </div>

      {/* Cột phải: Bảng tùy chỉnh giao diện thẻ */}
      <div className="xl:col-span-7 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="font-semibold text-base text-white flex items-center gap-2">
              <Palette className="w-4 h-4 text-amber-400" />
              Trình Thiết Kế Phôi Thẻ ParkSmart (Card Studio)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Tùy biến màu phôi thẻ, họa tiết bảo안, chip đồng ISO 7816 và đồng bộ mã Theme lên thẻ
            </p>
          </div>
          <button
            type="button"
            onClick={handleSyncDesignToCard}
            disabled={saving}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {unlockedCard ? 'Lưu & Ghi lên Thẻ' : 'Lưu Thiết Kế'}
          </button>
        </div>

        {/* Chọn 1 trong 6 chủ đề màu sắc */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            1. Bảng màu Phôi thẻ (Lưu tại Byte [84] trên EEPROM)
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {CARD_THEMES.map((theme) => {
              const selected = draftDesign.themeId === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setDraftDesign((d) => ({ ...d, themeId: theme.id }))}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    selected
                      ? 'border-cyan-400 bg-cyan-500/10'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                  }`}
                >
                  <div className={`h-6 w-full rounded-lg bg-gradient-to-r ${theme.gradient} mb-2`} />
                  <div className="text-xs font-medium text-slate-200 truncate">{theme.name}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Họa tiết chìm */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
            2. Họa tiết bảo an mặt trước
          </label>
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                ['aurora', 'Cực quang'],
                ['circuit', 'Vi mạch'],
                ['waves', 'Sóng nước'],
                ['stars', 'Ngân hà'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setDraftDesign((d) => ({ ...d, patternStyle: val }))}
                className={`py-2 px-3 rounded-xl text-xs font-medium border transition ${
                  draftDesign.patternStyle === val
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Tiêu đề phụ & Khẩu hiệu in trên thẻ */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Dòng tiêu đề khu vui chơi</label>
            <input
              type="text"
              maxLength={38}
              value={draftDesign.parkSubtitle}
              onChange={(e) => setDraftDesign((d) => ({ ...d, parkSubtitle: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Nhãn danh hiệu chủ thẻ</label>
            <input
              type="text"
              maxLength={38}
              value={draftDesign.customTagline}
              onChange={(e) => setDraftDesign((d) => ({ ...d, customTagline: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Các công tắc thành phần phần cứng trên phôi thẻ */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          {(
            [
              ['showChip', 'Chip đồng ISO'],
              ['showContactless', 'Biểu tượng NFC'],
              ['showQrBack', 'Mã QR mặt sau'],
              ['holoFinish', 'Phủ Hologram'],
            ] as const
          ).map(([field, label]) => (
            <label
              key={field}
              className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer text-xs text-slate-300"
            >
              <input
                type="checkbox"
                checked={draftDesign[field]}
                onChange={(e) => setDraftDesign((d) => ({ ...d, [field]: e.target.checked }))}
                className="rounded accent-cyan-500"
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};
