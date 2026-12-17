import React, { useEffect, useState } from 'react';
import {
  DoorOpen,
  Ticket,
  Gift,
  Sparkles,
  Waves,
  Crown,
  Clock,
  Zap,
  LogIn,
  LogOut,
  CheckCircle2,
  XCircle,
  ShoppingBag,
} from 'lucide-react';
import { api } from '../services/api';
import {
  GameItem,
  GateCheckInLog,
  GiftItem,
  GiftRedemptionLog,
  RideBookingItem,
} from '../types/parksmart';
import { useCardContext } from '../context/CardContext';
import { Button, PageHeader, Panel, StatusBadge, Tabs, TabItem } from '../components/ui';

const GATES = [
  {
    id: 'G-MAIN-01',
    name: 'Cổng chính Quảng trường Ánh Sáng',
    desc: 'Mở cho mọi hạng thẻ thành viên hợp lệ',
    badge: 'Tất cả hạng thẻ',
    tone: 'indigo' as const,
    Icon: Sparkles,
  },
  {
    id: 'G-WATER-02',
    name: 'Cổng Công viên nước Tropical',
    desc: 'Kiểm soát lối vào khu trượt nước & hồ tạo sóng',
    badge: 'Khu vực nước',
    tone: 'sky' as const,
    Icon: Waves,
  },
  {
    id: 'G-VIP-03',
    name: 'Cổng Royal VIP Lounge',
    desc: 'Phòng chờ cao cấp — yêu cầu thẻ Gold VIP hoặc Royal',
    badge: 'Chỉ VIP (Hạng ≥ 3)',
    tone: 'amber' as const,
    Icon: Crown,
  },
];

const TIME_SLOTS = [
  '09:30 - 10:00',
  '11:00 - 11:30',
  '14:30 - 15:00',
  '16:30 - 17:00',
  '19:00 - 19:30',
  '20:00 - 20:30',
];

