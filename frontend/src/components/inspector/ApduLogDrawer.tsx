import React, { useState } from 'react';
import {
  X,
  Send,
  Trash2,
  Terminal,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { api } from '../../services/api';
import { CryptoInspectorPanel } from './CryptoInspectorPanel';

const QUICK_APDUS = [
  { label: 'SELECT Applet', hex: '00 A4 04 00 06 11 22 33 44 55 01' },
  { label: 'GET_STATUS (0x10)', hex: '80 10 00 00 0A' },
  { label: 'READ_CIPHER_162B (0x36)', hex: '80 36 00 00 A2' },
  { label: 'GET_RSA_MOD (0x40)', hex: '80 40 00 00 80' },
  { label: 'VERIFY PIN "123456"', hex: '80 22 00 00 06 31 32 33 34 35 36' },
  { label: 'READ_PLAIN_128B (0x32)', hex: '80 32 00 00 80' },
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
        `SW=${res.data.swHex} (${res.data.swCodeName})`,
        res.data.swMessage
      );
    } catch (err: any) {
      notify('error', 'Gửi APDU thô thất bại', err?.message);
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    await api.clearApduLogs();
    await refreshReaderAndLogs(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-2xl bg-slate-950 border-l border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Header của Drawer */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setInspectorTab('apdu')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                inspectorTab === 'apdu'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              APDU Trace & Console ({apduLogs.length})
            </button>
            <button
              onClick={() => setInspectorTab('memory')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                inspectorTab === 'memory'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-900 text-slate-400 hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              128B EEPROM & Crypto Inspector
            </button>
          </div>

          <button
            onClick={() => setDrawerOpen(false)}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {inspectorTab === 'memory' ? (
          <div className="flex-1 overflow-y-auto p-5">
            <CryptoInspectorPanel />
          </div>
        ) : (
          <>
            {/* Khung nhập và bắn lệnh C-APDU trực tiếp */}
            <form onSubmit={handleSendRaw} className="p-4 border-b border-slate-800 bg-slate-900/50 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-300">
                  Bảng bắn lệnh C-APDU trực tiếp tới đầu đọc (Hex)
                </span>
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-[11px] text-slate-400 hover:text-rose-400 flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  Xóa nhật ký
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={rawHex}
                  onChange={(e) => setRawHex(e.target.value)}
                  placeholder="Ví dụ: 80 10 00 00 08"
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 font-mono text-xs text-cyan-300 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Gửi APDU
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_APDUS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setRawHex(preset.hex)}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-300 border border-slate-700"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </form>

            {/* Danh sách nhật ký luồng C-APDU -> R-APDU */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {apduLogs.length === 0 ? (
                <div className="text-center text-xs text-slate-500 py-12">
                  Chưa có gói tin APDU nào được ghi nhận.
                </div>
              ) : (
                apduLogs.map((log) => (
                  <div
                    key={log.id}
                    className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                      log.ok
                        ? 'bg-slate-900/80 border-slate-800'
                        : 'bg-rose-950/20 border-rose-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {log.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        )}
                        <span className="font-mono font-bold text-white">{log.commandName}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-mono">
                          {log.mode.toUpperCase()} • {log.durationMs}ms
                        </span>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded font-mono font-bold text-[11px] ${
                          log.ok
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        SW: {log.swHex}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-400">{log.description}</div>

                    <div className="p-2 rounded-lg bg-slate-950 font-mono text-[11px] space-y-1">
                      <div className="text-cyan-300 break-all">
                        <span className="text-slate-500 select-none">TX → </span>
                        {log.txHex}
                      </div>
                      <div className="text-emerald-300 break-all">
                        <span className="text-slate-500 select-none">RX ← </span>
                        {log.rxDataHex ? `${log.rxDataHex} ` : ''}
                        <span className={log.ok ? 'text-amber-300 font-bold' : 'text-rose-400 font-bold'}>
                          [{log.swHex}]
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{log.swMessage}</span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {new Date(log.timestamp).toLocaleTimeString('vi-VN')}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
