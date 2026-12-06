import React from 'react';
import {
  CreditCard,
  Gamepad2,
  Users,
  Settings2,
  Terminal,
  KeyRound,
  LogOut,
  X,
  Sparkles,
} from 'lucide-react';
import { useCardContext } from '../../context/CardContext';

export type NavPageId = 'card-customer' | 'game-control' | 'visitor-exp' | 'admin-ops';

interface SidebarProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
  open: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activePage, onSelectPage, open, onClose }) => {
  const { authSession, apduLogs, setDrawerOpen, setInspectorTab, logoutSession } = useCardContext();
  const isAdmin = authSession?.role === 'ADMIN';

  const navItems: { id: NavPageId; label: string; desc: string; icon: React.ComponentType<{ className?: string }> }[] =
    isAdmin
      ? [
          { id: 'card-customer', label: 'Thẻ & Phát hành', desc: 'Hồ sơ 128B, PIN, ví', icon: CreditCard },
          { id: 'game-control', label: 'Trạm quẹt trò chơi', desc: 'POS & cổng khu vui chơi', icon: Gamepad2 },
          { id: 'visitor-exp', label: 'Check-in & Đổi quà', desc: 'Cổng vé, FastPass, quà', icon: Users },
          { id: 'admin-ops', label: 'Trung tâm vận hành', desc: 'Sổ cái & quản trị danh mục', icon: Settings2 },
        ]
      : [
          { id: 'card-customer', label: 'Thẻ & Ví của tôi', desc: 'Số dư, hồ sơ & đổi PIN', icon: CreditCard },
          { id: 'game-control', label: 'Trò chơi giải trí', desc: 'Chạm thẻ vào lượt chơi', icon: Gamepad2 },
          { id: 'visitor-exp', label: 'Check-in & Đổi quà', desc: 'Cổng vào, vé QR & quà', icon: Users },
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

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-xs lg:hidden" onClick={onClose} aria-hidden="true" />
      )}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-68 shrink-0 bg-white border-r border-slate-200/90 shadow-sm flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ width: '268px' }}
        aria-label="Thanh điều hướng"
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 via-indigo-500 to-sky-500 text-white shadow-[0_4px_12px_-2px_rgba(79,70,229,0.45)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-ink tracking-tight">ParkSmart</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                    isAdmin
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-100'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                  }`}
                >
                  {isAdmin ? 'Quản trị' : 'Kiosk'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 font-medium">Java Card 2.2.2 · SmartPOS</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:text-ink hover:bg-slate-100"
            aria-label="Đóng menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-1.5" aria-label="Điều hướng chính">
          <div className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Phân hệ nghiệp vụ
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => select(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all ${
                  active
                    ? 'bg-indigo-50/90 text-indigo-900 border border-indigo-200/80 shadow-[0_1px_4px_rgba(79,70,229,0.08)]'
                    : 'text-slate-600 border border-transparent hover:text-ink hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    active ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-500'
                  }`}
                  aria-hidden="true"
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold truncate">{item.label}</span>
                  <span className={`block text-xs truncate ${active ? 'text-indigo-600/80' : 'text-slate-400'}`}>
                    {item.desc}
                  </span>
                </span>
              </button>
            );
          })}

          {isAdmin && (
            <div className="pt-5">
              <div className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Chẩn đoán phần cứng
              </div>
              <button
                type="button"
                onClick={() => openInspector('apdu')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:text-ink hover:bg-slate-50 transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                  <Terminal className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="flex-1 text-left font-semibold">Nhật ký APDU</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-semibold tabular text-slate-600">
                  {apduLogs.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => openInspector('memory')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:text-ink hover:bg-slate-50 transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="flex-1 text-left font-semibold">Bộ nhớ EEPROM & Khoá</span>
              </button>
            </div>
          )}
        </nav>

        <div className="border-t border-slate-100 p-3.5 bg-slate-50/50">
          <div className="flex items-center gap-3 px-2.5 py-2 rounded-xl bg-white border border-slate-200/80 shadow-xs">
            <span
              className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 ${
                isAdmin
                  ? 'bg-gradient-to-br from-indigo-600 to-violet-600'
                  : 'bg-gradient-to-br from-emerald-500 to-teal-600'
              }`}
              aria-hidden="true"
            >
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-ink truncate">{authSession?.displayName}</div>
              <div className="text-xs text-slate-500 truncate">
                {isAdmin ? 'Quản trị viên hệ thống' : authSession?.cardId || 'Chủ thẻ thành viên'}
              </div>
            </div>
            <button
              type="button"
              onClick={logoutSession}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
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
