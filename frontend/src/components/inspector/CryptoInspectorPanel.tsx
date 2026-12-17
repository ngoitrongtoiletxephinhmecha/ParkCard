import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useCardContext } from '../../context/CardContext';
import { api } from '../../services/api';
import { CiphertextEepromDump, RsaChallengeReport, RsaPublicKeyResponse } from '../../types/parksmart';
import { Button, Dot, StatusBadge } from '../ui';

const Row: React.FC<{ label: React.ReactNode; children: React.ReactNode; mono?: boolean }> = ({
  label,
  children,
  mono,
}) => (
  <div className="py-3 grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1 sm:gap-4">
    <dt className="text-sm text-stone-500">{label}</dt>
    <dd
      className={`text-sm text-ink min-w-0 [overflow-wrap:anywhere] ${mono ? 'font-mono text-xs leading-5' : ''}`}
    >
      {children}
    </dd>
  </div>
);

const SectionHead: React.FC<{
  title: string;
  description: React.ReactNode;
  actions?: React.ReactNode;
}> = ({ title, description, actions }) => (
  <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
    <div className="min-w-0 max-w-xl">
      <h3 className="text-base text-ink">{title}</h3>
      <p className="mt-1 text-sm text-stone-500">{description}</p>
    </div>
    {actions && <div className="flex items-center gap-2">{actions}</div>}
  </div>
);

