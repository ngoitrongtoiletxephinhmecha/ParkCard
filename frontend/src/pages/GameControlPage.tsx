import React, { useEffect, useState } from 'react';
import {
  Flame,
  Cpu,
  Waves,
  Compass,
  Users,
  Crown,
  Wifi,
  Clock,
  Sparkles,
  CheckCircle2,
  XCircle,
  KeyRound,
  Gamepad2,
  Award,
  Receipt,
} from 'lucide-react';
import { api } from '../services/api';
import { GameItem, GameTapLog, ParkZone, TicketPackageItem } from '../types/parksmart';
import { useCardContext } from '../context/CardContext';
import { Button, Field, PageHeader, Panel, StatusBadge } from '../components/ui';

const ZONE_STYLE: Record<
  ParkZone,
  { label: string; badge: string; bar: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  THRILL: {
    label: 'Cảm giác mạnh',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    bar: 'from-rose-500 to-orange-500',
    Icon: Flame,
  },
  CYBER: {
    label: 'Đấu trường Cyber',
    badge: 'bg-violet-50 text-violet-700 border-violet-200',
    bar: 'from-violet-600 to-indigo-600',
    Icon: Cpu,
  },
  WATER: {
    label: 'Công viên nước',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
    bar: 'from-sky-500 to-cyan-500',
    Icon: Waves,
  },
  ADVENTURE: {
    label: 'Phiêu lưu',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    bar: 'from-emerald-500 to-teal-600',
    Icon: Compass,
  },
  FAMILY: {
    label: 'Gia đình',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    bar: 'from-amber-400 to-yellow-500',
    Icon: Users,
  },
  VIP_ONLY: {
    label: 'Đặc quyền VIP',
    badge: 'bg-amber-100/80 text-amber-900 border-amber-300',
    bar: 'from-amber-500 via-orange-500 to-purple-600',
    Icon: Crown,
  },
};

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

  const [zoneFilter, setZoneFilter] = useState<ParkZone | 'ALL'>('ALL');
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
      if (res.data.games.length > 0 && !res.data.games.some((g) => g.id === selectedGameId)) {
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
        res.allowed ? 'Mở cổng trò chơi thành công' : 'Bị từ chối tại cổng',
        res.log.reason
      );
    } catch (err: any) {
      notify('error', 'Máy quẹt POS không phản hồi', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const selectedGame = games.find((g) => g.id === selectedGameId) || games[0];
  const useRealCard = !isAdmin || tapSource === 'REAL_CARD';
  const activeSample = sampleVisitors.find((v) => v.cardId === sampleCardId);
  const effectiveTier = useRealCard
    ? unlockedCard?.profile.tier || reader?.publicPeek?.tier || 1
    : activeSample?.tier || 1;
  const activePkg = packages.find((p) => p.tier === effectiveTier);
  const discountPct = activePkg?.discountPercent ?? 0;
  const ptsMultiplier = activePkg?.pointsMultiplier ?? 1;

  const filteredGames =
    zoneFilter === 'ALL' ? games : games.filter((g) => g.zone === zoneFilter);

  const calcDiscountedPrice = (basePrice: number) =>
    Math.max(0, Math.round((basePrice * (100 - discountPct)) / 100));

  return (
    <div>
      <PageHeader
        title={isAdmin ? 'Trạm quẹt thẻ Trò chơi (SmartPOS)' : 'Khu trò chơi giải trí'}
        description={
          isAdmin
            ? 'Chọn trò chơi trên bản đồ khu vui chơi và mô phỏng quẹt thẻ kiểm tra phân khu, chiết khấu hạng VIP và trừ ví trực tiếp.'
            : 'Chọn trò chơi yêu thích và chạm thẻ để vào cổng — ưu đãi giảm giá và nhân điểm tự động áp dụng theo hạng thẻ của bạn.'
        }
      />

      {/* Bộ lọc phân khu */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        <button
          type="button"
          onClick={() => setZoneFilter('ALL')}
          className={`h-9 px-3.5 rounded-full text-xs font-semibold border transition-all ${
            zoneFilter === 'ALL'
              ? 'bg-ink text-white border-ink shadow-xs'
              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
          }`}
        >
          Tất cả khu ({games.length})
        </button>
        {(Object.keys(ZONE_STYLE) as ParkZone[]).map((z) => {
          const meta = ZONE_STYLE[z];
          const Icon = meta.Icon;
          const count = games.filter((g) => g.zone === z).length;
          if (count === 0) return null;
          const active = zoneFilter === z;
          return (
            <button
              key={z}
              type="button"
              onClick={() => setZoneFilter(z)}
              className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold border transition-all ${
                active
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300 hover:text-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{meta.label}</span>
              <span className="opacity-70 tabular">({count})</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Cột trái (7 cột): Lưới Card Trò Chơi trực quan */}
        <div className="xl:col-span-7 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filteredGames.map((g) => {
              const selected = g.id === selectedGame?.id;
              const zMeta = ZONE_STYLE[g.zone] || ZONE_STYLE.FAMILY;
              const ZoneIcon = zMeta.Icon;
              const finalPrice = calcDiscountedPrice(g.price);
              const earnedPts = Math.round(g.rewardPoints * ptsMultiplier);
              const tierOk = effectiveTier >= g.minTier;

              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGameId(g.id)}
                  className={`panel overflow-hidden text-left flex flex-col justify-between transition-all duration-150 ${
                    selected
                      ? 'ring-2 ring-indigo-600 border-indigo-600 shadow-md -translate-y-0.5'
                      : 'hover:border-indigo-300 hover:shadow-md'
                  }`}
                >
                  <div>
                    <div className={`h-1.5 w-full bg-gradient-to-r ${zMeta.bar}`} />
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${zMeta.badge}`}
                        >
                          <ZoneIcon className="w-3.5 h-3.5" />
                          {zMeta.label}
                        </span>
                        <StatusBadge
                          tone={g.status === 'OPEN' ? 'ok' : g.status === 'MAINTENANCE' ? 'warn' : 'error'}
                        >
                          {g.status === 'OPEN' ? 'Đang mở' : g.status === 'MAINTENANCE' ? 'Bảo trì' : 'Quá tải'}
                        </StatusBadge>
                      </div>

                      <h3 className="mt-3 text-base font-bold text-ink">{g.name}</h3>
                      <p className="mt-1 text-xs text-slate-500 line-clamp-2 min-h-[34px]">{g.description}</p>
                    </div>
                  </div>

                  <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/60 space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        {discountPct > 0 && g.price > 0 ? (
                          <div className="flex items-baseline gap-2">
                            <span className="text-base font-bold text-indigo-700 tabular">
                              {finalPrice === 0 ? 'Miễn phí VIP' : `${finalPrice.toLocaleString('vi-VN')} ₫`}
                            </span>
                            <span className="text-xs text-slate-400 line-through tabular">
                              {g.price.toLocaleString('vi-VN')} ₫
                            </span>
                          </div>
                        ) : (
                          <span className="text-base font-bold text-ink tabular">
                            {g.price.toLocaleString('vi-VN')} ₫
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 tabular">
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />+{earnedPts} điểm
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Chờ ~{g.waitMinutes}p · Cao ≥ {g.minHeightCm}cm
                      </span>
                      <span className={tierOk ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
                        Yêu cầu Hạng ≥ {g.minTier}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Bảng đặc quyền gói thẻ */}
          <Panel
            title="Bảng ưu đãi chiết khấu theo hạng thẻ"
            description="Tự động kiểm tra vùng được phép vào và áp dụng giảm giá ngay trên thiết bị POS."
            icon={<Award className="w-5 h-5" />}
            iconTone="amber"
            flush
          >
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-semibold text-slate-500 border-b border-slate-100 bg-slate-50/50">
                    <th scope="col" className="px-6 py-3">Gói hạng thẻ</th>
                    <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Chiết khấu vé</th>
                    <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">Nhân điểm</th>
                    <th scope="col" className="px-6 py-3">Phân khu mở khoá</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {packages.map((pkg) => {
                    const isMine = effectiveTier === pkg.tier;
                    return (
                      <tr key={pkg.id} className={isMine ? 'bg-indigo-50/60' : 'hover:bg-slate-50/50'}>
                        <td className="px-6 py-3 text-ink">
                          <div className="font-bold flex items-center gap-2 whitespace-nowrap">
                            <span>{pkg.name}</span>
                            {isMine && <StatusBadge tone="info">Đang áp dụng</StatusBadge>}
                          </div>
                          <div className="text-xs text-slate-500">Hạng {pkg.tier}</div>
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-emerald-700 tabular">
                          {pkg.discountPercent > 0 ? `−${pkg.discountPercent}%` : '0%'}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-amber-700 tabular">
                          ×{pkg.pointsMultiplier}
                        </td>
                        <td className="px-6 py-3">
                          <div className="flex flex-wrap gap-1">
                            {pkg.allowedZones.map((z) => (
                              <span
                                key={z}
                                className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium"
                              >
                                {ZONE_STYLE[z]?.label || z}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        {/* Cột phải (5 cột): Thiết bị Máy Quẹt POS Turnstile & Nhật ký */}
        <div className="xl:col-span-5 space-y-6">
          <Panel
            title={isAdmin ? 'Thiết bị quẹt thẻ POS-01' : 'Cổng soát vé tự động'}
            description="Đưa thẻ vào vùng cảm ứng để thanh toán và mở khoá cổng xoay."
            icon={<Gamepad2 className="w-5 h-5" />}
            iconTone="indigo"
          >
            <div className="space-y-4">
              {isAdmin && (
                <div>
                  <div className="field-label">Nguồn thẻ quẹt thử</div>
                  <div className="segmented w-full" role="group" aria-label="Nguồn thẻ">
                    {(
                      [
                        ['REAL_CARD', 'Thẻ đang cắm trên đầu đọc'],
                        ['SAMPLE_CARD', 'Thẻ khách mẫu'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={tapSource === id}
                        onClick={() => setTapSource(id)}
                        className={`flex-1 px-3 rounded-lg text-xs font-semibold transition-all ${
                          tapSource === id
                            ? 'bg-white text-indigo-700 shadow-xs border border-slate-200/80'
                            : 'text-slate-600 hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {isAdmin && tapSource === 'SAMPLE_CARD' ? (
                <div>
                  <label htmlFor="sample-card" className="field-label">
                    Chọn hồ sơ thẻ mẫu
                  </label>
                  <select
                    id="sample-card"
                    value={sampleCardId}
                    onChange={(e) => setSampleCardId(e.target.value)}
                    className="field-input"
                  >
                    {sampleVisitors.map((v) => (
                      <option key={v.cardId} value={v.cardId}>
                        {v.cardId} · {v.fullName} (Hạng {v.tier} · {v.balance.toLocaleString('vi-VN')} ₫)
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-5 rounded bg-gradient-to-br from-amber-200 via-yellow-400 to-amber-500 border border-amber-500/60 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-400 uppercase">Thẻ nhận diện</div>
                        <div className="text-sm font-bold font-mono text-ink truncate">
                          {unlockedCard?.profile.cardId || reader?.publicPeek?.cardId || 'Chưa đặt thẻ'}
                        </div>
                      </div>
                    </div>
                    {unlockedCard && (
                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-semibold text-slate-400 uppercase">Số dư ví</div>
                        <div className="text-sm font-bold text-emerald-700 tabular">
                          {unlockedCard.profile.balance.toLocaleString('vi-VN')} ₫
                        </div>
                      </div>
                    )}
                  </div>

                  {!reader?.cardStatus?.pinValidated && (
                    <Field
                      label="Mã PIN xác thực thanh toán"
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      leftIcon={<KeyRound className="w-4 h-4" />}
                      value={pinForTap}
                      onChange={(e) => setPinForTap(e.target.value)}
                      hint="Cần mở khoá phiên AES-128 để ghi trừ số dư trên chip."
                      className="font-mono"
                    />
                  )}
                </>
              )}

              {/* Màn hình hiển thị trò chơi đang chọn trên máy POS */}
              {selectedGame && (
                <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-4 shadow-md space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-indigo-300">
                      POS TERMINAL · {selectedGame.code}
                    </span>
                    <Wifi className="w-4 h-4 rotate-90 text-sky-400" />
                  </div>

                  <div>
                    <div className="text-base font-bold">{selectedGame.name}</div>
                    <div className="text-xs text-slate-300 mt-0.5">
                      Phân khu: {ZONE_STYLE[selectedGame.zone]?.label || selectedGame.zoneName} · Hạng tối thiểu:{' '}
                      {selectedGame.minTier}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex items-end justify-between gap-3">
                    <div>
                      <div className="text-[11px] text-slate-400">Số tiền thanh toán</div>
                      <div className="text-xl font-bold text-emerald-400 tabular">
                        {calcDiscountedPrice(selectedGame.price).toLocaleString('vi-VN')} ₫
                      </div>
                      {discountPct > 0 && selectedGame.price > 0 && (
                        <div className="text-[11px] text-amber-300">
                          Đã giảm {discountPct}% theo hạng thẻ {activePkg?.name}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-400">Điểm cộng</div>
                      <div className="text-sm font-bold text-amber-300 tabular">
                        +{Math.round(selectedGame.rewardPoints * ptsMultiplier)} điểm
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <Button
                variant="primary"
                block
                loading={busy}
                onClick={handleTap}
                icon={<Wifi className="w-4 h-4 rotate-90" />}
              >
                Chạm thẻ qua cổng trò chơi
              </Button>

              {/* Biên lai điện tử sau khi quẹt */}
              {lastTapResult && (
                <div
                  role="status"
                  className={`rounded-2xl border p-4 text-sm ${
                    lastTapResult.allowed
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                      : 'border-rose-200 bg-rose-50/70 text-rose-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-bold">
                      {lastTapResult.allowed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      {lastTapResult.allowed ? 'Cổng đã mở · Mời khách qua' : 'Từ chối mở cổng'}
                    </span>
                    <span className="font-mono text-xs opacity-75">{lastTapResult.cardId}</span>
                  </div>
                  <p className="mt-1.5 text-xs sm:text-sm opacity-90">{lastTapResult.reason}</p>
                  {lastTapResult.allowed && (
                    <div className="mt-3 pt-2.5 border-t border-emerald-200/80 flex flex-wrap justify-between gap-2 text-xs font-semibold tabular">
                      <span>Đã trừ: −{lastTapResult.chargedAmount.toLocaleString('vi-VN')} ₫</span>
                      <span className="text-amber-800">+{lastTapResult.pointsEarned} điểm</span>
                      <span>Còn lại: {lastTapResult.balanceAfter.toLocaleString('vi-VN')} ₫</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </Panel>

          {/* Nhật ký quẹt thẻ */}
          <Panel
            title={isAdmin ? 'Nhật ký quẹt cổng gần đây' : 'Lượt chơi vừa tham gia'}
            icon={<Receipt className="w-5 h-5" />}
            iconTone="slate"
            flush
          >
            {tapLogs.length === 0 ? (
              <p className="px-6 py-8 text-sm text-slate-500 text-center">Chưa có lượt quẹt thẻ nào.</p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {tapLogs.map((log) => (
                  <li key={log.id} className="px-5 py-3.5 flex items-start justify-between gap-3 text-sm hover:bg-slate-50/60">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {log.allowed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        )}
                        <span className="font-bold text-ink truncate">{log.gameName}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {log.memberName} · <span className="font-mono">{log.cardId}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600">{log.reason}</p>
                    </div>
                    <div className="text-right shrink-0">
                      {log.allowed ? (
                        <div className="text-xs font-bold text-rose-600 tabular">
                          −{log.chargedAmount.toLocaleString('vi-VN')} ₫
                        </div>
                      ) : (
                        <StatusBadge tone="error">Chặn</StatusBadge>
                      )}
                      <div className="mt-1 text-[11px] text-slate-400 tabular">
                        {new Date(log.timestamp).toLocaleTimeString('vi-VN')}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
};
