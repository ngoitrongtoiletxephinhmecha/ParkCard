import React, { useEffect, useState } from 'react';
import {
  Gamepad2,
  ShieldCheck,
  ShieldX,
  Zap,
  Users,
  CreditCard,
  Clock,
  Award,
} from 'lucide-react';
import { api } from '../services/api';
import { GameItem, GameTapLog, TicketPackageItem } from '../types/parksmart';
import { useCardContext } from '../context/CardContext';

export const GameControlPage: React.FC = () => {
  const { authSession, reader, unlockedCard, setUnlockedCard, refreshReaderAndLogs, notify } =
    useCardContext();
  const isAdmin = authSession?.role === 'ADMIN';

  const [games, setGames] = useState<GameItem[]>([]);
  const [packages, setPackages] = useState<TicketPackageItem[]>([]);
  const [sampleVisitors, setSampleVisitors] = useState<
    Array<{ cardId: string; fullName: string; tier: number; balance: number; points: number }>
  >([]);
  const [tapLogs, setTapLogs] = useState<GameTapLog[]>([]);

  const [selectedGameId, setSelectedGameId] = useState<string>('GAME-01');
  const [tapSource, setTapSource] = useState<'REAL_CARD' | 'SAMPLE_CARD'>(
    isAdmin ? 'SAMPLE_CARD' : 'REAL_CARD'
  );
  const [sampleCardId, setSampleCardId] = useState<string>('PK-2026-0042');
  const [pinForTap, setPinForTap] = useState<string>('123456');
  const [lastTapResult, setLastTapResult] = useState<GameTapLog | null>(null);
  const [busy, setBusy] = useState(false);

  const loadCatalog = async () => {
    try {
      const res = await api.getGamesCatalog();
      setGames(res.data.games);
      setPackages(res.data.packages);
      setSampleVisitors(res.data.sampleVisitors);
      setTapLogs(res.data.tapLogs);
      if (res.data.games.length > 0 && !selectedGameId) {
        setSelectedGameId(res.data.games[0].id);
      }
    } catch (err: any) {
      notify('error', 'Không tải được dữ liệu trò chơi', err?.message);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, []);

  useEffect(() => {
    if (!isAdmin || unlockedCard) {
      setTapSource('REAL_CARD');
    }
  }, [isAdmin, unlockedCard]);

  const handleTap = async () => {
    setBusy(true);
    try {
      const useReal = !isAdmin || tapSource === 'REAL_CARD';
      const res = await api.tapGameTerminal({
        gameId: selectedGameId,
        useConnectedCard: useReal,
        sampleCardId: useReal ? undefined : sampleCardId,
        pin: useReal && !reader?.cardStatus?.pinValidated ? pinForTap : undefined,
      });
      setLastTapResult(res.log);
      if (res.cardData) {
        setUnlockedCard(res.cardData);
      }
      await loadCatalog();
      if (useReal) await refreshReaderAndLogs(false);

      notify(
        res.allowed ? 'success' : 'warning',
        res.allowed ? 'MỜI QUA CỔNG TRÒ CHƠI!' : 'TỪ CHỐI QUA CỔNG!',
        res.log.reason
      );
    } catch (err: any) {
      notify('error', 'Lỗi thiết bị quẹt trò chơi', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const selectedGame = games.find((g) => g.id === selectedGameId);
  const myTier = unlockedCard?.profile.tier;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">
          {isAdmin
            ? 'Phân hệ 2 (ADMIN): Máy Quẹt Trò Chơi & Kiểm Soát Phân Quyền Gói Vé'
            : 'Khu Trò Chơi & Trạm Chạm Thẻ Qua Cổng'}
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          {isAdmin
            ? 'Kiểm tra tự động hạng gói vé, phân khu được phép truy cập, tính chiết khấu VIP và giám sát toàn bộ lượt quẹt'
            : 'Chọn trò chơi yêu thích và chạm thẻ của bạn để tự động áp dụng giảm giá VIP & cộng điểm thưởng'}
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Cột trái: POS Turnstile */}
        <div className="xl:col-span-5 space-y-4">
          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Gamepad2 className="w-4 h-4 text-cyan-400" />
                {isAdmin ? 'Thiết Bị Đầu Cuối Turnstile POS' : 'Cổng Quẹt Thẻ Trò Chơi'}
              </h3>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                TERMINAL #POS-01
              </span>
            </div>

            {/* Chỉ ADMIN mới có thanh chuyển test Khách Mẫu Demo */}
            {isAdmin && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setTapSource('REAL_CARD')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    tapSource === 'REAL_CARD'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  Thẻ Thật Đang Cắm
                </button>
                <button
                  type="button"
                  onClick={() => setTapSource('SAMPLE_CARD')}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                    tapSource === 'SAMPLE_CARD'
                      ? 'bg-violet-500 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  Khách Mẫu Demo
                </button>
              </div>
            )}

            {isAdmin && tapSource === 'SAMPLE_CARD' ? (
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Chọn thẻ du khách mẫu để test phân quyền gói vé
                </label>
                <select
                  value={sampleCardId}
                  onChange={(e) => setSampleCardId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {sampleVisitors.map((v) => (
                    <option key={v.cardId} value={v.cardId}>
                      {v.cardId} — {v.fullName} (Tier {v.tier} • {v.balance.toLocaleString('vi-VN')} ₫)
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>
                    Thẻ sử dụng:{' '}
                    <strong className="text-cyan-300 font-mono">
                      {unlockedCard?.profile.cardId || reader?.publicPeek?.cardId || 'Chưa nhận diện'}
                    </strong>
                  </span>
                  {unlockedCard && (
                    <span className="font-mono text-emerald-300">
                      Ví: {unlockedCard.profile.balance.toLocaleString('vi-VN')} ₫
                    </span>
                  )}
                </div>
                {!reader?.cardStatus?.pinValidated && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Nhập PIN thẻ để mở khóa giao dịch trừ ví 128-byte
                    </label>
                    <input
                      type="password"
                      maxLength={8}
                      value={pinForTap}
                      onChange={(e) => setPinForTap(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs text-white"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">Chọn trò chơi</label>
              <select
                value={selectedGameId}
                onChange={(e) => setSelectedGameId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-medium text-white"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    [{g.zone}] {g.name} — {g.price.toLocaleString('vi-VN')} ₫ (Min Tier {g.minTier})
                  </option>
                ))}
              </select>
            </div>

            {selectedGame && (
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{selectedGame.name}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[11px]">
                    {selectedGame.zoneName}
                  </span>
                </div>
                <p className="text-slate-400">{selectedGame.description}</p>
                <div className="flex items-center gap-4 pt-1 text-[11px] text-slate-300">
                  <span>Giá gốc: {selectedGame.price.toLocaleString('vi-VN')} ₫</span>
                  <span>Thưởng: +{selectedGame.rewardPoints} pts</span>
                  <span>Yêu cầu: Tier ≥ {selectedGame.minTier}</span>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleTap}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 disabled:opacity-50"
            >
              <Zap className="w-4 h-4" />
              {isAdmin ? 'CHẠM THẺ QUA CỔNG TRÒ CHƠI (TAP CARD)' : 'CHẠM THẺ CỦA TÔI ĐỂ VÀO CHƠI'}
            </button>

            {lastTapResult && (
              <div
                className={`p-4 rounded-xl border space-y-1.5 ${
                  lastTapResult.allowed
                    ? 'bg-emerald-950/30 border-emerald-500/40'
                    : 'bg-rose-950/30 border-rose-500/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold flex items-center gap-1.5 ${
                      lastTapResult.allowed ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {lastTapResult.allowed ? (
                      <ShieldCheck className="w-4 h-4" />
                    ) : (
                      <ShieldX className="w-4 h-4" />
                    )}
                    {lastTapResult.allowed ? 'ACCESS GRANTED — MỜI QUA' : 'ACCESS DENIED — TỪ CHỐI'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {lastTapResult.cardId}
                  </span>
                </div>
                <p className="text-xs text-slate-200">{lastTapResult.reason}</p>
                {lastTapResult.allowed && (
                  <div className="flex items-center justify-between text-[11px] font-mono text-emerald-300 pt-1">
                    <span>Trừ ví: -{lastTapResult.chargedAmount.toLocaleString('vi-VN')} ₫</span>
                    <span>+{lastTapResult.pointsEarned} pts</span>
                    <span>Còn: {lastTapResult.balanceAfter.toLocaleString('vi-VN')} ₫</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Cột phải */}
        <div className="xl:col-span-7 space-y-5">
          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-400" />
              Bảng Đặc Quyền Khu Vực & Chiết Khấu Theo Hạng Thẻ
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {packages.map((pkg) => {
                const isMine = myTier === pkg.tier;
                return (
                  <div
                    key={pkg.id}
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      isMine
                        ? 'bg-cyan-950/30 border-cyan-400/60'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-xs text-white">
                        Tier {pkg.tier} • {pkg.name} {isMine ? '(Hạng của bạn)' : ''}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-300">
                        -{pkg.discountPercent}% • x{pkg.pointsMultiplier}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {pkg.allowedZones.map((z) => (
                        <span
                          key={z}
                          className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-cyan-300"
                        >
                          {z}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-cyan-400" />
              {isAdmin ? 'Nhật Ký Giao Dịch Quẹt Máy Toàn Công Viên' : 'Lịch Sử Lượt Chơi Của Tôi'}
            </h3>
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {tapLogs.length === 0 ? (
                <div className="text-xs text-slate-500 py-6 text-center">
                  Chưa có lượt quẹt trò chơi nào trên thẻ này.
                </div>
              ) : (
                tapLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            log.allowed
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {log.allowed ? 'HỢP LỆ' : 'TỪ CHỐI'}
                        </span>
                        <span className="font-semibold text-white">{log.gameName}</span>
                      </div>
                      <div className="text-slate-400">
                        {log.memberName} (<code className="text-cyan-300">{log.cardId}</code>) —{' '}
                        {log.reason}
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px]">
                      {log.allowed && (
                        <div className="text-emerald-300">
                          -{log.chargedAmount.toLocaleString('vi-VN')} ₫ (+{log.pointsEarned} pts)
                        </div>
                      )}
                      <div className="text-slate-500">
                        {new Date(log.timestamp).toLocaleTimeString('vi-VN')}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
