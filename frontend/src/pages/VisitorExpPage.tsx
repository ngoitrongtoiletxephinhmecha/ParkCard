import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import {
  GameItem,
  GateCheckInLog,
  GiftItem,
  GiftRedemptionLog,
  RideBookingItem,
} from '../types/parksmart';
import { useCardContext } from '../context/CardContext';
import { Button, Dot, PageHeader, Panel, Tabs, TabItem } from '../components/ui';

const GATES = [
  { id: 'G-MAIN-01', name: 'Cổng chính Quảng trường Ánh Sáng' },
  { id: 'G-WATER-02', name: 'Cổng công viên nước' },
  { id: 'G-VIP-03', name: 'Cổng Royal VIP Lounge' },
];

const TIME_SLOTS = [
  '09:30 - 10:00',
  '11:00 - 11:30',
  '14:30 - 15:00',
  '16:30 - 17:00',
  '19:00 - 19:30',
  '20:00 - 20:30',
];

export const VisitorExpPage: React.FC = () => {
  const { authSession, unlockedCard, setUnlockedCard, refreshReaderAndLogs, notify } =
    useCardContext();
  const isAdmin = authSession?.role === 'ADMIN';

  const [tab, setTab] = useState<'gate' | 'booking' | 'rewards'>('gate');

  const [gateLogs, setGateLogs] = useState<GateCheckInLog[]>([]);
  const [bookings, setBookings] = useState<RideBookingItem[]>([]);
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  const [redemptionLogs, setRedemptionLogs] = useState<GiftRedemptionLog[]>([]);
  const [games, setGames] = useState<GameItem[]>([]);
  const [sampleVisitors, setSampleVisitors] = useState<
    Array<{ cardId: string; fullName: string; tier: number; balance: number; points: number }>
  >([]);

  const [useConnectedCard, setUseConnectedCard] = useState(!isAdmin);
  const [sampleCardId, setSampleCardId] = useState('PK-2026-0099');
  const [selectedGateId, setSelectedGateId] = useState(GATES[0].id);

  const [bookingForm, setBookingForm] = useState({
    gameId: 'GAME-01',
    slotTime: TIME_SLOTS[4],
    fastPass: true,
  });

  const loadData = async () => {
    try {
      const res = await api.getVisitorOverview();
      setGateLogs(res.data.gateLogs);
      setBookings(res.data.bookings);
      setGifts(res.data.gifts);
      setRedemptionLogs(res.data.redemptionLogs);
      setGames(res.data.games);
      setSampleVisitors(res.data.sampleVisitors);
    } catch (err: any) {
      notify('error', 'Chưa tải được dữ liệu khách tham quan', err?.message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!isAdmin || unlockedCard) {
      setUseConnectedCard(true);
    }
  }, [isAdmin, unlockedCard]);

  const handleGateAction = async (direction: 'CHECK_IN' | 'CHECK_OUT') => {
    const gate = GATES.find((g) => g.id === selectedGateId) || GATES[0];
    const useReal = !isAdmin || useConnectedCard;
    try {
      const res = await api.gateCheckInOut({
        gateId: gate.id,
        gateName: gate.name,
        direction,
        useConnectedCard: useReal,
        sampleCardId,
      });
      if (res.cardData) setUnlockedCard(res.cardData);
      await loadData();
      if (useReal) await refreshReaderAndLogs(false);
      notify(
        'success',
        direction === 'CHECK_IN' ? 'Đã check-in' : 'Đã check-out',
        res.log.note
      );
    } catch (err: any) {
      notify('error', 'Cổng không ghi nhận được lượt quẹt', err?.message);
    }
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const useReal = !isAdmin || useConnectedCard;
    const activeVisitor = sampleVisitors.find((s) => s.cardId === sampleCardId);
    const cardId = useReal
      ? unlockedCard?.profile.cardId || authSession?.cardId || 'PK-2026-0001'
      : activeVisitor?.cardId || 'PK-2026-0099';
    const memberName = useReal
      ? unlockedCard?.profile.fullName || authSession?.displayName || 'Nguyễn Minh Anh'
      : activeVisitor?.fullName || 'Phạm Ngọc Khánh Vy';

    try {
      const res = await api.createBooking({
        cardId,
        memberName,
        gameId: bookingForm.gameId,
        slotTime: bookingForm.slotTime,
        fastPass: bookingForm.fastPass,
      });
      await loadData();
      notify('success', res.message, `Mã QR ${res.data.qrCode}`);
    } catch (err: any) {
      notify('error', 'Chưa đặt được giờ chơi', err?.message);
    }
  };

  const handleCancelBooking = async (id: string) => {
    try {
      await api.cancelBooking(id);
      await loadData();
      notify('info', 'Đã huỷ lịch');
    } catch (err: any) {
      notify('error', 'Chưa huỷ được lịch', err?.message);
    }
  };

  const handleRedeem = async (giftId: string) => {
    const useReal = !isAdmin || useConnectedCard;
    try {
      const res = await api.redeemGift({
        giftId,
        useConnectedCard: useReal,
        sampleCardId,
      });
      if (res.cardData) setUnlockedCard(res.cardData);
      await loadData();
      if (useReal) await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      notify('warning', 'Chưa đổi được quà', err?.message);
    }
  };

  const currentPoints =
    !isAdmin || useConnectedCard
      ? unlockedCard?.profile.points ?? 0
      : sampleVisitors.find((s) => s.cardId === sampleCardId)?.points ?? 0;

  const tabs: TabItem<'gate' | 'booking' | 'rewards'>[] = [
    { id: 'gate', label: 'Cổng ra vào' },
    { id: 'booking', label: 'Đặt giờ FastPass' },
    { id: 'rewards', label: 'Đổi quà' },
  ];

  const directionLabel = (d: string) => (d === 'CHECK_IN' ? 'Vào' : 'Ra');
  const bookingStatus = (s: string) => (s === 'CONFIRMED' ? 'Đã xác nhận' : s === 'CANCELLED' ? 'Đã huỷ' : s);

  return (
    <div>
      <PageHeader
        title={isAdmin ? 'Khách tham quan' : 'Check-in và đổi quà'}
        description={
          isAdmin
            ? 'Lưu lượng qua cổng, lịch FastPass và kho quà đổi bằng điểm.'
            : 'Quẹt thẻ qua cổng, đặt giờ chơi và đổi điểm lấy quà.'
        }
        actions={
          <div className="text-right">
            <div className="text-xs text-stone-500">Điểm khả dụng</div>
            <div className="text-xl font-medium text-ink tabular">{currentPoints.toLocaleString('vi-VN')}</div>
          </div>
        }
      />

      {isAdmin ? (
        <div className="flex flex-wrap items-end gap-4 mb-6">
          <div>
            <div className="field-label">Thẻ dùng để thao tác</div>
            <div className="segmented" role="group" aria-label="Thẻ dùng để thao tác">
              {(
                [
                  [true, `Thẻ đang mở${unlockedCard ? ` · ${unlockedCard.profile.cardId}` : ''}`],
                  [false, 'Khách mẫu'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={String(val)}
                  type="button"
                  aria-pressed={useConnectedCard === val}
                  onClick={() => setUseConnectedCard(val)}
                  className={`px-3 rounded-md text-xs font-medium transition-colors ${
                    useConnectedCard === val ? 'bg-ink text-white' : 'text-stone-600 hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {!useConnectedCard && (
            <div className="min-w-[280px]">
              <label htmlFor="visitor-sample" className="field-label">
                Khách mẫu
              </label>
              <select
                id="visitor-sample"
                value={sampleCardId}
                onChange={(e) => setSampleCardId(e.target.value)}
                className="field-input"
              >
                {sampleVisitors.map((v) => (
                  <option key={v.cardId} value={v.cardId}>
                    {v.cardId} · {v.fullName} · {v.points.toLocaleString('vi-VN')} điểm
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      ) : null}

      <Tabs items={tabs} value={tab} onChange={setTab} label="Tiện ích khách" />

      {tab === 'gate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5">
            <Panel title="Quẹt thẻ tại cổng">
              <div className="space-y-4">
                <div>
                  <label htmlFor="gate-select" className="field-label">
                    Cổng
                  </label>
                  <select
                    id="gate-select"
                    value={selectedGateId}
                    onChange={(e) => setSelectedGateId(e.target.value)}
                    className="field-input"
                  >
                    {GATES.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button variant="primary" onClick={() => handleGateAction('CHECK_IN')}>
                    Check-in
                  </Button>
                  <Button onClick={() => handleGateAction('CHECK_OUT')}>Check-out</Button>
                </div>
              </div>
            </Panel>
          </div>

          <div className="lg:col-span-7">
            <Panel title={isAdmin ? 'Lượt ra vào' : 'Lượt ra vào của tôi'} flush>
              {gateLogs.length === 0 ? (
                <p className="px-6 py-8 text-sm text-stone-500 text-center">Chưa có lượt quẹt cổng nào.</p>
              ) : (
                <ul className="divide-y divide-line max-h-96 overflow-y-auto">
                  {gateLogs.map((log) => (
                    <li key={log.id} className="px-6 py-3 flex items-start justify-between gap-4 text-sm">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-ink">
                          <Dot tone={log.direction === 'CHECK_IN' ? 'ok' : 'neutral'} />
                          <span className="font-medium">{directionLabel(log.direction)}</span>
                          <span className="truncate">{log.memberName}</span>
                          <span className="font-mono text-xs text-stone-500">{log.cardId}</span>
                        </div>
                        <p className="mt-1 text-stone-500">
                          {log.gateName} · {log.note}
                        </p>
                      </div>
                      <span className="text-xs text-stone-500 tabular shrink-0">
                        {new Date(log.timestamp).toLocaleTimeString('vi-VN')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}

      {tab === 'booking' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5">
            <Panel title="Đặt giờ chơi" description="Giữ chỗ trong hàng đợi ảo.">
              <form onSubmit={handleCreateBooking} className="space-y-4">
                <div>
                  <label htmlFor="booking-game" className="field-label">
                    Trò chơi
                  </label>
                  <select
                    id="booking-game"
                    value={bookingForm.gameId}
                    onChange={(e) => setBookingForm({ ...bookingForm, gameId: e.target.value })}
                    className="field-input"
                  >
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} · chờ khoảng {g.waitMinutes} phút
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="field-label">Khung giờ</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="group" aria-label="Khung giờ">
                    {TIME_SLOTS.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        aria-pressed={bookingForm.slotTime === slot}
                        onClick={() => setBookingForm({ ...bookingForm, slotTime: slot })}
                        className={`h-10 rounded-lg border text-sm tabular transition-colors ${
                          bookingForm.slotTime === slot
                            ? 'border-ink bg-ink text-white'
                            : 'border-stone-300 bg-white text-ink hover:border-stone-400'
                        }`}
                      >
                        {slot.replace(' - ', '–')}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={bookingForm.fastPass}
                    onChange={(e) => setBookingForm({ ...bookingForm, fastPass: e.target.checked })}
                    className="w-4 h-4 accent-[#2563EB]"
                  />
                  Làn FastPass, không xếp hàng
                </label>

                <Button type="submit" variant="primary" block>
                  Đặt giờ
                </Button>
              </form>
            </Panel>
          </div>

          <div className="lg:col-span-7">
            <Panel title={isAdmin ? 'Lịch đã đặt' : 'Lịch của tôi'} flush>
              {bookings.length === 0 ? (
                <p className="px-6 py-8 text-sm text-stone-500 text-center">Chưa có lịch đặt nào.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {bookings.map((b) => (
                    <li key={b.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-ink">
                          <Dot tone={b.status === 'CONFIRMED' ? 'ok' : 'neutral'} />
                          <span className="font-medium">{b.gameName}</span>
                          <span className="tabular">{b.slotTime}</span>
                          {b.fastPass && <span className="text-stone-500">· FastPass</span>}
                        </div>
                        <p className="mt-1 text-stone-500">
                          {b.memberName} · <span className="font-mono">{b.cardId}</span> · {bookingStatus(b.status)}
                        </p>
                        <p className="font-mono text-xs text-stone-400">{b.qrCode}</p>
                      </div>
                      {b.status === 'CONFIRMED' && (
                        <Button size="sm" variant="danger" onClick={() => handleCancelBooking(b.id)}>
                          Huỷ lịch
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}

      {tab === 'rewards' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <Panel title="Kho quà" flush>
              <ul className="divide-y divide-line">
                {gifts.map((gift) => {
                  const canAfford = currentPoints >= gift.pointsCost && gift.stock > 0;
                  return (
                    <li key={gift.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-ink">{gift.name}</div>
                        <p className="mt-1 text-sm text-stone-500">{gift.description}</p>
                        <p className="mt-1 text-xs text-stone-500">
                          {gift.category} · còn {gift.stock}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <span className="text-sm text-ink tabular">{gift.pointsCost.toLocaleString('vi-VN')} điểm</span>
                        <Button size="sm" disabled={!canAfford} onClick={() => handleRedeem(gift.id)}>
                          Đổi quà
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          </div>

          <div className="lg:col-span-4">
            <Panel title={isAdmin ? 'Lượt đổi quà' : 'Quà đã đổi'} flush>
              {redemptionLogs.length === 0 ? (
                <p className="px-6 py-8 text-sm text-stone-500 text-center">Chưa đổi quà nào.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {redemptionLogs.map((r) => (
                    <li key={r.id} className="px-6 py-3 text-sm">
                      <div className="font-medium text-ink">{r.giftName}</div>
                      <p className="mt-1 text-stone-500">
                        {r.memberName} · <span className="font-mono">{r.cardId}</span>
                      </p>
                      <p className="mt-1 text-xs text-stone-500 tabular">
                        −{r.pointsSpent} điểm · còn {r.pointsAfter}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
};
