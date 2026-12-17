import { AvatarUploader } from '../components/card/AvatarUploader';
import { PaymentOrdersPanel } from '../components/payment/PaymentOrdersPanel';
import { VietQrTopupPanel } from '../components/payment/VietQrTopupPanel';
import type { Portrait, DbCardTransactionItem } from '../types/parksmart';
import React, { useEffect, useState } from 'react';
import {
  RefreshCw,
  Plus,
  Wallet,
  Sparkles,
  Award,
  CreditCard,
  KeyRound,
  Palette,
  UserCheck,
  ShieldCheck,
  Unlock,
  Lock,
  Phone,
  User,
  Hash,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import { useCardContext } from '../context/CardContext';
import { api, ApiRequestError } from '../services/api';
import { SmartCardVisual } from '../components/card/SmartCardVisual';
import { CardDesigner } from '../components/card/CardDesigner';
import { CardPhotoUploader } from '../components/card/CardPhotoUploader';
import { CardTierCode, GenderCode } from '../types/parksmart';
import { Button, Field, PageHeader, Panel, Stat, StatusBadge, Tabs, TabItem } from '../components/ui';
import {
  CardFormFieldErrors,
  ChangePinErrors,
  hasFieldErrors,
  validateChangePinFields,
  validateProfileFields,
} from '../utils/cardValidation';

type SubTab = 'lookup' | 'issue' | 'pin' | 'topup' | 'designer';

const TIER_MULTIPLIER: Record<number, { name: string; mult: number; discount: number }> = {
  1: { name: 'Standard Pass', mult: 1.0, discount: 0 },
  2: { name: 'Silver Explorer', mult: 1.25, discount: 10 },
  3: { name: 'Gold VIP', mult: 1.5, discount: 25 },
  4: { name: 'Unlimited Royal', mult: 2.0, discount: 100 },
};

export const CardCustomerPage: React.FC = () => {
  const {
    authSession,
    reader,
    createBlankDeckSlot,
    unlockedCard,
    setUnlockedCard,
    draftDesign,
    setDraftDesign,
    refreshReaderAndLogs,
    setDrawerOpen,
    setInspectorTab,
    notify,
  } = useCardContext();

  const isAdmin = authSession?.role === 'ADMIN';
  const [activeTab, setActiveTab] = useState<SubTab>('lookup');
  const [busy, setBusy] = useState(false);

  const [pinInput, setPinInput] = useState('');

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
  });

  const [changePinForm, setChangePinForm] = useState({
    oldPin: '',
    newPin: '',
    confirmPin: '',
  });

  const [unblockForm, setUnblockForm] = useState<{
    mode: 'TRIES_ONLY' | 'RESET_PIN';
    adminKey: string;
    newPin: string;
  }>({
    mode: 'TRIES_ONLY',
    adminKey: '',
    newPin: '',
  });

  const [topupAmount, setTopupAmount] = useState<number>(200000);
  const [rsaStatusMsg, setRsaStatusMsg] = useState<string | null>(null);
  const [editErrors, setEditErrors] = useState<CardFormFieldErrors>({});
  const [issueErrors, setIssueErrors] = useState<CardFormFieldErrors>({});
  const [pinErrors, setPinErrors] = useState<ChangePinErrors>({});

  const [portrait, setPortrait] = useState<Portrait>();
  const [selected, setSelected] = useState('');
  const [history, setHistory] = useState<DbCardTransactionItem[]>([]);
  const [counter, setCounter] = useState(false);
  const cardId = reader?.publicPeek?.cardId;
  const unlockedId = unlockedCard?.profile.cardId;
  useEffect(() => {
    setSelected('');
    if (activeTab === 'issue' && isAdmin) {
      api
        .nextId()
        .then((r) => setIssueForm((p) => ({ ...p, cardId: r.data })))
        .catch((e) => notify('error', e.message));
    }
  }, [activeTab, cardId, isAdmin]);
  useEffect(() => {
    let valid = true;
    setPortrait(undefined);
    setHistory([]);
    if (cardId && (isAdmin || unlockedId === cardId)) {
      if (reader?.cardStatus?.avatarInitialized)
        api
          .avatar()
          .then((r) => {
            if (valid) setPortrait(r.data);
          })
          .catch((e) => notify('warning', e.message));
      if (!isAdmin)
        api
          .transactions()
          .then((r) => {
            if (valid) setHistory(r.data);
          })
          .catch((e) => notify('warning', e.message));
    }
    return () => {
      valid = false;
    };
  }, [
    cardId,
    unlockedId,
    unlockedCard?.profile.txCounter,
    isAdmin,
    reader?.cardStatus?.avatarInitialized,
  ]);

  const handleQuickRsaCheck = async () => {
    setBusy(true);
    try {
      const res = await api.runRsaChallenge(false);
      setRsaStatusMsg(
        `${res.data.authentic ? 'Xác thực hợp lệ' : 'Không hợp lệ'} · ${res.data.elapsedMs} ms`
      );
      await refreshReaderAndLogs(false);
      notify(
        res.data.authentic ? 'success' : 'error',
        res.data.authentic ? 'Chữ ký RSA-1024 hợp lệ' : 'Thẻ không qua kiểm tra RSA',
        res.data.verdictMessage
      );
    } catch (err: any) {
      notify('warning', 'Chưa kiểm tra được chữ ký RSA', err?.message);
    } finally {
      setBusy(false);
    }
  };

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
      setEditErrors({});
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
      if (res.cardStatus?.mustChangePin) {
        setActiveTab('pin');
        notify('info', 'Cần đổi PIN trước khi đọc hồ sơ.');
      }
      if (res.cardData) {
        setUnlockedCard(res.cardData);
      }
      await refreshReaderAndLogs(false);
      notify('success', res.message, `SW ${res.swHex}`);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      if (err instanceof ApiRequestError && err.isLocked) {
        notify('error', 'Thẻ đã bị khoá PIN', err.message);
      } else {
        notify('warning', 'Mã PIN không đúng', err?.message);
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
      notify('success', 'Đã đọc hồ sơ 128 byte từ thẻ');
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('warning', 'Chưa đọc được hồ sơ thẻ', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile128B = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateProfileFields(editForm, { isIssueForm: false });
    if (hasFieldErrors(errs)) {
      setEditErrors(errs);
      notify('warning', 'Thông tin hồ sơ chưa hợp lệ', Object.values(errs).find(Boolean));
      return;
    }
    setEditErrors({});
    setBusy(true);
    try {
      const { phone, birthDate, gender, identityNumber } = editForm;
      const res = await api.updateCardData({
        ...(isAdmin ? editForm : { phone, birthDate, gender, identityNumber }),
        design: draftDesign,
      });
      setUnlockedCard(res.data);
      await refreshReaderAndLogs(false);
      notify('success', res.message, `CRC-16 0x${res.data.profile.crc16}`);
    } catch (err: any) {
      if (typeof err?.message === 'string' && err.message.toLowerCase().includes('căn cước')) {
        setEditErrors({ identityNumber: err.message });
      }
      notify('error', 'Chưa ghi được hồ sơ lên thẻ', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleIssueCard = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateProfileFields(issueForm, { isIssueForm: true });
    if (hasFieldErrors(errs)) {
      setIssueErrors(errs);
      notify('warning', 'Thông tin phát hành chưa hợp lệ', Object.values(errs).find(Boolean));
      return;
    }
    setIssueErrors({});
    setBusy(true);
    try {
      const res = await api.issueCard({
        ...issueForm,
        avatar: selected || undefined,
        themeId: draftDesign.themeId,
        design: draftDesign,
      });
      setUnlockedCard(res.data);
      setPinInput('');
      setChangePinForm({ oldPin: '', newPin: '', confirmPin: '' });
      setPinErrors({});
      await refreshReaderAndLogs(false);
      notify('success', res.message, `Mã thẻ ${res.data.profile.cardId} · đã ghi 128 byte`);
      setActiveTab('lookup');
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      if (typeof err?.message === 'string' && err.message.toLowerCase().includes('căn cước')) {
        setIssueErrors({ identityNumber: err.message });
      }
      notify('error', 'Chưa phát hành được thẻ', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateChangePinFields(changePinForm);
    if (hasFieldErrors(errs)) {
      setPinErrors(errs);
      notify('warning', 'Mã PIN nhập vào chưa hợp lệ', Object.values(errs).find(Boolean));
      return;
    }
    setPinErrors({});
    setBusy(true);
    try {
      const res = await api.changePin(changePinForm.oldPin.trim(), changePinForm.newPin.trim());
      setPinInput('');
      setChangePinForm({ oldPin: '', newPin: '', confirmPin: '' });
      await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      if (err instanceof ApiRequestError && err.swHex === '6A89') {
        setPinErrors({ newPin: err.message });
      } else if (err instanceof ApiRequestError && (err.triesRemaining !== undefined || err.isLocked)) {
        setPinErrors({ oldPin: err.message });
      }
      notify('error', 'Chưa đổi được mã PIN', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAdminUnblock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{8}$/.test(unblockForm.adminKey.trim())) {
      notify('warning', 'Mã PUK quản trị phải gồm đúng 8 chữ số');
      return;
    }
    const shouldResetPin = unblockForm.mode === 'RESET_PIN';
    if (shouldResetPin && !/^\d{4,8}$/.test(unblockForm.newPin.trim())) {
      notify('warning', 'Vui lòng nhập mã PIN mới từ 4 đến 8 chữ số');
      return;
    }
    setBusy(true);
    try {
      const targetNewPin = shouldResetPin ? unblockForm.newPin.trim() : undefined;
      const res = await api.unblockPin(unblockForm.adminKey.trim(), targetNewPin);
      if (targetNewPin) {
        setPinInput('');
      }
      setUnblockForm({ ...unblockForm, newPin: '', adminKey: '' });
      await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('error', 'Chưa mở khoá được thẻ', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutPin = async () => {
    await api.logoutPin();
    setUnlockedCard(null);
    await refreshReaderAndLogs(false);
    notify('info', 'Đã khoá phiên PIN trên thẻ');
  };

  const handleTopUp = async (e: React.FormEvent, simulateFailure = false) => {
    e.preventDefault();
    if (!Number.isSafeInteger(topupAmount) || topupAmount < 2000 || topupAmount > 20000000) {
      notify('warning', 'Số tiền nạp phải từ 2.000 ₫ đến 20.000.000 ₫');
      return;
    }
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
          ? 'Đã rollback giao dịch, số dư trên thẻ được hoàn lại'
          : 'Chưa nạp được tiền',
        err?.message
      );
    } finally {
      setBusy(false);
    }
  };

  const previewProfile =
    activeTab === 'issue'
      ? {
          ...issueForm,
          balance: issueForm.initialBalance,
          points: Math.floor(issueForm.initialBalance / 10000),
        }
      : unlockedCard?.profile || {
          cardId: reader?.publicPeek?.cardId || issueForm.cardId || 'PK-20261216-0001',
          fullName: 'ParkSmart',
          balance: 0,
          points: 0,
          expiryDate: issueForm.expiryDate,
          tier: (reader?.publicPeek?.tier || issueForm.tier) as CardTierCode,
          themeId: draftDesign.themeId,
          crc16: '----',
        };

  const activeTierMeta = TIER_MULTIPLIER[previewProfile.tier || 1] || TIER_MULTIPLIER[1];
  const estimatedBonusPoints = Math.round(Math.floor((topupAmount || 0) / 10000) * 5 * activeTierMeta.mult);

  const tabs: TabItem<SubTab>[] = isAdmin
    ? [
        { id: 'lookup', label: 'Hồ sơ thẻ', icon: UserCheck },
        { id: 'issue', label: 'Phát hành thẻ', icon: CreditCard },
        { id: 'pin', label: 'PIN & Cứu hộ PUK', icon: KeyRound },
        { id: 'topup', label: 'Nạp tiền ví', icon: Wallet },
        { id: 'designer', label: 'Thiết kế phôi thẻ', icon: Palette },
      ]
    : [
        { id: 'lookup', label: 'Hồ sơ cá nhân', icon: UserCheck },
        { id: 'topup', label: 'Nạp tiền vào ví', icon: Wallet },
        { id: 'pin', label: 'Đổi mã PIN', icon: KeyRound },
        { id: 'designer', label: 'Tuỳ chỉnh mặt thẻ', icon: Palette },
      ];

  const tierOptions = (
    <>
      <option value={1}>Standard Pass (Tiêu chuẩn)</option>
      <option value={2}>Silver Explorer (Giảm 10% · Điểm ×1.25)</option>
      <option value={3}>Gold VIP (Giảm 25% · Khu VIP · Điểm ×1.5)</option>
      <option value={4}>Unlimited Royal (Miễn phí lượt chơi · Điểm ×2.0)</option>
    </>
  );

  const pinBarColor = isLocked
    ? 'bg-rose-500'
    : triesRemaining === 3
      ? 'bg-emerald-500'
      : 'bg-amber-500';

  return (
    <div>
      <PageHeader
        title={isAdmin ? 'Thẻ thông minh & Phát hành' : 'Thẻ & Ví điện tử của tôi'}
        description={
          isAdmin
            ? 'Quản lý hồ sơ 128 byte trên EEPROM, phát hành thẻ mới, bảo mật PIN/PUK và nạp ví điện tử.'
            : 'Tra cứu số dư ví, điểm thưởng tích luỹ, cập nhật thông tin liên hệ và đổi mã PIN cá nhân.'
        }
      />

      {/* Dải 3 Thẻ chỉ số Ví nổi bật khi đã mở khoá thẻ */}
      {unlockedCard && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <Stat
            label="Số dư ví khả dụng"
            value={`${unlockedCard.profile.balance.toLocaleString('vi-VN')} ₫`}
            hint={`Lưu tại byte 72–75 · Tx#${unlockedCard.profile.txCounter}`}
            icon={<Wallet className="w-5 h-5" />}
            tone="emerald"
          />
          <Stat
            label="Điểm thưởng tích luỹ"
            value={`${unlockedCard.profile.points.toLocaleString('vi-VN')} điểm`}
            hint={`Hệ số nhân điểm ×${activeTierMeta.mult}`}
            icon={<Sparkles className="w-5 h-5" />}
            tone="amber"
          />
          <Stat
            label="Hạng thẻ thành viên"
            value={activeTierMeta.name}
            hint={
              activeTierMeta.discount > 0
                ? `Ưu đãi giảm ${activeTierMeta.discount}% vé trò chơi · ${unlockedCard.profile.gamesPlayed} lượt đã chơi`
                : `Đã tham gia ${unlockedCard.profile.gamesPlayed} lượt chơi`
            }
            icon={<Award className="w-5 h-5" />}
            tone="indigo"
          />
        </div>
      )}

      <Tabs items={tabs} value={activeTab} onChange={setActiveTab} label="Chức năng thẻ" />

      {activeTab === 'designer' ? (
        <CardDesigner profile={previewProfile} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Cột trái: Thẻ 3D + Bảng thông số phần cứng */}
          <div className="lg:col-span-5 space-y-5">
            <SmartCardVisual
              profile={previewProfile}
              design={{
                ...draftDesign,
                avatarDataUrl: draftDesign.avatarDataUrl ?? (activeTab === 'issue' ? selected :
                  portrait?.cardId === cardId && portrait?.integrityOk ? portrait.avatar : null),
              }}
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

            <section className="panel overflow-hidden" aria-label="Trạng thái bảo mật thẻ">
              <header className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Trạng thái bảo mật Chip
                </span>
                {cardStatus?.pinValidated ? (
                  <StatusBadge tone="ok">Phiên PIN đang mở</StatusBadge>
                ) : isLocked ? (
                  <StatusBadge tone="error">Khoá cứng 6983</StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">Phiên PIN đang đóng</StatusBadge>
                )}
              </header>

              <dl className="divide-y divide-slate-100 text-sm">
                <div className="flex items-center justify-between gap-4 px-5 py-3">
                  <dt className="text-slate-500 font-medium">Bộ đếm lượt thử PIN</dt>
                  <dd className="flex items-center gap-2.5">
                    <span className="flex gap-1" aria-hidden="true">
                      {[1, 2, 3].map((idx) => (
                        <span
                          key={idx}
                          className={`w-5 h-1.5 rounded-full ${
                            !isLocked && idx <= triesRemaining ? pinBarColor : 'bg-slate-200'
                          }`}
                        />
                      ))}
                    </span>
                    <span className="tabular font-bold text-ink">
                      {isLocked ? '0/3 (Khoá)' : `${triesRemaining}/3`}
                    </span>
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-4 px-5 py-3">
                  <dt className="text-slate-500 font-medium">Mã hoá vùng nhớ</dt>
                  <dd>
                    {cardStatus?.aesEncrypted ? (
                      <StatusBadge tone="info">AES-128-CBC + KeyWrap</StatusBadge>
                    ) : (
                      <StatusBadge tone="neutral">Chưa ghi dữ liệu</StatusBadge>
                    )}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-4 px-5 py-3">
                  <dt className="text-slate-500 font-medium">Chữ ký số chống giả</dt>
                  <dd className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-semibold text-slate-700 truncate">
                      {rsaStatusMsg || (cardStatus?.rsaReady ? 'RSA-1024 sẵn sàng' : 'Chưa sinh khoá')}
                    </span>
                    {cardStatus?.rsaReady && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleQuickRsaCheck}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold shrink-0 transition-colors"
                      >
                        Kiểm tra
                      </button>
                    )}
                  </dd>
                </div>

                {unlockedCard?.dbSync && (
                  <div className="flex items-center justify-between gap-4 px-5 py-3">
                    <dt className="text-slate-500 font-medium">Đồng bộ 2 pha CSDL</dt>
                    <dd className="flex items-center gap-2">
                      <StatusBadge tone={unlockedCard.dbSync.inSync ? 'ok' : 'warn'}>
                        {unlockedCard.dbSync.inSync ? 'Đồng bộ 100%' : 'Đang lệch'}
                      </StatusBadge>
                    </dd>
                  </div>
                )}
              </dl>

              {isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-slate-100 bg-slate-50/50">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab('memory');
                      setDrawerOpen(true);
                    }}
                    className="link text-xs"
                  >
                    Soi bản mã EEPROM & Khoá →
                  </button>
                  {cardStatus?.pinValidated && (
                    <button
                      type="button"
                      onClick={handleLogoutPin}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                    >
                      Đóng phiên PIN
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Cột phải: Nội dung thao tác theo Tab */}
          <div className="lg:col-span-7 space-y-6">
            {activeTab === 'lookup' && (
              <>
                {isLocked ? (
                  <BannerAlert
                    tone="error"
                    title="Thẻ đang bị khoá bảo mật sau 3 lần nhập sai PIN (SW 6983)"
                    action={
                      isAdmin && (
                        <Button variant="primary" onClick={() => setActiveTab('pin')} icon={<Unlock className="w-4 h-4" />}>
                          Mở khoá bằng PUK
                        </Button>
                      )
                    }
                  >
                    {isAdmin
                      ? 'Chip đã chặn toàn bộ lệnh đọc/ghi vùng nhớ 128 byte cho đến khi được khôi phục bằng mã PUK.'
                      : 'Vui lòng mang thẻ tới quầy nhân viên để được mở khoá khôi phục lượt thử.'}
                  </BannerAlert>
                ) : !cardStatus?.pinInitialized ? (
                  <BannerAlert
                    tone="warn"
                    title="Phôi thẻ trắng chưa được kích hoạt"
                    action={
                      isAdmin && (
                        <Button variant="primary" onClick={() => setActiveTab('issue')} icon={<Plus className="w-4 h-4" />}>
                          Phát hành thẻ ngay
                        </Button>
                      )
                    }
                  >
                    {isAdmin
                      ? 'Hãy chuyển sang mục Phát hành thẻ để khởi tạo mã PIN, sinh khoá RSA-1024 và ghi hồ sơ 128 byte đầu tiên.'
                      : 'Thẻ này chưa có dữ liệu. Vui lòng liên hệ quầy vé để kích hoạt thẻ.'}
                  </BannerAlert>
                ) : !unlockedCard ? (
                  <Panel
                    title="Mở khoá vùng nhớ thẻ"
                    description="Nhập mã PIN chủ thẻ để giải bọc khoá AES-128 và đọc hồ sơ khách hàng."
                    icon={<Unlock className="w-5 h-5" />}
                    iconTone="indigo"
                  >
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleVerifyAndRead();
                      }}
                      className="flex flex-wrap items-end gap-3"
                    >
                      <div className="flex-1 min-w-[220px]">
                        <Field
                          label="Mã PIN chủ thẻ"
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value)}
                          leftIcon={<KeyRound className="w-4 h-4" />}
                          hint="Nhập PIN hiện tại của chủ thẻ."
                          className="font-mono"
                        />
                      </div>
                      <div className="pb-6">
                        <Button type="submit" variant="primary" loading={busy} icon={<Unlock className="w-4 h-4" />}>
                          Xác thực & Đọc thẻ
                        </Button>
                      </div>
                    </form>
                  </Panel>
                ) : null}

                {unlockedCard && (
                  <Panel
                    title="Thông tin định danh trên thẻ"
                    description={
                      <>
                        Mã thẻ <span className="font-mono font-semibold text-indigo-600">{unlockedCard.profile.cardId}</span> ·
                        Kiểm tra toàn vẹn <span className="font-mono">CRC-16 0x{unlockedCard.profile.crc16}</span>
                      </>
                    }
                    icon={<UserCheck className="w-5 h-5" />}
                    iconTone="indigo"
                    actions={
                      <Button size="sm" onClick={handleReadDirect} disabled={busy} icon={<RefreshCw className="w-4 h-4" />}>
                        Đọc lại từ chip
                      </Button>
                    }
                  >
                    <form noValidate onSubmit={handleSaveProfile128B} className="space-y-6">
                      <CardPhotoUploader
                        label="Hình ảnh trên mặt thẻ (vị trí tự chọn hoặc bao trùm cả thẻ)"
                        value={draftDesign.avatarDataUrl}
                        onChange={(avatarDataUrl) =>
                          setDraftDesign((d) => ({ ...d, avatarDataUrl, showAvatar: true }))
                        }
                        layout={draftDesign.imageLayout}
                        onLayoutChange={(imageLayout) =>
                          setDraftDesign((d) => ({ ...d, imageLayout }))
                        }
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field
                          label="Họ và tên chủ thẻ"
                          required
                          disabled={!isAdmin}
                          maxLength={34}
                          autoComplete="name"
                          leftIcon={<User className="w-4 h-4" />}
                          value={editForm.fullName}
                          onChange={(e) => {
                            setEditForm({ ...editForm, fullName: e.target.value });
                            if (editErrors.fullName) setEditErrors({ ...editErrors, fullName: undefined });
                          }}
                          error={editErrors.fullName}
                          hint={!isAdmin ? 'Chỉ nhân viên quầy vé được đổi họ tên.' : undefined}
                        />
                        <Field
                          label="Số điện thoại"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          placeholder="0912345678"
                          leftIcon={<Phone className="w-4 h-4" />}
                          value={editForm.phone}
                          onChange={(e) => {
                            setEditForm({ ...editForm, phone: e.target.value });
                            if (editErrors.phone) setEditErrors({ ...editErrors, phone: undefined });
                          }}
                          error={editErrors.phone}
                          hint="Đúng 10 chữ số di động Việt Nam."
                        />
                        <Field
                          label="Ngày sinh"
                          type="date"
                          value={editForm.birthDate}
                          onChange={(e) => {
                            setEditForm({ ...editForm, birthDate: e.target.value });
                            if (editErrors.birthDate) setEditErrors({ ...editErrors, birthDate: undefined });
                          }}
                          error={editErrors.birthDate}
                        />
                        <div>
                          <label htmlFor="edit-tier" className="field-label">
                            Hạng thẻ thành viên
                          </label>
                          <select
                            id="edit-tier"
                            disabled={!isAdmin}
                            value={editForm.tier}
                            onChange={(e) => setEditForm({ ...editForm, tier: Number(e.target.value) as CardTierCode })}
                            className="field-input"
                          >
                            {tierOptions}
                          </select>
                        </div>
                        <Field
                          label="Số căn cước công dân"
                          inputMode="numeric"
                          maxLength={12}
                          placeholder="079204005678"
                          leftIcon={<Hash className="w-4 h-4" />}
                          value={editForm.identityNumber}
                          onChange={(e) => {
                            setEditForm({ ...editForm, identityNumber: e.target.value });
                            if (editErrors.identityNumber) {
                              setEditErrors({ ...editErrors, identityNumber: undefined });
                            }
                          }}
                          error={editErrors.identityNumber}
                          hint="Đúng 12 chữ số CCCD."
                          className="font-mono"
                        />
                        <Field
                          label="Hạn sử dụng thẻ"
                          type="date"
                          disabled={!isAdmin}
                          value={editForm.expiryDate}
                          onChange={(e) => {
                            setEditForm({ ...editForm, expiryDate: e.target.value });
                            if (editErrors.expiryDate) setEditErrors({ ...editErrors, expiryDate: undefined });
                          }}
                          error={editErrors.expiryDate}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
                        <span className="text-xs text-slate-500">
                          Tự động đóng gói 128 byte, mã hoá AES-128-CBC và đồng bộ SQLite
                        </span>
                        <Button type="submit" variant="primary" loading={busy}>
                          Lưu cập nhật lên thẻ
                        </Button>
                      </div>
                    </form>
                  </Panel>
                )}
                {cardId && (portrait || isAdmin) && (
                  <Panel title="Chân dung trên thẻ">
                    {portrait && (
                      <p className="text-sm mb-3">
                        {portrait.integrityOk ? 'SHA-256 khớp với hồ sơ' : 'Cảnh báo ảnh không khớp'} ·{' '}
                        {portrait.length} byte · {portrait.chunks} gói
                      </p>
                    )}
                    {isAdmin && (
                      <div className="space-y-3">
                        <AvatarUploader value={selected} onChange={setSelected} />
                        <Button
                          disabled={!selected || busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const result = await api.saveAvatar(selected);
                              setPortrait(result.data);
                              setSelected('');
                              await refreshReaderAndLogs(false);
                              notify('success', 'Đã cập nhật ảnh trên thẻ');
                            } catch (e) {
                              notify('error', (e as Error).message);
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          Ghi ảnh lên thẻ
                        </Button>
                      </div>
                    )}
                  </Panel>
                )}
                {!isAdmin && unlockedId && (
                  <Panel title="Lịch sử giao dịch">
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead>
                          <tr>
                            <th>Thời gian</th>
                            <th>Giao dịch</th>
                            <th className="text-right">Thay đổi</th>
                            <th className="text-right">Số dư</th>
                          </tr>
                        </thead>
                        <tbody>
                          {history.map((t) => (
                            <tr key={t.id} className="border-t border-line">
                              <td className="py-3 pr-3 text-xs">
                                {new Date(t.createdAt).toLocaleString('vi-VN')}
                              </td>
                              <td>{t.gameName || t.giftName || t.reason}</td>
                              <td className="text-right">
                                {t.amountDelta.toLocaleString('vi-VN')} ₫<br />
                                {t.pointsDelta} điểm
                              </td>
                              <td className="text-right">{t.balanceAfter.toLocaleString('vi-VN')} ₫</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                )}
              </>
            )}

            {isAdmin && activeTab === 'issue' && (
              <Panel
                title="Phát hành thẻ thành viên mới"
                description="Khởi tạo PIN, sinh cặp khoá RSA-1024 trên chip và ghi hồ sơ 128 byte đầu tiên."
                icon={<CreditCard className="w-5 h-5" />}
                iconTone="indigo"
                actions={reader?.mode === 'mock' && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setDraftDesign((d) => ({ ...d, avatarDataUrl: null, showAvatar: true }));
                      createBlankDeckSlot(true);
                    }}
                    icon={<Plus className="w-4 h-4 text-indigo-600" />}
                  >
                    Lấy phôi thẻ trắng
                  </Button>
                )}
              >
                <form noValidate onSubmit={handleIssueCard} className="space-y-6">
                  <AvatarUploader value={selected} onChange={setSelected} />
                  <p className="text-sm text-slate-500">
                    Chân dung được mã hoá trên chip. Bạn có thể chọn ảnh riêng cho mặt thẻ bên dưới.
                  </p>
                  <CardPhotoUploader
                    label="Hình ảnh trên mặt thẻ (vị trí tự chọn hoặc bao trùm cả thẻ)"
                    value={draftDesign.avatarDataUrl}
                    onChange={(avatarDataUrl) =>
                      setDraftDesign((d) => ({ ...d, avatarDataUrl, showAvatar: true }))
                    }
                    layout={draftDesign.imageLayout}
                    onLayoutChange={(imageLayout) =>
                      setDraftDesign((d) => ({ ...d, imageLayout }))
                    }
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field
                      label="Mã định danh thẻ"
                      maxLength={16}
                      readOnly
                      value={issueForm.cardId}
                      error={issueErrors.cardId}
                      hint="Hệ thống tạo mã khi phát hành."
                      className="font-mono"
                    />
                    <Field
                      label="Họ và tên khách hàng"
                      required
                      maxLength={34}
                      leftIcon={<User className="w-4 h-4" />}
                      value={issueForm.fullName}
                      onChange={(e) => {
                        setIssueForm({ ...issueForm, fullName: e.target.value });
                        if (issueErrors.fullName) setIssueErrors({ ...issueErrors, fullName: undefined });
                      }}
                      error={issueErrors.fullName}
                    />
                    <Field
                      label="Ngày sinh"
                      type="date"
                      value={issueForm.birthDate}
                      onChange={(e) => {
                        setIssueForm({ ...issueForm, birthDate: e.target.value });
                        if (issueErrors.birthDate) setIssueErrors({ ...issueErrors, birthDate: undefined });
                      }}
                      error={issueErrors.birthDate}
                    />
                    <Field
                      label="Số điện thoại"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="0912345678"
                      leftIcon={<Phone className="w-4 h-4" />}
                      value={issueForm.phone}
                      onChange={(e) => {
                        setIssueForm({ ...issueForm, phone: e.target.value });
                        if (issueErrors.phone) setIssueErrors({ ...issueErrors, phone: undefined });
                      }}
                      error={issueErrors.phone}
                      hint="10 chữ số di động Việt Nam."
                    />
                    <div>
                      <label htmlFor="issue-tier" className="field-label">
                        Gói vé / Hạng thẻ
                      </label>
                      <select
                        id="issue-tier"
                        value={issueForm.tier}
                        onChange={(e) => setIssueForm({ ...issueForm, tier: Number(e.target.value) as CardTierCode })}
                        className="field-input"
                      >
                        {tierOptions}
                      </select>
                    </div>
                    <Field
                      label="Số dư nạp lần đầu (₫)"
                      type="number"
                      min={0}
                      step={10000}
                      leftIcon={<Wallet className="w-4 h-4" />}
                      value={issueForm.initialBalance}
                      onChange={(e) => {
                        setIssueForm({ ...issueForm, initialBalance: Number(e.target.value) });
                        if (issueErrors.initialBalance) {
                          setIssueErrors({ ...issueErrors, initialBalance: undefined });
                        }
                      }}
                      error={issueErrors.initialBalance}
                      className="tabular"
                    />
                    <Field
                      label="Số căn cước công dân"
                      inputMode="numeric"
                      maxLength={12}
                      placeholder="079204005678"
                      leftIcon={<Hash className="w-4 h-4" />}
                      value={issueForm.identityNumber}
                      onChange={(e) => {
                        setIssueForm({ ...issueForm, identityNumber: e.target.value });
                        if (issueErrors.identityNumber) {
                          setIssueErrors({ ...issueErrors, identityNumber: undefined });
                        }
                      }}
                      error={issueErrors.identityNumber}
                      hint="Đúng 12 chữ số CCCD."
                      className="font-mono"
                    />
                    <Field
                      label="Mã PIN khởi tạo"
                      required
                      inputMode="numeric"
                      maxLength={8}
                      leftIcon={<KeyRound className="w-4 h-4" />}
                      value={issueForm.pin}
                      readOnly
                      hint="Chủ thẻ cần đổi PIN khi đăng nhập lần đầu."
                      className="font-mono"
                    />
                  </div>

                  {cardStatus?.pinInitialized && (
                    <p className="text-sm text-amber-700">Hãy chọn phôi trắng trước khi phát hành.</p>
                  )}

                  <div className="flex justify-end pt-4 border-t border-slate-100">
                    <Button type="submit" variant="primary" loading={busy} disabled={cardStatus?.pinInitialized || !reader?.cardPresent} icon={<CreditCard className="w-4 h-4" />}>
                      Phát hành & Ghi thẻ
                    </Button>
                  </div>
                </form>
              </Panel>
            )}

            {activeTab === 'pin' && (
              <>
                {isAdmin && (
                  <Panel
                    title="Kiểm thử xác thực OwnerPIN"
                    description="Kiểm tra phản hồi bộ đếm phần cứng: sai 3 lần liên tiếp thẻ sẽ tự khoá cứng với mã SW 6983."
                    icon={<ShieldCheck className="w-5 h-5" />}
                    iconTone="sky"
                  >
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleVerifyAndRead();
                      }}
                      className="flex flex-wrap items-end gap-3"
                    >
                      <div className="flex-1 min-w-[200px]">
                        <Field
                          label="Mã PIN kiểm tra"
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value)}
                          leftIcon={<KeyRound className="w-4 h-4" />}
                          className="font-mono"
                        />
                      </div>
                      <Button type="submit" variant="primary" loading={busy}>
                        Kiểm tra PIN
                      </Button>
                      <Button variant="danger" disabled={busy} onClick={() => handleVerifyAndRead('000000')}>
                        Gửi PIN sai
                      </Button>
                    </form>
                  </Panel>
                )}

                <Panel
                  title="Đổi mã PIN bảo mật"
                  description="Bọc lại khoá AES-128 sang PIN mới mà không làm mất dữ liệu thẻ. Không được trùng PIN hiện tại và 2 lần trước."
                  icon={<KeyRound className="w-5 h-5" />}
                  iconTone="indigo"
                >
                  <form noValidate onSubmit={handleChangePin} className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <Field
                        label="PIN hiện tại"
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={8}
                        value={changePinForm.oldPin}
                        onChange={(e) => {
                          setChangePinForm({ ...changePinForm, oldPin: e.target.value });
                          if (pinErrors.oldPin) setPinErrors({ ...pinErrors, oldPin: undefined });
                        }}
                        error={pinErrors.oldPin}
                        className="font-mono"
                      />
                      <Field
                        label="PIN mới"
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={8}
                        value={changePinForm.newPin}
                        onChange={(e) => {
                          setChangePinForm({ ...changePinForm, newPin: e.target.value });
                          if (pinErrors.newPin) setPinErrors({ ...pinErrors, newPin: undefined });
                        }}
                        error={pinErrors.newPin}
                        hint="4–8 số, khác 2 lần trước."
                        className="font-mono"
                      />
                      <Field
                        label="Nhập lại PIN mới"
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={8}
                        value={changePinForm.confirmPin}
                        onChange={(e) => {
                          setChangePinForm({ ...changePinForm, confirmPin: e.target.value });
                          if (pinErrors.confirmPin) setPinErrors({ ...pinErrors, confirmPin: undefined });
                        }}
                        error={pinErrors.confirmPin}
                        className="font-mono"
                      />
                    </div>
                    <div className="flex justify-end pt-3 border-t border-slate-100">
                      <Button type="submit" variant={isAdmin ? 'secondary' : 'primary'} loading={busy}>
                        Xác nhận đổi mã PIN
                      </Button>
                    </div>
                  </form>
                </Panel>

                {isAdmin && (
                  <Panel
                    title="Cứu hộ mở khoá thẻ bằng mã PUK"
                    description="Chọn phương án khôi phục lại số lượt nhập cho mã PIN hiện tại hoặc đặt lại mã PIN mới cho khách."
                    icon={<Unlock className="w-5 h-5" />}
                    iconTone="amber"
                  >
                    <form onSubmit={handleAdminUnblock} className="space-y-5">
                      <div>
                        <div className="field-label">Phương án mở khoá thẻ</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Phương án mở khoá">
                          <button
                            type="button"
                            role="radio"
                            aria-checked={unblockForm.mode === 'TRIES_ONLY'}
                            onClick={() => setUnblockForm({ ...unblockForm, mode: 'TRIES_ONLY' })}
                            className={`p-3.5 rounded-xl border text-left transition-all ${
                              unblockForm.mode === 'TRIES_ONLY'
                                ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/15 shadow-xs'
                                : 'border-slate-200 bg-white hover:border-indigo-300'
                            }`}
                          >
                            <div className="text-sm font-bold text-ink">1. Chỉ reset số lần nhập (3/3)</div>
                            <p className="mt-1 text-xs text-slate-500">
                              Giữ nguyên mật khẩu PIN cũ của thẻ, chỉ mở khoá bộ đếm lượt thử sai.
                            </p>
                          </button>

                          <button
                            type="button"
                            role="radio"
                            aria-checked={unblockForm.mode === 'RESET_PIN'}
                            onClick={() => setUnblockForm({ ...unblockForm, mode: 'RESET_PIN' })}
                            className={`p-3.5 rounded-xl border text-left transition-all ${
                              unblockForm.mode === 'RESET_PIN'
                                ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/15 shadow-xs'
                                : 'border-slate-200 bg-white hover:border-indigo-300'
                            }`}
                          >
                            <div className="text-sm font-bold text-ink">2. Reset lại mật khẩu PIN mới</div>
                            <p className="mt-1 text-xs text-slate-500">
                              Đặt mã PIN mới khi khách quên PIN cũ và bọc lại khoá AES-128.
                            </p>
                          </button>
                        </div>
                      </div>

                      <div className={`grid grid-cols-1 ${unblockForm.mode === 'RESET_PIN' ? 'sm:grid-cols-2' : ''} gap-4`}>
                        <Field
                          label="Mã PUK quản trị"
                          required
                          maxLength={8}
                          leftIcon={<Lock className="w-4 h-4" />}
                          value={unblockForm.adminKey}
                          onChange={(e) => setUnblockForm({ ...unblockForm, adminKey: e.target.value })}
                          hint="Nhập 8 chữ số PUK."
                          className="font-mono"
                        />
                        {unblockForm.mode === 'RESET_PIN' && (
                          <Field
                            label="Mã PIN mới đặt lại cho khách"
                            required
                            inputMode="numeric"
                            maxLength={8}
                            leftIcon={<KeyRound className="w-4 h-4" />}
                            value={unblockForm.newPin}
                            onChange={(e) => setUnblockForm({ ...unblockForm, newPin: e.target.value })}
                            hint="Từ 4 đến 8 chữ số."
                            className="font-mono"
                          />
                        )}
                      </div>

                      <div className="flex justify-end pt-3 border-t border-slate-100">
                        <Button type="submit" variant="primary" loading={busy} icon={<Unlock className="w-4 h-4" />}>
                          {unblockForm.mode === 'TRIES_ONLY'
                            ? 'Khôi phục 3/3 lượt nhập (Giữ PIN cũ)'
                            : 'Mở khoá & Đặt lại PIN mới'}
                        </Button>
                      </div>
                    </form>
                  </Panel>
                )}
              </>
            )}

            {activeTab === 'topup' && isAdmin && (
              <div className="flex gap-2">
                <Button variant={!counter ? 'primary' : 'secondary'} onClick={() => setCounter(false)}>
                  VietQR
                </Button>
                <Button variant={counter ? 'primary' : 'secondary'} onClick={() => setCounter(true)}>
                  Nạp tại quầy
                </Button>
              </div>
            )}
            {activeTab === 'topup' &&
              (!counter || !isAdmin) &&
              (unlockedId && unlockedId === cardId ? (
                <VietQrTopupPanel key={cardId} cardId={unlockedId} />
              ) : (
                <Panel title="Nạp VietQR">
                  <Button onClick={() => setActiveTab('lookup')}>Mở hồ sơ bằng PIN</Button>
                </Panel>
              ))}
            {activeTab === 'topup' && isAdmin && counter && (
              <Panel
                title="Nạp tiền vào ví điện tử trên thẻ"
                description="Ghi tăng số dư trực tiếp vào vùng nhớ EEPROM trên thẻ và tự động cộng điểm thưởng theo hạng thẻ."
                icon={<Wallet className="w-5 h-5" />}
                iconTone="emerald"
              >
                <form onSubmit={handleTopUp} className="space-y-6">
                  <div>
                    <div className="field-label">Chọn nhanh gói mệnh giá nạp</div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5" role="group" aria-label="Mệnh giá nhanh">
                      {[50000, 100000, 200000, 500000, 1000000].map((amt) => {
                        const active = topupAmount === amt;
                        const pts = Math.round(Math.floor(amt / 10000) * 5 * activeTierMeta.mult);
                        return (
                          <button
                            key={amt}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setTopupAmount(amt)}
                            className={`p-3 rounded-xl border text-left transition-all ${
                              active
                                ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/15 shadow-xs'
                                : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/60'
                            }`}
                          >
                            <div className={`text-sm font-bold tabular ${active ? 'text-indigo-700' : 'text-ink'}`}>
                              +{(amt / 1000).toLocaleString('vi-VN')}k
                            </div>
                            <div className="mt-0.5 text-[11px] font-semibold text-amber-600 tabular">
                              +{pts} điểm
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field
                      label="Số tiền nạp tuỳ chỉnh (₫)"
                      type="number"
                      min={2000}
                      max={20000000}
                      step={1}
                      leftIcon={<Wallet className="w-4 h-4" />}
                      value={topupAmount}
                      onChange={(e) => setTopupAmount(Number(e.target.value))}
                      hint="Từ 2.000 ₫ đến 20.000.000 ₫."
                      className="tabular font-semibold"
                    />
                    {!cardStatus?.pinValidated && (
                      <Field
                        label="Mã PIN mở khoá thẻ"
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        leftIcon={<KeyRound className="w-4 h-4" />}
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value)}
                        className="font-mono"
                      />
                    )}
                  </div>

                  {/* Khung tóm tắt biến động số dư trước & sau */}
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-emerald-800">Dự kiến số dư sau giao dịch</div>
                      <div className="mt-1 flex items-center gap-2 text-sm tabular">
                        <span className="text-slate-600 font-medium">
                          {(unlockedCard?.profile.balance ?? 0).toLocaleString('vi-VN')} ₫
                        </span>
                        <ArrowRight className="w-4 h-4 text-emerald-600" />
                        <span className="text-base font-bold text-emerald-700">
                          {((unlockedCard?.profile.balance ?? 0) + (topupAmount || 0)).toLocaleString('vi-VN')} ₫
                        </span>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-amber-100/80 text-amber-800 text-xs font-bold tabular">
                      Thưởng +{estimatedBonusPoints} điểm ({activeTierMeta.name})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                    {isAdmin && (
                      <Button
                        variant="danger"
                        disabled={busy}
                        onClick={(e) => handleTopUp(e, true)}
                        title="Ghi lên thẻ ở pha 1, giả lập lỗi SQLite ở pha 2 để kiểm chứng tự động hoàn tiền"
                      >
                        Mô phỏng lỗi DB (Test Rollback)
                      </Button>
                    )}
                    <Button type="submit" variant="primary" loading={busy} icon={<Wallet className="w-4 h-4" />}>
                      Xác nhận nạp {(topupAmount || 0).toLocaleString('vi-VN')} ₫
                    </Button>
                  </div>
                </form>
              </Panel>
            )}
            {activeTab === 'topup' && isAdmin && <PaymentOrdersPanel txCounter={unlockedCard?.profile.txCounter} />}
          </div>
        </div>
      )}
    </div>
  );
};

const BannerAlert: React.FC<{
  tone: 'error' | 'warn';
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ tone, title, action, children }) => (
  <div
    className={`flex flex-wrap items-center justify-between gap-4 px-5 py-4 rounded-2xl border shadow-xs ${
      tone === 'error'
        ? 'border-rose-200 bg-rose-50/70 text-rose-950'
        : 'border-amber-200 bg-amber-50/70 text-amber-950'
    }`}
    role="status"
  >
    <div className="flex items-start gap-3.5 min-w-0 max-w-xl">
      <span
        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
          tone === 'error' ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'
        }`}
      >
        {tone === 'error' ? <Lock className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
      </span>
      <div>
        <div className="text-sm font-bold">{title}</div>
        <p className="mt-0.5 text-xs sm:text-sm opacity-85">{children}</p>
      </div>
    </div>
    {action}
  </div>
);
