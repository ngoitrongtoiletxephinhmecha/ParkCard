import React, { useEffect, useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { api } from '../../services/api';
import { CryptoInspectorPanel } from './CryptoInspectorPanel';
import { Button, Dot, Tabs, TabItem } from '../ui';

const QUICK_APDUS = [
  { label: 'SELECT applet', hex: '00 A4 04 00 06 11 22 33 44 55 01' },
  { label: 'GET_STATUS 0x10', hex: '80 10 00 00 0A' },
  { label: 'READ_CIPHER 0x36', hex: '80 36 00 00 A2' },
  { label: 'GET_RSA_MOD 0x40', hex: '80 40 00 00 80' },
  { label: 'VERIFY PIN 123456', hex: '80 22 00 00 06 31 32 33 34 35 36' },
  { label: 'READ_PLAIN 0x32', hex: '80 32 00 00 80' },
];

export const ApduLogDrawer: React.FC = () => {
  const {
    drawerOpen,
    setDrawerOpen,
    inspectorTab,
    setInspectorTab,
    apduLogs,
    refreshReaderAndLogs,
    notify,
  } = useCardContext();
  const [rawHex, setRawHex] = useState('80 10 00 00 08');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, setDrawerOpen]);

  if (!drawerOpen) return null;

  const handleSendRaw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawHex.trim()) return;
    setSending(true);
    try {
      const res = await api.sendRawApdu(rawHex, 'WEB_RAW_APDU');
      await refreshReaderAndLogs(false);
      notify(
        res.data.commandOk ? 'success' : 'warning',
        `SW ${res.data.swHex} · ${res.data.swCodeName}`,
        res.data.swMessage
      );
    } catch (err: any) {
      notify('error', 'Chưa gửi được APDU', err?.message);
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    await api.clearApduLogs();
    await refreshReaderAndLogs(false);
  };

  const tabs: TabItem<'apdu' | 'memory'>[] = [
    { id: 'apdu', label: `Nhật ký APDU (${apduLogs.length})` },
    { id: 'memory', label: 'Bộ nhớ và khoá' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-ink/30" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Công cụ kỹ thuật"
        className="relative w-full max-w-3xl bg-white border-l border-line h-full flex flex-col"
      >
        <div className="px-6 pt-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg text-ink">Công cụ kỹ thuật</h2>
            <p className="text-sm text-stone-500">Theo dõi gói tin giữa máy chủ và thẻ, kiểm tra vùng nhớ mã hoá.</p>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Đóng"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-stone-500 hover:text-ink hover:bg-ground-alt shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <Tabs items={tabs} value={inspectorTab} onChange={setInspectorTab} label="Công cụ kỹ thuật" />
        </div>

        {inspectorTab === 'memory' ? (
          <div className="flex-1 overflow-y-auto px-6 pb-6">
            <CryptoInspectorPanel />
          </div>
        ) : (
          <>
            <form onSubmit={handleSendRaw} className="px-6 pb-4 border-b border-line">
              <label htmlFor="raw-apdu" className="field-label">
                Lệnh C-APDU (hex)
              </label>
              <div className="flex gap-2">
                <input
                  id="raw-apdu"
                  type="text"
                  value={rawHex}
                  onChange={(e) => setRawHex(e.target.value)}
                  placeholder="80 10 00 00 08"
                  spellCheck={false}
                  className="field-input font-mono flex-1"
                />
                <Button type="submit" variant="primary" loading={sending}>
                  Gửi lệnh
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs text-stone-500">Mẫu:</span>
                {QUICK_APDUS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setRawHex(preset.hex)}
                    className="h-8 px-2 rounded-lg border border-line text-xs font-mono text-stone-600 hover:text-ink hover:border-stone-400"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </form>

            <div className="px-6 py-3 flex items-center justify-between border-b border-line">
              <span className="text-sm text-stone-500">{apduLogs.length} gói tin, mới nhất ở trên</span>
              <button
                type="button"
                onClick={handleClear}
                className="h-8 px-2 rounded-lg text-xs font-medium text-stone-600 hover:text-red-700 flex items-center gap-1"
              >
                <Trash2 className="w-4 h-4" />
                Xoá nhật ký
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {apduLogs.length === 0 ? (
                <p className="text-center text-sm text-stone-500 py-12">Chưa có gói tin nào.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-white">
                    <tr className="text-left text-xs text-stone-500 border-b border-line">
                      <th scope="col" className="font-medium pl-6 pr-3 py-2 w-24">Thời gian</th>
                      <th scope="col" className="font-medium px-3 py-2">Lệnh</th>
                      <th scope="col" className="font-medium pl-3 pr-6 py-2 text-right w-28">SW</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {apduLogs.map((log) => (
                      <tr key={log.id} className="align-top">
                        <td className="pl-6 pr-3 py-3 font-mono text-xs text-stone-500 tabular whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleTimeString('vi-VN')}
                        </td>
                        <td className="px-3 py-3 min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="font-mono font-medium text-ink">{log.commandName}</span>
                            <span className="text-xs text-stone-500">
                              {log.mode} · {log.durationMs} ms
                            </span>
                          </div>
                          {log.description && <p className="mt-1 text-stone-600">{log.description}</p>}
                          <div className="mt-2 font-mono text-xs leading-5 [overflow-wrap:anywhere]">
                            <div className="text-ink">
                              <span className="text-stone-400 select-none">TX </span>
                              {log.txHex}
                            </div>
                            <div className="text-stone-600">
                              <span className="text-stone-400 select-none">RX </span>
                              {log.rxDataHex ? `${log.rxDataHex} ` : ''}
                              <span className="text-ink">{log.swHex}</span>
                            </div>
                          </div>
                          {log.swMessage && <p className="mt-1 text-xs text-stone-500">{log.swMessage}</p>}
                        </td>
                        <td className="pl-3 pr-6 py-3 text-right">
                          <span className="inline-flex items-center gap-2 font-mono text-xs text-ink whitespace-nowrap">
                            <Dot tone={log.ok ? 'ok' : 'error'} />
                            {log.swHex}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
