import React, { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useCardContext } from '../context/CardContext';
import { api, ApiRequestError } from '../services/api';
import { CardDeckBar } from '../components/card/CardDeckBar';
import { ModeSwitch } from '../components/layout/Header';
import { Button, Dot, Field } from '../components/ui';

export const LoginGatewayPage: React.FC = () => {
  const {
    reader,
    backendOnline,
    loginAsAdmin,
    loginAsUserCard,
    switchMode,
    refreshReaderAndLogs,
    notify,
  } = useCardContext();

  const [userPin, setUserPin] = useState('123456');
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('admin123');
  const [busyUser, setBusyUser] = useState(false);
  const [busyAdmin, setBusyAdmin] = useState(false);
  const [busyScan, setBusyScan] = useState(false);

  const adminUserInputRef = useRef<HTMLInputElement>(null);

  const mode = reader?.mode || 'pcsc';
  const cardStatus = reader?.cardStatus;
  const triesRemaining = cardStatus?.pinTriesRemaining ?? 3;
  const isLocked = Boolean(cardStatus?.pinLocked);
  const isBlankCard = Boolean(reader?.cardPresent && !cardStatus?.pinInitialized);

  const handleScanCard = async () => {
    setBusyScan(true);
    try {
      const res = await api.connectApplet();
      await refreshReaderAndLogs(true);
      notify('success', res.message);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('warning', 'Chưa kết nối được applet trên thẻ', err?.message);
    } finally {
      setBusyScan(false);
    }
  };

  const handleUserLogin = async (customPin?: string) => {
    const targetPin = customPin ?? userPin;
    setBusyUser(true);
    try {
      await loginAsUserCard(targetPin);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      if (err instanceof ApiRequestError && err.isLocked) {
        notify(
          'error',
          'Thẻ đã bị khoá (SW 6983)',
          'Đã nhập sai PIN 3 lần. Quản trị viên cần mở khoá thẻ bằng mã PUK.'
        );
      } else {
        notify('warning', 'Không mở được thẻ', err?.message);
      }
    } finally {
      setBusyUser(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAdmin(true);
    try {
      await loginAsAdmin(adminUsername, adminPassword);
    } catch (err: any) {
      notify('error', 'Không đăng nhập được', err?.message);
    } finally {
      setBusyAdmin(false);
    }
  };

  const readerName = (reader?.activeReader || '').replace(/\s*\[.*\]\s*$/, '');

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#login-main" className="skip-link">
        Bỏ qua tới nội dung chính
      </a>
      <header className="bg-white border-b border-line">
        <div className="max-w-6xl mx-auto h-16 px-4 lg:px-8 flex items-center justify-between gap-4">
          <span className="text-lg font-medium text-ink" style={{ letterSpacing: '-0.03em' }}>
            ParkSmart
          </span>
          <div className="flex items-center gap-3 min-w-0">
            <span className="hidden md:flex items-center gap-2 text-sm text-ink min-w-0">
              {!backendOnline ? (
                <>
                  <Dot tone="error" /> Máy chủ chưa chạy
                </>
              ) : reader?.cardPresent && reader?.appletSelected ? (
                <>
                  <Dot tone="ok" />
                  <span className="truncate min-w-0 max-w-[260px]" title={reader.activeReader ?? undefined}>
                    {readerName}
                  </span>
                </>
              ) : (
                <>
                  <Dot tone="warn" />
                  <span className="truncate min-w-0 max-w-[260px]">{readerName || 'Chưa có đầu đọc JCIDE'}</span>
                </>
              )}
            </span>
            <ModeSwitch mode={mode} onChange={switchMode} />
            <Button onClick={handleScanCard} loading={busyScan} icon={<RefreshCw className="w-4 h-4" />}>
              <span className="hidden sm:inline">Kết nối lại</span>
            </Button>
          </div>
        </div>
      </header>

      <main id="login-main" tabIndex={-1} className="outline-none flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-12">
        <div className="max-w-2xl mb-8">
          <h1 className="text-3xl font-medium text-ink">Đăng nhập</h1>
          <p className="mt-2 text-base text-stone-600">
            Du khách mở kiosk bằng thẻ và mã PIN. Quản trị viên đăng nhập để phát hành thẻ, mở khoá PUK
            và quản lý khu vui chơi.
          </p>
        </div>

        {backendOnline && mode === 'pcsc' && !reader?.cardPresent && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-line bg-white text-sm text-ink">
            <span className="flex items-center gap-2">
              <Dot tone="warn" />
              Chế độ PC/SC chưa thấy thẻ trên JCIDE (JAVACOS Virtual Contact Reader 0).
            </span>
            <button type="button" onClick={() => switchMode('mock')} className="link text-sm">
              Dùng chế độ Mock
            </button>
          </div>
        )}

        <div className="mb-6">
          <CardDeckBar />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Kiosk du khách */}
          <section className="panel p-6" aria-labelledby="kiosk-title">
            <h2 id="kiosk-title" className="text-xl font-medium text-ink">
              Kiosk du khách
            </h2>
            <p className="mt-1 text-sm text-stone-500">Xem số dư, nạp ví, chơi trò chơi và đổi quà.</p>

            <dl className="mt-6 divide-y divide-line border-y border-line text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-stone-500">Thẻ trên đầu đọc</dt>
                <dd className="text-ink text-right">
                  {reader?.cardPresent ? (
                    reader.publicPeek?.isFormatted ? (
                      <>
                        <span className="font-mono">{reader.publicPeek.cardId}</span> · {reader.publicPeek.tierName}
                      </>
                    ) : (
                      'Thẻ trắng, chưa phát hành'
                    )
                  ) : (
                    'Chưa đặt thẻ'
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-stone-500">Lượt nhập PIN còn lại</dt>
                <dd className="flex items-center gap-3">
                  <span className="flex gap-1" aria-hidden="true">
                    {[1, 2, 3].map((idx) => (
                      <span
                        key={idx}
                        className={`w-6 h-1.5 rounded-full ${
                          !isLocked && idx <= triesRemaining ? 'bg-ink' : 'bg-stone-200'
                        }`}
                      />
                    ))}
                  </span>
                  <span className="text-ink tabular">{isLocked ? 'Đã khoá' : `${triesRemaining}/3`}</span>
                </dd>
              </div>
            </dl>

            {isLocked ? (
              <div className="mt-6 text-sm">
                <p className="flex items-start gap-2 text-ink">
                  <span className="mt-2">
                    <Dot tone="error" />
                  </span>
                  Thẻ bị khoá sau 3 lần nhập sai PIN (SW 6983). Kiosk không tự mở khoá được.
                </p>
                <button
                  type="button"
                  onClick={() => adminUserInputRef.current?.focus()}
                  className="link text-sm mt-3"
                >
                  Đăng nhập quản trị để mở khoá
                </button>
              </div>
            ) : isBlankCard ? (
              <p className="mt-6 text-sm text-ink">
                Thẻ này chưa được kích hoạt. Quản trị viên cần phát hành hồ sơ 128 byte và đặt mã PIN lần đầu.
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleUserLogin();
                }}
                className="mt-6 space-y-4"
              >
                <Field
                  label="Mã PIN"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  required
                  maxLength={8}
                  value={userPin}
                  onChange={(e) => setUserPin(e.target.value)}
                  hint="4 đến 8 chữ số. Thẻ mẫu dùng 123456."
                  className="font-mono tracking-[0.3em]"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" variant="primary" loading={busyUser} disabled={!reader?.cardPresent}>
                    Mở kiosk
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busyUser || !reader?.cardPresent}
                    onClick={() => handleUserLogin('000000')}
                    title="Gửi PIN sai để thử kịch bản khoá thẻ"
                  >
                    Thử PIN sai
                  </Button>
                </div>
              </form>
            )}
          </section>

          {/* Quản trị */}
          <section className="panel p-6" aria-labelledby="admin-title">
            <h2 id="admin-title" className="text-xl font-medium text-ink">
              Quản trị
            </h2>
            <p className="mt-1 text-sm text-stone-500">Quầy vé và vận hành.</p>

            <form onSubmit={handleAdminSubmit} className="mt-6 space-y-4">
              <Field
                ref={adminUserInputRef}
                id="admin-username"
                label="Tên đăng nhập"
                autoComplete="username"
                required
                value={adminUsername}
                onChange={(e) => setAdminUsername(e.target.value)}
              />
              <Field
                id="admin-password"
                label="Mật khẩu"
                type="password"
                autoComplete="current-password"
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                hint="Tài khoản mẫu: admin / admin123"
              />
              <Button type="submit" variant="primary" loading={busyAdmin}>
                Đăng nhập quản trị
              </Button>
            </form>

            <div className="mt-6 pt-6 border-t border-line">
              <h3 className="text-sm font-medium text-ink">Chỉ quản trị viên được</h3>
              <ul className="mt-2 space-y-1 text-sm text-stone-600">
                <li>Phát hành thẻ 128 byte và nâng hạng gói vé (INS 0x20, 0x30)</li>
                <li>Mở khoá thẻ SW 6983 bằng mã PUK (INS 0x26)</li>
                <li>Xoá trắng thẻ (INS 0x34), quản lý trò chơi và gói vé</li>
                <li>Gửi lệnh APDU thô và xem bộ nhớ EEPROM</li>
              </ul>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-line">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 py-4 flex flex-wrap justify-between gap-2 text-xs text-stone-500">
          <span>ParkSmart · Java Card 2.2.2 · PC/SC</span>
          <span className="font-mono">AID 112233445501 · PUK mẫu 99999999</span>
        </div>
      </footer>
    </div>
  );
};
