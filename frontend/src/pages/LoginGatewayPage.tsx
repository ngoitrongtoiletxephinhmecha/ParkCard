import React, { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useCardContext } from '../context/CardContext';
import { api, ApiRequestError } from '../services/api';
import { CardDeckBar } from '../components/card/CardDeckBar';
import { ModeSwitch } from '../components/layout/Header';
import { Button, Dot, Field, StatusBadge, Tone } from '../components/ui';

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

  const kioskBadge: { tone: Tone; label: string } = isLocked
    ? { tone: 'error', label: 'Đã khoá PIN' }
    : !reader?.cardPresent
      ? { tone: 'warn', label: 'Chưa đặt thẻ' }
      : isBlankCard
        ? { tone: 'warn', label: 'Thẻ trắng' }
        : { tone: 'ok', label: 'Sẵn sàng' };

  return (
    <div className="min-h-screen flex flex-col">
      <a href="#login-main" className="skip-link">
        Bỏ qua tới nội dung chính
      </a>

      <header className="bg-white border-b border-line">
        <div className="max-w-6xl mx-auto h-16 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <span className="text-lg font-medium text-ink" style={{ letterSpacing: '-0.03em' }}>
              ParkSmart
            </span>
            <span className="hidden sm:inline text-xs text-stone-500 truncate">
              Hệ thống thẻ thông minh khu vui chơi
            </span>
          </div>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="hidden md:block">
              {!backendOnline ? (
                <StatusBadge tone="error">Máy chủ chưa chạy</StatusBadge>
              ) : reader?.cardPresent && reader?.appletSelected ? (
                <StatusBadge tone="ok">
                  <span className="truncate max-w-[220px]" title={reader.activeReader ?? undefined}>
                    {readerName || 'Đầu đọc sẵn sàng'}
                  </span>
                </StatusBadge>
              ) : (
                <StatusBadge tone="warn">
                  <span className="truncate max-w-[220px]">{readerName || 'Chưa có đầu đọc JCIDE'}</span>
                </StatusBadge>
              )}
            </div>
            <ModeSwitch mode={mode} onChange={switchMode} />
            <Button onClick={handleScanCard} loading={busyScan} icon={<RefreshCw className="w-4 h-4" />}>
              <span className="hidden sm:inline">Kết nối lại</span>
            </Button>
          </div>
        </div>
      </header>

      <main
        id="login-main"
        tabIndex={-1}
        className="outline-none flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-8 lg:py-10"
      >
        <div className="max-w-2xl mb-6">
          <h1 className="text-2xl font-medium text-ink">Đăng nhập</h1>
          <p className="mt-1.5 text-sm text-stone-500">
            Chọn thẻ trong khay để mở kiosk dành cho du khách, hoặc đăng nhập quản trị để phát hành thẻ và
            vận hành hệ thống.
          </p>
        </div>

        {backendOnline && mode === 'pcsc' && !reader?.cardPresent && (
          <div className="mb-6 px-6 py-3.5 panel flex flex-wrap items-center justify-between gap-3 text-sm text-ink">
            <span className="flex items-center gap-2.5">
              <Dot tone="warn" />
              <span>Chế độ PC/SC chưa thấy thẻ trên đầu đọc ảo JCIDE (JAVACOS Virtual Contact Reader 0).</span>
            </span>
            <button type="button" onClick={() => switchMode('mock')} className="link text-sm">
              Chuyển sang chế độ Mock
            </button>
          </div>
        )}

        <div className="mb-6">
          <CardDeckBar />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          {/* Cột trái: Kiosk du khách */}
          <section className="panel overflow-hidden flex flex-col" aria-labelledby="kiosk-title">
            <header className="px-6 py-5 border-b border-line">
              <div className="flex items-center justify-between gap-3">
                <h2 id="kiosk-title" className="text-lg font-medium text-ink">
                  Kiosk du khách
                </h2>
                <StatusBadge tone={kioskBadge.tone}>{kioskBadge.label}</StatusBadge>
              </div>
              <p className="mt-1.5 text-sm text-stone-500">
                Tra cứu số dư, nạp ví, chạm thẻ trò chơi và đổi quà tích điểm.
              </p>
            </header>

            <dl className="px-6 divide-y divide-line border-b border-line text-sm">
              <div className="min-h-[44px] py-2.5 flex items-center justify-between gap-4">
                <dt className="text-stone-500 shrink-0">Thẻ trên đầu đọc</dt>
                <dd className="text-ink font-medium text-right truncate">
                  {reader?.cardPresent ? (
                    reader.publicPeek?.isFormatted ? (
                      <>
                        <span className="font-mono">{reader.publicPeek.cardId}</span>
                        <span className="text-stone-400 font-normal"> · </span>
                        {reader.publicPeek.tierName}
                      </>
                    ) : (
                      <span className="text-stone-600 font-normal">Thẻ trắng chưa phát hành</span>
                    )
                  ) : (
                    <span className="text-stone-500 font-normal">Chưa đặt thẻ</span>
                  )}
                </dd>
              </div>

              <div className="min-h-[44px] py-2.5 flex items-center justify-between gap-4">
                <dt className="text-stone-500 shrink-0">Lượt thử PIN còn lại</dt>
                <dd className="flex items-center gap-3 shrink-0">
                  <span className="flex gap-1" aria-hidden="true">
                    {[1, 2, 3].map((idx) => (
                      <span
                        key={idx}
                        className={`w-5 h-1.5 rounded-full ${!isLocked && idx <= triesRemaining ? 'bg-ink' : 'bg-stone-200'
                          }`}
                      />
                    ))}
                  </span>
                  <span className="text-ink font-medium tabular">
                    {isLocked ? '0/3 · Đã khoá' : `${triesRemaining}/3 lượt`}
                  </span>
                </dd>
              </div>
            </dl>

            {isLocked ? (
              <div className="flex-1 flex flex-col">
                <div className="p-6 flex-1 flex flex-col justify-center">
                  <div className="flex items-center gap-2 text-sm font-medium text-ink">
                    <Dot tone="error" />
                    <span>Thẻ bị khoá bảo mật sau 3 lần nhập sai PIN (SW 6983)</span>
                  </div>
                  <p className="mt-1.5 text-sm text-stone-500">
                    Kiosk du khách không thể tự mở khoá. Vui lòng đăng nhập quản trị để khôi phục bằng mã PUK.
                  </p>
                </div>
                <div className="px-6 py-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
                  <Button variant="secondary" onClick={() => adminUserInputRef.current?.focus()}>
                    Chuyển sang quản trị
                  </Button>
                  <span className="text-xs text-stone-500">Yêu cầu mã PUK 8 chữ số</span>
                </div>
              </div>
            ) : isBlankCard ? (
              <div className="flex-1 flex flex-col">
                <div className="p-6 flex-1 flex flex-col justify-center">
                  <div className="flex items-center gap-2 text-sm font-medium text-ink">
                    <Dot tone="warn" />
                    <span>Phôi thẻ trắng chưa được kích hoạt</span>
                  </div>
                  <p className="mt-1.5 text-sm text-stone-500">
                    Thẻ này chưa có hồ sơ 128 byte và mã PIN khởi tạo. Đăng nhập quản trị để phát hành thẻ mới.
                  </p>
                </div>
                <div className="px-6 py-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
                  <Button variant="secondary" onClick={() => adminUserInputRef.current?.focus()}>
                    Chuyển sang quản trị
                  </Button>
                  <span className="text-xs text-stone-500">Sẵn sàng phát hành lần đầu</span>
                </div>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleUserLogin();
                }}
                className="flex-1 flex flex-col"
              >
                <div className="p-6 flex-1">
                  <Field
                    id="kiosk-pin"
                    label="Mã PIN chủ thẻ"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    required
                    maxLength={8}
                    value={userPin}
                    onChange={(e) => setUserPin(e.target.value)}
                    aside={
                      <span className="text-xs text-stone-500">
                        PIN mẫu: <span className="font-mono text-ink">123456</span>
                      </span>
                    }
                    hint="Nhập 4 đến 8 chữ số để mở khoá hồ sơ AES-128 và ký xác thực RSA."
                    className="font-mono"
                  />
                </div>

                <div className="px-6 py-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
                  <Button type="submit" variant="primary" loading={busyUser} disabled={!reader?.cardPresent}>
                    Mở kiosk du khách
                  </Button>
                  <Button
                    variant="danger"
                    disabled={busyUser || !reader?.cardPresent}
                    onClick={() => handleUserLogin('000000')}
                    title="Gửi PIN sai để kiểm thử kịch bản khoá thẻ"
                  >
                    Thử PIN sai
                  </Button>
                </div>
              </form>
            )}
          </section>

          {/* Cột phải: Quản trị */}
          <section className="panel overflow-hidden flex flex-col" aria-labelledby="admin-title">
            <header className="px-6 py-5 border-b border-line">
              <div className="flex items-center justify-between gap-3">
                <h2 id="admin-title" className="text-lg font-medium text-ink">
                  Quản trị
                </h2>
                <StatusBadge tone="neutral">Quầy vé · Vận hành</StatusBadge>
              </div>
              <p className="mt-1.5 text-sm text-stone-500">
                Phát hành thẻ mới, mở khoá PUK và quản lý danh mục khu vui chơi.
              </p>
            </header>

            <form onSubmit={handleAdminSubmit} className="flex-1 flex flex-col">
              <div className="p-6 flex-1 space-y-4">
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
                  aside={
                    <span className="text-xs text-stone-500">
                      Tài khoản mẫu: <span className="font-mono text-ink">admin / admin123</span>
                    </span>
                  }
                />
              </div>

              <div className="px-6 py-4 border-t border-line flex flex-wrap items-center justify-between gap-3">
                <Button type="submit" variant="primary" loading={busyAdmin}>
                  Đăng nhập quản trị
                </Button>
              </div>
            </form>
          </section>
        </div>
      </main>

      <footer className="border-t border-line bg-white">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
          <span>ParkSmart · Java Card 2.2.2 · Chuẩn giao tiếp PC/SC</span>
          <span className="font-mono">AID 112233445501 · PUK mẫu 99999999</span>
        </div>
      </footer>
    </div>
  );
};
