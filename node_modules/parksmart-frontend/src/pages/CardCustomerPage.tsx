import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  KeyRound,
  PlusCircle,
  Wallet,
  Palette,
  Unlock,
  Lock,
  ShieldAlert,
  Save,
  RefreshCw,
  CheckCircle2,
  Eye,
  RotateCcw,
  ShieldCheck,
  Fingerprint,
} from 'lucide-react';
import { useCardContext } from '../context/CardContext';
import { api, ApiRequestError } from '../services/api';
import { SmartCardVisual } from '../components/card/SmartCardVisual';
import { CardDesigner } from '../components/card/CardDesigner';
import { CardTierCode, GenderCode } from '../types/parksmart';

type SubTab = 'lookup' | 'issue' | 'pin' | 'topup' | 'designer';

export const CardCustomerPage: React.FC = () => {
  const {
    authSession,
    reader,
    createBlankDeckSlot,
    unlockedCard,
    setUnlockedCard,
    draftDesign,
    refreshReaderAndLogs,
    setDrawerOpen,
    setInspectorTab,
    notify,
  } = useCardContext();

  const isAdmin = authSession?.role === 'ADMIN';
  const [activeTab, setActiveTab] = useState<SubTab>('lookup');
  const [busy, setBusy] = useState(false);

  const [pinInput, setPinInput] = useState('123456');

  const [editForm, setEditForm] = useState({
    fullName: '',
    birthDate: '2003-08-15',
    phone: '',
    identityNumber: '',
    gender: 0 as GenderCode,
    tier: 3 as CardTierCode,
    expiryDate: '2027-12-31',
  });

  const [issueForm, setIssueForm] = useState({
    cardId: '',
    fullName: 'Lê Minh Khôi',
    birthDate: '2004-05-20',
    phone: '0912345678',
    identityNumber: '079204005678',
    gender: 1 as GenderCode,
    tier: 3 as CardTierCode,
    initialBalance: 500000,
    expiryDate: '2027-12-31',
    pin: '123456',
    overwriteExisting: true,
    adminKey: '99999999',
  });

  const [changePinForm, setChangePinForm] = useState({
    oldPin: '123456',
    newPin: '654321',
    confirmPin: '654321',
  });

  const [unblockForm, setUnblockForm] = useState({
    adminKey: '99999999',
    newPin: '123456',
  });

  const [topupAmount, setTopupAmount] = useState<number>(200000);
  const [rsaStatusMsg, setRsaStatusMsg] = useState<string | null>(null);

  const handleQuickRsaCheck = async () => {
    setBusy(true);
    try {
      const res = await api.runRsaChallenge(false);
      setRsaStatusMsg(
        `${res.data.authentic ? '✓ Thẻ thật RSA-1024' : '✗ Cảnh báo thẻ giả'} (${res.data.elapsedMs}ms)`
      );
      await refreshReaderAndLogs(false);
      notify(
        res.data.authentic ? 'success' : 'error',
        res.data.authentic ? 'Xác thực RSA-1024 hợp lệ!' : 'Cảnh báo thẻ không hợp lệ!',
        res.data.verdictMessage
      );
    } catch (err: any) {
      notify('warning', 'Không thể kiểm tra chữ ký RSA-1024', err?.message);
    } finally {
      setBusy(false);
    }
  };

  // Không cho phép USER ở tab 'issue' của Admin
  useEffect(() => {
    if (!isAdmin && activeTab === 'issue') {
      setActiveTab('lookup');
    }
  }, [isAdmin, activeTab]);

  useEffect(() => {
    if (unlockedCard?.profile) {
      const p = unlockedCard.profile;
      setEditForm({
        fullName: p.fullName,
        birthDate: p.birthDate,
        phone: p.phone,
        identityNumber: p.identityNumber,
        gender: p.gender,
        tier: p.tier,
        expiryDate: p.expiryDate,
      });
    }
  }, [unlockedCard]);

  const cardStatus = reader?.cardStatus;
  const triesRemaining = cardStatus?.pinTriesRemaining ?? 3;
  const isLocked = Boolean(cardStatus?.pinLocked);

  const handleVerifyAndRead = async (customPin?: string) => {
    const targetPin = customPin ?? pinInput;
    setBusy(true);
    try {
      const res = await api.verifyPin(targetPin);
      if (res.cardData) {
        setUnlockedCard(res.cardData);
      }
      await refreshReaderAndLogs(false);
      notify('success', res.message, `SW=${res.swHex}`);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      if (err instanceof ApiRequestError && err.isLocked) {
        notify('error', 'THẺ ĐÃ BỊ KHÓA PIN!', err.message);
      } else {
        notify('warning', 'Xác thực mã PIN thất bại', err?.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReadDirect = async () => {
    setBusy(true);
    try {
      const res = await api.readCardData();
      setUnlockedCard(res.data);
      await refreshReaderAndLogs(false);
      notify('success', 'Đã đọc thành công khối 128-byte từ EEPROM thẻ!');
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('warning', 'Không thể đọc khối 128-byte', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile128B = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.updateCardData(editForm);
      setUnlockedCard(res.data);
      await refreshReaderAndLogs(false);
      notify('success', res.message, `CRC-16 mới: 0x${res.data.profile.crc16}`);
    } catch (err: any) {
      notify('error', 'Ghi dữ liệu 128-byte thất bại', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleIssueCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.issueCard({
        ...issueForm,
        themeId: draftDesign.themeId,
        design: draftDesign,
      });
      setUnlockedCard(res.data);
      setPinInput(issueForm.pin);
      await refreshReaderAndLogs(false);
      notify('success', res.message, `Mã thẻ: ${res.data.profile.cardId} • Đã ghi 128 bytes`);
      setActiveTab('lookup');
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('error', 'Phát hành thẻ thất bại', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (changePinForm.newPin !== changePinForm.confirmPin) {
      notify('error', 'Mã PIN mới nhập lại không khớp!');
      return;
    }
    setBusy(true);
    try {
      const res = await api.changePin(changePinForm.oldPin, changePinForm.newPin);
      setPinInput(changePinForm.newPin);
      await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('error', 'Đổi mã PIN thất bại', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAdminUnblock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.unblockPin(
        unblockForm.adminKey,
        unblockForm.newPin.trim() || undefined
      );
      if (unblockForm.newPin.trim()) {
        setPinInput(unblockForm.newPin.trim());
      }
      await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('error', 'Admin mở khóa thất bại', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutPin = async () => {
    await api.logoutPin();
    setUnlockedCard(null);
    await refreshReaderAndLogs(false);
    notify('info', 'Đã khóa phiên PIN hiện tại trên thẻ.');
  };

  const handleTopUp = async (e: React.FormEvent, simulateFailure = false) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.topUpCard(
        topupAmount,
        cardStatus?.pinValidated ? undefined : pinInput,
        simulateFailure
      );
      setUnlockedCard(res.data);
      await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      // Đọc lại dữ liệu từ thẻ sau khi Rollback để chứng minh số dư & TxCounter đã được hoàn trả 100%!
      try {
        const refreshed = await api.readCardData();
        setUnlockedCard(refreshed.data);
      } catch {
        // Ignore if session locked
      }
      await refreshReaderAndLogs(false);
      notify(
        'warning',
        simulateFailure
          ? 'ĐÃ KÍCH HOẠT ATOMIC ROLLBACK THÀNH CÔNG!'
          : 'Nạp tiền vào thẻ thất bại',
        err?.message
      );
    } finally {
      setBusy(false);
    }
  };

  const previewProfile = unlockedCard?.profile || {
    cardId: reader?.publicPeek?.cardId || issueForm.cardId || 'PK-2026-0001',
    fullName: unlockedCard ? unlockedCard.profile.fullName : issueForm.fullName,
    balance: unlockedCard ? unlockedCard.profile.balance : issueForm.initialBalance,
    points: unlockedCard ? unlockedCard.profile.points : Math.floor(issueForm.initialBalance / 10000),
    expiryDate: issueForm.expiryDate,
    tier: (reader?.publicPeek?.tier || issueForm.tier) as CardTierCode,
    themeId: draftDesign.themeId,
    crc16: '----',
  };

  const tabs = isAdmin
    ? ([
        ['lookup', 'Tra cứu & 128-Byte', CreditCard],
        ['issue', 'Phát hành thẻ mới', PlusCircle],
        ['pin', 'Mã PIN & Mở khóa PUK', KeyRound],
        ['topup', 'Nạp tiền Ví thẻ', Wallet],
        ['designer', 'Thiết kế & Xuất PNG', Palette],
      ] as const)
    : ([
        ['lookup', 'Hồ sơ Thẻ của tôi', CreditCard],
        ['topup', 'Nạp tiền Ví Kiosk', Wallet],
        ['pin', 'Đổi mã PIN cá nhân', KeyRound],
        ['designer', 'Mẫu thẻ & Tải PNG', Palette],
      ] as const);

  return (
    <div className="space-y-6">
      {/* Tiêu đề & Thanh chuyển Tab theo đúng vai trò USER / ADMIN */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">
            {isAdmin
              ? 'Phân hệ 1 (ADMIN): Phát Hành Thẻ, Quản Lý PIN/PUK & Hồ Sơ 128-Byte'
              : 'Thẻ Thông Minh Của Tôi & Ví Điện Tử Cá Nhân'}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {isAdmin
              ? 'Toàn quyền cá thể hóa 128-byte, mở khóa Admin PUK và điều chỉnh gói vé trên thẻ'
              : 'Quản lý thông tin liên hệ, nạp tiền Kiosk, đổi mã PIN bảo mật và tải thiết kế thẻ cá nhân'}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
          {tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                activeTab === id
                  ? 'bg-cyan-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'designer' ? (
        <CardDesigner profile={previewProfile} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Cột trái cố định: Hình ảnh Thẻ 3D + Trạng thái PIN */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
              <SmartCardVisual profile={previewProfile} design={draftDesign} />

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-medium">Bộ đếm bảo vệ OwnerPIN</span>
                  <span
                    className={`font-mono font-bold ${
                      isLocked
                        ? 'text-rose-400'
                        : triesRemaining < 3
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {isLocked ? 'ĐÃ KHÓA (0/3)' : `Còn ${triesRemaining}/3 lượt thử`}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 3].map((idx) => {
                    const active = idx <= triesRemaining && !isLocked;
                    return (
                      <div
                        key={idx}
                        className={`h-2 rounded-full transition-all ${
                          active
                            ? triesRemaining === 1
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                            : 'bg-rose-500/30 border border-rose-500/40'
                        }`}
                      />
                    );
                  })}
                </div>

                {isAdmin && (
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setInspectorTab('memory');
                        setDrawerOpen(true);
                      }}
                      className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 font-medium"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Mở Crypto Inspector (AES-128 & RSA-1024)
                    </button>

                    {cardStatus?.pinValidated && (
                      <button
                        type="button"
                        onClick={handleLogoutPin}
                        className="text-xs text-slate-400 hover:text-rose-300 flex items-center gap-1"
                      >
                        <Lock className="w-3 h-3" />
                        Khóa phiên PIN
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Hộp hiển thị trạng thái Mốc 2: AES-128 Encrypted & RSA-1024 Challenge-Response */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-cyan-500/25 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-cyan-300 font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Bảo mật Mốc 2: AES-128 & RSA-1024
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                    {cardStatus?.aesEncrypted ? 'EEPROM Encrypted' : 'Blank'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] text-slate-400 truncate">
                    {rsaStatusMsg ||
                      (cardStatus?.rsaReady
                        ? 'Đã nạp cặp khóa định danh RSA-1024'
                        : 'Chưa khởi tạo khóa RSA-1024')}
                  </span>

                  {cardStatus?.rsaReady && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleQuickRsaCheck}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-[11px] font-semibold text-cyan-300 flex items-center gap-1"
                    >
                      <Fingerprint className="w-3 h-3" />
                      Kiểm tra Thẻ thật
                    </button>
                  )}
                </div>
              </div>

              {/* Hộp hiển thị trạng thái Mốc 3: Đồng bộ nguyên tử Thẻ <-> SQLite */}
              {unlockedCard?.dbSync && (
                <div className="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/25 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-emerald-300">
                      Mốc 3: Đồng bộ Nguyên tử SQLite
                    </span>
                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded font-bold ${
                        unlockedCard.dbSync.inSync
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {unlockedCard.dbSync.inSync ? 'IN SYNC 100% ✓' : 'CHƯA ĐỒNG BỘ'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                    <span>Thẻ EEPROM: Tx#{unlockedCard.profile.txCounter}</span>
                    <span>SQLite DB: Tx#{unlockedCard.dbSync.dbTxCounter}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Cột phải */}
          <div className="lg:col-span-7 space-y-4">
            {/* ==================== TAB 1: HỒ SƠ THẺ 128-BYTE ==================== */}
            {activeTab === 'lookup' && (
              <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-5">
                {isLocked ? (
                  <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/50 flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-sm font-bold text-rose-300 flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4" />
                        Thẻ đang bị KHÓA do nhập sai mã PIN đủ 3 lần (SW=6983)
                      </div>
                      <p className="text-xs text-rose-200/80">
                        {isAdmin
                          ? 'Mọi thao tác đọc/ghi 128-byte đều bị chặn trên Applet. Hãy mở tab "Mã PIN & Mở khóa PUK" để mở khóa bằng khóa Admin.'
                          : 'Thẻ của bạn đã bị khóa bảo mật. Vui lòng đăng xuất và mang thẻ tới Quầy Admin để được mở khóa PUK!'}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        onClick={() => setActiveTab('pin')}
                        className="shrink-0 px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold"
                      >
                        Mở khóa Admin →
                      </button>
                    )}
                  </div>
                ) : !cardStatus?.pinInitialized ? (
                  <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4">
                    <div>
                      <h4 className="text-sm font-bold text-amber-300">
                        Phát hiện Thẻ Trắng chưa khởi tạo mã PIN
                      </h4>
                      <p className="text-xs text-slate-300 mt-1">
                        {isAdmin
                          ? 'Hãy chuyển sang mục "Phát hành thẻ mới" để tạo PIN và ghi khối 128-byte đầu tiên.'
                          : 'Vui lòng liên hệ Quầy Admin để kích hoạt thẻ trắng.'}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        onClick={() => setActiveTab('issue')}
                        className="shrink-0 px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-semibold text-xs"
                      >
                        Phát hành ngay
                      </button>
                    )}
                  </div>
                ) : !unlockedCard ? (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <Unlock className="w-4 h-4 text-cyan-400" />
                        Xác thực PIN để Mở khóa & Đọc Khối 128-Byte
                      </h3>
                      <p className="text-xs text-slate-400 mt-1">
                        Nhập mã PIN chủ thẻ để đọc dữ liệu khách hàng từ vùng nhớ bảo vệ trên thẻ
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-3 items-end">
                      <div className="flex-1 min-w-[200px]">
                        <label className="block text-xs text-slate-400 mb-1">
                          Nhập mã PIN chủ thẻ (Mặc định thẻ mẫu: 123456)
                        </label>
                        <input
                          type="password"
                          maxLength={8}
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 font-mono text-sm tracking-widest text-white focus:outline-none focus:border-cyan-400"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerifyAndRead()}
                        className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50"
                      >
                        <Unlock className="w-4 h-4" />
                        Xác thực PIN & Đọc 128B
                      </button>
                    </div>
                  </div>
                ) : null}

                {unlockedCard && (
                  <form onSubmit={handleSaveProfile128B} className="space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                      <div>
                        <h3 className="text-base font-bold text-white flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                          {isAdmin
                            ? `Dữ liệu Khách hàng trên EEPROM 128-Byte (${unlockedCard.profile.cardId})`
                            : `Hồ sơ Thẻ Thành Viên (${unlockedCard.profile.cardId})`}
                        </h3>
                        <p className="text-xs text-slate-400">
                          Lượt chơi tích lũy: {unlockedCard.profile.gamesPlayed} • Điểm thưởng:{' '}
                          {unlockedCard.profile.points.toLocaleString('vi-VN')} pts
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleReadDirect}
                        disabled={busy}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1.5"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                        Đồng bộ lại
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">
                          Họ và tên {!isAdmin && '(Chỉ Admin mới được đổi)'}
                        </label>
                        <input
                          type="text"
                          required
                          disabled={!isAdmin}
                          maxLength={34}
                          value={editForm.fullName}
                          onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Số điện thoại</label>
                        <input
                          type="text"
                          maxLength={12}
                          value={editForm.phone}
                          onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Ngày sinh</label>
                        <input
                          type="date"
                          value={editForm.birthDate}
                          onChange={(e) => setEditForm({ ...editForm, birthDate: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 mb-1">
                          Hạng gói vé {!isAdmin && '(Do Quầy Admin cấp)'}
                        </label>
                        <select
                          disabled={!isAdmin}
                          value={editForm.tier}
                          onChange={(e) =>
                            setEditForm({ ...editForm, tier: Number(e.target.value) as CardTierCode })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          <option value={1}>1 - Standard Pass</option>
                          <option value={2}>2 - Silver Explorer</option>
                          <option value={3}>3 - Gold VIP</option>
                          <option value={4}>4 - Unlimited Royal</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 mb-1">
                          Số CCCD / Email liên hệ
                        </label>
                        <input
                          type="text"
                          maxLength={30}
                          value={editForm.identityNumber}
                          onChange={(e) =>
                            setEditForm({ ...editForm, identityNumber: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:border-cyan-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 mb-1">
                          Hạn sử dụng thẻ {!isAdmin && '(Chỉ xem)'}
                        </label>
                        <input
                          type="date"
                          disabled={!isAdmin}
                          value={editForm.expiryDate}
                          onChange={(e) => setEditForm({ ...editForm, expiryDate: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white disabled:opacity-60 disabled:cursor-not-allowed"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50"
                      >
                        <Save className="w-4 h-4" />
                        {isAdmin
                          ? 'Ghi cập nhật 128-Byte xuống Thẻ (INS 0x30)'
                          : 'Lưu thông tin cá nhân lên Thẻ'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* ==================== TAB 2: PHÁT HÀNH THẺ MỚI (CHỈ ADMIN) ==================== */}
            {isAdmin && activeTab === 'issue' && (
              <form
                onSubmit={handleIssueCard}
                className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4"
              >
                <div className="border-b border-slate-800 pb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Cá thể hóa & Phát hành Thẻ Thông Minh Mới (Chỉ dành cho ADMIN)
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Khởi tạo mã PIN (<code className="text-cyan-300">INS 0x20</code>) và nạp khối
                      thông tin 128-byte kèm CRC-16 (<code className="text-cyan-300">INS 0x30</code>)
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => createBlankDeckSlot(true)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 flex items-center gap-1.5"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Lấy Phôi Thẻ Trắng Mới (Giữ nguyên thẻ cũ)
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Mã thẻ (Để trống tự sinh PK-2026-xxxx)
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      placeholder="PK-2026-0002"
                      value={issueForm.cardId}
                      onChange={(e) => setIssueForm({ ...issueForm, cardId: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Họ và tên khách hàng *</label>
                    <input
                      type="text"
                      required
                      maxLength={34}
                      value={issueForm.fullName}
                      onChange={(e) => setIssueForm({ ...issueForm, fullName: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Ngày sinh</label>
                    <input
                      type="date"
                      value={issueForm.birthDate}
                      onChange={(e) => setIssueForm({ ...issueForm, birthDate: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Số điện thoại</label>
                    <input
                      type="text"
                      maxLength={12}
                      value={issueForm.phone}
                      onChange={(e) => setIssueForm({ ...issueForm, phone: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Gói vé khởi tạo</label>
                    <select
                      value={issueForm.tier}
                      onChange={(e) =>
                        setIssueForm({ ...issueForm, tier: Number(e.target.value) as CardTierCode })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                    >
                      <option value={1}>Standard Pass (Cơ bản)</option>
                      <option value={2}>Silver Explorer (-10% vé trò chơi)</option>
                      <option value={3}>Gold VIP (-25% & Khu VIP)</option>
                      <option value={4}>Unlimited Royal (Miễn phí mọi trò chơi)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Số dư nạp lần đầu (VNĐ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={10000}
                      value={issueForm.initialBalance}
                      onChange={(e) =>
                        setIssueForm({ ...issueForm, initialBalance: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm font-mono text-emerald-300"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Số CCCD / Email</label>
                    <input
                      type="text"
                      maxLength={30}
                      value={issueForm.identityNumber}
                      onChange={(e) =>
                        setIssueForm({ ...issueForm, identityNumber: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-cyan-300 font-semibold mb-1">
                      Thiết lập mã PIN mới (4–8 chữ số) *
                    </label>
                    <input
                      type="text"
                      required
                      pattern="\d{4,8}"
                      value={issueForm.pin}
                      onChange={(e) => setIssueForm({ ...issueForm, pin: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/50 text-sm font-mono tracking-widest text-cyan-200"
                    />
                  </div>
                </div>

                {cardStatus?.pinInitialized && (
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={issueForm.overwriteExisting}
                        onChange={(e) =>
                          setIssueForm({ ...issueForm, overwriteExisting: e.target.checked })
                        }
                        className="accent-amber-400"
                      />
                      Thẻ đang cắm đã có dữ liệu — Cấp lại thẻ đè lên thẻ cũ (dùng khóa Admin)
                    </label>
                    {issueForm.overwriteExisting && (
                      <input
                        type="password"
                        maxLength={8}
                        value={issueForm.adminKey}
                        onChange={(e) => setIssueForm({ ...issueForm, adminKey: e.target.value })}
                        placeholder="Admin Key (99999999)"
                        className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs text-white w-36"
                      />
                    )}
                  </div>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Phát hành & Ghi 128-Byte lên Thẻ
                  </button>
                </div>
              </form>
            )}

            {/* ==================== TAB 3: MÃ PIN (USER CHỈ ĐƯỢC ĐỔI PIN CÁ NHÂN; ADMIN CÓ PUK) ==================== */}
            {activeTab === 'pin' && (
              <div className="space-y-4">
                {isAdmin && (
                  <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          1. Kiểm tra Mã PIN & Cơ chế Khóa Tự Động sau 3 lần sai (INS 0x22)
                        </h3>
                        <p className="text-xs text-slate-400">
                          Sai lần 1 → <code className="text-amber-300">63C2</code> | Sai lần 2 →{' '}
                          <code className="text-amber-300">63C1</code> | Sai lần 3 →{' '}
                          <code className="text-rose-400">63C0 (Khóa cứng 6983)</code>
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerifyAndRead('000000')}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold"
                      >
                        Test gửi PIN sai ("000000")
                      </button>
                    </div>

                    <div className="flex gap-2.5">
                      <input
                        type="password"
                        maxLength={8}
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value)}
                        placeholder="Nhập mã PIN để kiểm tra"
                        className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-sm tracking-widest text-white"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerifyAndRead()}
                        className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs"
                      >
                        Kiểm tra PIN
                      </button>
                    </div>
                  </div>
                )}

                {/* Khối Đổi mã PIN cá nhân (Cả USER và ADMIN đều dùng được) */}
                <form
                  onSubmit={handleChangePin}
                  className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3"
                >
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      {isAdmin
                        ? '2. Đổi mã PIN chủ thẻ (INS 0x24 — Bảo toàn nguyên vẹn dữ liệu 128-Byte)'
                        : 'Đổi Mã PIN Bảo Mật Cá Nhân Trên Thẻ'}
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Lưu ý: Nếu nhập sai PIN hiện tại quá 3 lần, thẻ sẽ tự động khóa bảo mật.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">PIN hiện tại</label>
                      <input
                        type="password"
                        required
                        maxLength={8}
                        value={changePinForm.oldPin}
                        onChange={(e) =>
                          setChangePinForm({ ...changePinForm, oldPin: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">PIN mới (4–8 số)</label>
                      <input
                        type="password"
                        required
                        maxLength={8}
                        value={changePinForm.newPin}
                        onChange={(e) =>
                          setChangePinForm({ ...changePinForm, newPin: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Xác nhận PIN mới</label>
                      <input
                        type="password"
                        required
                        maxLength={8}
                        value={changePinForm.confirmPin}
                        onChange={(e) =>
                          setChangePinForm({ ...changePinForm, confirmPin: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-white"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs"
                    >
                      Cập nhật mã PIN mới
                    </button>
                  </div>
                </form>

                {/* Khối 3: Admin mở khóa PIN (CHỈ ADMIN MỚI THẤY & GỌI ĐƯỢC API!) */}
                {isAdmin && (
                  <form
                    onSubmit={handleAdminUnblock}
                    className="p-5 rounded-2xl bg-rose-950/20 border border-rose-500/30 space-y-3"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-rose-200 flex items-center gap-1.5">
                        <RotateCcw className="w-4 h-4 text-rose-400" />
                        3. Đặc Quyền ADMIN: Mở Khóa Thẻ PUK (INS 0x26 — Reset & Unblock OwnerPIN)
                      </h3>
                      <p className="text-xs text-slate-400">
                        Dùng khóa Admin Master PUK 8 ký tự (Mặc định:{' '}
                        <code className="text-rose-300">99999999</code>) để cứu thẻ bị khóa 6983 về 3/3 lượt thử
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">
                          Khóa Admin Master PUK (8 ký tự)
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={8}
                          value={unblockForm.adminKey}
                          onChange={(e) =>
                            setUnblockForm({ ...unblockForm, adminKey: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-rose-500/40 font-mono text-xs text-rose-200"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">
                          Đặt lại PIN mới cho khách (Để trống nếu giữ nguyên PIN cũ)
                        </label>
                        <input
                          type="text"
                          maxLength={8}
                          value={unblockForm.newPin}
                          onChange={(e) =>
                            setUnblockForm({ ...unblockForm, newPin: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="px-5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs"
                      >
                        Thực thi Mở Khóa Thẻ (PUK)
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* ==================== TAB 4: NẠP TIỀN VÍ THẺ ==================== */}
            {activeTab === 'topup' && (
              <form
                onSubmit={handleTopUp}
                className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-5"
              >
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-emerald-400" />
                    {isAdmin
                      ? 'Quầy Thu Ngân: Nạp Tiền Vào Ví Điện Tử Trên EEPROM 128-Byte'
                      : 'Kiosk Tự Phục Vụ: Nạp Thêm Tiền Vào Ví Thẻ Của Tôi'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Cập nhật trực tiếp trường Balance [Bytes 72..75] và tự động cộng điểm thưởng theo hạng thẻ
                  </p>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {[50000, 100000, 200000, 500000, 1000000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setTopupAmount(amt)}
                      className={`py-2.5 px-2 rounded-xl font-mono text-xs font-semibold border transition ${
                        topupAmount === amt
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      +{(amt / 1000).toLocaleString('vi-VN')}k
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Số tiền nạp (VNĐ)</label>
                    <input
                      type="number"
                      min={10000}
                      step={10000}
                      value={topupAmount}
                      onChange={(e) => setTopupAmount(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-base font-bold text-emerald-300"
                    />
                  </div>

                  {!cardStatus?.pinValidated && (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Mã PIN xác nhận giao dịch
                      </label>
                      <input
                        type="password"
                        maxLength={8}
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 font-mono text-sm text-white"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="text-xs text-slate-400">
                    Số dư hiện tại:{' '}
                    <strong className="text-white font-mono">
                      {(unlockedCard?.profile.balance ?? 0).toLocaleString('vi-VN')} ₫
                    </strong>{' '}
                    {unlockedCard && (
                      <span className="text-slate-500 font-mono">
                        (Tx#{unlockedCard.profile.txCounter})
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={(e) => handleTopUp(e, true)}
                        className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 font-semibold text-xs"
                        title="Ghi tiền lên Thẻ ở Pha 1, sau đó giả lập lỗi SQLite ở Pha 2 để chứng minh hệ thống tự động Rollback trả lại đúng số dư cũ trên Thẻ!"
                      >
                        Test Lỗi CSDL → Tự Động Rollback Thẻ
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs"
                    >
                      Xác nhận Nạp +{topupAmount.toLocaleString('vi-VN')} ₫
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
