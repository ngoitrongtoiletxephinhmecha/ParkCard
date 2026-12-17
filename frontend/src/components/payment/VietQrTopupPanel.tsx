import { useEffect, useState } from 'react';
import { useCardContext } from '../../context/CardContext';
import { api } from '../../services/api';
import type { PaymentOrder } from '../../types/parksmart';
import { Button, Field, Panel } from '../ui';

const money = (n: number) => n.toLocaleString('vi-VN') + ' ₫';

export function VietQrTopupPanel({ cardId }: { cardId: string }) {
  const { setUnlockedCard, notify, refreshReaderAndLogs } = useCardContext();
  const [code, setCode] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [paused, setPaused] = useState(false);
  const [order, setOrder] = useState<PaymentOrder>();
  const [amount, setAmount] = useState(2000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  const done = order?.status === 'CREDITED';
  const expired = order?.status === 'EXPIRED';
  const pending = order?.status === 'PENDING';
  const seconds = order ? Math.max(0, Math.ceil((Date.parse(order.expiresAt) - now) / 1000)) : 0;

  useEffect(() => {
    let current = true;
    api
      .currentOrder()
      .then(({ data }) => {
        if (!current) return;
        if (data?.cardId === cardId) {
          setOrder(data);
          setCode(data.orderCode);
        }
        setRestoring(false);
      })
      .catch((err) => {
        if (current) setError(err.message);
      });
    return () => {
      current = false;
    };
  }, [cardId]);

  useEffect(() => {
    if (!code || done || expired || paused) return;
    let cancelled = false;
    let timer: number;
    const clock = window.setInterval(() => setNow(Date.now()), 1000);
    const poll = async () => {
      let writing = false;
      try {
        const { data } = await api.orderStatus(code);
        if (cancelled) return;
        setOrder(data);
        setError('');
        if (data.status === 'PAID' || data.status === 'CREDITED') {
          writing = true;
          const result = await api.creditOrder(code);
          if (cancelled) return;
          setUnlockedCard(result.data);
          setOrder({ ...data, status: 'CREDITED' });
          notify(
            'success',
            'Đã nạp ' + money(data.amount),
            'Số dư mới ' + money(result.data.profile.balance),
          );
          await refreshReaderAndLogs(false);
          return;
        }
      } catch (e) {
        if (cancelled) return;
        setError((e as Error).message);
        // A failing terminal PUK must never consume the remaining attempts on a timer.
        if (writing) {
          setPaused(true);
          return;
        }
      }
      if (!cancelled) timer = window.setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      cancelled = true;
      clearInterval(clock);
      clearTimeout(timer);
    };
  }, [code, done, expired, paused]);

  const invalid = !Number.isInteger(amount) || amount < 2000 || amount > 20000000;
  return (
    <Panel
      title="Nạp tiền bằng VietQR"
      description="Giữ thẻ trong đầu đọc cho đến khi số dư được cập nhật."
    >
      <div className="space-y-5">
        <ol className="grid grid-cols-3 gap-2 text-xs font-medium">
          {['Tạo mã', 'Chuyển khoản', 'Ghi lên thẻ'].map((label, i) => (
            <li
              key={label}
              className={
                'border-t-2 pt-2 ' +
                (i <= (!order ? 0 : pending ? 1 : 2)
                  ? 'border-blue-600 text-blue-700'
                  : 'border-line text-stone-400')
              }
            >
              {i + 1}. {label}
            </li>
          ))}
        </ol>
        {restoring ? (
          <p role="status" className="text-sm">
            Đang tìm đơn nạp của thẻ…
          </p>
        ) : !code ? (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (invalid || busy) return;
              setBusy(true);
              setError('');
              try {
                const { data } = await api.createOrder(amount);
                setOrder(data);
                setNow(Date.now());
                setCode(data.orderCode);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="flex flex-wrap gap-2">
              {[2000, 5000, 10000, 50000, 200000].map((n) => (
                <Button
                  key={n}
                  size="sm"
                  type="button"
                  variant={amount === n ? 'primary' : 'secondary'}
                  onClick={() => setAmount(n)}
                >
                  {money(n)}
                </Button>
              ))}
            </div>
            <Field
              type="number"
              required
              min={2000}
              max={20000000}
              label="Số tiền nạp (₫)"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              error={invalid ? 'Nhập số nguyên từ 2.000 đến 20.000.000 ₫.' : undefined}
            />
            <Button type="submit" variant="primary" disabled={invalid} loading={busy}>
              Tạo mã VietQR
            </Button>
          </form>
        ) : order ? (
          <>
            {pending && seconds > 0 && (
              <div className="flex flex-wrap items-center gap-5">
                <img
                  src={order.qrUrl}
                  referrerPolicy="no-referrer"
                  alt="Mã chuyển khoản VietQR"
                  className="w-52 max-w-full rounded-xl border border-line"
                />
                <div className="space-y-2 text-sm">
                  <strong className="text-xl">{money(order.amount)}</strong>
                  <p>{order.accountName}</p>
                  <p>
                    {order.bankCode} · {order.accountNo}
                  </p>
                  <p>
                    Nội dung <strong className="font-mono">{order.transferContent}</strong>
                  </p>
                  <p className="text-stone-500">
                    Còn {Math.floor(seconds / 60)} phút {seconds % 60} giây
                  </p>
                </div>
              </div>
            )}
            <p role="status" className="text-sm">
              {done
                ? 'Đã ghi ' + money(order.amount) + ' vào thẻ.'
                : expired
                  ? 'Mã đã hết hạn. Liên hệ quầy nếu bạn đã chuyển tiền.'
                  : pending
                    ? 'Đang chờ ngân hàng xác nhận. Chỉ chuyển một lần.'
                    : 'Đã nhận tiền. Đang đối soát thẻ, vui lòng không chuyển lại.'}
            </p>
            <p className="text-xs text-stone-500">
              {order.provider} · {code}
            </p>
            {(done || expired) && (
              <Button
                onClick={() => {
                  setOrder(undefined);
                  setCode(null);
                }}
              >
                Tạo giao dịch mới
              </Button>
            )}
          </>
        ) : (
          <p>Đang kiểm tra đơn {code}…</p>
        )}
        {paused && <Button onClick={() => setPaused(false)}>Kiểm tra lại đơn đã thanh toán</Button>}
        {restoring && error && <Button onClick={() => window.location.reload()}>Tải lại</Button>}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </Panel>
  );
}