const TicketQrMiniSvg: React.FC<{ code: string }> = ({ code }) => {
  const size = 9;
  const cells: boolean[] = [];
  let hash = 2166136261;
  for (let i = 0; i < code.length; i++) {
    hash ^= code.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const finder = (r < 3 && c < 3) || (r < 3 && c >= size - 3) || (r >= size - 3 && c < 3);
      if (finder) {
        cells.push(true);
      } else {
        hash ^= (r * 29 + c * 13) & 0xff;
        hash = Math.imul(hash, 16777619);
        cells.push((hash & 1) === 1);
      }
    }
  }
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="w-14 h-14 p-1.5 bg-white rounded-xl border border-slate-200 shrink-0">
      {cells.map((on, idx) =>
        on ? (
          <rect
            key={idx}
            x={idx % size}
            y={Math.floor(idx / size)}
            width={0.9}
            height={0.9}
            fill="#0F172A"
          />
        ) : null
      )}
    </svg>
  );
};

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
  const [sampleCardId, setSampleCardId] = useState('PK-20261216-0003');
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
        direction === 'CHECK_IN' ? 'Check-in qua cổng thành công' : 'Check-out thành công',
        res.log.note
      );
    } catch (err: any) {
      notify('error', 'Từ chối tại cổng kiểm soát', err?.message);
    }
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    const useReal = !isAdmin || useConnectedCard;
    const activeVisitor = sampleVisitors.find((s) => s.cardId === sampleCardId);
    const cardId = useReal
      ? unlockedCard?.profile.cardId || authSession?.cardId || 'PK-20261216-0001'
      : activeVisitor?.cardId || 'PK-20261216-0003';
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
      notify('success', res.message, `Mã vé QR: ${res.data.qrCode}`);
    } catch (err: any) {
      notify('error', 'Chưa đặt được khung giờ chơi', err?.message);
    }
  };

  const handleCancelBooking = async (id: string) => {
    try {
      await api.cancelBooking(id);
      await loadData();
      notify('info', 'Đã huỷ vé đặt chỗ');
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
    { id: 'gate', label: 'Cổng Check-in / Out', icon: DoorOpen },
    { id: 'booking', label: 'Đặt vé QR FastPass', icon: Ticket },
    { id: 'rewards', label: 'Cửa hàng đổi quà', icon: Gift },
  ];

  return (
    <div>
      <PageHeader
        title={isAdmin ? 'Trải nghiệm Khách tham quan' : 'Check-in, Vé FastPass & Đổi quà'}
        description={
          isAdmin
            ? 'Kiểm soát lưu lượng ra vào cổng, quản lý hàng đợi ưu tiên FastPass và đổi điểm tích luỹ lấy quà.'
            : 'Chạm thẻ qua cổng khu vui chơi, đặt trước giờ chơi ưu tiên không xếp hàng và dùng điểm đổi quà.'
        }
        actions={
          <div className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 flex items-center gap-3 shadow-xs">
            <span className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-700 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </span>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800/80">Điểm khả dụng</div>
              <div className="text-lg font-bold text-amber-950 tabular leading-tight">
                {currentPoints.toLocaleString('vi-VN')} điểm
              </div>
            </div>
          </div>
        }
      />

      {isAdmin && (
        <div className="panel p-4 mb-6 flex flex-wrap items-end gap-4 bg-white">
          <div>
            <div className="field-label">Nguồn thẻ thao tác thử nghiệm</div>
            <div className="segmented" role="group" aria-label="Thẻ dùng để thao tác">
              {(
                [
                  [true, `Thẻ đang mở${unlockedCard ? ` (${unlockedCard.profile.cardId})` : ''}`],
                  [false, 'Hồ sơ khách mẫu'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={String(val)}
                  type="button"
                  aria-pressed={useConnectedCard === val}
                  onClick={() => setUseConnectedCard(val)}
                  className={`px-3.5 rounded-lg text-xs font-semibold transition-all ${
                    useConnectedCard === val
                      ? 'bg-white text-indigo-700 shadow-xs border border-slate-200/80'
                      : 'text-slate-600 hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {!useConnectedCard && (
            <div className="min-w-[280px] flex-1 max-w-md">
              <label htmlFor="visitor-sample" className="field-label">
                Chọn khách mẫu
              </label>
              <select
                id="visitor-sample"
                value={sampleCardId}
                onChange={(e) => setSampleCardId(e.target.value)}
                className="field-input"
              >
                {sampleVisitors.map((v) => (
                  <option key={v.cardId} value={v.cardId}>
                    {v.cardId} · {v.fullName} ({v.points.toLocaleString('vi-VN')} điểm)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      <Tabs items={tabs} value={tab} onChange={setTab} label="Tiện ích khách tham quan" />

      {tab === 'gate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <Panel
              title="Chọn cổng kiểm soát"
              description="Mỗi cổng tự động đối chiếu quyền phân khu theo hạng thẻ."
              icon={<DoorOpen className="w-5 h-5" />}
              iconTone="indigo"
            >
              <div className="space-y-3">
                {GATES.map((g) => {
                  const selected = selectedGateId === g.id;
                  const Icon = g.Icon;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setSelectedGateId(g.id)}
                      className={`w-full p-3.5 rounded-xl border text-left flex items-start gap-3 transition-all ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-600/15 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-indigo-300'
                      }`}
                    >
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                          g.tone === 'amber'
                            ? 'bg-amber-100 text-amber-700'
                            : g.tone === 'sky'
                              ? 'bg-sky-100 text-sky-700'
                              : 'bg-indigo-100 text-indigo-700'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-ink truncate">{g.name}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">{g.desc}</p>
                        <span className="inline-block mt-1.5 px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-semibold text-slate-600">
                          {g.badge}
                        </span>
                      </div>
                    </button>
                  );
                })}

                <div className="pt-3 grid grid-cols-2 gap-3">
                  <Button
                    variant="primary"
                    block
                    onClick={() => handleGateAction('CHECK_IN')}
                    icon={<LogIn className="w-4 h-4" />}
                  >
                    Quẹt thẻ vào cổng
                  </Button>
                  <Button
                    variant="secondary"
                    block
                    onClick={() => handleGateAction('CHECK_OUT')}
                    icon={<LogOut className="w-4 h-4" />}
                  >
                    Quẹt thẻ ra cổng
                  </Button>
                </div>
              </div>
            </Panel>
          </div>

          <div className="lg:col-span-7">
            <Panel
              title={isAdmin ? 'Nhật ký lưu lượng qua cổng' : 'Lịch sử ra vào cổng của tôi'}
              description={`${gateLogs.length} lượt ghi nhận gần nhất`}
              icon={<Clock className="w-5 h-5" />}
              iconTone="sky"
              flush
            >
              {gateLogs.length === 0 ? (
                <p className="px-6 py-10 text-sm text-slate-500 text-center">Chưa có lượt quẹt cổng nào.</p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">
                  {gateLogs.map((log) => (
                    <li key={log.id} className="px-6 py-3.5 flex items-start justify-between gap-4 text-sm hover:bg-slate-50/50">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-ink">
                          <StatusBadge tone={log.status === 'DENIED' ? 'error' : log.direction === 'CHECK_IN' ? 'ok' : 'neutral'}>
                            {log.direction === 'CHECK_IN' ? 'Vào cổng' : 'Ra cổng'}
                          </StatusBadge>
                          <span className="font-bold truncate">{log.memberName}</span>
                          <span className="font-mono text-xs text-slate-500">{log.cardId}</span>
                        </div>
                        <p className="mt-1 text-xs sm:text-sm text-slate-600">
                          <span className="font-medium text-slate-700">{log.gateName}</span> · {log.note}
                        </p>
                      </div>
                      <span className="text-xs text-slate-400 tabular shrink-0">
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
            <Panel
              title="Đặt trước khung giờ chơi"
              description="Cấp vé điện tử QR giữ chỗ trước, không cần đứng xếp hàng chờ."
              icon={<Ticket className="w-5 h-5" />}
              iconTone="violet"
            >
              <form onSubmit={handleCreateBooking} className="space-y-4">
                <div>
                  <label htmlFor="booking-game" className="field-label">
                    Chọn trò chơi
                  </label>
                  <select
                    id="booking-game"
                    value={bookingForm.gameId}
                    onChange={(e) => setBookingForm({ ...bookingForm, gameId: e.target.value })}
                    className="field-input"
                  >
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} (chờ thường ~{g.waitMinutes} phút)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="field-label">Chọn khung giờ tham gia</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="group" aria-label="Khung giờ">
                    {TIME_SLOTS.map((slot) => {
                      const active = bookingForm.slotTime === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setBookingForm({ ...bookingForm, slotTime: slot })}
                          className={`h-10 rounded-xl border text-xs font-semibold tabular transition-all ${
                            active
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300'
                          }`}
                        >
                          {slot.replace(' - ', '–')}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bookingForm.fastPass}
                    onChange={(e) => setBookingForm({ ...bookingForm, fastPass: e.target.checked })}
                    className="mt-0.5 w-4 h-4 accent-indigo-600 rounded"
                  />
                  <div>
                    <div className="text-sm font-bold text-amber-950 flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-amber-600" />
                      Kích hoạt làn ưu tiên FastPass
                    </div>
                    <p className="text-xs text-amber-800/85">Đi lối riêng ưu tiên, bỏ qua hàng chờ thông thường.</p>
                  </div>
                </label>

                <Button type="submit" variant="primary" block icon={<Ticket className="w-4 h-4" />}>
                  Phát hành vé giữ chỗ QR
                </Button>
              </form>
            </Panel>
          </div>

          {/* Danh sách vé dạng Cuống vé Boarding Pass có QR */}
          <div className="lg:col-span-7 space-y-3.5">
            <h2 className="text-base font-bold text-ink px-1">
              {isAdmin ? `Vé giữ chỗ đã cấp (${bookings.length})` : `Vé điện tử của tôi (${bookings.length})`}
            </h2>
            {bookings.length === 0 ? (
              <div className="panel p-10 text-sm text-slate-500 text-center">Chưa có vé đặt giờ nào.</div>
            ) : (
              bookings.map((b) => {
                const cancelled = b.status === 'CANCELLED';
                return (
                  <div
                    key={b.id}
                    className={`panel overflow-hidden transition-opacity ${cancelled ? 'opacity-60' : ''}`}
                  >
                    <div
                      className={`px-5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-white ${
                        cancelled
                          ? 'bg-slate-500'
                          : b.fastPass
                            ? 'bg-gradient-to-r from-indigo-600 via-violet-600 to-amber-500'
                            : 'bg-gradient-to-r from-sky-600 to-indigo-600'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 uppercase tracking-wider">
                        {b.fastPass ? <Zap className="w-3.5 h-3.5" /> : <Ticket className="w-3.5 h-3.5" />}
                        {b.fastPass ? 'FASTPASS PRIORITY TICKET' : 'STANDARD BOARDING PASS'}
                      </span>
                      <span className="tabular">{b.slotTime}</span>
                    </div>

                    <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-4 min-w-0">
                        <TicketQrMiniSvg code={b.qrCode} />
                        <div className="min-w-0">
                          <div className="text-base font-bold text-ink truncate">{b.gameName}</div>
                          <div className="mt-0.5 text-xs text-slate-600">
                            {b.memberName} · <span className="font-mono font-semibold">{b.cardId}</span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            <StatusBadge tone={cancelled ? 'neutral' : 'ok'}>
                              {cancelled ? 'Đã huỷ vé' : 'Đã xác nhận'}
                            </StatusBadge>
                            <span className="font-mono text-[11px] text-slate-400 truncate">{b.qrCode}</span>
                          </div>
                        </div>
                      </div>

                      {b.status === 'CONFIRMED' && (
                        <Button size="sm" variant="danger" onClick={() => handleCancelBooking(b.id)}>
                          Huỷ vé
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'rewards' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {gifts.map((gift) => {
                const canAfford = currentPoints >= gift.pointsCost && gift.stock > 0;
                const progressPct = Math.min(100, Math.round((currentPoints / Math.max(1, gift.pointsCost)) * 100));

                return (
                  <div key={gift.id} className="panel p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center shrink-0">
                          <Gift className="w-5 h-5" />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <StatusBadge tone={gift.stock > 0 ? 'warn' : 'error'}>
                            {gift.badge || gift.category}
                          </StatusBadge>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold tabular">
                            Kho: {gift.stock}
                          </span>
                        </div>
                      </div>

                      <h3 className="mt-3 text-base font-bold text-ink">{gift.name}</h3>
                      <p className="mt-1 text-xs text-slate-500">{gift.description}</p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <div>
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-bold text-amber-700 tabular">
                            {gift.pointsCost.toLocaleString('vi-VN')} điểm
                          </span>
                          <span className="text-slate-500">
                            {canAfford
                              ? 'Đủ điểm đổi ngay'
                              : gift.stock === 0
                                ? 'Tạm hết hàng'
                                : `Thiếu ${(gift.pointsCost - currentPoints).toLocaleString('vi-VN')} điểm`}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              canAfford ? 'bg-emerald-500' : 'bg-amber-400'
                            }`}
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>

                      <Button
                        variant={canAfford ? 'primary' : 'secondary'}
                        size="sm"
                        block
                        disabled={!canAfford}
                        onClick={() => handleRedeem(gift.id)}
                        icon={<ShoppingBag className="w-4 h-4" />}
                      >
                        {canAfford ? 'Đổi quà ngay' : 'Chưa đủ điều kiện'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4">
            <Panel
              title={isAdmin ? 'Nhật ký đổi quà' : 'Quà tôi đã đổi'}
              icon={<CheckCircle2 className="w-5 h-5" />}
              iconTone="emerald"
              flush
            >
              {redemptionLogs.length === 0 ? (
                <p className="px-6 py-10 text-sm text-slate-500 text-center">Chưa có giao dịch đổi quà nào.</p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                  {redemptionLogs.map((r) => (
                    <li key={r.id} className="px-5 py-3.5 text-sm hover:bg-slate-50/50">
                      <div className="font-bold text-ink">{r.giftName}</div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {r.memberName} · <span className="font-mono">{r.cardId}</span>
                      </p>
                      <div className="mt-1.5 flex items-center justify-between text-xs font-semibold tabular">
                        <span className="text-amber-700">−{r.pointsSpent.toLocaleString('vi-VN')} điểm</span>
                        <span className="text-slate-500">Còn {r.pointsAfter.toLocaleString('vi-VN')} điểm</span>
                      </div>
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
