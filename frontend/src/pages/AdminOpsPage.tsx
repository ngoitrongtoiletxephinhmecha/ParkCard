import React, { useEffect, useMemo, useState } from 'react';
import {
  Pencil,
  Trash2,
  RefreshCw,
  Users,
  Gamepad2,
  TrendingUp,
  DoorOpen,
  ShieldAlert,
  Receipt,
  Award,
  Gift,
  Wrench,
  Search,
  Unlock,
  KeyRound,
  Lock,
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
import { Button, Field, PageHeader, Panel, Stat, StatusBadge, Tabs, TabItem, Tone } from '../components/ui';

const ALL_ZONES: ParkZone[] = ['FAMILY', 'ADVENTURE', 'THRILL', 'CYBER', 'WATER', 'VIP_ONLY'];

type AdminSection = 'ledger' | 'games' | 'packages' | 'gifts' | 'card-admin';

const TIER_BADGE: Record<number, { name: string; cls: string; avatar: string }> = {
  1: {
    name: 'Standard',
    cls: 'bg-sky-50 text-sky-700 border-sky-200',
    avatar: 'from-sky-500 to-blue-600',
  },
  2: {
    name: 'Silver',
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
    avatar: 'from-slate-500 to-slate-700',
  },
  3: {
    name: 'Gold VIP',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    avatar: 'from-amber-400 to-orange-500',
  },
  4: {
    name: 'Royal VIP',
    cls: 'bg-violet-50 text-violet-700 border-violet-200',
    avatar: 'from-fuchsia-500 to-indigo-600',
  },
};

const TX_TYPE_LABEL: Record<string, { label: string; cls: string }> = {
  ISSUE: { label: 'Phát hành thẻ', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  TOPUP: { label: 'Nạp tiền ví', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  GAME_TAP: { label: 'Quẹt trò chơi', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  GAME_DENIED: { label: 'Chặn tại cổng', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  REDEEM_GIFT: { label: 'Đổi quà tặng', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  PROFILE_EDIT: { label: 'Cập nhật hồ sơ', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  ATOMIC_ROLLBACK: { label: 'Hoàn trả Rollback', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
};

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

  // Tìm kiếm & lọc Sổ cái
  const [searchQuery, setSearchQuery] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');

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
  const [unblockMode, setUnblockMode] = useState<'TRIES_ONLY' | 'RESET_PIN'>('TRIES_ONLY');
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
      notify('error', 'Chưa tải được dữ liệu quản trị', err?.message);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.cardId.toLowerCase().includes(q) ||
        (m.phone || '').includes(q)
    );
  }, [members, searchQuery]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      const matchType = txTypeFilter === 'ALL' || tx.type === txTypeFilter;
      const matchQuery =
        !q ||
        tx.memberName.toLowerCase().includes(q) ||
        tx.cardId.toLowerCase().includes(q) ||
        tx.reason.toLowerCase().includes(q);
      return matchType && matchQuery;
    });
  }, [transactions, searchQuery, txTypeFilter]);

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
      notify('error', 'Chưa lưu được trò chơi', err?.message);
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
      notify('error', 'Chưa lưu được gói vé', err?.message);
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
      notify('error', 'Chưa lưu được quà', err?.message);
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
    if (adminKey.trim().length !== 8) {
      notify('warning', 'Mã PUK quản trị phải gồm đúng 8 ký tự');
      return;
    }
    try {
      const res = await api.factoryResetCard(adminKey);
      setUnlockedCard(null);
      await refreshReaderAndLogs(false);
      await loadDashboard();
      notify('success', res.message);
    } catch (err: any) {
      notify('error', 'Chưa xoá trắng được thẻ', err?.message);
    }
  };

  const handleAdminUnblockCard = async () => {
    if (adminKey.trim().length !== 8) {
      notify('warning', 'Mã PUK quản trị phải gồm đúng 8 ký tự');
      return;
    }
    const shouldResetPin = unblockMode === 'RESET_PIN';
    if (shouldResetPin && !/^\d{4,8}$/.test(resetNewPin.trim())) {
      notify('warning', 'Vui lòng nhập mã PIN mới từ 4 đến 8 chữ số');
      return;
    }
    try {
      const targetNewPin = shouldResetPin ? resetNewPin.trim() : undefined;
      const res = await api.unblockPin(adminKey.trim(), targetNewPin);
      await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      notify('error', 'Chưa mở khoá được thẻ', err?.message);
    }
  };

  const tabs: TabItem<AdminSection>[] = [
    { id: 'ledger', label: 'Sổ cái & Thành viên', icon: Receipt },
    { id: 'games', label: 'Danh mục Trò chơi', icon: Gamepad2 },
    { id: 'packages', label: 'Gói vé & Hạng thẻ', icon: Award },
    { id: 'gifts', label: 'Kho quà tặng', icon: Gift },
    { id: 'card-admin', label: 'Cứu hộ & Thu hồi thẻ', icon: Wrench },
  ];

  const syncTone = (s: string): Tone =>
    s === 'COMMITTED' ? 'ok' : s === 'ROLLED_BACK' ? 'warn' : 'error';
  const syncLabel = (s: string) =>
    s === 'COMMITTED' ? 'Đã khớp' : s === 'ROLLED_BACK' ? 'Đã hoàn trả' : s === 'DENIED' ? 'Từ chối' : s;
  const gameStatusLabel = (s: string) =>
    s === 'OPEN' ? 'Đang mở' : s === 'MAINTENANCE' ? 'Bảo trì' : 'Quá tải';
  const textarea = 'field-input h-auto py-2.5 resize-y';
  const th = 'font-semibold px-3 py-3 first:pl-6 last:pr-6';
  const td = 'px-3 py-3.5 first:pl-6 last:pr-6';

  return (
    <div>
      <PageHeader
        title="Trung tâm Vận hành Khu vui chơi"
        description="Giám sát doanh thu, sổ cái giao dịch đồng bộ 2 pha với thẻ thông minh và cấu hình danh mục hệ thống."
        actions={
          <Button onClick={loadDashboard} icon={<RefreshCw className="w-4 h-4" />}>
            Làm mới dữ liệu
          </Button>
        }
      />

      {/* 5 Thẻ KPI điều hành có icon màu */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-6">
        <Stat
          label="Thẻ thành viên"
          value={stats.totalMembers}
          hint="Đang quản lý trên hệ thống"
          icon={<Users className="w-5 h-5" />}
          tone="indigo"
        />
        <Stat
          label="Trò chơi mở cửa"
          value={`${stats.openGames}/${stats.totalGames}`}
          hint="Sẵn sàng đón khách"
          icon={<Gamepad2 className="w-5 h-5" />}
          tone="sky"
        />
        <Stat
          label="Doanh thu quẹt cổng"
          value={`${stats.totalRevenueTap.toLocaleString('vi-VN')} ₫`}
          hint={`${stats.totalTapTransactions} lượt giao dịch POS`}
          icon={<TrendingUp className="w-5 h-5" />}
          tone="emerald"
        />
        <Stat
          label="Khách đang Check-in"
          value={stats.activeCheckIns}
          hint="Đang có mặt trong công viên"
          icon={<DoorOpen className="w-5 h-5" />}
          tone="amber"
        />
        <Stat
          label="Giao dịch Rollback"
          value={stats.rolledBackCount}
          hint="Tự động bảo vệ chống lệch ví"
          icon={<ShieldAlert className="w-5 h-5" />}
          tone="violet"
        />
      </div>

      <Tabs items={tabs} value={section} onChange={setSection} label="Mục quản trị" />

      {section === 'ledger' && (
        <div className="space-y-5">
          {/* Thanh tìm kiếm & lọc loại giao dịch */}
          <div className="panel p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="w-full sm:w-80">
              <Field
                label="Tìm kiếm thành viên hoặc giao dịch"
                placeholder="Nhập họ tên, mã thẻ PK-2026..."
                leftIcon={<Search className="w-4 h-4" />}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['ALL', 'Tất cả giao dịch'],
                  ['TOPUP', 'Nạp ví'],
                  ['GAME_TAP', 'Trò chơi'],
                  ['REDEEM_GIFT', 'Đổi quà'],
                  ['ISSUE', 'Phát hành'],
                  ['ATOMIC_ROLLBACK', 'Rollback'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTxTypeFilter(id)}
                  className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-all ${
                    txTypeFilter === id
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-5">
              <Panel
                title={`Danh bạ chủ thẻ (${filteredMembers.length})`}
                description="Trạng thái số dư, điểm thưởng và chữ ký khoá RSA đã đăng ký"
                icon={<Users className="w-5 h-5" />}
                iconTone="indigo"
                flush
              >
                {filteredMembers.length === 0 ? (
                  <p className="px-6 py-10 text-sm text-slate-500 text-center">Không tìm thấy thành viên phù hợp.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                    {filteredMembers.map((m) => {
                      const tierMeta = TIER_BADGE[m.tier] || TIER_BADGE[1];
                      const initials = m.fullName
                        .split(' ')
                        .filter(Boolean)
                        .slice(-2)
                        .map((w) => w[0])
                        .join('')
                        .toUpperCase();

                      return (
                        <li key={m.id} className="px-5 py-3.5 text-sm hover:bg-slate-50/60 transition-colors">
                          <div className="flex items-start gap-3">
                            {m.avatarDataUrl ? (
                              <img
                                src={m.avatarDataUrl}
                                alt={m.fullName}
                                className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0 shadow-xs"
                              />
                            ) : (
                              <span
                                className={`w-10 h-10 rounded-xl bg-gradient-to-br ${tierMeta.avatar} text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-xs`}
                              >
                                {initials || 'KH'}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-ink truncate">{m.fullName}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold shrink-0 ${tierMeta.cls}`}
                                >
                                  {tierMeta.name}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                                <span className="font-mono font-medium text-slate-600">{m.cardId}</span>
                                {m.slotId && (
                                  <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-mono text-[11px] font-semibold">
                                    {m.slotId}
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="font-bold text-emerald-700 tabular">
                                  {m.balance.toLocaleString('vi-VN')} ₫
                                </span>
                                <span className="font-semibold text-amber-700 tabular">
                                  {m.points.toLocaleString('vi-VN')} điểm
                                </span>
                                <span className="font-mono text-[11px] text-slate-400">
                                  Tx#{m.txCounter} · CRC {m.lastSyncedCrc}
                                </span>
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            </div>

            <div className="xl:col-span-7">
              <Panel
                title={`Sổ cái giao dịch (${filteredTransactions.length})`}
                description="Biên bản đối soát số dư trước và sau mỗi thao tác trên thẻ"
                icon={<Receipt className="w-5 h-5" />}
                iconTone="emerald"
                flush
              >
                {filteredTransactions.length === 0 ? (
                  <p className="px-6 py-10 text-sm text-slate-500 text-center">Không có giao dịch nào khớp bộ lọc.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
                    {filteredTransactions.map((tx) => {
                      const typeMeta = TX_TYPE_LABEL[tx.type] || {
                        label: tx.type,
                        cls: 'bg-slate-100 text-slate-700 border-slate-200',
                      };

                      return (
                        <li key={tx.id} className="px-5 py-3.5 text-sm hover:bg-slate-50/60 transition-colors">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <StatusBadge tone={syncTone(tx.syncStatus)}>{syncLabel(tx.syncStatus)}</StatusBadge>
                              <span className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${typeMeta.cls}`}>
                                {typeMeta.label}
                              </span>
                              <span className="font-bold text-ink truncate">{tx.memberName}</span>
                              <span className="font-mono text-xs text-slate-400">{tx.cardId}</span>
                            </div>
                            <span className="font-mono text-xs text-slate-400 tabular">
                              Tx#{tx.cardTxCounter} · {new Date(tx.createdAt).toLocaleTimeString('vi-VN')}
                            </span>
                          </div>

                          <p className="mt-1.5 text-xs sm:text-sm text-slate-600">{tx.reason}</p>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular">
                            <span className="text-slate-500">
                              Số dư: {tx.balanceBefore.toLocaleString('vi-VN')} ₫ →{' '}
                              <strong className="text-ink">{tx.balanceAfter.toLocaleString('vi-VN')} ₫</strong>
                            </span>
                            <div className="flex items-center gap-2 font-bold">
                              {tx.amountDelta !== 0 && (
                                <span
                                  className={`px-2 py-0.5 rounded-full ${
                                    tx.amountDelta > 0
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-rose-50 text-rose-700'
                                  }`}
                                >
                                  {tx.amountDelta > 0
                                    ? `+${tx.amountDelta.toLocaleString('vi-VN')} ₫`
                                    : `${tx.amountDelta.toLocaleString('vi-VN')} ₫`}
                                </span>
                              )}
                              {tx.pointsDelta !== 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">
                                  {tx.pointsDelta > 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} điểm
                                </span>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            </div>
          </div>
        </div>
      )}

      {section === 'games' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5">
            <Panel
              title={editingGameId ? 'Chỉnh sửa trò chơi' : 'Thêm trò chơi mới'}
              icon={<Gamepad2 className="w-5 h-5" />}
              iconTone="sky"
              actions={
                editingGameId && (
                  <Button size="sm" onClick={resetGameForm}>
                    Huỷ sửa
                  </Button>
                )
              }
            >
              <form onSubmit={handleSubmitGame} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    label="Mã trò chơi"
                    required
                    placeholder="LASER-ARENA"
                    value={gameForm.code}
                    onChange={(e) => setGameForm({ ...gameForm, code: e.target.value })}
                    className="font-mono"
                  />
                  <div>
                    <label htmlFor="game-zone" className="field-label">
                      Phân khu
                    </label>
                    <select
                      id="game-zone"
                      value={gameForm.zone}
                      onChange={(e) => setGameForm({ ...gameForm, zone: e.target.value as ParkZone })}
                      className="field-input"
                    >
                      {ALL_ZONES.map((z) => (
                        <option key={z} value={z}>
                          {zoneLabel(z)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <Field
                  label="Tên trò chơi"
                  required
                  value={gameForm.name}
                  onChange={(e) => setGameForm({ ...gameForm, name: e.target.value })}
                />
                <div className="grid grid-cols-3 gap-3">
                  <Field
                    label="Giá vé (₫)"
                    type="number"
                    min={0}
                    step={5000}
                    value={gameForm.price}
                    onChange={(e) => setGameForm({ ...gameForm, price: Number(e.target.value) })}
                    className="tabular"
                  />
                  <Field
                    label="Điểm thưởng"
                    type="number"
                    min={0}
                    value={gameForm.rewardPoints}
                    onChange={(e) => setGameForm({ ...gameForm, rewardPoints: Number(e.target.value) })}
                    className="tabular"
                  />
                  <div>
                    <label htmlFor="game-tier" className="field-label">
                      Hạng tối thiểu
                    </label>
                    <select
                      id="game-tier"
                      value={gameForm.minTier}
                      onChange={(e) => setGameForm({ ...gameForm, minTier: Number(e.target.value) as CardTierCode })}
                      className="field-input"
                    >
                      <option value={1}>Hạng 1</option>
                      <option value={2}>Hạng 2</option>
                      <option value={3}>Hạng 3</option>
                      <option value={4}>Hạng 4</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="game-status" className="field-label">
                      Trạng thái hoạt động
                    </label>
                    <select
                      id="game-status"
                      value={gameForm.status}
                      onChange={(e) => setGameForm({ ...gameForm, status: e.target.value as GameItem['status'] })}
                      className="field-input"
                    >
                      <option value="OPEN">Đang mở cửa</option>
                      <option value="MAINTENANCE">Đang bảo trì</option>
                      <option value="FULL">Tạm quá tải</option>
                    </select>
                  </div>
                  <Field
                    label="Chiều cao tối thiểu (cm)"
                    type="number"
                    min={0}
                    value={gameForm.minHeightCm}
                    onChange={(e) => setGameForm({ ...gameForm, minHeightCm: Number(e.target.value) })}
                    className="tabular"
                  />
                </div>
                <div>
                  <label htmlFor="game-desc" className="field-label">
                    Mô tả ngắn
                  </label>
                  <textarea
                    id="game-desc"
                    rows={2}
                    value={gameForm.description}
                    onChange={(e) => setGameForm({ ...gameForm, description: e.target.value })}
                    className={textarea}
                  />
                </div>
                <Button type="submit" variant="primary" block>
                  {editingGameId ? 'Lưu cập nhật trò chơi' : 'Thêm trò chơi mới'}
                </Button>
              </form>
            </Panel>
          </div>

          <div className="xl:col-span-7">
            <Panel title={`Danh sách trò chơi (${games.length})`} flush>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 border-b border-slate-100 bg-slate-50/50">
                      <th scope="col" className={th}>Trò chơi</th>
                      <th scope="col" className={th}>Phân khu</th>
                      <th scope="col" className={`${th} text-right`}>Giá niêm yết</th>
                      <th scope="col" className={th}>Trạng thái</th>
                      <th scope="col" className={th}>
                        <span className="sr-only">Thao tác</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {games.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50/60">
                        <td className={`${td} text-ink`}>
                          <div className="font-bold">{g.name}</div>
                          <div className="text-xs text-slate-500">
                            Hạng ≥ {g.minTier} · Cao ≥ {g.minHeightCm} cm · +{g.rewardPoints} điểm
                          </div>
                        </td>
                        <td className={`${td} text-slate-600 whitespace-nowrap`}>
                          <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-xs font-semibold">
                            {zoneLabel(g.zone)}
                          </span>
                        </td>
                        <td className={`${td} text-right font-bold tabular text-ink whitespace-nowrap`}>
                          {g.price.toLocaleString('vi-VN')} ₫
                        </td>
                        <td className={td}>
                          <StatusBadge
                            tone={g.status === 'OPEN' ? 'ok' : g.status === 'MAINTENANCE' ? 'warn' : 'error'}
                          >
                            {gameStatusLabel(g.status)}
                          </StatusBadge>
                        </td>
                        <td className={td}>
                          <RowActions
                            name={g.name}
                            onEdit={() => handleEditGame(g)}
                            onDelete={() => handleDeleteGame(g.id)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {section === 'packages' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5">
            <Panel
              title={editingPkgId ? 'Chỉnh sửa gói vé' : 'Tạo gói vé / Hạng thẻ mới'}
              icon={<Award className="w-5 h-5" />}
              iconTone="amber"
              actions={
                editingPkgId && (
                  <Button size="sm" onClick={resetPkgForm}>
                    Huỷ sửa
                  </Button>
                )
              }
            >
              <form onSubmit={handleSubmitPkg} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    label="Tên gói vé"
                    required
                    placeholder="Summer Family Pass"
                    value={pkgForm.name}
                    onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
                  />
                  <div>
                    <label htmlFor="pkg-tier" className="field-label">
                      Cấp hạng thẻ
                    </label>
                    <select
                      id="pkg-tier"
                      value={pkgForm.tier}
                      onChange={(e) => setPkgForm({ ...pkgForm, tier: Number(e.target.value) as CardTierCode })}
                      className="field-input"
                    >
                      <option value={1}>1 · Standard</option>
                      <option value={2}>2 · Silver</option>
                      <option value={3}>3 · Gold VIP</option>
                      <option value={4}>4 · Unlimited Royal</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Field
                    label="Giá gói (₫)"
                    type="number"
                    min={0}
                    step={10000}
                    value={pkgForm.price}
                    onChange={(e) => setPkgForm({ ...pkgForm, price: Number(e.target.value) })}
                    className="tabular"
                  />
                  <Field
                    label="Giảm giá (%)"
                    type="number"
                    min={0}
                    max={100}
                    value={pkgForm.discountPercent}
                    onChange={(e) => setPkgForm({ ...pkgForm, discountPercent: Number(e.target.value) })}
                    className="tabular"
                  />
                  <Field
                    label="Hệ số điểm"
                    type="number"
                    step="0.25"
                    min={1}
                    value={pkgForm.pointsMultiplier}
                    onChange={(e) => setPkgForm({ ...pkgForm, pointsMultiplier: Number(e.target.value) })}
                    className="tabular"
                  />
                </div>
                <fieldset>
                  <legend className="field-label">Các phân khu được phép vào</legend>
                  <div className="flex flex-wrap gap-2">
                    {ALL_ZONES.map((z) => {
                      const checked = pkgForm.allowedZones.includes(z);
                      return (
                        <button
                          key={z}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleZoneInPkg(z)}
                          className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-all ${
                            checked
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                          }`}
                        >
                          {zoneLabel(z)}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
                <div>
                  <label htmlFor="pkg-perks" className="field-label">
                    Danh sách đặc quyền (mỗi dòng 1 mục)
                  </label>
                  <textarea
                    id="pkg-perks"
                    rows={3}
                    value={pkgForm.perksText}
                    onChange={(e) => setPkgForm({ ...pkgForm, perksText: e.target.value })}
                    className={textarea}
                  />
                </div>
                <Button type="submit" variant="primary" block>
                  {editingPkgId ? 'Lưu cập nhật gói vé' : 'Tạo gói vé mới'}
                </Button>
              </form>
            </Panel>
          </div>

          <div className="xl:col-span-7">
            <Panel title={`Danh mục gói vé (${packages.length})`} flush>
              <ul className="divide-y divide-slate-100">
                {packages.map((p) => {
                  const tierMeta = TIER_BADGE[p.tier] || TIER_BADGE[1];
                  return (
                    <li key={p.id} className="px-6 py-4 flex items-start justify-between gap-4 hover:bg-slate-50/60">
                      <div className="min-w-0 text-sm">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-base font-bold text-ink">{p.name}</span>
                          <span className={`px-2 py-0.5 rounded-full border text-xs font-semibold ${tierMeta.cls}`}>
                            Hạng {p.tier}
                          </span>
                          <span className="font-bold text-indigo-700 tabular">
                            {p.price.toLocaleString('vi-VN')} ₫
                          </span>
                        </div>
                        <p className="mt-1 text-xs sm:text-sm text-slate-600">
                          Giảm <strong>{p.discountPercent}%</strong> vé trò chơi · Nhân điểm{' '}
                          <strong>×{p.pointsMultiplier}</strong> · Khu vực: {p.allowedZones.map(zoneLabel).join(', ')}
                        </p>
                        {p.perks.length > 0 && (
                          <p className="mt-1 text-xs text-slate-500">{p.perks.join(' • ')}</p>
                        )}
                      </div>
                      <RowActions
                        name={p.name}
                        onEdit={() => handleEditPkg(p)}
                        onDelete={() => handleDeletePkg(p.id)}
                      />
                    </li>
                  );
                })}
              </ul>
            </Panel>
          </div>
        </div>
      )}

      {section === 'gifts' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5">
            <Panel
              title={editingGiftId ? 'Chỉnh sửa quà tặng' : 'Thêm quà tặng vào kho'}
              icon={<Gift className="w-5 h-5" />}
              iconTone="amber"
              actions={
                editingGiftId && (
                  <Button size="sm" onClick={resetGiftForm}>
                    Huỷ sửa
                  </Button>
                )
              }
            >
              <form onSubmit={handleSubmitGift} className="space-y-4">
                <Field
                  label="Tên phần quà"
                  required
                  value={giftForm.name}
                  onChange={(e) => setGiftForm({ ...giftForm, name: e.target.value })}
                />
                <div className="grid grid-cols-3 gap-3">
                  <Field
                    label="Danh mục"
                    value={giftForm.category}
                    onChange={(e) => setGiftForm({ ...giftForm, category: e.target.value })}
                  />
                  <Field
                    label="Điểm quy đổi"
                    type="number"
                    min={10}
                    step={50}
                    value={giftForm.pointsCost}
                    onChange={(e) => setGiftForm({ ...giftForm, pointsCost: Number(e.target.value) })}
                    className="tabular"
                  />
                  <Field
                    label="Số lượng kho"
                    type="number"
                    min={0}
                    value={giftForm.stock}
                    onChange={(e) => setGiftForm({ ...giftForm, stock: Number(e.target.value) })}
                    className="tabular"
                  />
                </div>
                <div>
                  <label htmlFor="gift-desc" className="field-label">
                    Mô tả chi tiết
                  </label>
                  <textarea
                    id="gift-desc"
                    rows={2}
                    value={giftForm.description}
                    onChange={(e) => setGiftForm({ ...giftForm, description: e.target.value })}
                    className={textarea}
                  />
                </div>
                <Button type="submit" variant="primary" block>
                  {editingGiftId ? 'Lưu cập nhật phần quà' : 'Thêm quà vào kho'}
                </Button>
              </form>
            </Panel>
          </div>

          <div className="xl:col-span-7">
            <Panel title={`Kho quà đổi thưởng (${gifts.length})`} flush>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 border-b border-slate-100 bg-slate-50/50">
                      <th scope="col" className={th}>Quà tặng</th>
                      <th scope="col" className={`${th} text-right`}>Điểm đổi</th>
                      <th scope="col" className={`${th} text-right`}>Tồn kho</th>
                      <th scope="col" className={th}>
                        <span className="sr-only">Thao tác</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gifts.map((g) => (
                      <tr key={g.id} className="hover:bg-slate-50/60">
                        <td className={`${td} text-ink`}>
                          <div className="font-bold">{g.name}</div>
                          <div className="text-xs text-slate-500">{g.description}</div>
                        </td>
                        <td className={`${td} text-right font-bold text-amber-700 tabular`}>
                          {g.pointsCost.toLocaleString('vi-VN')} điểm
                        </td>
                        <td className={`${td} text-right tabular`}>
                          <StatusBadge tone={g.stock > 0 ? 'ok' : 'error'}>{g.stock} món</StatusBadge>
                        </td>
                        <td className={td}>
                          <RowActions
                            name={g.name}
                            onEdit={() => handleEditGift(g)}
                            onDelete={() => handleDeleteGift(g.id)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {section === 'card-admin' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          <Panel
            title="Cứu hộ mở khoá thẻ bằng mã PUK"
            description="Chọn 1 trong 2 phương án: chỉ khôi phục lại số lượt nhập cho PIN cũ, hoặc đặt lại mã PIN mới."
            icon={<Unlock className="w-5 h-5" />}
            iconTone="amber"
          >
            <div className="space-y-4">
              <div>
                <div className="field-label">Phương án mở khoá</div>
                <div className="grid grid-cols-1 gap-2.5" role="radiogroup" aria-label="Phương án mở khoá">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={unblockMode === 'TRIES_ONLY'}
                    onClick={() => setUnblockMode('TRIES_ONLY')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      unblockMode === 'TRIES_ONLY'
                        ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/15 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-indigo-300'
                    }`}
                  >
                    <div className="text-sm font-bold text-ink">1. Chỉ reset số lần nhập (3/3)</div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Giữ nguyên mã PIN cũ của thẻ, chỉ mở khoá bộ đếm lượt thử sai.
                    </p>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={unblockMode === 'RESET_PIN'}
                    onClick={() => setUnblockMode('RESET_PIN')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      unblockMode === 'RESET_PIN'
                        ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-600/15 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-indigo-300'
                    }`}
                  >
                    <div className="text-sm font-bold text-ink">2. Reset lại mật khẩu PIN mới</div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Đặt mã PIN mới khi khách quên PIN cũ và bọc lại khoá AES-128.
                    </p>
                  </button>
                </div>
              </div>

              <Field
                label="Mã PUK quản trị"
                maxLength={8}
                leftIcon={<Lock className="w-4 h-4" />}
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                hint="Mặc định trên thẻ: 99999999."
                className="font-mono"
              />

              {unblockMode === 'RESET_PIN' && (
                <Field
                  label="Mã PIN mới đặt lại cho khách"
                  inputMode="numeric"
                  maxLength={8}
                  leftIcon={<KeyRound className="w-4 h-4" />}
                  value={resetNewPin}
                  onChange={(e) => setResetNewPin(e.target.value)}
                  hint="4 đến 8 chữ số — khoá dữ liệu AES-128 tự động bọc lại sang PIN mới."
                  className="font-mono"
                />
              )}

              <Button variant="primary" block onClick={handleAdminUnblockCard} icon={<Unlock className="w-4 h-4" />}>
                {unblockMode === 'TRIES_ONLY'
                  ? 'Khôi phục 3/3 lượt nhập (Giữ PIN cũ)'
                  : 'Mở khoá & Đặt lại PIN mới'}
              </Button>
            </div>
          </Panel>

          <Panel
            title="Thu hồi & Xoá trắng phôi thẻ"
            description="Xoá sạch toàn bộ 128 byte EEPROM, khoá AES-128 và cặp khoá RSA-1024 để tái sử dụng phôi thẻ cho khách mới."
            icon={<ShieldAlert className="w-5 h-5" />}
            iconTone="rose"
          >
            <div className="space-y-4">
              <Field
                label="Xác nhận mã PUK quản trị"
                maxLength={8}
                leftIcon={<Lock className="w-4 h-4" />}
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                hint="Thao tác này đưa thẻ về trạng thái phôi trắng xuất xưởng."
                className="font-mono"
              />
              <Button variant="danger" onClick={handleAdminFactoryReset} icon={<Trash2 className="w-4 h-4" />}>
                Xoá trắng & Thu hồi thẻ
              </Button>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
};

const RowActions: React.FC<{ onEdit: () => void; onDelete: () => void; name: string }> = ({
  onEdit,
  onDelete,
  name,
}) => (
  <div className="flex items-center justify-end gap-1">
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Sửa ${name}`}
      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
    >
      <Pencil className="w-4 h-4" />
    </button>
    <button
      type="button"
      onClick={onDelete}
      aria-label={`Xoá ${name}`}
      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
    >
      <Trash2 className="w-4 h-4" />
    </button>
  </div>
);

function zoneLabel(z: string) {
  const map: Record<string, string> = {
    FAMILY: 'Gia đình',
    ADVENTURE: 'Phiêu lưu',
    THRILL: 'Cảm giác mạnh',
    CYBER: 'Đấu trường Cyber',
    WATER: 'Công viên nước',
    VIP_ONLY: 'Đặc quyền VIP',
  };
  return map[z] || z;
}
