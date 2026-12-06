import React, { useEffect, useRef, useState } from 'react';
import {
  CreditCard,
  Shield,
  User,
  Lock,
  Eye,
  EyeOff,
  Wifi,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  Layers,
  KeyRound,
  Settings,
  X,
  AlertTriangle,
  Unlock,
  RotateCw,
} from 'lucide-react';
import { useCardContext } from '../context/CardContext';
import { api, ApiRequestError } from '../services/api';
import { CardDeckBar } from '../components/card/CardDeckBar';

const FLIP_MS = 700;

const ParkSmartBrandMark: React.FC = () => (
  <svg viewBox="0 0 64 64" className="w-11 h-11 shrink-0" aria-hidden="true">
    <path d="M14 34 L28 34 L23 56 L9 56 Z" fill="#1D4ED8" />
    <path d="M25 34 L42 34 C39 44 31 48 21 48 L25 34 Z" fill="#2563EB" />
    <path
      d="M18 10 L43 10 C53 10 58 16 56 25 C54 33 46 37 35 37 L24 37 L27 25 L36 25 C40 25 43 23 43.5 20.5 C44 18 41.5 16.5 37.5 16.5 L29 16.5 L25 34 L12.5 34 Z"
      fill="#FF6B1A"
    />
  </svg>
);

const FerrisWheelBgSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 260 280" fill="none" className={className} aria-hidden="true">
    <circle cx="130" cy="122" r="96" stroke="currentColor" strokeWidth="3" strokeOpacity="0.45" />
    <circle cx="130" cy="122" r="76" stroke="currentColor" strokeWidth="1.8" strokeDasharray="5 5" strokeOpacity="0.4" />
    <circle cx="130" cy="122" r="10" fill="currentColor" fillOpacity="0.35" />
    {Array.from({ length: 12 }).map((_, idx) => {
      const a = (idx * 30 * Math.PI) / 180;
      const x = 130 + 96 * Math.cos(a);
      const y = 122 + 96 * Math.sin(a);
      return (
        <g key={idx}>
          <line x1="130" y1="122" x2={x} y2={y} stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.35" />
          <rect x={x - 7} y={y - 5} width="14" height="11" rx="4" fill="currentColor" fillOpacity="0.45" />
        </g>
      );
    })}
    <path d="M84 268 L130 122 L176 268" stroke="currentColor" strokeWidth="4" strokeOpacity="0.4" />
    <path d="M64 268 H196" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeOpacity="0.35" />
  </svg>
);

/** Thuộc tính inert cho mặt thẻ đang bị úp, để Tab không nhảy vào ô nhập phía sau */
const inertProps = (hidden: boolean) => (hidden ? ({ inert: '', 'aria-hidden': true } as any) : {});

