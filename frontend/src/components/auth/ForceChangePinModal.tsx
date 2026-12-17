import { useState } from 'react';
import { useCardContext } from '../../context/CardContext';
import { Button, Field } from '../ui';

export function ForceChangePinModal() {
  const { finishFirstPin, logoutSession, authSession } = useCardContext();
  const [oldPin, old] = useState('');
  const [newPin, change] = useState('');
  const [confirm, repeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const invalid =
    newPin && oldPin === newPin
      ? 'PIN mới phải khác PIN hiện tại.'
      : confirm && newPin !== confirm
        ? 'Hai lần nhập PIN mới chưa khớp.'
        : '';
  const props = {
    type: 'password',
    inputMode: 'numeric' as const,
    required: true,
    maxLength: 8,
    pattern: '[0-9]{4,8}',
  };
  return (
    <main className="min-h-screen grid place-items-center bg-stone-100 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-title"
        className="w-full max-w-sm rounded-2xl border border-line bg-white shadow-sm p-6 space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (invalid || busy) return;
          setBusy(true);
          try {
            await finishFirstPin(oldPin, newPin);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div>
          <div className="text-xs font-mono text-stone-500">{authSession?.cardId}</div>
          <h1 className="text-xl font-semibold mt-2" id="change-title">
            Đổi PIN để sử dụng thẻ
          </h1>
          <p className="text-sm text-stone-600 mt-2">
            Chọn mã mới gồm 4 đến 8 chữ số. Số dư và ảnh trên thẻ được giữ nguyên.
          </p>
        </div>
        <Field
          {...props}
          autoFocus
          label="PIN hiện tại"
          value={oldPin}
          onChange={(e) => old(e.target.value)}
        />
        <Field {...props} label="PIN mới" value={newPin} onChange={(e) => change(e.target.value)} />
        <Field
          {...props}
          label="Nhập lại PIN mới"
          value={confirm}
          onChange={(e) => repeat(e.target.value)}
          error={invalid || error}
        />
        <div className="flex justify-between">
          <Button type="button" disabled={busy} onClick={logoutSession}>
            Đăng xuất
          </Button>
          <Button variant="primary" type="submit" loading={busy} disabled={!!invalid}>
            Đổi PIN
          </Button>
        </div>
      </form>
    </main>
  );
}
