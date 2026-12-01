import React, { useEffect, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Gamepad2,
  Ticket,
  ShieldAlert,
  BarChart3,
  RotateCcw,
  Database,
  Gift,
  Users,
} from 'lucide-react';
import { api } from '../services/api';
import {
  CardTierCode,
  DbCardMemberItem,
  DbCardTransactionItem,
  GameItem,
  GiftItem,
  ParkZone,
  TicketPackageItem,
} from '../types/parksmart';
import { useCardContext } from '../context/CardContext';

const ALL_ZONES: ParkZone[] = ['FAMILY', 'ADVENTURE', 'THRILL', 'CYBER', 'WATER', 'VIP_ONLY'];

type AdminSection = 'ledger' | 'games' | 'packages' | 'gifts' | 'card-admin';

export const AdminOpsPage: React.FC = () => {
  const { setUnlockedCard, refreshReaderAndLogs, notify } = useCardContext();
  const [section, setSection] = useState<AdminSection>('ledger');

  const [stats, setStats] = useState({
    totalGames: 0,
    openGames: 0,
    totalPackages: 0,
    totalMembers: 0,
    totalGifts: 0,
    totalTapTransactions: 0,
    totalRevenueTap: 0,
    rolledBackCount: 0,
    activeCheckIns: 0,
  });
  const [games, setGames] = useState<GameItem[]>([]);
  const [packages, setPackages] = useState<TicketPackageItem[]>([]);
  const [gifts, setGifts] = useState<GiftItem[]>([]);
  const [members, setMembers] = useState<DbCardMemberItem[]>([]);
  const [transactions, setTransactions] = useState<DbCardTransactionItem[]>([]);

  // Form CRUD Trò chơi
  const [editingGameId, setEditingGameId] = useState<string | null>(null);
  const [gameForm, setGameForm] = useState({
    code: '',
    name: '',
    zone: 'THRILL' as ParkZone,
    price: 80000,
    rewardPoints: 80,
    minTier: 1 as CardTierCode,
    minHeightCm: 120,
    durationMin: 5,
    status: 'OPEN' as GameItem['status'],
    description: '',
  });

  // Form CRUD Gói vé
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgForm, setPkgForm] = useState({
    tier: 2 as CardTierCode,
    name: '',
    price: 350000,
    discountPercent: 10,
    pointsMultiplier: 1.25,
    validityDays: 365,
    allowedZones: ['FAMILY', 'ADVENTURE', 'WATER'] as ParkZone[],
    perksText: 'Ưu đãi vé khu vui chơi\nTích điểm nhanh trên thẻ',
  });

  // Form CRUD Kho Quà Tặng
  const [editingGiftId, setEditingGiftId] = useState<string | null>(null);
  const [giftForm, setGiftForm] = useState({
    name: '',
    category: 'Lưu niệm',
    pointsCost: 400,
    stock: 30,
    badge: 'Mới',
    description: '',
  });

  // Công cụ Admin Thẻ
  const [adminKey, setAdminKey] = useState('99999999');
  const [resetNewPin, setResetNewPin] = useState('123456');

  const loadDashboard = async () => {
    try {
      const res = await api.getAdminDashboard();
      setStats(res.data.stats);
      setGames(res.data.games);
      setPackages(res.data.packages);
      setGifts(res.data.gifts);
      setMembers(res.data.members);
      setTransactions(res.data.transactions);
    } catch (err: any) {
      notify('error', 'Không tải được dữ liệu quản trị từ SQLite', err?.message);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  // === Handlers CRUD Trò chơi ===
  const resetGameForm = () => {
    setEditingGameId(null);
    setGameForm({
      code: '',
      name: '',
      zone: 'THRILL',
      price: 80000,
      rewardPoints: 80,
      minTier: 1,
      minHeightCm: 120,
      durationMin: 5,
      status: 'OPEN',
      description: '',
    });
  };

  const handleSubmitGame = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = editingGameId
        ? await api.updateGame(editingGameId, gameForm)
        : await api.createGame(gameForm);
      notify('success', res.message);
      resetGameForm();
      await loadDashboard();
    } catch (err: any) {
      notify('error', 'Lỗi lưu trò chơi vào SQLite', err?.message);
    }
  };

  const handleEditGame = (g: GameItem) => {
    setEditingGameId(g.id);
    setGameForm({
      code: g.code,
      name: g.name,
      zone: g.zone,
      price: g.price,
      rewardPoints: g.rewardPoints,
      minTier: g.minTier,
      minHeightCm: g.minHeightCm,
      durationMin: g.durationMin,
      status: g.status,
      description: g.description,
    });
  };

  const handleDeleteGame = async (id: string) => {
    const res = await api.deleteGame(id);
    await loadDashboard();
    notify('info', res.message);
  };

  // === Handlers CRUD Gói vé ===
  const resetPkgForm = () => {
    setEditingPkgId(null);
    setPkgForm({
      tier: 2,
      name: '',
      price: 350000,
      discountPercent: 10,
      pointsMultiplier: 1.25,
      validityDays: 365,
      allowedZones: ['FAMILY', 'ADVENTURE', 'WATER'],
      perksText: 'Ưu đãi vé khu vui chơi\nTích điểm nhanh trên thẻ',
    });
  };

  const handleSubmitPkg = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      tier: pkgForm.tier,
      name: pkgForm.name,
      price: pkgForm.price,
      discountPercent: pkgForm.discountPercent,
      pointsMultiplier: pkgForm.pointsMultiplier,
      validityDays: pkgForm.validityDays,
      allowedZones: pkgForm.allowedZones,
      perks: pkgForm.perksText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    try {
      const res = editingPkgId
        ? await api.updatePackage(editingPkgId, payload)
        : await api.createPackage(payload);
      notify('success', res.message);
      resetPkgForm();
      await loadDashboard();
    } catch (err: any) {
      notify('error', 'Lỗi lưu gói vé vào SQLite', err?.message);
    }
  };

  const handleEditPkg = (p: TicketPackageItem) => {
    setEditingPkgId(p.id);
    setPkgForm({
      tier: p.tier,
      name: p.name,
      price: p.price,
      discountPercent: p.discountPercent,
      pointsMultiplier: p.pointsMultiplier,
      validityDays: p.validityDays,
      allowedZones: p.allowedZones,
      perksText: p.perks.join('\n'),
    });
  };

  const handleDeletePkg = async (id: string) => {
    const res = await api.deletePackage(id);
    await loadDashboard();
    notify('info', res.message);
  };

  const toggleZoneInPkg = (zone: ParkZone) => {
    setPkgForm((prev) => ({
      ...prev,
      allowedZones: prev.allowedZones.includes(zone)
        ? prev.allowedZones.filter((z) => z !== zone)
        : [...prev.allowedZones, zone],
    }));
  };

  // === Handlers CRUD Kho Quà ===
  const resetGiftForm = () => {
    setEditingGiftId(null);
    setGiftForm({
      name: '',
      category: 'Lưu niệm',
      pointsCost: 400,
      stock: 30,
      badge: 'Mới',
      description: '',
    });
  };

  const handleSubmitGift = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = editingGiftId
        ? await api.updateGift(editingGiftId, giftForm)
        : await api.createGift(giftForm);
      notify('success', res.message);
      resetGiftForm();
      await loadDashboard();
    } catch (err: any) {
      notify('error', 'Lỗi lưu quà tặng', err?.message);
    }
  };

  const handleEditGift = (g: GiftItem) => {
    setEditingGiftId(g.id);
    setGiftForm({
      name: g.name,
      category: g.category,
      pointsCost: g.pointsCost,
      stock: g.stock,
      badge: g.badge,
      description: g.description,
    });
  };

  const handleDeleteGift = async (id: string) => {
    const res = await api.deleteGift(id);
    await loadDashboard();
    notify('info', res.message);
  };

  // === Công cụ Admin SmartCard ===
  const handleAdminFactoryReset = async () => {
    try {
      const res = await api.factoryResetCard(adminKey);
      setUnlockedCard(null);
      await refreshReaderAndLogs(false);
      await loadDashboard();
      notify('success', res.message);
    } catch (err: any) {
      notify('error', 'Xóa trắng thẻ thất bại', err?.message);
    }
  };

  const handleAdminUnblockCard = async () => {
    try {
      const res = await api.unblockPin(adminKey, resetNewPin.trim() || undefined);
      await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      notify('error', 'Mở khóa thẻ thất bại', err?.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white">
            Phân hệ 4: Quản Trị CSDL SQLite, Sổ Cái Giao Dịch Nguyên Tử & Danh Mục Vận Hành
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Lưu trữ bền vững trên SQLite (Prisma ORM) đồng bộ nguyên tử 2 pha với Thẻ thông minh
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
          {(
            [
              ['ledger', 'CSDL Thẻ & Sổ Cái Nguyên Tử', Database],
              ['games', 'CRUD Trò Chơi', Gamepad2],
              ['packages', 'CRUD Gói Vé', Ticket],
              ['gifts', 'CRUD Kho Quà', Gift],
              ['card-admin', 'Admin PUK & Xóa Thẻ', ShieldAlert],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                section === id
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

      {/* KPI tổng quan từ CSDL SQLite */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-cyan-400" />
            Thẻ lưu trong CSDL
          </div>
          <div className="text-xl font-bold font-mono text-white mt-1">{stats.totalMembers}</div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Gamepad2 className="w-3.5 h-3.5 text-indigo-400" />
            Trò chơi mở
          </div>
          <div className="text-xl font-bold font-mono text-white mt-1">
            {stats.openGames} / {stats.totalGames}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
            Doanh thu lượt quẹt
          </div>
          <div className="text-xl font-bold font-mono text-emerald-300 mt-1">
            {stats.totalRevenueTap.toLocaleString('vi-VN')} ₫
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800">
          <div className="text-xs text-slate-400">Lượt Check-in cổng</div>
          <div className="text-xl font-bold font-mono text-cyan-300 mt-1">
            {stats.activeCheckIns}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-slate-900/90 border border-amber-500/30">
          <div className="text-xs text-amber-300">Lần Bảo Vệ Rollback</div>
          <div className="text-xl font-bold font-mono text-amber-200 mt-1">
            {stats.rolledBackCount}
          </div>
        </div>
      </div>

      {/* ==================== TAB 1: CSDL THẺ THÀNH VIÊN & SỔ CÁI GIAO DỊCH NGUYÊN TỬ ==================== */}
      {section === 'ledger' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Bảng CardMember trong SQLite */}
          <div className="xl:col-span-5 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Bảng `CardMember` trong SQLite ({members.length})
              </h3>
              <button
                onClick={loadDashboard}
                className="text-xs text-cyan-400 hover:text-cyan-300"
              >
                Làm mới
              </button>
            </div>

            <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{m.fullName}</span>
                    <span className="font-mono text-[11px] text-cyan-300">
                      {m.cardId} {m.slotId ? `(${m.slotId})` : ''}
                    </span>
                  </div>

                  <div className="flex items-center justify-between font-mono text-[11px]">
                    <span className="text-emerald-300">
                      Ví: {m.balance.toLocaleString('vi-VN')} ₫
                    </span>
                    <span className="text-amber-300">{m.points} pts</span>
                    <span className="text-slate-400">
                      Tx#{m.txCounter} • CRC:{m.lastSyncedCrc}
                    </span>
                  </div>

                  {m.keyFingerprint && (
                    <div className="text-[10px] font-mono text-slate-500 truncate">
                      RSA-1024 FP: {m.keyFingerprint}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Sổ cái kiểm toán giao dịch nguyên tử CardTransaction */}
          <div className="xl:col-span-7 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Sổ Cái Giao Dịch Nguyên Tử `CardTransaction` ({transactions.length} bản ghi gần nhất)
            </h3>
            <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
              {transactions.map((tx) => {
                const badgeStyle =
                  tx.syncStatus === 'COMMITTED'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : tx.syncStatus === 'ROLLED_BACK'
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                    : 'bg-rose-500/20 text-rose-300';

                return (
                  <div
                    key={tx.id}
                    className={`p-3 rounded-xl border text-xs space-y-1 ${
                      tx.syncStatus === 'ROLLED_BACK'
                        ? 'bg-amber-950/20 border-amber-500/40'
                        : 'bg-slate-950 border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${badgeStyle}`}>
                          {tx.syncStatus}
                        </span>
                        <span className="font-mono font-semibold text-cyan-300">{tx.type}</span>
                        <span className="text-slate-300 font-medium">
                          {tx.memberName} ({tx.cardId})
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-500">
                        Tx#{tx.cardTxCounter} • {new Date(tx.createdAt).toLocaleTimeString('vi-VN')}
                      </span>
                    </div>

                    <div className="text-slate-300">{tx.reason}</div>

                    <div className="flex items-center justify-between font-mono text-[11px] text-slate-400 pt-0.5">
                      <span>
                        Số dư: {tx.balanceBefore.toLocaleString('vi-VN')} ₫ →{' '}
                        <strong className="text-white">
                          {tx.balanceAfter.toLocaleString('vi-VN')} ₫
                        </strong>
                      </span>
                      {tx.pointsDelta !== 0 && (
                        <span className="text-amber-300">
                          {tx.pointsDelta > 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} pts
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CRUD TRÒ CHƠI ==================== */}
      {section === 'games' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitGame}
            className="xl:col-span-5 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3.5 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingGameId ? 'Chỉnh sửa Trò Chơi (SQLite)' : 'Thêm Trò Chơi Mới (SQLite)'}
              </h3>
              {editingGameId && (
                <button
                  type="button"
                  onClick={resetGameForm}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Hủy sửa
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Mã kỹ thuật</label>
                <input
                  type="text"
                  required
                  placeholder="LASER-ARENA"
                  value={gameForm.code}
                  onChange={(e) => setGameForm({ ...gameForm, code: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Phân khu</label>
                <select
                  value={gameForm.zone}
                  onChange={(e) => setGameForm({ ...gameForm, zone: e.target.value as ParkZone })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  {ALL_ZONES.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Tên trò chơi *</label>
              <input
                type="text"
                required
                placeholder="Đấu Trường Laser Không Gian"
                value={gameForm.name}
                onChange={(e) => setGameForm({ ...gameForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Giá vé (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={gameForm.price}
                  onChange={(e) => setGameForm({ ...gameForm, price: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-emerald-300"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Điểm thưởng</label>
                <input
                  type="number"
                  min={0}
                  value={gameForm.rewardPoints}
                  onChange={(e) =>
                    setGameForm({ ...gameForm, rewardPoints: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-amber-300"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Hạng tối thiểu</label>
                <select
                  value={gameForm.minTier}
                  onChange={(e) =>
                    setGameForm({ ...gameForm, minTier: Number(e.target.value) as CardTierCode })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value={1}>Tier 1+</option>
                  <option value={2}>Tier 2+</option>
                  <option value={3}>Tier 3+ (VIP)</option>
                  <option value={4}>Tier 4</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Trạng thái vận hành</label>
                <select
                  value={gameForm.status}
                  onChange={(e) =>
                    setGameForm({ ...gameForm, status: e.target.value as GameItem['status'] })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value="OPEN">OPEN (Đang đón khách)</option>
                  <option value="MAINTENANCE">MAINTENANCE (Bảo trì)</option>
                  <option value="FULL">FULL (Quá tải tạm thời)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Chiều cao tối thiểu (cm)</label>
                <input
                  type="number"
                  min={0}
                  value={gameForm.minHeightCm}
                  onChange={(e) =>
                    setGameForm({ ...gameForm, minHeightCm: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Mô tả ngắn</label>
              <textarea
                rows={2}
                value={gameForm.description}
                onChange={(e) => setGameForm({ ...gameForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {editingGameId ? 'Lưu Cập Nhật Vào SQLite' : 'Thêm Trò Chơi Vào SQLite'}
            </button>
          </form>

          <div className="xl:col-span-7 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white">Danh Sách Trò Chơi Trong CSDL ({games.length})</h3>
            <div className="space-y-2.5">
              {games.map((g) => (
                <div
                  key={g.id}
                  className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          g.status === 'OPEN'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {g.status}
                      </span>
                      <span className="font-bold text-white">{g.name}</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                        {g.zone} • Tier≥{g.minTier}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      Giá: <strong className="text-emerald-300 font-mono">{g.price.toLocaleString('vi-VN')} ₫</strong> • Thưởng: +{g.rewardPoints} pts • Cao tối thiểu: {g.minHeightCm}cm
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleEditGame(g)}
                      className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDeleteGame(g.id)}
                      className="p-2 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-rose-400 border border-slate-800"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CRUD GÓI VÉ ==================== */}
      {section === 'packages' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitPkg}
            className="xl:col-span-5 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3.5 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingPkgId ? 'Chỉnh sửa Gói Vé (SQLite)' : 'Tạo Gói Vé Mới (SQLite)'}
              </h3>
              {editingPkgId && (
                <button
                  type="button"
                  onClick={resetPkgForm}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Hủy sửa
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tên gói vé *</label>
                <input
                  type="text"
                  required
                  placeholder="Summer Family Pass"
                  value={pkgForm.name}
                  onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Mã cấp bậc (Tier 1..4)</label>
                <select
                  value={pkgForm.tier}
                  onChange={(e) =>
                    setPkgForm({ ...pkgForm, tier: Number(e.target.value) as CardTierCode })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                >
                  <option value={1}>Tier 1 (Standard)</option>
                  <option value={2}>Tier 2 (Silver)</option>
                  <option value={3}>Tier 3 (Gold VIP)</option>
                  <option value={4}>Tier 4 (Unlimited)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Giá gói (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={10000}
                  value={pkgForm.price}
                  onChange={(e) => setPkgForm({ ...pkgForm, price: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-emerald-300"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Chiết khấu (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={pkgForm.discountPercent}
                  onChange={(e) =>
                    setPkgForm({ ...pkgForm, discountPercent: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-cyan-300"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Hệ số nhân điểm</label>
                <input
                  type="number"
                  step="0.25"
                  min={1}
                  value={pkgForm.pointsMultiplier}
                  onChange={(e) =>
                    setPkgForm({ ...pkgForm, pointsMultiplier: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-amber-300"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1.5">
                Phân khu cho phép ra vào
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_ZONES.map((z) => {
                  const checked = pkgForm.allowedZones.includes(z);
                  return (
                    <button
                      key={z}
                      type="button"
                      onClick={() => toggleZoneInPkg(z)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border ${
                        checked
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-slate-950 border-slate-800 text-slate-500'
                      }`}
                    >
                      {z}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Quyền lợi chi tiết (mỗi dòng 1 quyền lợi)
              </label>
              <textarea
                rows={3}
                value={pkgForm.perksText}
                onChange={(e) => setPkgForm({ ...pkgForm, perksText: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs"
            >
              {editingPkgId ? 'Lưu Cập Nhật Vào SQLite' : 'Tạo Gói Vé Vào SQLite'}
            </button>
          </form>

          <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 h-fit">
            {packages.map((p) => (
              <div
                key={p.id}
                className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col justify-between gap-3 text-xs"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-mono text-[10px]">
                      TIER {p.tier}
                    </span>
                    <span className="font-mono font-bold text-emerald-300 text-sm">
                      {p.price.toLocaleString('vi-VN')} ₫
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-white">{p.name}</h4>
                  <div className="text-[11px] text-amber-300 font-mono">
                    Giảm {p.discountPercent}% vé trò chơi • Điểm x{p.pointsMultiplier}
                  </div>
                  <ul className="text-slate-400 space-y-1 list-disc pl-4">
                    {p.perks.map((perk, idx) => (
                      <li key={idx}>{perk}</li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    onClick={() => handleEditPkg(p)}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-cyan-300 border border-slate-800 flex items-center gap-1"
                  >
                    <Pencil className="w-3 h-3" />
                    Sửa
                  </button>
                  <button
                    onClick={() => handleDeletePkg(p.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-rose-950/60 text-rose-400 border border-slate-800 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== CRUD KHO QUÀ TẶNG ==================== */}
      {section === 'gifts' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitGift}
            className="xl:col-span-5 p-5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3.5 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                {editingGiftId ? 'Chỉnh sửa Phần Quà (SQLite)' : 'Thêm Phần Quà Đổi Điểm Mới'}
              </h3>
              {editingGiftId && (
                <button
                  type="button"
                  onClick={resetGiftForm}
                  className="text-xs text-slate-400 hover:text-white"
                >
                  Hủy sửa
                </button>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Tên phần quà *</label>
              <input
                type="text"
                required
                placeholder="Móc Khóa Phát Sáng ParkSmart"
                value={giftForm.name}
                onChange={(e) => setGiftForm({ ...giftForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Danh mục</label>
                <input
                  type="text"
                  value={giftForm.category}
                  onChange={(e) => setGiftForm({ ...giftForm, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Điểm đổi (pts)</label>
                <input
                  type="number"
                  min={10}
                  step={50}
                  value={giftForm.pointsCost}
                  onChange={(e) => setGiftForm({ ...giftForm, pointsCost: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-amber-300"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tồn kho</label>
                <input
                  type="number"
                  min={0}
                  value={giftForm.stock}
                  onChange={(e) => setGiftForm({ ...giftForm, stock: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-emerald-300"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Mô tả</label>
              <textarea
                rows={2}
                value={giftForm.description}
                onChange={(e) => setGiftForm({ ...giftForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs"
            >
              {editingGiftId ? 'Cập Nhật Quà Tặng' : 'Thêm Vào Kho Quà SQLite'}
            </button>
          </form>

          <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4 h-fit">
            {gifts.map((g) => (
              <div
                key={g.id}
                className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col justify-between gap-3 text-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono text-[10px]">
                      {g.pointsCost} pts
                    </span>
                    <span className="text-slate-400 font-mono">Tồn kho: {g.stock}</span>
                  </div>
                  <h4 className="font-bold text-white text-sm">{g.name}</h4>
                  <p className="text-slate-400">{g.description}</p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    onClick={() => handleEditGift(g)}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-cyan-300 border border-slate-800 flex items-center gap-1"
                  >
                    <Pencil className="w-3 h-3" />
                    Sửa
                  </button>
                  <button
                    onClick={() => handleDeleteGift(g.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-rose-950/60 text-rose-400 border border-slate-800 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== CÔNG CỤ ADMIN BẢO TRÌ THẺ ==================== */}
      {section === 'card-admin' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-cyan-400" />
              Mở Khóa Khẩn Cấp Mã PIN Bằng Khóa Admin PUK (INS 0x26)
            </h3>
            <p className="text-xs text-slate-400">
              Khi du khách nhập sai PIN quá 3 lần dẫn tới khóa cứng (<code className="text-rose-300">SW=6983</code>), Quản trị viên xác thực khóa Master 8-byte để khôi phục DEK dự phòng và reset bộ đếm về 3/3.
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Admin Master PUK (8 ký tự)</label>
                <input
                  type="text"
                  maxLength={8}
                  value={adminKey}
                  onChange={(e) => setAdminKey(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  PIN mới cấp cho khách (4–8 số)
                </label>
                <input
                  type="text"
                  maxLength={8}
                  value={resetNewPin}
                  onChange={(e) => setResetNewPin(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 font-mono text-sm text-cyan-300"
                />
              </div>
              <button
                type="button"
                onClick={handleAdminUnblockCard}
                className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs"
              >
                Mở Khóa & Bọc Lại Khóa AES Sang PIN Mới
              </button>
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-rose-950/20 border border-rose-500/30 space-y-4">
            <h3 className="text-base font-bold text-rose-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              Xóa Trắng Thẻ Về Xuất Xưởng — Factory Wipe (INS 0x34)
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ghi đè toàn bộ 128-byte EEPROM, xóa khóa AES-128 & RSA-1024 trên thẻ và cập nhật trạng thái thu hồi trong CSDL SQLite.
            </p>
            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Xác nhận khóa Admin Master PUK
              </label>
              <input
                type="text"
                maxLength={8}
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-rose-500/40 font-mono text-sm text-rose-200"
              />
            </div>
            <button
              type="button"
              onClick={handleAdminFactoryReset}
              className="w-full py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs"
            >
              Xóa Trắng EEPROM & Thu Hồi Thẻ
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
