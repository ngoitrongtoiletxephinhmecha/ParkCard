import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  RefreshCw,
  CheckCircle2,
  Layers,
  KeyRound,
  Fingerprint,
  Zap,
  Bug,
  Camera,
} from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { api } from '../../services/api';
import {
  CiphertextEepromDump,
  RsaChallengeReport,
  RsaPublicKeyResponse,
} from '../../types/parksmart';

export const CryptoInspectorPanel: React.FC = () => {
  const { unlockedCard, reader, refreshReaderAndLogs, notify } = useCardContext();
  const [subTab, setSubTab] = useState<'aes' | 'rsa'>('aes');
  const [busy, setBusy] = useState(false);

  // State AES-128 EEPROM Ciphertext & Key-Wrapping
  const [cipherDump, setCipherDump] = useState<CiphertextEepromDump | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<CiphertextEepromDump | null>(null);

  // State RSA-1024 Challenge-Response
  const [pubKeyInfo, setPubKeyInfo] = useState<RsaPublicKeyResponse | null>(null);
  const [challengeReport, setChallengeReport] = useState<RsaChallengeReport | null>(null);

  const loadAesDump = async () => {
    if (!reader?.cardPresent) return;
    setBusy(true);
    try {
      const res = await api.getEepromCipherDump();
      setCipherDump(res.data);
      await refreshReaderAndLogs(false);
    } catch (err: any) {
      notify('warning', 'Không đọc được vùng nhớ mã hóa EEPROM', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const loadRsaPublicKey = async () => {
    if (!reader?.cardPresent || !reader?.cardStatus?.rsaReady) {
      setPubKeyInfo(null);
      return;
    }
    setBusy(true);
    try {
      const res = await api.getRsaPublicKey();
      setPubKeyInfo(res.data);
      await refreshReaderAndLogs(false);
    } catch (err: any) {
      notify('warning', 'Không đọc được khóa công khai RSA-1024', err?.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (subTab === 'aes') {
      loadAesDump();
    } else {
      loadRsaPublicKey();
    }
  }, [subTab, reader?.activeSlotId, reader?.cardStatus?.pinValidated]);

  const handleRunChallenge = async (simulateTamper: boolean) => {
    setBusy(true);
    try {
      const res = await api.runRsaChallenge(simulateTamper);
      setChallengeReport(res.data);
      await refreshReaderAndLogs(false);
      notify(
        res.data.authentic ? 'success' : 'error',
        res.data.authentic ? 'RSA-1024 XÁC THỰC THÀNH CÔNG!' : 'CẢNH BÁO GIẢ MẠO RSA-1024!',
        res.data.verdictMessage
      );
    } catch (err: any) {
      notify('error', 'Lỗi chạy Challenge-Response RSA-1024', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterCurrentKey = async () => {
    setBusy(true);
    try {
      const res = await api.registerRsaPublicKey();
      await loadRsaPublicKey();
      notify('success', res.message);
    } catch (err: any) {
      notify('error', 'Đăng ký Public Key thất bại', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const dekChanged =
    savedSnapshot && cipherDump && savedSnapshot.wrappedDekHex !== cipherDump.wrappedDekHex;
  const cipherUnchanged =
    savedSnapshot && cipherDump && savedSnapshot.ciphertextHex === cipherDump.ciphertextHex;

  return (
    <div className="space-y-4">
      {/* Thanh chuyển 2 mô-đun Mật mã học Mốc 2 */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900 border border-slate-800">
        <button
          type="button"
          onClick={() => setSubTab('aes')}
          className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
            subTab === 'aes'
              ? 'bg-amber-400 text-slate-950'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          AES-128 & Bọc Khóa PIN
        </button>
        <button
          type="button"
          onClick={() => setSubTab('rsa')}
          className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
            subTab === 'rsa'
              ? 'bg-cyan-400 text-slate-950'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          <Fingerprint className="w-3.5 h-3.5" />
          Xác Thực Thẻ RSA-1024
        </button>
      </div>

      {/* ==================== SUB-TAB 1: AES-128-CBC & KEY WRAPPING ==================== */}
      {subTab === 'aes' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Bọc Khóa AES-128 Master Key (DEK) & Bản Mã EEPROM (INS 0x36)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Đổi PIN chỉ bọc lại <code className="text-amber-200">Wrapped DEK (16B)</code>, giữ nguyên 100%{' '}
                  <code className="text-cyan-300">Bản mã EEPROM (128B)</code>!
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {cipherDump && !cipherDump.isBlankCiphertext && (
                  <button
                    type="button"
                    onClick={() => {
                      setSavedSnapshot(cipherDump);
                      notify(
                        'info',
                        'Đã chụp mốc Wrapped DEK & Ciphertext!',
                        'Hãy thử Đổi mã PIN rồi quay lại bấm Làm mới để thấy Wrapped DEK thay đổi còn Ciphertext giữ nguyên!'
                      );
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-[11px] font-semibold text-indigo-200 flex items-center gap-1"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Chụp Mốc Đối Chứng
                  </button>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={loadAesDump}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
              </div>
            </div>

            {/* Banner chứng minh Bọc khóa sau khi đổi PIN */}
            {savedSnapshot && cipherDump && dekChanged && cipherUnchanged && (
              <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/50 text-xs text-emerald-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  ĐỐI CHỨNG THÀNH CÔNG CƠ CHẾ BỌC KHÓA (KEY WRAPPING):
                </div>
                <p className="text-[11px] leading-relaxed">
                  • <strong>KeyWrapVersion</strong> tăng từ <code>v{savedSnapshot.keyWrapVersion}</code> →{' '}
                  <code>v{cipherDump.keyWrapVersion}</code>, <strong>Wrapped DEK (16B)</strong> đã đổi sang bản bọc mới.<br />
                  • Trong khi đó <strong>128-Byte Bản Mã EEPROM giữ nguyên 100% từng byte</strong> và giải mã không mất bất kỳ dữ liệu nào!
                </p>
              </div>
            )}

            {cipherDump ? (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                    <div className="text-[10px] uppercase text-slate-500">Phiên bản Bọc khóa (KeyWrapVer)</div>
                    <div className="font-mono font-bold text-amber-300 mt-0.5">
                      Version #{cipherDump.keyWrapVersion} (AES-128 Dual Wrap)
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                    <div className="text-[10px] uppercase text-slate-500">Trạng thái DEK trên RAM thẻ</div>
                    <div className="font-mono font-bold mt-0.5">
                      {reader?.cardStatus?.pinValidated ? (
                        <span className="text-emerald-400">ĐÃ GIẢI BỌC TRÊN RAM (Mở)</span>
                      ) : (
                        <span className="text-rose-300">ĐÃ XÓA SẠCH KHỎI RAM (Khóa)</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div className="text-[10px] uppercase text-slate-500">
                    Initialization Vector — AES-CBC IV (16 Bytes)
                  </div>
                  <div className="font-mono text-[11px] text-slate-300 mt-0.5 break-all">
                    {cipherDump.ivHex}
                  </div>
                </div>

                <div
                  className={`p-2.5 rounded-lg border ${
                    dekChanged
                      ? 'bg-amber-950/30 border-amber-400/60'
                      : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="text-[10px] uppercase text-amber-300 font-semibold">
                    Wrapped Master Key — AES_ECB(KEK_PIN, DEK) (16 Bytes)
                  </div>
                  <div className="font-mono text-[11px] text-amber-200 mt-0.5 break-all">
                    {cipherDump.wrappedDekHex}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-950 border border-rose-500/30">
                  <div className="text-[11px] font-bold text-rose-300 mb-1 flex items-center justify-between">
                    <span>1. BẢN MÃ LƯU TRỰC TIẾP TRÊN EEPROM (AES-128-CBC CIPHERTEXT)</span>
                    <span className="font-mono text-[10px]">128 Bytes</span>
                  </div>
                  <pre className="font-mono text-[11px] leading-relaxed text-rose-200/90 whitespace-pre-wrap break-all">
                    {cipherDump.ciphertextHex}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500 text-center py-4">
                Chưa kết nối thẻ hoặc thẻ chưa phát hành dữ liệu.
              </div>
            )}
          </div>

          {/* Đối chiếu với Bản Rõ sau khi giải mã bằng PIN */}
          {unlockedCard ? (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/40">
                <div className="text-[11px] font-bold text-emerald-300 mb-1 flex items-center justify-between">
                  <span>2. BẢN RÕ SAU KHI GIẢI MÃ BẰNG DEK TRÊN RAM (PLAINTEXT)</span>
                  <span className="font-mono text-[10px]">CRC-16: 0x{unlockedCard.profile.crc16} ✓</span>
                </div>
                <pre className="font-mono text-[11px] leading-relaxed text-emerald-300 whitespace-pre-wrap break-all">
                  {unlockedCard.rawHex}
                </pre>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-amber-400" />
                  13 Phân đoạn Dữ liệu Khách hàng Giải mã từ 128-Byte
                </div>
                <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-900/70 overflow-hidden">
                  {unlockedCard.segments.map((seg) => (
                    <div key={seg.offset} className="p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                          [{seg.offset}] ({seg.size}B)
                        </span>
                        <span className="font-semibold text-slate-200">{seg.field}</span>
                      </div>
                      <div className="text-amber-200 font-medium">{seg.decodedValue}</div>
                      <div className="font-mono text-[10px] text-slate-500 break-all">{seg.hex}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-slate-900/60 border border-dashed border-slate-800 text-center space-y-1.5">
              <Lock className="w-5 h-5 text-amber-400 mx-auto" />
              <div className="text-xs font-semibold text-slate-200">
                Bản rõ 128-Byte đang khóa — Chỉ thấy được Bản Mã AES-128 ở trên!
              </div>
              <p className="text-[11px] text-slate-400">
                Xác thực mã PIN ở Phân hệ 1 để thẻ giải bọc khóa <code>sessionDek</code> trên RAM và giải mã bản rõ đối chiếu.
              </p>
            </div>
          )}
        </div>
      )}

      {/* ==================== SUB-TAB 2: RSA-1024 CHALLENGE-RESPONSE ==================== */}
      {subTab === 'rsa' && (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                  <Fingerprint className="w-4 h-4" />
                  Định Danh Phần Cứng RSA-1024 & Xác Thực JWK (INS 0x40 / 0x42 / 0x44)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Private Key nằm cố định trong chip thẻ; Backend dựng Public Key bằng JWK (<code>node:crypto</code>) để chống thẻ clone.
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={loadRsaPublicKey}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 flex items-center gap-1"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                Đọc khóa RSA
              </button>
            </div>

            {pubKeyInfo ? (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                  <div>
                    <div className="text-[10px] uppercase text-slate-500">SHA-256 Key Fingerprint</div>
                    <div className="font-mono text-[11px] font-bold text-cyan-300 mt-0.5">
                      {pubKeyInfo.jwk.fingerprintSha256}
                    </div>
                  </div>

                  {pubKeyInfo.isRegisteredInBackend ? (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-bold text-emerald-300">
                      ĐÃ ĐĂNG KÝ SỔ CÁI TIN CẬY
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRegisterCurrentKey}
                      className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold text-[11px]"
                    >
                      + Đăng ký khóa này vào Sổ cái
                    </button>
                  )}
                </div>

                <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                    <span>JWK Public Key (node:crypto • {pubKeyInfo.jwk.modulusBits} bits)</span>
                    <span>e = "{pubKeyInfo.jwk.e}" (0x{pubKeyInfo.exponentHex.replace(/\s/g, '')})</span>
                  </div>
                  <div className="font-mono text-[10px] text-slate-300 break-all">
                    n = "{pubKeyInfo.jwk.n}"
                  </div>
                </div>

                {/* 2 Nút kiểm thử thực chiến: Thẻ thật vs Giả lập Thẻ giả */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRunChallenge(false)}
                    className="py-2.5 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Zap className="w-4 h-4" />
                    Test Xác Thực Thẻ Thật (RSA-1024)
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRunChallenge(true)}
                    className="py-2.5 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Bug className="w-4 h-4 text-rose-400" />
                    Giả Lập Thẻ Clone / Sai Chữ Ký
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400 text-center">
                Thẻ đang cắm là thẻ trắng chưa sinh cặp khóa RSA-1024. Hãy phát hành thẻ trước!
              </div>
            )}
          </div>

          {/* Kết quả chi tiết phiên Challenge-Response */}
          {challengeReport && (
            <div
              className={`p-4 rounded-xl border space-y-2.5 text-xs ${
                challengeReport.authentic
                  ? 'bg-emerald-950/25 border-emerald-500/50'
                  : 'bg-rose-950/30 border-rose-500/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-extrabold flex items-center gap-1.5 ${
                    challengeReport.authentic ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {challengeReport.authentic ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" />
                  )}
                  {challengeReport.authentic
                    ? 'VERIFIED — THẺ THẬT CHÍNH HÃNG'
                    : 'REJECTED — PHÁT HIỆN CHỮ KÝ / THẺ GIẢ MẠO'}
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {challengeReport.elapsedMs} ms
                </span>
              </div>

              <p className="text-slate-200">{challengeReport.verdictMessage}</p>

              <div className="p-2.5 rounded-lg bg-slate-950 font-mono text-[10px] space-y-1.5">
                <div>
                  <span className="text-slate-500">1. Random Challenge (16B Backend → Card): </span>
                  <div className="text-cyan-300 break-all mt-0.5">
                    {challengeReport.challengeHex}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">
                    2. RSA-1024 Signature (128B Card → Backend
                    {challengeReport.tamperedSimulation ? ' • ĐÃ ĐẢO BIT GIẢ MẠO BYTE[0]' : ''}):
                  </span>
                  <div
                    className={`break-all mt-0.5 ${
                      challengeReport.signatureValid ? 'text-emerald-300' : 'text-rose-400'
                    }`}
                  >
                    {challengeReport.signatureHex}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