export const LoginGatewayPage: React.FC = () => {
  const {
    reader,
    cardDeck,
    backendOnline,
    loginAsAdmin,
    loginAsUserCard,
    switchMode,
    refreshReaderAndLogs,
    notify,
  } = useCardContext();

  const [flipped, setFlipped] = useState(false);
  const [deckModalOpen, setDeckModalOpen] = useState(false);

  const [userPin, setUserPin] = useState('123456');
  const [showPin, setShowPin] = useState(false);
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('admin123');
  const [showAdminPass, setShowAdminPass] = useState(false);

  const [busyUser, setBusyUser] = useState(false);
  const [busyAdmin, setBusyAdmin] = useState(false);
  const [busyScan, setBusyScan] = useState(false);

  const pinInputRef = useRef<HTMLInputElement>(null);
  const adminUserInputRef = useRef<HTMLInputElement>(null);

  const mode = reader?.mode || 'pcsc';
  const cardStatus = reader?.cardStatus;
  const triesRemaining = cardStatus?.pinTriesRemaining ?? 3;
  const isLocked = Boolean(cardStatus?.pinLocked);
  const isBlankCard = Boolean(reader?.cardPresent && !cardStatus?.pinInitialized);
  const formattedCard = Boolean(reader?.cardPresent && reader?.publicPeek?.isFormatted);
  const activeSlot = cardDeck?.slots.find((s) => s.isActiveInReader);

  // Sau khi lật xong thì đưa con trỏ vào ô nhập đầu tiên của mặt vừa hiện
  useEffect(() => {
    const t = setTimeout(() => {
      if (flipped) adminUserInputRef.current?.focus();
      else pinInputRef.current?.focus();
    }, FLIP_MS);
    return () => clearTimeout(t);
  }, [flipped]);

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
    setBusyUser(true);
    try {
      await loginAsUserCard(customPin ?? userPin);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      if (err instanceof ApiRequestError && err.isLocked) {
        notify('error', 'Thẻ đã bị khoá (SW 6983)', 'Đã nhập sai PIN 3 lần. Quản trị viên cần mở khoá bằng mã PUK.');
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

  const pinBarColor = triesRemaining === 3 ? 'bg-emerald-500' : 'bg-amber-500';

  return (
    <div className="relative min-h-screen flex flex-col justify-between overflow-hidden bg-gradient-to-b from-[#EAF2FF] via-[#F4F8FF] to-[#E6F0FF]">
      <a href="#login-main" className="skip-link">
        Bỏ qua tới nội dung chính
      </a>

      {/* Nền khu vui chơi */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <svg className="absolute -top-8 -left-10 w-80 h-56 text-blue-300/45" viewBox="0 0 360 240" fill="currentColor">
          <path d="M0 0 H340 C265 48 235 128 135 155 C60 175 25 210 0 240 Z" />
        </svg>
        <svg className="absolute -bottom-6 -left-6 w-80 h-44" viewBox="0 0 360 180" fill="none">
          <path d="M0 70 C85 80 140 130 245 180 H0 Z" fill="#FB923C" fillOpacity="0.82" />
          <path d="M0 105 C95 115 160 148 225 180 H0 Z" fill="#1D4ED8" />
        </svg>
        <svg className="absolute -bottom-8 -right-8 w-96 h-56" viewBox="0 0 400 220" fill="none">
          <path d="M400 35 C310 65 255 150 110 220 H400 Z" fill="#93C5FD" fillOpacity="0.45" />
          <path d="M400 95 C325 120 275 175 185 220 H400 Z" fill="#60A5FA" fillOpacity="0.35" />
        </svg>
        <FerrisWheelBgSvg className="hidden lg:block absolute -left-16 bottom-20 w-72 h-72 text-blue-400/45" />
        <FerrisWheelBgSvg className="hidden md:block absolute -right-10 top-16 w-80 h-80 text-rose-400/35" />
      </div>

      {/* Logo */}
      <header className="relative z-10 pt-7 pb-2 px-4 text-center">
        <div className="inline-flex items-center justify-center gap-2.5">
          <ParkSmartBrandMark />
          <span className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            <span className="text-[#1E293B]">Park</span>
            <span className="text-[#FF6B1A]">Smart</span>
          </span>
        </div>
        <p className="mt-1.5 text-xs sm:text-sm font-medium text-slate-600">
          Thông minh hơn <span className="mx-1.5 text-slate-400">•</span> Tiện lợi hơn
          <span className="mx-1.5 text-slate-400">•</span> Trọn vẹn hơn
        </p>
      </header>

      <main
        id="login-main"
        tabIndex={-1}
        className="relative z-10 outline-none flex-1 w-full max-w-5xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-2 gap-10 items-center"
      >
        {/* Cột trái: lời chào + minh hoạ thẻ */}
        <div className="hidden lg:block">
          <h1 className="text-3xl font-extrabold leading-tight text-[#0F172A] tracking-tight">
            Chào mừng bạn đến
            <span className="block text-[#FF6B1A]">ParkSmart</span>
          </h1>
          <p className="mt-3 max-w-sm text-sm text-slate-600 leading-relaxed">
            Đặt thẻ thông minh lên đầu đọc và nhập mã PIN để mở kiosk. Nhân viên lật khối đăng nhập sang mặt sau để vào
            trang quản trị.
          </p>

          <div className="relative mt-10 h-48" aria-hidden="true">
            <FerrisWheelBgSvg className="absolute right-10 -top-6 w-44 h-44 text-blue-500/40" />
            <div
              className="absolute left-4 top-6 w-60 h-[150px] rounded-2xl bg-gradient-to-br from-[#2563EB] via-[#1D4ED8] to-[#1E3A8A] p-4 text-white shadow-[0_18px_34px_-8px_rgba(29,78,216,0.55)] border border-blue-300/40 flex flex-col justify-between"
              style={{ transform: 'rotate(-9deg)' }}
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-6 rounded bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-500 border border-amber-100/60" />
                <span className="text-[10px] font-bold uppercase text-blue-100 bg-white/15 px-2 py-0.5 rounded-full">
                  {activeSlot && !activeSlot.isBlank ? activeSlot.tierName : 'Smart Pass'}
                </span>
              </div>
              <div className="text-sm font-extrabold">ParkSmart</div>
              <div className="flex items-center justify-between text-xs font-mono text-blue-100">
                <span>{reader?.publicPeek?.cardId || 'PK-2026-0001'}</span>
                <Wifi className="w-4 h-4 rotate-90 text-sky-200" />
              </div>
            </div>
          </div>
        </div>

        {/* Cột phải: khối đăng nhập lật 3D */}
        <div className="w-full max-w-md mx-auto [perspective:1600px]">
          <div
            className="grid transition-transform ease-[cubic-bezier(.2,.8,.2,1)] [transform-style:preserve-3d]"
            style={{
              transitionDuration: `${FLIP_MS}ms`,
              transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
            }}
          >
            {/* ===== MẶT TRƯỚC: KIOSK DU KHÁCH ===== */}
            <section
              aria-labelledby="kiosk-heading"
              {...inertProps(flipped)}
              className="[grid-area:1/1] [backface-visibility:hidden] rounded-[28px] bg-white border border-white shadow-[0_24px_60px_-15px_rgba(30,58,138,0.25)] overflow-hidden flex flex-col"
            >
              <div className="h-1.5 bg-gradient-to-r from-[#0B63F6] via-sky-500 to-[#FF6B1A]" />

              <div className="p-7 flex-1 flex flex-col gap-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center">
                      <CreditCard className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 id="kiosk-heading" className="text-lg font-extrabold text-[#0F172A]">
                        Kiosk du khách
                      </h2>
                      <p className="text-xs text-slate-500">Mặt trước · dành cho chủ thẻ</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-400 mt-1">1 / 2</span>
                </div>

                {/* Trạng thái thẻ trên đầu đọc */}
                {isLocked ? (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-rose-700">
                      <Lock className="w-4 h-4" /> Thẻ đã bị khoá PIN (SW 6983)
                    </div>
                    <p className="text-xs text-rose-600/90">
                      Đã nhập sai 3 lần. Lật sang mặt Quản trị để mở khoá bằng mã PUK, hoặc chọn thẻ khác.
                    </p>
                  </div>
                ) : isBlankCard ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-amber-800">
                      <AlertTriangle className="w-4 h-4" /> Phôi thẻ trắng chưa phát hành
                    </div>
                    <p className="text-xs text-amber-700">
                      Thẻ chưa có hồ sơ 128 byte và mã PIN. Lật sang mặt Quản trị để phát hành thẻ.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-blue-200/90 bg-gradient-to-b from-[#EBF3FF] to-[#E1EEFF] p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-white text-[#0B63F6] flex items-center justify-center shadow-xs shrink-0">
                        <Wifi className="w-5 h-5 rotate-90" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-[#0B63F6]">
                          {formattedCard ? 'Đã nhận thẻ trên đầu đọc' : 'Đang chờ đặt thẻ'}
                        </div>
                        <div className="text-xs text-slate-600 truncate">
                          {formattedCard ? (
                            <>
                              <span className="font-mono font-bold text-slate-800">{reader?.publicPeek?.cardId}</span>
                              {' · '}
                              {reader?.publicPeek?.tierName}
                            </>
                          ) : (
                            'Chọn một thẻ trong khay để đưa vào đầu đọc'
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 pt-2.5 border-t border-blue-200/60 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-semibold text-slate-600">
                        <span className="flex gap-0.5">
                          {[1, 2, 3].map((i) => (
                            <span
                              key={i}
                              className={`w-4 h-1.5 rounded-full ${i <= triesRemaining ? pinBarColor : 'bg-blue-200'}`}
                            />
                          ))}
                        </span>
                        Lượt thử PIN {triesRemaining}/3
                      </span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setDeckModalOpen(true)}
                  className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/40 flex items-center justify-between text-sm font-bold text-slate-700 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Layers className="w-4 h-4 text-blue-600" />
                    Chọn thẻ thông minh
                  </span>
                  <span className="text-xs font-semibold text-slate-400">{cardDeck?.slots.length ?? 0} thẻ trong khay</span>
                </button>

                {!isLocked && !isBlankCard && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleUserLogin();
                    }}
                    className="space-y-3"
                  >
                    <label htmlFor="kiosk-pin" className="block text-xs font-semibold text-slate-700">
                      Mã PIN chủ thẻ <span className="font-normal text-slate-400">(thẻ mẫu: 123456)</span>
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        ref={pinInputRef}
                        id="kiosk-pin"
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        autoComplete="off"
                        required
                        maxLength={8}
                        value={userPin}
                        onChange={(e) => setUserPin(e.target.value)}
                        className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-mono text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label={showPin ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
                      >
                        {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={busyUser || !reader?.cardPresent}
                        className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#0B63F6] to-[#2563EB] hover:from-blue-700 hover:to-blue-600 text-white text-sm font-bold shadow-[0_6px_16px_-4px_rgba(37,99,235,0.5)] disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-all"
                      >
                        <Unlock className="w-4 h-4" />
                        {busyUser ? 'Đang mở thẻ' : 'Mở kiosk'}
                      </button>
                      <button
                        type="button"
                        disabled={busyUser || !reader?.cardPresent}
                        onClick={() => handleUserLogin('000000')}
                        title="Gửi PIN sai để thử kịch bản khoá thẻ"
                        className="h-11 px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold disabled:opacity-50"
                      >
                        Thử PIN sai
                      </button>
                    </div>
                  </form>
                )}
              </div>

              <div className="px-7 py-4 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500">Bạn là nhân viên?</span>
                <button
                  type="button"
                  onClick={() => setFlipped(true)}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors"
                >
                  <RotateCw className="w-4 h-4" />
                  Lật sang Quản trị
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* ===== MẶT SAU: QUẢN TRỊ ===== */}
            <section
              aria-labelledby="admin-heading"
              {...inertProps(!flipped)}
              className="[grid-area:1/1] [backface-visibility:hidden] [transform:rotateY(180deg)] rounded-[28px] bg-gradient-to-b from-[#EEF2FF] via-[#E5ECFF] to-[#DCE5FF] border border-white shadow-[0_24px_60px_-15px_rgba(67,56,202,0.3)] overflow-hidden flex flex-col relative"
            >
              <div className="h-1.5 bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600" />

              <svg
                className="pointer-events-none absolute right-3 bottom-16 w-40 h-24 text-indigo-900/10"
                viewBox="0 0 200 120"
                fill="currentColor"
                aria-hidden="true"
              >
                <rect x="36" y="18" width="128" height="80" rx="8" fillOpacity="0.5" />
                <rect x="44" y="26" width="112" height="64" rx="4" fill="#FFFFFF" fillOpacity="0.65" />
                <rect x="54" y="62" width="14" height="20" rx="2" />
                <rect x="74" y="48" width="14" height="34" rx="2" />
                <rect x="94" y="55" width="14" height="27" rx="2" />
                <rect x="114" y="38" width="14" height="44" rx="2" />
                <path d="M18 98 H182 L192 108 H8 Z" />
              </svg>

              <div className="relative p-7 flex-1 flex flex-col justify-center gap-5">
                <div className="flex items-start justify-between">
                  <span className="text-[11px] font-semibold text-indigo-400">2 / 2</span>
                </div>
                <div className="text-center -mt-4">
                  <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-[#4F46E5] to-[#3B82F6] text-white shadow-[0_10px_22px_-6px_rgba(79,70,229,0.55)] flex items-center justify-center relative">
                    <Shield className="w-8 h-8 opacity-30 absolute" />
                    <Settings className="w-6 h-6 relative" />
                  </div>
                  <h2 id="admin-heading" className="mt-3 text-lg font-extrabold text-[#1E293B]">
                    Quản trị
                  </h2>
                  <p className="text-xs text-slate-600">Mặt sau · dành cho nhân viên quầy vé và vận hành</p>
                </div>

                <form onSubmit={handleAdminSubmit} className="space-y-3">
                  <div>
                    <label htmlFor="admin-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Tên đăng nhập
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        ref={adminUserInputRef}
                        id="admin-username"
                        autoComplete="username"
                        required
                        value={adminUsername}
                        onChange={(e) => setAdminUsername(e.target.value)}
                        className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-white/90 border border-indigo-200 text-sm text-slate-800 focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Mật khẩu
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        id="admin-password"
                        type={showAdminPass ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        className="w-full h-11 pl-10 pr-10 rounded-xl bg-white/90 border border-indigo-200 text-sm text-slate-800 focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPass((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label={showAdminPass ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                      >
                        {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Tài khoản mẫu: <span className="font-mono font-semibold text-indigo-700">admin / admin123</span>
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={busyAdmin}
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#4338CA] hover:from-[#4338CA] hover:to-[#3730A3] text-white text-sm font-bold shadow-[0_8px_20px_-6px_rgba(79,70,229,0.6)] inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    {busyAdmin ? 'Đang xác thực' : 'Đăng nhập quản trị'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>

              <div className="relative px-7 py-4 border-t border-indigo-200/60 bg-white/40 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setFlipped(false)}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-bold text-blue-700 bg-white/80 hover:bg-white transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Quay lại Kiosk
                </button>
                <span className="text-xs text-slate-500">Phiên bảo mật HMAC</span>
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* Chân trang */}
      <footer className="relative z-10 py-4 px-4 lg:px-10">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <Shield className="w-4 h-4 text-slate-500" />
              ParkSmart <span className="font-normal text-slate-400">v2.0.0</span>
            </span>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => switchMode(mode === 'pcsc' ? 'mock' : 'pcsc')}
              title="Chuyển giữa đầu đọc PC/SC (JCIDE) và chế độ Mock"
              className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-blue-700"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  !backendOnline ? 'bg-rose-500' : reader?.cardPresent ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              Kết nối: {mode === 'pcsc' ? 'PC/SC' : 'Mock'}
            </button>
            <button
              type="button"
              onClick={handleScanCard}
              disabled={busyScan}
              className="inline-flex items-center gap-1 hover:text-blue-600"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyScan ? 'animate-spin' : ''}`} />
              Kết nối lại
            </button>
          </div>
          <div>AID 112233445501 · Java Card 2.2.2</div>
        </div>
      </footer>

      {/* Hộp thoại khay thẻ */}
      {deckModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
          onClick={() => setDeckModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Khay thẻ thông minh"
            className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="text-sm font-bold text-slate-800">Chọn thẻ đưa vào đầu đọc</div>
              <button
                type="button"
                onClick={() => setDeckModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Đóng khay thẻ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4">
              <CardDeckBar />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
