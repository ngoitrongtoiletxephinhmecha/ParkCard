import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';
import { CardProvider, useCardContext } from './context/CardContext';
import { Sidebar, NavPageId } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { ApduLogDrawer } from './components/inspector/ApduLogDrawer';
import { CardCustomerPage } from './pages/CardCustomerPage';
import { GameControlPage } from './pages/GameControlPage';
import { VisitorExpPage } from './pages/VisitorExpPage';
import { AdminOpsPage } from './pages/AdminOpsPage';
import { LoginGatewayPage } from './pages/LoginGatewayPage';

const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useCardContext();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 space-y-2 max-w-sm w-full">
      {toasts.map((t) => {
        const styles =
          t.type === 'success'
            ? 'bg-emerald-950/95 border-emerald-500/50 text-emerald-100'
            : t.type === 'error'
            ? 'bg-rose-950/95 border-rose-500/50 text-rose-100'
            : t.type === 'warning'
            ? 'bg-amber-950/95 border-amber-500/50 text-amber-100'
            : 'bg-slate-900/95 border-cyan-500/50 text-cyan-100';

        const Icon =
          t.type === 'success'
            ? CheckCircle2
            : t.type === 'error'
            ? XCircle
            : t.type === 'warning'
            ? AlertTriangle
            : Info;

        return (
          <div
            key={t.id}
            className={`p-3.5 rounded-xl border shadow-xl backdrop-blur-md flex items-start justify-between gap-3 text-xs ${styles}`}
          >
            <div className="flex items-start gap-2.5">
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">{t.title}</div>
                {t.detail && <div className="opacity-85 mt-0.5 leading-snug">{t.detail}</div>}
              </div>
            </div>
            <button onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

const MainShell: React.FC = () => {
  const { authSession, authInitializing } = useCardContext();
  const [activePage, setActivePage] = useState<NavPageId>('card-customer');

  useEffect(() => {
    if (authSession?.role === 'USER' && activePage === 'admin-ops') {
      setActivePage('card-customer');
    }
  }, [authSession, activePage]);

  if (authInitializing) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-sm text-slate-400">
        Đang kiểm tra phiên đăng nhập...
      </div>
    );
  }

  if (!authSession) {
    return (
      <>
        <LoginGatewayPage />
        <ToastContainer />
      </>
    );
  }

  const isAdmin = authSession.role === 'ADMIN';

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100">
      <Sidebar activePage={activePage} onSelectPage={setActivePage} />
      <div className="flex-1 flex flex-col min-w-0">
        <Header />
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activePage === 'card-customer' && <CardCustomerPage />}
          {activePage === 'game-control' && <GameControlPage />}
          {activePage === 'visitor-exp' && <VisitorExpPage />}
          {isAdmin && activePage === 'admin-ops' && <AdminOpsPage />}
        </main>
      </div>
      {isAdmin && <ApduLogDrawer />}
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <CardProvider>
      <MainShell />
    </CardProvider>
  );
}
