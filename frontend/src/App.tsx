import { ForceChangePinModal } from './components/auth/ForceChangePinModal';
import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';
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
    <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 space-y-2.5 sm:w-96" role="status" aria-live="polite">
      {toasts.map((t) => {
        const meta =
          t.type === 'success'
            ? { border: 'border-l-emerald-500', iconBg: 'bg-emerald-50 text-emerald-600', Icon: CheckCircle2 }
            : t.type === 'error'
              ? { border: 'border-l-rose-500', iconBg: 'bg-rose-50 text-rose-600', Icon: XCircle }
              : t.type === 'warning'
                ? { border: 'border-l-amber-500', iconBg: 'bg-amber-50 text-amber-600', Icon: AlertTriangle }
                : { border: 'border-l-indigo-500', iconBg: 'bg-indigo-50 text-indigo-600', Icon: Info };
        const Icon = meta.Icon;
        return (
          <div
            key={t.id}
            className={`panel border-l-4 ${meta.border} shadow-lg flex items-start gap-3 pl-3.5 pr-2 py-3`}
          >
            <span className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${meta.iconBg}`}>
              <Icon className="w-4 h-4" />
            </span>
            <div className="flex-1 min-w-0 py-0.5">
              <div className="text-sm font-semibold text-ink">{t.title}</div>
              {t.detail && <div className="mt-0.5 text-xs text-slate-600">{t.detail}</div>}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Đóng thông báo"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-ink hover:bg-slate-100 shrink-0"
            >
              <X className="w-4 h-4" />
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
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    if (authSession?.role === 'USER' && activePage === 'admin-ops') {
      setActivePage('card-customer');
    }
  }, [authSession, activePage]);

  // Đổi trang hoặc đăng nhập/đăng xuất thì cuộn về đầu, tránh header sticky che phần đầu trang mới
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activePage, authSession?.role]);

  if (authInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center gap-3 text-sm text-stone-500">
        <span className="w-4 h-4 rounded-full border-2 border-action border-t-transparent animate-spin" aria-hidden="true" />
        Đang kiểm tra phiên đăng nhập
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

  if (authSession.role === 'USER' && authSession.mustChangePin) return <ForceChangePinModal />;
  const isAdmin = authSession.role === 'ADMIN';

  return (
    <div className="min-h-screen flex">
      <a href="#main" className="skip-link">
        Bỏ qua tới nội dung chính
      </a>
      <Sidebar activePage={activePage} onSelectPage={setActivePage} open={navOpen} onClose={() => setNavOpen(false)} />
      <div className="flex-1 flex flex-col min-w-0">
        <Header onOpenMenu={() => setNavOpen(true)} />
        <main id="main" tabIndex={-1} className="outline-none flex-1 px-4 py-6 lg:px-8 lg:py-8 max-w-7xl w-full mx-auto">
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
