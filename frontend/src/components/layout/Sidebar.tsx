import React from 'react';
import { CreditCard, Gamepad2, Users, Settings2, Terminal, KeyRound, LogOut, X } from 'lucide-react';
import { useCardContext } from '../../context/CardContext';

export type NavPageId = 'card-customer' | 'game-control' | 'visitor-exp' | 'admin-ops';

interface SidebarProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
  /** Trạng thái drawer trên màn hình nhỏ (< lg) */
  open: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activePage, onSelectPage, open, onClose }) => {
  const { authSession, apduLogs, setDrawerOpen, setInspectorTab, logoutSession } = useCardContext();
  const isAdmin = authSession?.role === 'ADMIN';

  const navItems: { id: NavPageId; label: string; icon: React.ComponentType<{ className?: string }> }[] =
    isAdmin
      ? [
          { id: 'card-customer', label: 'Thẻ và phát hành', icon: CreditCard },
          { id: 'game-control', label: 'Cổng trò chơi', icon: Gamepad2 },
          { id: 'visitor-exp', label: 'Khách tham quan', icon: Users },
          { id: 'admin-ops', label: 'Vận hành', icon: Settings2 },
        ]
      : [
          { id: 'card-customer', label: 'Thẻ của tôi', icon: CreditCard },
          { id: 'game-control', label: 'Trò chơi', icon: Gamepad2 },
          { id: 'visitor-exp', label: 'Check-in và đổi quà', icon: Users },
        ];

  const initials = (authSession?.displayName || 'P')
    .split(' ')
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  const select = (id: NavPageId) => {
    onSelectPage(id);
    onClose();
  };

  const openInspector = (tab: 'apdu' | 'memory') => {
    setInspectorTab(tab);
    setDrawerOpen(true);
    onClose();
  };

  const linkClass = (active = false) =>
    `w-full flex items-center gap-3 h-10 px-3 rounded-lg text-sm transition-colors ${
      active ? 'bg-ground-alt text-ink font-medium' : 'text-stone-600 hover:text-ink hover:bg-ground-alt'
    }`;

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-30 bg-ink/30 lg:hidden" onClick={onClose} aria-hidden="true" />
      )}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 bg-white border-r border-line flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Thanh điều hướng"
      >
        <div className="h-16 px-6 flex items-center justify-between border-b border-line">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-medium text-ink" style={{ letterSpacing: '-0.03em' }}>
              ParkSmart
            </span>
            <span className="text-xs text-stone-500">{isAdmin ? 'Quản trị' : 'Kiosk'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="lg:hidden w-10 h-10 -mr-2 rounded-lg flex items-center justify-center text-stone-500 hover:text-ink hover:bg-ground-alt"
            aria-label="Đóng menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => select(item.id)}
                aria-current={active ? 'page' : undefined}
                className={linkClass(active)}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-ink' : 'text-stone-500'}`} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          {isAdmin && (
            <div className="pt-6">
              <div className="px-3 pb-2 text-xs font-medium text-stone-500">Công cụ kỹ thuật</div>
              <button type="button" onClick={() => openInspector('apdu')} className={linkClass()}>
                <Terminal className="w-4 h-4 shrink-0 text-stone-500" aria-hidden="true" />
                <span className="flex-1 text-left">Nhật ký APDU</span>
                <span className="text-xs tabular text-stone-500">{apduLogs.length}</span>
              </button>
              <button type="button" onClick={() => openInspector('memory')} className={linkClass()}>
                <KeyRound className="w-4 h-4 shrink-0 text-stone-500" aria-hidden="true" />
                <span className="flex-1 text-left">Bộ nhớ và khoá</span>
              </button>
            </div>
          )}
        </nav>

        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 px-3 py-2">
            <span
              className="w-8 h-8 rounded-full bg-ground-alt border border-line flex items-center justify-center text-xs font-medium text-ink shrink-0"
              aria-hidden="true"
            >
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-ink truncate">{authSession?.displayName}</div>
              <div className="text-xs text-stone-500">{isAdmin ? 'Quản trị viên' : 'Chủ thẻ'}</div>
            </div>
            <button
              type="button"
              onClick={logoutSession}
              className="w-10 h-10 -mr-2 rounded-lg flex items-center justify-center text-stone-500 hover:text-ink hover:bg-ground-alt"
              aria-label="Đăng xuất"
              title="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