export const CryptoInspectorPanel: React.FC = () => {
  const { unlockedCard, reader, refreshReaderAndLogs, notify } = useCardContext();
  const [subTab, setSubTab] = useState<'aes' | 'rsa'>('aes');
  const [busy, setBusy] = useState(false);

  // State AES-128 EEPROM Ciphertext & Key-Wrapping
  const [photo, setPhoto] = useState<import('../../types/parksmart').AvatarDump>();
  const [cipherDump, setCipherDump] = useState<CiphertextEepromDump | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<CiphertextEepromDump | null>(null);

  // State RSA-1024 Challenge-Response
  const [pubKeyInfo, setPubKeyInfo] = useState<RsaPublicKeyResponse | null>(null);
  const [challengeReport, setChallengeReport] = useState<RsaChallengeReport | null>(null);

  const loadAesDump = async () => {
    setPhoto(undefined);
    setCipherDump(null);
    if (!reader?.cardStatus?.dataInitialized) return;
    setBusy(true);
    try {
      const res = await api.getEepromCipherDump();
      setCipherDump(res.data);
      setPhoto((await api.avatarDump()).data);
      await refreshReaderAndLogs(false);
    } catch (err: any) {
      notify('warning', 'Chưa đọc được vùng nhớ mã hoá', err?.message);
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
      notify('warning', 'Chưa đọc được khoá công khai RSA', err?.message);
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
  }, [subTab, reader?.activeSlotId, reader?.publicPeek?.cardId, reader?.cardStatus?.pinValidated]);

  const handleRunChallenge = async (simulateTamper: boolean) => {
    setBusy(true);
    try {
      const res = await api.runRsaChallenge(simulateTamper);
      setChallengeReport(res.data);
      await refreshReaderAndLogs(false);
      notify(
        res.data.authentic ? 'success' : 'error',
        res.data.authentic ? 'Thẻ hợp lệ, chữ ký RSA khớp' : 'Chữ ký RSA không khớp, nghi thẻ giả',
        res.data.verdictMessage,
      );
    } catch (err: any) {
      notify('error', 'Chưa chạy được challenge-response RSA', err?.message);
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
      notify('error', 'Chưa đăng ký được khoá công khai', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const dekChanged =
    savedSnapshot && cipherDump && savedSnapshot.wrappedDekHex !== cipherDump.wrappedDekHex;
  const cipherUnchanged =
    savedSnapshot && cipherDump && savedSnapshot.ciphertextHex === cipherDump.ciphertextHex;

  return (
    <div className="space-y-6">
      <div className="segmented" role="group" aria-label="Loại kiểm tra">
        {(
          [
            ['aes', 'AES-128 và bọc khoá'],
            ['rsa', 'Xác thực RSA-1024'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={subTab === id}
            onClick={() => setSubTab(id)}
            className={`px-3 rounded-md text-xs font-medium transition-colors ${
              subTab === id ? 'bg-ink text-white' : 'text-stone-600 hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="space-y-2 text-xs">
        <h3 className="text-sm font-semibold">RSA-1024 trên thẻ hiện tại</h3>
        {['CONNECT', 'LOGIN', 'TOPUP', 'GAME_TAP'].map((point, i) => {
          const check = reader?.rsaChecks?.find(
            (c) =>
              c.checkpoint === point ||
              (i === 3 && c.checkpoint === 'REDEEM_GIFT') ||
              (i === 2 && c.checkpoint === 'TOPUP_CREATE'),
          );
          return (
            <div key={point} className="flex justify-between">
              <span>{['Kết nối', 'Đăng nhập', 'Nạp tiền', 'Trò chơi và đổi quà'][i]}</span>
              <span>
                {check
                  ? (check.valid ? 'Hợp lệ' : 'Từ chối') +
                    ' · ' +
                    new Date(check.at).toLocaleTimeString('vi-VN')
                  : 'Chưa kiểm tra'}
              </span>
            </div>
          );
        })}
      </section>
      {subTab === 'aes' && (
        <section className="text-xs space-y-2">
          <strong>PBKDF2-HMAC-SHA1 · 100 vòng · salt 8 byte</strong>
          <p>
            Ảnh AES-128-CBC · {photo?.length || 0} / 6.144 byte · {photo?.chunks || 0} gói
          </p>
          {!!photo?.length && (
            <>
              <p className="font-mono break-all">IV {photo.avatarIv}</p>
              <pre className="whitespace-pre-wrap break-all bg-stone-100 p-3 rounded-lg">
                {photo.ciphertextHex}
              </pre>
            </>
          )}
        </section>
      )}
      {subTab === 'aes' && (
        <>
          <section>
            <SectionHead
              title="Bản mã EEPROM"
              description="INS 0x36. Đổi PIN chỉ bọc lại khoá DEK 16 byte, 128 byte bản mã giữ nguyên."
              actions={
                <>
                  {cipherDump && !cipherDump.isBlankCiphertext && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setSavedSnapshot(cipherDump);
                        notify(
                          'info',
                          'Đã lưu mốc đối chứng',
                          'Đổi PIN rồi bấm Làm mới: Wrapped DEK sẽ khác, bản mã giữ nguyên.',
                        );
                      }}
                    >
                      Lưu mốc đối chứng
                    </Button>
                  )}
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={loadAesDump}
                    icon={<RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />}
                  >
                    Làm mới
                  </Button>
                </>
              }
            />

            {savedSnapshot && cipherDump && dekChanged && cipherUnchanged && (
              <div className="my-3 p-4 rounded-lg border border-line text-sm" role="status">
                <div className="flex items-center gap-2 font-medium text-ink">
                  <Dot tone="ok" />
                  Bọc khoá hoạt động đúng
                </div>
                <p className="mt-1 text-stone-600">
                  Phiên bản bọc khoá tăng từ v{savedSnapshot.keyWrapVersion} lên v
                  {cipherDump.keyWrapVersion} và Wrapped DEK đã đổi. 128 byte bản mã không đổi byte nào,
                  dữ liệu vẫn giải mã đầy đủ.
                </p>
              </div>
            )}

            {cipherDump ? (
              <dl className="divide-y divide-line border-y border-line">
                <Row label="Phiên bản bọc khoá">
                  <span className="tabular">v{cipherDump.keyWrapVersion}</span>
                  <span className="text-stone-500"> · AES-128 dual wrap</span>
                </Row>
                <Row label="DEK trên RAM thẻ">
                  {reader?.cardStatus?.pinValidated ? (
                    <StatusBadge tone="ok">Đã giải bọc</StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">Đã xoá khỏi RAM</StatusBadge>
                  )}
                </Row>
                <Row label="IV (AES-CBC, 16 byte)" mono>
                  {cipherDump.ivHex}
                </Row>
                <Row
                  label={
                    <span className="flex items-center gap-2">
                      Wrapped DEK
                      {dekChanged && <StatusBadge tone="warn">Đã đổi</StatusBadge>}
                    </span>
                  }
                  mono
                >
                  {cipherDump.wrappedDekHex}
                </Row>
                <Row label="Bản mã, 128 byte" mono>
                  <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-mono">
                    {cipherDump.ciphertextHex}
                  </pre>
                </Row>
              </dl>
            ) : (
              <p className="py-6 text-sm text-stone-500">Chưa có thẻ hoặc thẻ chưa được phát hành.</p>
            )}
          </section>

          <section>
            <SectionHead
              title="Bản rõ sau giải mã"
              description="Thẻ giải bọc DEK trên RAM sau khi xác thực PIN, rồi giải mã 128 byte để đối chiếu."
            />
            {unlockedCard ? (
              <>
                <dl className="divide-y divide-line border-y border-line">
                  <Row label="CRC-16">
                    <span className="font-mono">0x{unlockedCard.profile.crc16}</span>
                    <span className="text-stone-500"> · khớp</span>
                  </Row>
                  <Row label="Bản rõ, 128 byte" mono>
                    <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-mono">
                      {unlockedCard.rawHex}
                    </pre>
                  </Row>
                </dl>

                <h4 className="mt-6 mb-2 text-sm font-medium text-ink">
                  {unlockedCard.segments.length} trường dữ liệu
                </h4>
                <div className="overflow-x-auto border-y border-line">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-stone-500 border-b border-line">
                        <th scope="col" className="font-medium pr-3 py-2">
                          Offset
                        </th>
                        <th scope="col" className="font-medium px-3 py-2">
                          Trường
                        </th>
                        <th scope="col" className="font-medium pl-3 py-2">
                          Giá trị
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {unlockedCard.segments.map((seg) => (
                        <tr key={seg.offset} className="align-top">
                          <td className="pr-3 py-2 font-mono text-xs text-stone-500 whitespace-nowrap">
                            {seg.offset} · {seg.size}B
                          </td>
                          <td className="px-3 py-2 text-stone-600">{seg.field}</td>
                          <td className="pl-3 py-2 min-w-0">
                            <div className="text-ink">{seg.decodedValue}</div>
                            <div className="font-mono text-xs text-stone-400 break-all">{seg.hex}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="py-4 text-sm text-stone-500 border-y border-line">
                Bản rõ đang khoá. Xác thực PIN ở trang Thẻ để thẻ giải bọc{' '}
                <code className="font-mono">sessionDek</code> và hiện dữ liệu.
              </p>
            )}
          </section>
        </>
      )}

      {subTab === 'rsa' && (
        <>
          <section>
            <SectionHead
              title="Khoá công khai RSA-1024"
              description="INS 0x40, 0x42, 0x44. Khoá riêng nằm cố định trong chip. Máy chủ dựng khoá công khai dạng JWK để phát hiện thẻ sao chép."
              actions={
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={loadRsaPublicKey}
                  icon={<RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />}
                >
                  Đọc khoá
                </Button>
              }
            />

            {pubKeyInfo ? (
              <>
                <dl className="divide-y divide-line border-y border-line">
                  <Row label="Vân tay SHA-256" mono>
                    {pubKeyInfo.jwk.fingerprintSha256}
                  </Row>
                  <Row label="Sổ cái tin cậy">
                    {pubKeyInfo.isRegisteredInBackend ? (
                      <StatusBadge tone="ok">Đã đăng ký</StatusBadge>
                    ) : (
                      <Button size="sm" onClick={handleRegisterCurrentKey}>
                        Đăng ký khoá
                      </Button>
                    )}
                  </Row>
                  <Row label="Số mũ e" mono>
                    {pubKeyInfo.jwk.e} · 0x{pubKeyInfo.exponentHex.replace(/\s/g, '')}
                  </Row>
                  <Row label={`Modulus n, ${pubKeyInfo.jwk.modulusBits} bit`} mono>
                    {pubKeyInfo.jwk.n}
                  </Row>
                </dl>

                <div className="mt-4 flex flex-wrap gap-3">
                  <Button variant="primary" disabled={busy} onClick={() => handleRunChallenge(false)}>
                    Xác thực thẻ
                  </Button>
                  <Button disabled={busy} onClick={() => handleRunChallenge(true)}>
                    Giả lập thẻ sao chép
                  </Button>
                </div>
              </>
            ) : (
              <p className="py-4 text-sm text-stone-500 border-y border-line">
                Thẻ trắng chưa có cặp khoá RSA. Phát hành thẻ trước rồi đọc lại.
              </p>
            )}
          </section>

          {challengeReport && (
            <section className="p-4 rounded-lg border border-line" aria-live="polite">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-medium text-ink">
                  <Dot tone={challengeReport.authentic ? 'ok' : 'error'} />
                  {challengeReport.authentic ? 'Thẻ hợp lệ' : 'Chữ ký không khớp, nghi thẻ giả'}
                </span>
                <span className="text-xs text-stone-500 tabular">{challengeReport.elapsedMs} ms</span>
              </div>
              <p className="mt-2 text-sm text-stone-600">{challengeReport.verdictMessage}</p>
              <dl className="mt-3 divide-y divide-line border-t border-line">
                <Row label="Challenge, 16 byte" mono>
                  {challengeReport.challengeHex}
                </Row>
                <Row
                  label={
                    <>
                      Chữ ký, 128 byte
                      {challengeReport.tamperedSimulation && (
                        <span className="block text-xs text-stone-500">đã đảo bit byte[0]</span>
                      )}
                    </>
                  }
                  mono
                >
                  <span className={challengeReport.signatureValid ? '' : 'text-red-700'}>
                    {challengeReport.signatureHex}
                  </span>
                </Row>
              </dl>
            </section>
          )}
        </>
      )}
    </div>
  );
};
