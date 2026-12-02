import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import { GameItem, GameTapLog, TicketPackageItem } from '../types/parksmart';
import { useCardContext } from '../context/CardContext';
import { Button, Dot, Field, PageHeader, Panel } from '../components/ui';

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
        res.allowed ? 'Được vào trò chơi' : 'Bị từ chối tại cổng',
        res.log.reason
      );
    } catch (err: any) {
      notify('error', 'Máy quẹt không phản hồi', err?.message);
    } finally {
      setBusy(false);
    }
  };

  const selectedGame = games.find((g) => g.id === selectedGameId);
  const myTier = unlockedCard?.profile.tier;

  return (
    <div>
      <PageHeader
        title={isAdmin ? 'Cổng trò chơi' : 'Trò chơi'}
        description={
          isAdmin
            ? 'Mô phỏng máy quẹt: kiểm tra hạng vé, khu được vào, chiết khấu và trừ ví.'
            : 'Chọn trò chơi và chạm thẻ. Giảm giá theo hạng thẻ được áp dụng tự động.'
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5">
          <Panel
            title={isAdmin ? 'Máy quẹt POS-01' : 'Chạm thẻ vào cổng'}
            description={isAdmin ? 'Turnstile tại cửa trò chơi.' : undefined}
          >
            <div className="space-y-4">
              {isAdmin && (
                <div className="segmented" role="group" aria-label="Nguồn thẻ">
                  {(
                    [
                      ['REAL_CARD', 'Thẻ đang cắm'],
                      ['SAMPLE_CARD', 'Khách mẫu'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={tapSource === id}
                      onClick={() => setTapSource(id)}
                      className={`px-3 rounded-md text-xs font-medium transition-colors ${
                        tapSource === id ? 'bg-ink text-white' : 'text-stone-600 hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {isAdmin && tapSource === 'SAMPLE_CARD' ? (
                <div>
                  <label htmlFor="sample-card" className="field-label">
                    Thẻ khách mẫu
                  </label>
                  <select
                    id="sample-card"
                    value={sampleCardId}
                    onChange={(e) => setSampleCardId(e.target.value)}
                    className="field-input"
                  >
                    {sampleVisitors.map((v) => (
                      <option key={v.cardId} value={v.cardId}>
                        {v.cardId} · {v.fullName} · hạng {v.tier} · {v.balance.toLocaleString('vi-VN')} ₫
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <dl className="divide-y divide-line border-y border-line text-sm">
                    <div className="flex items-center justify-between gap-4 py-3">
                      <dt className="text-stone-500">Thẻ</dt>
                      <dd className="font-mono text-ink">
                        {unlockedCard?.profile.cardId || reader?.publicPeek?.cardId || 'Chưa nhận diện'}
                      </dd>
                    </div>
                    {unlockedCard && (
                      <div className="flex items-center justify-between gap-4 py-3">
                        <dt className="text-stone-500">Số dư</dt>
                        <dd className="text-ink tabular">{unlockedCard.profile.balance.toLocaleString('vi-VN')} ₫</dd>
                      </div>
                    )}
                  </dl>
                  {!reader?.cardStatus?.pinValidated && (
                    <Field
                      label="Mã PIN"
                      type="password"
                      inputMode="numeric"
                      maxLength={8}
                      value={pinForTap}
                      onChange={(e) => setPinForTap(e.target.value)}
                      hint="Cần để trừ tiền trong ví trên thẻ."
                      className="font-mono"
                    />
                  )}
                </>
              )}

              <div>
                <label htmlFor="game-select" className="field-label">
                  Trò chơi
                </label>
                <select
                  id="game-select"
                  value={selectedGameId}
                  onChange={(e) => setSelectedGameId(e.target.value)}
                  className="field-input"
                >
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} · {g.price.toLocaleString('vi-VN')} ₫
                    </option>
                  ))}
                </select>
              </div>

              {selectedGame && (
                <div className="text-sm">
                  <p className="text-stone-600">{selectedGame.description}</p>
                  <dl className="mt-3 grid grid-cols-3 gap-4">
                    <div>
                      <dt className="text-xs text-stone-500">Giá</dt>
                      <dd className="text-ink tabular">{selectedGame.price.toLocaleString('vi-VN')} ₫</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500">Điểm thưởng</dt>
                      <dd className="text-ink tabular">+{selectedGame.rewardPoints}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-stone-500">Hạng tối thiểu</dt>
                      <dd className="text-ink">
                        {selectedGame.minTier} · {selectedGame.zoneName}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              <Button variant="primary" block loading={busy} onClick={handleTap}>
                Chạm thẻ
              </Button>

              {lastTapResult && (
                <div
                  role="status"
                  className={`px-4 py-3 rounded-lg border text-sm ${
                    lastTapResult.allowed ? 'border-line bg-white' : 'border-line bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 font-medium text-ink">
                      <Dot tone={lastTapResult.allowed ? 'ok' : 'error'} />
                      {lastTapResult.allowed ? 'Được vào' : 'Bị từ chối'}
                    </span>
                    <span className="font-mono text-xs text-stone-500">{lastTapResult.cardId}</span>
                  </div>
                  <p className="mt-1 text-stone-600">{lastTapResult.reason}</p>
                  {lastTapResult.allowed && (
                    <p className="mt-2 text-ink tabular">
                      Trừ {lastTapResult.chargedAmount.toLocaleString('vi-VN')} ₫ · +{lastTapResult.pointsEarned} điểm · còn{' '}
                      {lastTapResult.balanceAfter.toLocaleString('vi-VN')} ₫
                    </p>
                  )}
                </div>
              )}
            </div>
          </Panel>
        </div>

        <div className="xl:col-span-7 space-y-6">
          <Panel title="Quyền theo hạng thẻ" flush>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-stone-500 border-b border-line">
                    <th scope="col" className="font-medium px-6 py-3">Hạng</th>
                    <th scope="col" className="font-medium px-3 py-3 text-right whitespace-nowrap">Giảm giá</th>
                    <th scope="col" className="font-medium px-3 py-3 text-right whitespace-nowrap">Hệ số điểm</th>
                    <th scope="col" className="font-medium px-6 py-3">Khu được vào</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {packages.map((pkg) => {
                    const isMine = myTier === pkg.tier;
                    return (
                      <tr key={pkg.id} className={isMine ? 'bg-action-soft' : ''}>
                        <td className="px-6 py-3 text-ink">
                          <div className="font-medium whitespace-nowrap">{pkg.name}</div>
                          <div className="text-xs text-stone-500 whitespace-nowrap">
                            Hạng {pkg.tier}
                            {isMine && ' · thẻ của bạn'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right tabular text-ink">{pkg.discountPercent}%</td>
                        <td className="px-3 py-3 text-right tabular text-ink">×{pkg.pointsMultiplier}</td>
                        <td className="px-6 py-3 text-stone-600">{pkg.allowedZones.map(zoneName).join(', ')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title={isAdmin ? 'Nhật ký quẹt thẻ' : 'Lượt chơi của tôi'} flush>
            {tapLogs.length === 0 ? (
              <p className="px-6 py-8 text-sm text-stone-500 text-center">Chưa có lượt quẹt nào.</p>
            ) : (
              <ul className="divide-y divide-line max-h-96 overflow-y-auto">
                {tapLogs.map((log) => (
                  <li key={log.id} className="px-6 py-3 flex items-start justify-between gap-4 text-sm">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-ink">
                        <Dot tone={log.allowed ? 'ok' : 'error'} />
                        <span className="font-medium truncate">{log.gameName}</span>
                      </div>
                      <p className="mt-1 text-stone-500">
                        {log.memberName} · <span className="font-mono">{log.cardId}</span> · {log.reason}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      {log.allowed && (
                        <div className="text-ink tabular">−{log.chargedAmount.toLocaleString('vi-VN')} ₫</div>
                      )}
                      <div className="text-xs text-stone-500 tabular">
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

function zoneName(z: string) {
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
