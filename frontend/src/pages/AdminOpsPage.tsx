import React, { useEffect, useState } from 'react';
import { Pencil, Trash2, RefreshCw } from 'lucide-react';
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
import { Button, Dot, Field, PageHeader, Panel, Stat, Tabs, TabItem } from '../components/ui';
import type { Tone } from '../components/ui/StatusBadge';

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
      notify('error', 'Chưa tải được dữ liệu quản trị', err?.message);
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
    try {
      const res = await api.unblockPin(adminKey, resetNewPin.trim() || undefined);
      await refreshReaderAndLogs(false);
      notify('success', res.message);
    } catch (err: any) {
      notify('error', 'Chưa mở khoá được thẻ', err?.message);
    }
  };

  const tabs: TabItem<AdminSection>[] = [
    { id: 'ledger', label: 'Sổ cái' },
    { id: 'games', label: 'Trò chơi' },
    { id: 'packages', label: 'Gói vé' },
    { id: 'gifts', label: 'Kho quà' },
    { id: 'card-admin', label: 'Bảo trì thẻ' },
  ];

  const syncTone = (s: string): Tone => (s === 'COMMITTED' ? 'ok' : s === 'ROLLED_BACK' ? 'warn' : 'error');
  const syncLabel = (s: string) =>
    s === 'COMMITTED' ? 'Đã ghi' : s === 'ROLLED_BACK' ? 'Đã rollback' : s === 'DENIED' ? 'Từ chối' : s;
  const gameStatusLabel = (s: string) => (s === 'OPEN' ? 'Đang mở' : s === 'MAINTENANCE' ? 'Bảo trì' : 'Quá tải');
  const textarea = 'field-input h-auto py-2 resize-y';
  const th = 'font-medium px-3 py-3 first:pl-6 last:pr-6';
  const td = 'px-3 py-3 first:pl-6 last:pr-6';

  return (
    <div>
      <PageHeader
        title="Vận hành"
        description="Dữ liệu SQLite đồng bộ hai pha với thẻ: thành viên, giao dịch, danh mục trò chơi, gói vé và quà."
        actions={
          <Button onClick={loadDashboard} icon={<RefreshCw className="w-4 h-4" />}>
            Tải lại
          </Button>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4 mb-8">
        <Stat label="Thẻ trong CSDL" value={stats.totalMembers} />
        <Stat label="Trò chơi đang mở" value={`${stats.openGames}/${stats.totalGames}`} />
        <Stat label="Doanh thu quẹt thẻ" value={`${stats.totalRevenueTap.toLocaleString('vi-VN')} ₫`} />
        <Stat label="Lượt check-in" value={stats.activeCheckIns} />
        <Stat label="Giao dịch rollback" value={stats.rolledBackCount} />
      </div>

      <Tabs items={tabs} value={section} onChange={setSection} label="Mục quản trị" />

      {section === 'ledger' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5">
            <Panel title={`Thành viên (${members.length})`} description="Bảng CardMember" flush>
              <ul className="divide-y divide-line max-h-[520px] overflow-y-auto">
                {members.map((m) => (
                  <li key={m.id} className="px-6 py-3 text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium text-ink truncate">{m.fullName}</span>
                      <span className="font-mono text-xs text-stone-500 shrink-0">
                        {m.cardId}
                        {m.slotId ? ` · ${m.slotId}` : ''}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 text-stone-500">
                      <span className="tabular text-ink">{m.balance.toLocaleString('vi-VN')} ₫</span>
                      <span className="tabular">{m.points.toLocaleString('vi-VN')} điểm</span>
                      <span className="font-mono text-xs">Tx#{m.txCounter} · CRC {m.lastSyncedCrc}</span>
                    </div>
                    {m.keyFingerprint && (
                      <div className="mt-1 font-mono text-xs text-stone-400 truncate" title={m.keyFingerprint}>
                        RSA {m.keyFingerprint}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <div className="xl:col-span-7">
            <Panel
              title="Giao dịch gần đây"
              description={`Bảng CardTransaction · ${transactions.length} bản ghi`}
              flush
            >
              <ul className="divide-y divide-line max-h-[520px] overflow-y-auto">
                {transactions.map((tx) => (
                  <li key={tx.id} className="px-6 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 text-ink">
                        <Dot tone={syncTone(tx.syncStatus)} />
                        <span className="font-medium">{syncLabel(tx.syncStatus)}</span>
                        <span className="font-mono text-xs text-stone-500">{tx.type}</span>
                        <span className="truncate">{tx.memberName}</span>
                      </div>
                      <span className="font-mono text-xs text-stone-500">
                        Tx#{tx.cardTxCounter} · {new Date(tx.createdAt).toLocaleTimeString('vi-VN')}
                      </span>
                    </div>
                    <p className="mt-1 text-stone-500">{tx.reason}</p>
                    <p className="mt-1 text-ink tabular">
                      {tx.balanceBefore.toLocaleString('vi-VN')} ₫ → {tx.balanceAfter.toLocaleString('vi-VN')} ₫
                      {tx.pointsDelta !== 0 && (
                        <span className="text-stone-500">
                          {' '}
                          · {tx.pointsDelta > 0 ? `+${tx.pointsDelta}` : tx.pointsDelta} điểm
                        </span>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}

      {section === 'games' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5">
            <Panel
              title={editingGameId ? 'Sửa trò chơi' : 'Thêm trò chơi'}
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
                    label="Mã"
                    required
                    placeholder="LASER-ARENA"
                    value={gameForm.code}
                    onChange={(e) => setGameForm({ ...gameForm, code: e.target.value })}
                    className="font-mono"
                  />
                  <div>
                    <label htmlFor="game-zone" className="field-label">
                      Khu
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
                <div className="grid grid-cols-3 gap-4">
                  <Field
                    label="Giá (₫)"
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
                      Trạng thái
                    </label>
                    <select
                      id="game-status"
                      value={gameForm.status}
                      onChange={(e) => setGameForm({ ...gameForm, status: e.target.value as GameItem['status'] })}
                      className="field-input"
                    >
                      <option value="OPEN">Đang mở</option>
                      <option value="MAINTENANCE">Bảo trì</option>
                      <option value="FULL">Quá tải</option>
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
                    Mô tả
                  </label>
                  <textarea
                    id="game-desc"
                    rows={2}
                    value={gameForm.description}
                    onChange={(e) => setGameForm({ ...gameForm, description: e.target.value })}
                    className={textarea}
                  />
                </div>
                <Button type="submit" variant="primary">
                  {editingGameId ? 'Lưu trò chơi' : 'Thêm trò chơi'}
                </Button>
              </form>
            </Panel>
          </div>

          <div className="xl:col-span-7">
            <Panel title={`Trò chơi (${games.length})`} flush>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-stone-500 border-b border-line">
                      <th scope="col" className={th}>Tên</th>
                      <th scope="col" className={th}>Khu</th>
                      <th scope="col" className={`${th} text-right`}>Giá</th>
                      <th scope="col" className={th}>Trạng thái</th>
                      <th scope="col" className={th}><span className="sr-only">Thao tác</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {games.map((g) => (
                      <tr key={g.id}>
                        <td className={`${td} text-ink`}>
                          <div className="font-medium">{g.name}</div>
                          <div className="text-xs text-stone-500">
                            Hạng ≥ {g.minTier} · cao ≥ {g.minHeightCm} cm · +{g.rewardPoints} điểm
                          </div>
                        </td>
                        <td className={`${td} text-stone-600 whitespace-nowrap`}>{zoneLabel(g.zone)}</td>
                        <td className={`${td} text-right tabular text-ink whitespace-nowrap`}>
                          {g.price.toLocaleString('vi-VN')} ₫
                        </td>
                        <td className={td}>
                          <span className="flex items-center gap-2 text-ink whitespace-nowrap">
                            <Dot tone={g.status === 'OPEN' ? 'ok' : 'warn'} />
                            {gameStatusLabel(g.status)}
                          </span>
                        </td>
                        <td className={td}>
                          <RowActions name={g.name} onEdit={() => handleEditGame(g)} onDelete={() => handleDeleteGame(g.id)} />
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
              title={editingPkgId ? 'Sửa gói vé' : 'Tạo gói vé'}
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
                    label="Tên gói"
                    required
                    placeholder="Summer Family Pass"
                    value={pkgForm.name}
                    onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
                  />
                  <div>
                    <label htmlFor="pkg-tier" className="field-label">
                      Hạng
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
                      <option value={4}>4 · Unlimited</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-4">
                  <Field
                    label="Giá (₫)"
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
                  <legend className="field-label">Khu được vào</legend>
                  <div className="flex flex-wrap gap-2">
                    {ALL_ZONES.map((z) => {
                      const checked = pkgForm.allowedZones.includes(z);
                      return (
                        <button
                          key={z}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleZoneInPkg(z)}
                          className={`h-8 px-3 rounded-lg border text-xs font-medium transition-colors ${
                            checked ? 'border-ink bg-ink text-white' : 'border-stone-300 bg-white text-stone-600 hover:text-ink'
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
                    Quyền lợi
                  </label>
                  <textarea
                    id="pkg-perks"
                    rows={3}
                    aria-describedby="pkg-perks-hint"
                    value={pkgForm.perksText}
                    onChange={(e) => setPkgForm({ ...pkgForm, perksText: e.target.value })}
                    className={textarea}
                  />
                  <p id="pkg-perks-hint" className="mt-2 text-xs text-stone-500">
                    Mỗi dòng một quyền lợi.
                  </p>
                </div>
                <Button type="submit" variant="primary">
                  {editingPkgId ? 'Lưu gói vé' : 'Tạo gói vé'}
                </Button>
              </form>
            </Panel>
          </div>

          <div className="xl:col-span-7">
            <Panel title={`Gói vé (${packages.length})`} flush>
              <ul className="divide-y divide-line">
                {packages.map((p) => (
                  <li key={p.id} className="px-6 py-4 flex items-start justify-between gap-4">
                    <div className="min-w-0 text-sm">
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <span className="font-medium text-ink">{p.name}</span>
                        <span className="text-stone-500">hạng {p.tier}</span>
                        <span className="text-ink tabular">{p.price.toLocaleString('vi-VN')} ₫</span>
                      </div>
                      <p className="mt-1 text-stone-500">
                        Giảm {p.discountPercent}% · điểm ×{p.pointsMultiplier} · {p.allowedZones.map(zoneLabel).join(', ')}
                      </p>
                      {p.perks.length > 0 && <p className="mt-1 text-stone-600">{p.perks.join(' · ')}</p>}
                    </div>
                    <RowActions name={p.name} onEdit={() => handleEditPkg(p)} onDelete={() => handleDeletePkg(p.id)} />
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}

      {section === 'gifts' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-5">
            <Panel
              title={editingGiftId ? 'Sửa quà' : 'Thêm quà'}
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
                  label="Tên quà"
                  required
                  value={giftForm.name}
                  onChange={(e) => setGiftForm({ ...giftForm, name: e.target.value })}
                />
                <div className="grid grid-cols-3 gap-4">
                  <Field
                    label="Danh mục"
                    value={giftForm.category}
                    onChange={(e) => setGiftForm({ ...giftForm, category: e.target.value })}
                  />
                  <Field
                    label="Điểm đổi"
                    type="number"
                    min={10}
                    step={50}
                    value={giftForm.pointsCost}
                    onChange={(e) => setGiftForm({ ...giftForm, pointsCost: Number(e.target.value) })}
                    className="tabular"
                  />
                  <Field
                    label="Tồn kho"
                    type="number"
                    min={0}
                    value={giftForm.stock}
                    onChange={(e) => setGiftForm({ ...giftForm, stock: Number(e.target.value) })}
                    className="tabular"
                  />
                </div>
                <div>
                  <label htmlFor="gift-desc" className="field-label">
                    Mô tả
                  </label>
                  <textarea
                    id="gift-desc"
                    rows={2}
                    value={giftForm.description}
                    onChange={(e) => setGiftForm({ ...giftForm, description: e.target.value })}
                    className={textarea}
                  />
                </div>
                <Button type="submit" variant="primary">
                  {editingGiftId ? 'Lưu quà' : 'Thêm quà'}
                </Button>
              </form>
            </Panel>
          </div>

          <div className="xl:col-span-7">
            <Panel title={`Kho quà (${gifts.length})`} flush>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-stone-500 border-b border-line">
                      <th scope="col" className={th}>Quà</th>
                      <th scope="col" className={`${th} text-right`}>Điểm</th>
                      <th scope="col" className={`${th} text-right`}>Tồn kho</th>
                      <th scope="col" className={th}><span className="sr-only">Thao tác</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {gifts.map((g) => (
                      <tr key={g.id}>
                        <td className={`${td} text-ink`}>
                          <div className="font-medium">{g.name}</div>
                          <div className="text-xs text-stone-500">{g.description}</div>
                        </td>
                        <td className={`${td} text-right tabular text-ink`}>{g.pointsCost.toLocaleString('vi-VN')}</td>
                        <td className={`${td} text-right tabular text-ink`}>{g.stock}</td>
                        <td className={td}>
                          <RowActions name={g.name} onEdit={() => handleEditGift(g)} onDelete={() => handleDeleteGift(g.id)} />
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
            title="Mở khoá PIN bằng PUK"
            description="INS 0x26. Xác thực khoá quản trị 8 byte, khôi phục DEK dự phòng và đưa bộ đếm về 3/3."
          >
            <div className="space-y-4">
              <Field
                label="Mã PUK quản trị"
                maxLength={8}
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                className="font-mono"
              />
              <Field
                label="PIN mới cho khách"
                inputMode="numeric"
                maxLength={8}
                value={resetNewPin}
                onChange={(e) => setResetNewPin(e.target.value)}
                hint="4 đến 8 chữ số. Khoá AES được bọc lại theo PIN mới."
                className="font-mono"
              />
              <Button variant="primary" onClick={handleAdminUnblockCard}>
                Mở khoá thẻ
              </Button>
            </div>
          </Panel>

          <Panel
            title="Xoá trắng thẻ"
            description="INS 0x34. Ghi đè 128 byte EEPROM, xoá khoá AES-128 và RSA-1024, đánh dấu thu hồi trong SQLite. Không hoàn tác được."
          >
            <div className="space-y-4">
              <Field
                label="Xác nhận mã PUK"
                maxLength={8}
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                className="font-mono"
              />
              <Button variant="danger" onClick={handleAdminFactoryReset}>
                Xoá trắng thẻ
              </Button>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
};

const RowActions: React.FC<{ onEdit: () => void; onDelete: () => void; name: string }> = ({ onEdit, onDelete, name }) => (
  <div className="flex items-center justify-end gap-1">
    <button
      type="button"
      onClick={onEdit}
      aria-label={`Sửa ${name}`}
      className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:text-ink hover:bg-ground-alt"
    >
      <Pencil className="w-4 h-4" />
    </button>
    <button
      type="button"
      onClick={onDelete}
      aria-label={`Xoá ${name}`}
      className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:text-red-700 hover:bg-red-50"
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
    CYBER: 'Cyber',
    WATER: 'Công viên nước',
    VIP_ONLY: 'VIP',
  };
  return map[z] || z;
}
