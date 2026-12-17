import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import type { PaymentOrder } from '../../types/parksmart';
import { Button, Panel } from '../ui';

const labels = {
  PENDING: 'Chờ chuyển khoản',
  PAID: 'Chờ ghi thẻ',
  CREDITING: 'Đang đối soát',
  CREDITED: 'Đã ghi thẻ',
  EXPIRED: 'Hết hạn',
};

export function PaymentOrdersPanel({ txCounter }: { txCounter?: number }) {
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    api
      .orders()
      .then(({ data }) => {
        if (active) {
          setOrders(data);
          setError('');
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [txCounter, refresh]);
  return (
    <Panel
      title="Đối soát VietQR"
      description="Các đơn nạp gần nhất tại quầy"
      actions={
        <Button size="sm" onClick={() => setRefresh((n) => n + 1)}>
          Làm mới
        </Button>
      }
    >
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {!orders.length && !error && <p className="text-sm text-stone-500">Chưa có đơn nạp.</p>}
      <ul className="max-h-80 divide-y divide-line overflow-auto text-sm">
        {orders.map((order) => {
          const expired = order.status === 'PENDING' && Date.parse(order.expiresAt) <= Date.now();
          return (
            <li key={order.orderCode} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-mono text-xs">{order.cardId}</p>
                <p>
                  {order.transferContent} · {order.provider}
                </p>
                <p className="text-xs text-stone-500">
                  {new Date(order.createdAt).toLocaleString('vi-VN')}{' '}
                  {order.bankTxId && ' · ' + order.bankTxId}
                </p>
              </div>
              <div className="text-right">
                <strong>{order.amount.toLocaleString('vi-VN')} ₫</strong>
                <p className={order.status === 'CREDITED' ? 'text-emerald-700' : 'text-stone-600'}>
                  {labels[expired ? 'EXPIRED' : order.status]}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
