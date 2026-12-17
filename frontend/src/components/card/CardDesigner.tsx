import React, { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { Download } from 'lucide-react';
import {
  CARD_THEMES,
  SmartCardBackFace,
  SmartCardFrontFace,
  SmartCardVisual,
} from './SmartCardVisual';
import { CardPhotoUploader } from './CardPhotoUploader';
import { CustomerCardData } from '../../types/parksmart';
import { api } from '../../services/api';
import { useCardContext } from '../../context/CardContext';
import { Button, Field, Panel } from '../ui';

interface CardDesignerProps {
  profile: Partial<CustomerCardData>;
}

const choice = (selected: boolean) =>
  `rounded-xl border text-left transition-all ${
    selected
      ? 'border-indigo-600 ring-2 ring-indigo-600/20 bg-indigo-50/30 shadow-xs'
      : 'border-slate-200 bg-white hover:border-indigo-300'
  }`;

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
      notify('success', 'Đã xuất ảnh PNG', link.download);
    } catch (err: any) {
      notify('error', 'Chưa xuất được ảnh thẻ', err?.message);
    } finally {
      setExporting(false);
    }
  };

  const handleSyncDesignToCard = async () => {
    setSaving(true);
    try {
      const cardId = profile.cardId || 'PK-20261216-0001';
      await api.saveCardDesign(cardId, draftDesign);

      // Nếu phiên PIN thẻ đang mở, đồng bộ luôn mã Theme (byte [84]) xuống EEPROM 128-byte của thẻ thật
      if (unlockedCard) {
        const res = await api.updateCardData({
          themeId: draftDesign.themeId,
          design: draftDesign,
        });
        setUnlockedCard(res.data);
        notify('success', 'Đã lưu mẫu và ghi mã màu lên thẻ', 'Byte 84 trên EEPROM đã cập nhật.');
      } else {
        notify('info', 'Đã lưu mẫu thẻ', 'Xác thực PIN nếu muốn ghi mã màu xuống thẻ.');
      }
    } catch (err: any) {
      notify('error', 'Chưa lưu được mẫu thẻ', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-5">
        <Panel title="Xem trước" description="Bấm vào thẻ để lật mặt.">
          <SmartCardVisual
            profile={{ ...profile, themeId: draftDesign.themeId }}
            design={draftDesign}
            flipped={flipped}
            onFlipChange={setFlipped}
            onImagePositionDrag={(posX, posY) =>
              setDraftDesign((d) => ({
                ...d,
                imageLayout: {
                  mode: d.imageLayout?.mode || 'badge',
                  size: d.imageLayout?.size || 'md',
                  shape: d.imageLayout?.shape || 'rounded',
                  overlayDim: d.imageLayout?.overlayDim ?? 38,
                  posX,
                  posY,
                },
              }))
            }
          />

          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              onClick={() => handleExportPng('front')}
              disabled={exporting}
              icon={<Download className="w-4 h-4" />}
            >
              Xuất mặt trước
            </Button>
            <Button
              onClick={() => handleExportPng('dual')}
              disabled={exporting}
              icon={<Download className="w-4 h-4" />}
            >
              Xuất cả hai mặt
            </Button>
          </div>
        </Panel>

        {/* Khung ẩn độ phân giải chuẩn phục vụ html-to-image */}
        <div className="fixed -left-[9999px] top-0 pointer-events-none" aria-hidden="true">
          <div ref={exportFrontRef} className="w-[460px] p-4 bg-ground">
            <SmartCardFrontFace
              profile={{ ...profile, themeId: draftDesign.themeId }}
              design={draftDesign}
            />
          </div>
          <div ref={exportDualRef} className="w-[480px] p-6 bg-ground space-y-6">
            <div className="text-xs font-mono text-stone-500">
              ParkSmart · {profile.cardId || 'PK-20261216-0001'}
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

      <div className="xl:col-span-7">
        <Panel
          title="Thiết kế thẻ"
          description="Chọn màu phôi, hoạ tiết và nội dung in trên thẻ."
          actions={
            <Button variant="primary" onClick={handleSyncDesignToCard} loading={saving}>
              {unlockedCard ? 'Lưu và ghi lên thẻ' : 'Lưu mẫu'}
            </Button>
          }
        >
          <div className="space-y-8">
            <CardPhotoUploader
              label="Hình ảnh trên mặt thẻ (vị trí tự chọn hoặc bao trùm cả thẻ)"
              value={draftDesign.avatarDataUrl}
              onChange={(avatarDataUrl) =>
                setDraftDesign((d) => ({ ...d, avatarDataUrl, showAvatar: true }))
              }
              layout={draftDesign.imageLayout}
              onLayoutChange={(imageLayout) => setDraftDesign((d) => ({ ...d, imageLayout }))}
            />

            <fieldset>
              <legend className="field-label">Màu phôi</legend>
              <p className="-mt-1 mb-3 text-xs text-stone-500">Lưu tại byte 84 trên EEPROM.</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {CARD_THEMES.map((theme) => {
                  const selected = draftDesign.themeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setDraftDesign((d) => ({ ...d, themeId: theme.id }))}
                      className={`p-2 ${choice(selected)}`}
                    >
                      <div className={`h-14 w-full rounded-md bg-gradient-to-br ${theme.gradient}`} aria-hidden="true" />
                      <div className="mt-2 px-1 text-sm text-ink truncate">{theme.name}</div>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="field-label">Hoạ tiết mặt trước</legend>
              <div className="inline-flex flex-wrap h-auto p-1 rounded-lg border border-stone-300 bg-white gap-1">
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
                    aria-pressed={draftDesign.patternStyle === val}
                    onClick={() => setDraftDesign((d) => ({ ...d, patternStyle: val }))}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all ${
                      draftDesign.patternStyle === val
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field
                label="Dòng tiêu đề"
                maxLength={38}
                value={draftDesign.parkSubtitle}
                onChange={(e) => setDraftDesign((d) => ({ ...d, parkSubtitle: e.target.value }))}
                hint="Tối đa 38 ký tự."
              />
              <Field
                label="Danh hiệu chủ thẻ"
                maxLength={38}
                value={draftDesign.customTagline}
                onChange={(e) => setDraftDesign((d) => ({ ...d, customTagline: e.target.value }))}
                hint="Tối đa 38 ký tự."
              />
            </div>

            <fieldset>
              <legend className="field-label">Thành phần trên phôi</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                {(
                  [
                    ['showAvatar', 'Ảnh chân dung chủ thẻ'],
                    ['showChip', 'Chip tiếp xúc ISO 7816'],
                    ['showContactless', 'Biểu tượng không tiếp xúc'],
                    ['showQrBack', 'Mã QR mặt sau'],
                    ['holoFinish', 'Lớp phủ hologram'],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field} className="flex items-center gap-3 text-sm text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftDesign[field] !== false}
                      onChange={(e) => setDraftDesign((d) => ({ ...d, [field]: e.target.checked }))}
                      className="w-4 h-4 accent-indigo-600 rounded"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </Panel>
      </div>
    </div>
  );
};
