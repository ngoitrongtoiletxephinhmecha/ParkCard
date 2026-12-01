import React, { useRef, useState } from 'react';
import {
  CreditCard,
  ShieldCheck,
  ShieldAlert,
  Unlock,
  KeyRound,
  Cpu,
  Radio,
  RefreshCw,
  WifiOff,
  CheckCircle2,
  ArrowRight,
  UserCheck,
  Lock,
} from 'lucide-react';
import { useCardContext } from '../context/CardContext';
import { api, ApiRequestError } from '../services/api';
import { CardDeckBar } from '../components/card/CardDeckBar';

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
      notify('warning', 'Chưa kết nối được Applet trên thẻ', err?.message);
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
          'THẺ ĐÃ BỊ KHÓA BẢO MẬT (SW=6983)!',
          'Quý khách đã nhập sai PIN đủ 3 lần. Vui lòng đăng nhập Cổng Admin bên phải để mở khóa PUK!'
        );
      } else {
        notify('warning', 'Đăng nhập thẻ không thành công', err?.message);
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
      notify('error', 'Đăng nhập Quản trị thất bại', err?.message);
    } finally {
      setBusyAdmin(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between relative overflow-hidden">
      {/* Hiệu ứng ánh sáng nền */}
      <div className="pointer-events-none absolute -top-40 left-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 right-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl" />

      {/* Thanh trạng thái Đầu đọc phía trên cùng */}
      <header className="relative z-10 border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-md px-6 py-3.5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base text-white">ParkSmart Card System</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  AID: 112233445501
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Hệ thống Quản lý Thẻ Thông Minh Khu Vui Chơi & Giải Trí (Java Card 2.2.2)
              </p>
            </div>
          </div>

          {/* Trạng thái đầu đọc & Chuyển nhanh PC/SC <-> Mock để dễ test */}
          <div className="flex flex-wrap items-center gap-2.5">
            {!backendOnline ? (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
                <WifiOff className="w-3.5 h-3.5" />
                Backend (:3001) chưa bật
              </span>
            ) : reader?.cardPresent && reader?.appletSelected ? (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <Radio className="w-3.5 h-3.5" />
                {reader.activeReader}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-medium">
                <Cpu className="w-3.5 h-3.5" />
                {reader?.activeReader || 'Chưa kết nối JCIDE (JAVACOS)'}
              </span>
            )}

            <div className="inline-flex rounded-xl bg-slate-950 p-1 border border-slate-800">
              <button
                type="button"
                onClick={() => switchMode('pcsc')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  mode === 'pcsc'
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                PC/SC (JCIDE)
              </button>
              <button
                type="button"
                onClick={() => switchMode('mock')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  mode === 'mock'
                    ? 'bg-violet-500 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Mock Mode
              </button>
            </div>

            <button
              type="button"
              onClick={handleScanCard}
              disabled={busyScan}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyScan ? 'animate-spin text-cyan-400' : ''}`} />
              SELECT Thẻ
            </button>
          </div>
        </div>
      </header>

      {/* Khu vực Chọn Vai Trò Đăng Nhập: USER KIOSK vs ADMIN PORTAL */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-6">
        <div className="max-w-5xl w-full space-y-6">
          <div className="text-center space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Chọn Cổng Truy Cập Hệ Thống ParkSmart
            </h1>
            <p className="text-sm text-slate-400 max-w-2xl mx-auto">
              Hệ thống phân tách độc lập giữa <strong>Kiosk Tự Phục Vụ Du Khách (USER — Xác thực bằng Thẻ & Mã PIN)</strong> và <strong>Cổng Quản Trị Vận Hành (ADMIN — Phát hành thẻ, Mở khóa PUK & Quản lý khu vui chơi)</strong>.
            </p>
          </div>

          {/* Gợi ý nhanh nếu đang ở PC/SC mà chưa bật JCIDE */}
          {backendOnline && mode === 'pcsc' && !reader?.cardPresent && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
              <span>
                Đang ở chế độ <strong>PC/SC thật</strong> nhưng chưa phát hiện thẻ ảo trên JCIDE (`JAVACOS Virtual Contact Reader 0`). Hãy bật Simulator trên JCIDE hoặc chuyển nhanh sang Mock Mode để test ngay!
              </span>
              <button
                type="button"
                onClick={() => switchMode('mock')}
                className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold"
              >
                Bật Mock Mode ngay
              </button>
            </div>
          )}

          {/* Khay Đựng Nhiều Thẻ Ảo (Multi-Card Deck) — Chọn thẻ A, thẻ B hoặc lấy thêm phôi thẻ trắng */}
          <CardDeckBar />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* ==================== CỔNG 1: USER KIOSK (THẺ + PIN) ==================== */}
            <div className="p-6 rounded-3xl bg-slate-900/90 border border-cyan-500/30 shadow-xl shadow-cyan-950/20 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                      <CreditCard className="w-6 h-6" />
                    </div>
                    <div>
                      <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-400 font-semibold">
                        ROLE: USER (CHỦ THẺ)
                      </span>
                      <h2 className="text-lg font-bold text-white">Kiosk Tự Phục Vụ Du Khách</h2>
                    </div>
                  </div>
                </div>

                {/* Trạng thái thẻ đặt trên đầu đọc */}
                <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Thẻ nhận diện trên đầu đọc:</span>
                    {reader?.cardPresent ? (
                      reader.publicPeek?.isFormatted ? (
                        <span className="font-mono font-bold text-cyan-300">
                          {reader.publicPeek.cardId} • {reader.publicPeek.tierName}
                        </span>
                      ) : (
                        <span className="text-amber-300 font-medium">Thẻ trắng (Chưa phát hành)</span>
                      )
                    ) : (
                      <span className="text-slate-500">Chưa đặt thẻ lên đầu đọc</span>
                    )}
                  </div>

                  {/* Thanh hiển thị 3 lượt thử PIN */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Trạng thái bảo mật OwnerPIN:</span>
                      <span
                        className={`font-mono font-bold ${
                          isLocked
                            ? 'text-rose-400'
                            : triesRemaining < 3
                            ? 'text-amber-300'
                            : 'text-emerald-400'
                        }`}
                      >
                        {isLocked
                          ? 'ĐÃ BỊ KHÓA CỨNG (0/3)'
                          : `Còn ${triesRemaining}/3 lượt thử`}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[1, 2, 3].map((idx) => (
                        <div
                          key={idx}
                          className={`h-1.5 rounded-full ${
                            idx <= triesRemaining && !isLocked
                              ? triesRemaining === 1
                                ? 'bg-amber-400'
                                : 'bg-emerald-400'
                              : 'bg-rose-500/30 border border-rose-500/40'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Xử lý trường hợp Thẻ bị Khóa 6983 hoặc Thẻ Trắng */}
                {isLocked ? (
                  <div className="p-4 rounded-2xl bg-rose-950/40 border border-rose-500/50 space-y-2.5">
                    <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      THẺ ĐANG BỊ KHÓA DO NHẬP SAI PIN 3 LẦN (SW=6983)
                    </div>
                    <p className="text-xs text-rose-200/80 leading-relaxed">
                      Du khách không thể tự mở khóa tại Kiosk. Vui lòng đăng nhập <strong>Cổng Quản Trị Viên (ADMIN)</strong> bên phải để mở khóa bằng Admin Master PUK!
                    </p>
                    <button
                      type="button"
                      onClick={() => adminUserInputRef.current?.focus()}
                      className="text-xs font-bold text-rose-300 hover:text-white underline flex items-center gap-1"
                    >
                      Chuyển sang Cổng Admin để cứu thẻ ngay <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : isBlankCard ? (
                  <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1.5">
                    <div className="font-bold">Thẻ trắng chưa được kích hoạt!</div>
                    <p className="text-slate-300">
                      Hãy đăng nhập <strong>Cổng Quản Trị Viên (ADMIN)</strong> bên phải để phát hành thông tin 128-byte và tạo mã PIN lần đầu cho thẻ này.
                    </p>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleUserLogin();
                    }}
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <label className="text-xs text-slate-300 font-medium flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-cyan-400" />
                        Nhập mã PIN chủ thẻ (Mặc định thẻ mẫu: <code className="text-cyan-300">123456</code>)
                      </label>
                      <button
                        type="button"
                        disabled={busyUser || !reader?.cardPresent}
                        onClick={() => handleUserLogin('000000')}
                        className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-medium disabled:opacity-40"
                        title="Bấm 3 lần để demo kịch bản khách nhập sai PIN bị khóa thẻ ngay tại Kiosk"
                      >
                        Test bấm PIN sai
                      </button>
                    </div>

                    <input
                      type="password"
                      required
                      maxLength={8}
                      value={userPin}
                      onChange={(e) => setUserPin(e.target.value)}
                      placeholder="Nhập 4–8 chữ số mã PIN"
                      className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 font-mono text-base tracking-[0.3em] text-center text-white focus:outline-none focus:border-cyan-400"
                    />

                    <button
                      type="submit"
                      disabled={busyUser || !reader?.cardPresent}
                      className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 disabled:opacity-40"
                    >
                      <Unlock className="w-4 h-4" />
                      Mở Khóa Thẻ & Vào Kiosk Du Khách
                    </button>
                  </form>
                )}
              </div>

              <div className="pt-3 border-t border-slate-800/80 space-y-1.5 text-[11px] text-slate-400">
                <div className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-cyan-400" />
                  Quyền hạn của Du Khách (USER):
                </div>
                <p>
                  • Xem thẻ 3D, số dư, điểm thưởng, đổi PIN cá nhân & nạp ví Kiosk • Chạm thẻ chơi trò chơi, Check-in cổng, đặt lịch FastPass & đổi quà tích điểm.
                </p>
              </div>
            </div>

            {/* ==================== CỔNG 2: ADMIN PORTAL ==================== */}
            <div className="p-6 rounded-3xl bg-slate-900/90 border border-amber-500/30 shadow-xl shadow-amber-950/10 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-semibold">
                      ROLE: ADMIN (QUẢN TRỊ & QUẦY VÉ)
                    </span>
                    <h2 className="text-lg font-bold text-white">Cổng Quản Trị & Vận Hành</h2>
                  </div>
                </div>

                <form onSubmit={handleAdminSubmit} className="space-y-3.5 pt-1">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Tài khoản Quản trị viên
                    </label>
                    <input
                      ref={adminUserInputRef}
                      type="text"
                      required
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs text-slate-300">Mật khẩu Quản trị</label>
                      <span className="text-[11px] font-mono text-slate-400">
                        Mặc định: <code className="text-amber-300">admin / admin123</code>
                      </span>
                    </div>
                    <input
                      type="password"
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busyAdmin}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 disabled:opacity-50"
                  >
                    <KeyRound className="w-4 h-4" />
                    Đăng Nhập Cổng Quản Trị (ADMIN)
                  </button>
                </form>

                <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-1.5 text-xs">
                  <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Đặc quyền chuyên biệt chỉ có ở ADMIN:
                  </div>
                  <ul className="text-[11px] text-slate-400 space-y-1 list-disc pl-4">
                    <li>Phát hành thẻ mới 128-byte (<code className="text-slate-300">INS 0x20 + 0x30</code>) & Nâng hạng gói vé</li>
                    <li>Mở khóa thẻ bị khóa <code className="text-rose-300">6983</code> bằng Admin PUK (<code className="text-slate-300">INS 0x26</code>)</li>
                    <li>Xóa trắng thu hồi thẻ (<code className="text-slate-300">INS 0x34</code>) & CRUD Trò chơi / Gói vé</li>
                    <li>Bắn lệnh Raw APDU & Soi bản đồ bộ nhớ 128-Byte EEPROM</li>
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-500 font-mono">
                <span>Master PUK trên thẻ: 99999999</span>
                <span>RBAC Enforced (API + UI)</span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 py-3 text-center text-xs text-slate-500 border-t border-slate-900">
        ParkSmart Card System • Java Card 2.2.2 + Windows PC/SC Bridge + Full-stack RBAC
      </footer>
    </div>
  );
};
