import React, { useEffect, useState } from 'react';
import { RefreshCw, Plus } from 'lucide-react';
import { useCardContext } from '../context/CardContext';
import { api, ApiRequestError } from '../services/api';
import { SmartCardVisual } from '../components/card/SmartCardVisual';
import { CardDesigner } from '../components/card/CardDesigner';
import { CardTierCode, GenderCode } from '../types/parksmart';
import { Button, Dot, Field, PageHeader, Panel, Tabs, TabItem } from '../components/ui';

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
        `${res.data.authentic ? 'Thẻ thật' : 'Không hợp lệ'} · ${res.data.elapsedMs} ms`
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
    setBusy(true);
    try {
      const res = await api.updateCardData(editForm);
      setUnlockedCard(res.data);
      await refreshReaderAndLogs(false);
      notify('success', res.message, `CRC-16 0x${res.data.profile.crc16}`);
    } catch (err: any) {
      notify('error', 'Chưa ghi được hồ sơ lên thẻ', err?.message);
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
      notify('success', res.message, `Mã thẻ ${res.data.profile.cardId} · đã ghi 128 byte`);
      setActiveTab('lookup');
    } catch (err: any) {
      await refreshReaderAndLogs(false);
      notify('error', 'Chưa phát hành được thẻ', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (changePinForm.newPin !== changePinForm.confirmPin) {
      notify('error', 'Hai lần nhập PIN mới không khớp');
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
      notify('error', 'Chưa đổi được mã PIN', err?.message);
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
          ? 'Đã rollback giao dịch, số dư trên thẻ được hoàn lại'
          : 'Chưa nạp được tiền',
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

  const tabs: TabItem<SubTab>[] = isAdmin
    ? [
        { id: 'lookup', label: 'Hồ sơ thẻ' },
        { id: 'issue', label: 'Phát hành' },
        { id: 'pin', label: 'PIN và PUK' },
        { id: 'topup', label: 'Nạp tiền' },
        { id: 'designer', label: 'Thiết kế thẻ' },
      ]
    : [
        { id: 'lookup', label: 'Hồ sơ' },
        { id: 'topup', label: 'Nạp tiền' },
        { id: 'pin', label: 'Đổi PIN' },
        { id: 'designer', label: 'Mẫu thẻ' },
      ];

  const tierOptions = (
    <>
      <option value={1}>Standard Pass</option>
      <option value={2}>Silver Explorer (giảm 10%)</option>
      <option value={3}>Gold VIP (giảm 25%, khu VIP)</option>
      <option value={4}>Unlimited Royal (miễn phí)</option>
    </>
  );

  return (
    <div>
      <PageHeader
        title={isAdmin ? 'Thẻ và phát hành' : 'Thẻ của tôi'}
        description={
          isAdmin
            ? 'Đọc và ghi hồ sơ 128 byte, phát hành thẻ mới, mở khoá PUK và nạp tiền.'
            : 'Thông tin thẻ, số dư ví và mã PIN của bạn.'
        }
      />

      <Tabs items={tabs} value={activeTab} onChange={setActiveTab} label="Chức năng thẻ" />

      {activeTab === 'designer' ? (
        <CardDesigner profile={previewProfile} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Cột trái: thẻ + trạng thái bảo mật */}
          <div className="lg:col-span-5 space-y-6">
            <SmartCardVisual profile={previewProfile} design={draftDesign} />

            <section className="panel" aria-label="Trạng thái bảo mật">
              <dl className="divide-y divide-line text-sm">
                <div className="flex items-center justify-between gap-4 px-6 py-3">
                  <dt className="text-stone-500">Lượt nhập PIN</dt>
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
                    <span className="tabular text-ink">{isLocked ? 'Đã khoá' : `${triesRemaining}/3`}</span>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-6 py-3">
                  <dt className="text-stone-500">Mã hoá EEPROM</dt>
                  <dd className="flex items-center gap-2 text-ink">
                    <Dot tone={cardStatus?.aesEncrypted ? 'ok' : 'neutral'} />
                    {cardStatus?.aesEncrypted ? 'AES-128' : 'Chưa có dữ liệu'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-6 py-3">
                  <dt className="text-stone-500">Khoá RSA-1024</dt>
                  <dd className="flex items-center gap-3 text-ink min-w-0">
                    <span className="truncate">
                      {rsaStatusMsg || (cardStatus?.rsaReady ? 'Đã nạp' : 'Chưa khởi tạo')}
                    </span>
                    {cardStatus?.rsaReady && (
                      <button type="button" disabled={busy} onClick={handleQuickRsaCheck} className="link text-sm shrink-0">
                        Kiểm tra
                      </button>
                    )}
                  </dd>
                </div>
                {unlockedCard?.dbSync && (
                  <div className="flex items-center justify-between gap-4 px-6 py-3">
                    <dt className="text-stone-500">Đồng bộ SQLite</dt>
                    <dd className="flex items-center gap-2 text-ink">
                      <Dot tone={unlockedCard.dbSync.inSync ? 'ok' : 'warn'} />
                      {unlockedCard.dbSync.inSync ? 'Khớp' : 'Lệch'}
                      <span className="font-mono text-xs text-stone-500">
                        thẻ Tx#{unlockedCard.profile.txCounter} · DB Tx#{unlockedCard.dbSync.dbTxCounter}
                      </span>
                    </dd>
                  </div>
                )}
              </dl>
              {isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-t border-line">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab('memory');
                      setDrawerOpen(true);
                    }}
                    className="link text-sm"
                  >
                    Xem bộ nhớ và khoá
                  </button>
                  {cardStatus?.pinValidated && (
                    <button type="button" onClick={handleLogoutPin} className="text-sm text-stone-600 hover:text-ink">
                      Khoá phiên PIN
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Cột phải */}
          <div className="lg:col-span-7 space-y-6">
            {activeTab === 'lookup' && (
              <>
                {isLocked ? (
                  <Notice
                    tone="error"
                    title="Thẻ bị khoá sau 3 lần nhập sai PIN (SW 6983)"
                    action={
                      isAdmin && (
                        <Button variant="primary" onClick={() => setActiveTab('pin')}>
                          Mở khoá bằng PUK
                        </Button>
                      )
                    }
                  >
                    {isAdmin
                      ? 'Applet chặn mọi thao tác đọc và ghi cho đến khi thẻ được mở khoá.'
                      : 'Hãy mang thẻ đến quầy quản trị để được mở khoá.'}
                  </Notice>
                ) : !cardStatus?.pinInitialized ? (
                  <Notice
                    tone="warn"
                    title="Thẻ trắng chưa có mã PIN"
                    action={
                      isAdmin && (
                        <Button variant="primary" onClick={() => setActiveTab('issue')}>
                          Phát hành thẻ
                        </Button>
                      )
                    }
                  >
                    {isAdmin
                      ? 'Phát hành thẻ để đặt PIN và ghi khối 128 byte đầu tiên.'
                      : 'Liên hệ quầy quản trị để kích hoạt thẻ.'}
                  </Notice>
                ) : !unlockedCard ? (
                  <Panel title="Mở hồ sơ thẻ" description="Nhập mã PIN để đọc vùng nhớ được bảo vệ.">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleVerifyAndRead();
                      }}
                      className="flex flex-wrap items-end gap-3"
                    >
                      <div className="flex-1 min-w-[200px]">
                        <Field
                          label="Mã PIN"
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value)}
                          hint="Thẻ mẫu dùng 123456."
                          className="font-mono"
                        />
                      </div>
                      <div className="pb-7">
                        <Button type="submit" variant="primary" loading={busy}>
                          Xác thực PIN
                        </Button>
                      </div>
                    </form>
                  </Panel>
                ) : null}

                {unlockedCard && (
                  <Panel
                    title={unlockedCard.profile.fullName || unlockedCard.profile.cardId}
                    description={
                      <>
                        <span className="font-mono">{unlockedCard.profile.cardId}</span> ·{' '}
                        {unlockedCard.profile.gamesPlayed} lượt chơi ·{' '}
                        <span className="tabular">{unlockedCard.profile.points.toLocaleString('vi-VN')}</span> điểm
                      </>
                    }
                    actions={
                      <Button size="sm" onClick={handleReadDirect} disabled={busy} icon={<RefreshCw className="w-4 h-4" />}>
                        Đọc lại
                      </Button>
                    }
                  >
                    <form onSubmit={handleSaveProfile128B} className="space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field
                          label="Họ và tên"
                          required
                          disabled={!isAdmin}
                          maxLength={34}
                          autoComplete="name"
                          value={editForm.fullName}
                          onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                          hint={!isAdmin ? 'Chỉ quản trị viên được đổi.' : undefined}
                        />
                        <Field
                          label="Số điện thoại"
                          type="tel"
                          maxLength={12}
                          value={editForm.phone}
                          onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                        />
                        <Field
                          label="Ngày sinh"
                          type="date"
                          value={editForm.birthDate}
                          onChange={(e) => setEditForm({ ...editForm, birthDate: e.target.value })}
                        />
                        <div>
                          <label htmlFor="edit-tier" className="field-label">
                            Hạng thẻ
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
                          label="Số CCCD hoặc email"
                          maxLength={30}
                          value={editForm.identityNumber}
                          onChange={(e) => setEditForm({ ...editForm, identityNumber: e.target.value })}
                        />
                        <Field
                          label="Hạn sử dụng"
                          type="date"
                          disabled={!isAdmin}
                          value={editForm.expiryDate}
                          onChange={(e) => setEditForm({ ...editForm, expiryDate: e.target.value })}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3 pt-4 border-t border-line">
                        <span className="text-xs text-stone-500">{isAdmin ? 'Ghi bằng INS 0x30, kèm CRC-16.' : ''}</span>
                        <Button type="submit" variant="primary" loading={busy}>
                          Lưu lên thẻ
                        </Button>
                      </div>
                    </form>
                  </Panel>
                )}
              </>
            )}

            {isAdmin && activeTab === 'issue' && (
              <Panel
                title="Phát hành thẻ"
                description="Đặt PIN (INS 0x20) và ghi hồ sơ 128 byte kèm CRC-16 (INS 0x30) lên thẻ đang cắm."
                actions={
                  <Button size="sm" onClick={() => createBlankDeckSlot(true)} icon={<Plus className="w-4 h-4" />}>
                    Thêm thẻ trắng
                  </Button>
                }
              >
                <form onSubmit={handleIssueCard} className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field
                      label="Mã thẻ"
                      maxLength={16}
                      placeholder="PK-2026-0002"
                      value={issueForm.cardId}
                      onChange={(e) => setIssueForm({ ...issueForm, cardId: e.target.value })}
                      hint="Để trống để tự sinh."
                      className="font-mono"
                    />
                    <Field
                      label="Họ và tên"
                      required
                      maxLength={34}
                      value={issueForm.fullName}
                      onChange={(e) => setIssueForm({ ...issueForm, fullName: e.target.value })}
                    />
                    <Field
                      label="Ngày sinh"
                      type="date"
                      value={issueForm.birthDate}
                      onChange={(e) => setIssueForm({ ...issueForm, birthDate: e.target.value })}
                    />
                    <Field
                      label="Số điện thoại"
                      type="tel"
                      maxLength={12}
                      value={issueForm.phone}
                      onChange={(e) => setIssueForm({ ...issueForm, phone: e.target.value })}
                    />
                    <div>
                      <label htmlFor="issue-tier" className="field-label">
                        Hạng thẻ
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
                      label="Số dư ban đầu (₫)"
                      type="number"
                      min={0}
                      step={10000}
                      value={issueForm.initialBalance}
                      onChange={(e) => setIssueForm({ ...issueForm, initialBalance: Number(e.target.value) })}
                      className="tabular"
                    />
                    <Field
                      label="Số CCCD hoặc email"
                      maxLength={30}
                      value={issueForm.identityNumber}
                      onChange={(e) => setIssueForm({ ...issueForm, identityNumber: e.target.value })}
                    />
                    <Field
                      label="Mã PIN"
                      required
                      inputMode="numeric"
                      pattern="\d{4,8}"
                      value={issueForm.pin}
                      onChange={(e) => setIssueForm({ ...issueForm, pin: e.target.value })}
                      hint="4 đến 8 chữ số."
                      className="font-mono"
                    />
                  </div>

                  {cardStatus?.pinInitialized && (
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-line bg-white">
                      <label className="flex items-center gap-2 text-sm text-ink">
                        <input
                          type="checkbox"
                          checked={issueForm.overwriteExisting}
                          onChange={(e) => setIssueForm({ ...issueForm, overwriteExisting: e.target.checked })}
                          className="w-4 h-4 accent-[#2563EB]"
                        />
                        Thẻ đang có dữ liệu. Ghi đè bằng khoá quản trị.
                      </label>
                      {issueForm.overwriteExisting && (
                        <input
                          type="password"
                          aria-label="Khoá quản trị"
                          maxLength={8}
                          value={issueForm.adminKey}
                          onChange={(e) => setIssueForm({ ...issueForm, adminKey: e.target.value })}
                          className="field-input w-40 font-mono"
                        />
                      )}
                    </div>
                  )}

                  <div className="flex justify-end pt-4 border-t border-line">
                    <Button type="submit" variant="primary" loading={busy}>
                      Phát hành thẻ
                    </Button>
                  </div>
                </form>
              </Panel>
            )}

            {activeTab === 'pin' && (
              <>
                {isAdmin && (
                  <Panel
                    title="Kiểm tra PIN"
                    description={
                      <>
                        INS 0x22. Sai lần 1 trả <code className="font-mono">63C2</code>, lần 2{' '}
                        <code className="font-mono">63C1</code>, lần 3 khoá thẻ với{' '}
                        <code className="font-mono">6983</code>.
                      </>
                    }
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
                          label="Mã PIN"
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value)}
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
                  title="Đổi mã PIN"
                  description={
                    isAdmin
                      ? 'INS 0x24. Dữ liệu 128 byte trên thẻ được giữ nguyên.'
                      : 'Nhập sai PIN hiện tại 3 lần sẽ khoá thẻ.'
                  }
                >
                  <form onSubmit={handleChangePin} className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <Field
                        label="PIN hiện tại"
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={8}
                        value={changePinForm.oldPin}
                        onChange={(e) => setChangePinForm({ ...changePinForm, oldPin: e.target.value })}
                        className="font-mono"
                      />
                      <Field
                        label="PIN mới"
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={8}
                        value={changePinForm.newPin}
                        onChange={(e) => setChangePinForm({ ...changePinForm, newPin: e.target.value })}
                        hint="4 đến 8 chữ số."
                        className="font-mono"
                      />
                      <Field
                        label="Nhập lại PIN mới"
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={8}
                        value={changePinForm.confirmPin}
                        onChange={(e) => setChangePinForm({ ...changePinForm, confirmPin: e.target.value })}
                        className="font-mono"
                      />
                    </div>
                    <div className="flex justify-end">
                      <Button type="submit" variant={isAdmin ? 'secondary' : 'primary'} loading={busy}>
                        Đổi mã PIN
                      </Button>
                    </div>
                  </form>
                </Panel>

                {isAdmin && (
                  <Panel
                    title="Mở khoá bằng PUK"
                    description="INS 0x26. Đưa thẻ bị khoá (SW 6983) về 3/3 lượt nhập PIN."
                  >
                    <form onSubmit={handleAdminUnblock} className="space-y-6">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Field
                          label="Mã PUK quản trị"
                          required
                          maxLength={8}
                          value={unblockForm.adminKey}
                          onChange={(e) => setUnblockForm({ ...unblockForm, adminKey: e.target.value })}
                          hint="8 ký tự. Mặc định 99999999."
                          className="font-mono"
                        />
                        <Field
                          label="PIN mới cho khách"
                          inputMode="numeric"
                          maxLength={8}
                          value={unblockForm.newPin}
                          onChange={(e) => setUnblockForm({ ...unblockForm, newPin: e.target.value })}
                          hint="Để trống để giữ PIN cũ."
                          className="font-mono"
                        />
                      </div>
                      <div className="flex justify-end">
                        <Button type="submit" variant="danger" loading={busy}>
                          Mở khoá thẻ
                        </Button>
                      </div>
                    </form>
                  </Panel>
                )}
              </>
            )}

            {activeTab === 'topup' && (
              <Panel
                title="Nạp tiền vào ví"
                description="Cập nhật số dư (byte 72 đến 75) và cộng điểm theo hạng thẻ."
              >
                <form onSubmit={handleTopUp} className="space-y-6">
                  <div>
                    <div className="field-label">Mệnh giá nhanh</div>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2" role="group" aria-label="Mệnh giá nhanh">
                      {[50000, 100000, 200000, 500000, 1000000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          aria-pressed={topupAmount === amt}
                          onClick={() => setTopupAmount(amt)}
                          className={`h-10 rounded-lg border text-sm tabular transition-colors ${
                            topupAmount === amt
                              ? 'border-ink bg-ink text-white'
                              : 'border-stone-300 bg-white text-ink hover:border-stone-400'
                          }`}
                        >
                          {amt.toLocaleString('vi-VN')}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field
                      label="Số tiền (₫)"
                      type="number"
                      min={10000}
                      step={10000}
                      value={topupAmount}
                      onChange={(e) => setTopupAmount(Number(e.target.value))}
                      className="tabular"
                    />
                    {!cardStatus?.pinValidated && (
                      <Field
                        label="Mã PIN xác nhận"
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value)}
                        className="font-mono"
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-line">
                    <div className="text-sm text-stone-500">
                      Số dư hiện tại{' '}
                      <span className="text-ink font-medium tabular">
                        {(unlockedCard?.profile.balance ?? 0).toLocaleString('vi-VN')} ₫
                      </span>
                      {unlockedCard && <span className="font-mono text-xs"> · Tx#{unlockedCard.profile.txCounter}</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {isAdmin && (
                        <Button
                          disabled={busy}
                          onClick={(e) => handleTopUp(e, true)}
                          title="Ghi lên thẻ ở pha 1, giả lập lỗi SQLite ở pha 2 để kiểm tra rollback"
                        >
                          Thử rollback
                        </Button>
                      )}
                      <Button type="submit" variant="primary" loading={busy}>
                        Nạp {topupAmount.toLocaleString('vi-VN')} ₫
                      </Button>
                    </div>
                  </div>
                </form>
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/** Khối thông báo trạng thái: chấm màu + tiêu đề + mô tả, nền rất nhạt. */
const Notice: React.FC<{
  tone: 'error' | 'warn';
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ tone, title, action, children }) => (
  <div
    className={`flex flex-wrap items-start justify-between gap-4 px-6 py-4 rounded-xl border ${
      tone === 'error' ? 'border-line bg-white' : 'border-line bg-white'
    }`}
    role="status"
  >
    <div className="flex items-start gap-3 min-w-0">
      <span className="mt-2">
        <Dot tone={tone} />
      </span>
      <div>
        <div className="text-sm font-medium text-ink">{title}</div>
        <p className="mt-1 text-sm text-stone-600">{children}</p>
      </div>
    </div>
    {action}
  </div>
);
