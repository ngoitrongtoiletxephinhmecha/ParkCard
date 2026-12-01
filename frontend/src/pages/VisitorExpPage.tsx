import React, { useEffect, useState } from 'react';
import {
  DoorOpen,
  CalendarClock,
  Gift,
  LogIn,
  LogOut,
  Sparkles,
  XCircle,
  CheckCircle2,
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

const GATES = [
  { id: 'G-MAIN-01', name: 'Cổng Chính Quảng Trường Ánh Sáng' },
  { id: 'G-WATER-02', name: 'Cổng Phân Khu Công Viên Nước' },
  { id: 'G-VIP-03', name: 'Cổng Đặc Quyền Royal VIP Lounge' },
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
      notify('error', 'Không thể tải dữ liệu trải nghiệm du khách', err?.message);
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
        direction === 'CHECK_IN' ? 'Check-in cổng thành công!' : 'Check-out cổng thành công!',
        res.log.note
      );
    } catch (err: any) {
      notify('error', 'Lỗi thao tác cổng kiểm soát', err?.message);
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
      notify('success', res.message, `Mã QR: ${res.data.qrCode}`);
    } catch (err: any) {
      notify('error', 'Đặt lịch thất bại', err?.message);
    }
  };

  const handleCancelBooking = async (id: string) => {
    try {
      await api.cancelBooking(id);
      await loadData();
      notify('info', 'Đã hủy lịch đặt chỗ.');
    } catch (err: any) {
      notify('error', 'Không thể hủy lịch', err?.message);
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
      notify('warning', 'Không thể đổi quà', err?.message);
    }
  };

  const currentPoints =
    !isAdmin || useConnectedCard
      ? unlockedCard?.profile.points ?? 0
      : sampleVisitors.find((s) => s.cardId === sampleCardId)?.points ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">
            {isAdmin
              ? 'Phân hệ 3 (ADMIN): Giám Sát Cổng, Hàng Đợi FastPass & Đổi Quà'
              : 'Tiện Ích Du Khách: Check-in Cổng, Đặt Giờ FastPass & Đổi Quà'}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Hành trình du khách khép kín không tiền mặt với chiếc thẻ thông minh ParkSmart
          </p>
        </div>

        <div className="flex gap-1.5 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
          {(
            [
              ['gate', 'Check-in / Check-out Cổng', DoorOpen],
              ['booking', 'Đặt lịch Chơi Nhanh (FastPass)', CalendarClock],
              ['rewards', 'Tích Điểm & Đổi Quà', Gift],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
                tab === id
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Thanh thông tin điểm thưởng (Chỉ ADMIN mới thấy bộ chọn khách mẫu) */}
      <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-slate-400 font-medium">Nguồn thẻ thao tác:</span>
            <button
              type="button"
              onClick={() => setUseConnectedCard(true)}
              className={`px-3 py-1.5 rounded-xl font-semibold border ${
                useConnectedCard
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              Thẻ đang mở khóa ({unlockedCard?.profile.cardId || 'Chưa mở PIN'})
            </button>
            <button
              type="button"
              onClick={() => setUseConnectedCard(false)}
              className={`px-3 py-1.5 rounded-xl font-semibold border ${
                !useConnectedCard
                  ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              Du khách mẫu Demo
            </button>

            {!useConnectedCard && (
              <select
                value={sampleCardId}
                onChange={(e) => setSampleCardId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                {sampleVisitors.map((v) => (
                  <option key={v.cardId} value={v.cardId}>
                    {v.cardId} — {v.fullName} ({v.points} pts)
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <div className="text-slate-300">
            Chủ thẻ đang đăng nhập:{' '}
            <strong className="text-white">{authSession?.displayName}</strong> (
            <code className="text-cyan-300">{authSession?.cardId}</code>)
          </div>
        )}

        <div className="flex items-center gap-2 font-mono">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span className="text-slate-400">Điểm tích lũy khả dụng:</span>
          <strong className="text-amber-300 text-sm">
            {currentPoints.toLocaleString('vi-VN')} pts
          </strong>
        </div>
      </div>

      {/* TAB 1: CHECK-IN / CHECK-OUT */}
      {tab === 'gate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
            <h3 className="text-sm font-bold text-white">Cổng Kiểm Soát Ra/Vào Khu Vui Chơi</h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Chọn cổng kiểm soát</label>
              <select
                value={selectedGateId}
                onChange={(e) => setSelectedGateId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              >
                {GATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleGateAction('CHECK_IN')}
                className="py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                Quẹt Check-In Vào Cổng
              </button>
              <button
                type="button"
                onClick={() => handleGateAction('CHECK_OUT')}
                className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4 text-amber-300" />
                Quẹt Check-Out Ra Cổng
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAdmin ? 'Nhật Ký Lưu Lượng Ra/Vào Toàn Công Viên' : 'Lịch Sử Ra/Vào Cổng Của Tôi'}
            </h3>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {gateLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          log.direction === 'CHECK_IN'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {log.direction}
                      </span>
                      <span className="font-semibold text-white">{log.memberName}</span>
                      <span className="font-mono text-cyan-300 text-[11px]">{log.cardId}</span>
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      {log.gateName} — {log.note}
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    {new Date(log.timestamp).toLocaleTimeString('vi-VN')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ĐẶT LỊCH KHUNG GIỜ CHƠI */}
      {tab === 'booking' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateBooking}
            className="lg:col-span-5 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4"
          >
            <h3 className="text-sm font-bold text-white">
              Đặt Chỗ Hàng Đợi Ảo (Virtual Queue & FastPass)
            </h3>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Chọn trò chơi muốn đặt trước</label>
              <select
                value={bookingForm.gameId}
                onChange={(e) => setBookingForm({ ...bookingForm, gameId: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} (Chờ hiện tại: ~{g.waitMinutes} phút)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Chọn khung giờ ưu tiên</label>
              <div className="grid grid-cols-2 gap-2">
                {TIME_SLOTS.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setBookingForm({ ...bookingForm, slotTime: slot })}
                    className={`py-2 px-3 rounded-xl text-xs font-mono border ${
                      bookingForm.slotTime === slot
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-amber-300 cursor-pointer">
              <input
                type="checkbox"
                checked={bookingForm.fastPass}
                onChange={(e) => setBookingForm({ ...bookingForm, fastPass: e.target.checked })}
                className="accent-amber-400"
              />
              Kích hoạt làn ưu tiên FastPass VIP (Không xếp hàng chờ)
            </label>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs"
            >
              Xác Nhận Đặt Lịch Chơi
            </button>
          </form>

          <div className="lg:col-span-7 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white">
              {isAdmin ? 'Danh Sách Đặt Giờ Toàn Khu Vui Chơi' : 'Phiếu Đặt Giờ Của Tôi'}
            </h3>
            <div className="space-y-2.5">
              {bookings.map((b) => (
                <div
                  key={b.id}
                  className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white">{b.gameName}</span>
                      {b.fastPass && (
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[10px]">
                          FASTPASS
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          b.status === 'CONFIRMED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      Khách: {b.memberName} ({b.cardId}) • Khung giờ:{' '}
                      <strong className="text-cyan-300 font-mono">{b.slotTime}</strong>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">Token: {b.qrCode}</div>
                  </div>

                  {b.status === 'CONFIRMED' && (
                    <button
                      onClick={() => handleCancelBooking(b.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/50 border border-slate-800 text-rose-300 flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Hủy chỗ
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TÍCH ĐIỂM & ĐỔI QUÀ */}
      {tab === 'rewards' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {gifts.map((gift) => {
              const canAfford = currentPoints >= gift.pointsCost && gift.stock > 0;
              return (
                <div
                  key={gift.id}
                  className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300">
                        {gift.category} • {gift.badge}
                      </span>
                      <span className="text-[11px] text-slate-400">Kho: {gift.stock}</span>
                    </div>
                    <h4 className="font-bold text-sm text-white">{gift.name}</h4>
                    <p className="text-xs text-slate-400">{gift.description}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                    <span className="font-mono font-bold text-sm text-amber-300">
                      {gift.pointsCost.toLocaleString('vi-VN')} pts
                    </span>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => handleRedeem(gift.id)}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-xs transition"
                    >
                      Đổi Quà Ngay
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-4 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              {isAdmin ? 'Lịch Sử Đổi Quà Toàn Hệ Thống' : 'Quà Tặng Tôi Đã Đổi'}
            </h3>
            <div className="space-y-2.5">
              {redemptionLogs.map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1"
                >
                  <div className="font-semibold text-white">{r.giftName}</div>
                  <div className="text-slate-400">
                    {r.memberName} (<code className="text-cyan-300">{r.cardId}</code>)
                  </div>
                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-amber-300">-{r.pointsSpent} pts</span>
                    <span className="text-slate-500">Còn {r.pointsAfter} pts</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
