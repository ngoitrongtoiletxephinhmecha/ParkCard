import React from 'react';
import {
  CreditCard,
  Gamepad2,
  Sparkles,
  Settings2,
  Terminal,
  Cpu,
  ShieldCheck,
  UserCircle2,
  LogOut,
} from 'lucide-react';
import { useCardContext } from '../../context/CardContext';

export type NavPageId = 'card-customer' | 'game-control' | 'visitor-exp' | 'admin-ops';

interface SidebarProps {
  activePage: NavPageId;
  onSelectPage: (page: NavPageId) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activePage, onSelectPage }) => {
  const { authSession, apduLogs, setDrawerOpen, setInspectorTab, logoutSession } =
    useCardContext();
  const isAdmin = authSession?.role === 'ADMIN';

  const navItems = isAdmin
    ? [
        {
          id: 'card-customer' as NavPageId,
          code: 'PHÂN HỆ 01',
          label: 'Quản lý Thẻ & Phát hành',
          sublabel: 'Phát hành 128B, Mở khóa PUK, Nạp ví & Studio',
          icon: CreditCard,
          badge: 'PC/SC Live',
        },
        {
          id: 'game-control' as NavPageId,
          code: 'PHÂN HỆ 02',
          label: 'Máy Quẹt & Phân Quyền',
          sublabel: 'Trạm POS trò chơi, kiểm soát gói vé & khu vực',
          icon: Gamepad2,
        },
        {
          id: 'visitor-exp' as NavPageId,
          code: 'PHÂN HỆ 03',
          label: 'Giám Sát Trải Nghiệm Khách',
          sublabel: 'Lưu lượng cổng, lịch đặt FastPass & kho quà',
          icon: Sparkles,
        },
        {
          id: 'admin-ops' as NavPageId,
          code: 'PHÂN HỆ 04',
          label: 'Quản Trị & Vận Hành',
          sublabel: 'CRUD Trò chơi, CRUD Gói vé & Xóa trắng thẻ',
          icon: Settings2,
          badge: 'Admin Only',
        },
      ]
    : [
        {
          id: 'card-customer' as NavPageId,
          code: 'DỊCH VỤ 01',
          label: 'Thẻ Của Tôi & Ví Điện Tử',
          sublabel: 'Hồ sơ cá nhân, Đổi mã PIN, Nạp ví & Mẫu thẻ',
          icon: CreditCard,
          badge: 'Chủ thẻ',
        },
        {
          id: 'game-control' as NavPageId,
          code: 'DỊCH VỤ 02',
          label: 'Khu Trò Chơi & Chạm Thẻ',
          sublabel: 'Xem ưu đãi hạng thẻ & chạm thẻ qua cổng chơi',
          icon: Gamepad2,
        },
        {
          id: 'visitor-exp' as NavPageId,
          code: 'DỊCH VỤ 03',
          label: 'Check-in, Đặt Giờ & Đổi Quà',
          sublabel: 'Ra/vào cổng, đặt lịch FastPass & đổi quà điểm',
          icon: Sparkles,
        },
      ];

  return (
    <aside className="w-72 shrink-0 bg-slate-900/95 border-r border-slate-800/90 flex flex-col justify-between min-h-screen">
      <div>
        {/* Thương hiệu hệ thống */}
        <div className="p-5 border-b border-slate-800/80 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/20">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-bold text-base tracking-tight text-white">ParkSmart</h1>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  JC 2.2.2
                </span>
              </div>
              <p className="text-xs text-slate-400">SmartCard Amusement Suite</p>
            </div>
          </div>

          {/* Huy hiệu Vai trò hiện tại */}
          <div
            className={`p-2.5 rounded-xl border text-xs flex items-center gap-2.5 ${
              isAdmin
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-200'
            }`}
          >
            {isAdmin ? (
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <UserCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-wider opacity-80">
                {isAdmin ? 'QUYỀN: ADMIN' : 'QUYỀN: USER (DU KHÁCH)'}
              </div>
              <div className="font-bold truncate text-white">{authSession?.displayName}</div>
            </div>
          </div>
        </div>

        {/* Danh mục điều hướng theo quyền */}
        <div className="p-3 space-y-1.5">
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {isAdmin ? '4 Phân hệ quản trị' : 'Tiện ích dành cho chủ thẻ'}
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectPage(item.id)}
                className={`w-full text-left p-3 rounded-xl transition-all border ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500/15 to-blue-600/10 border-cyan-500/40 shadow-sm shadow-cyan-500/10'
                    : 'bg-transparent border-transparent hover:bg-slate-800/60 hover:border-slate-800'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 p-2 rounded-lg ${
                      active ? 'bg-cyan-500/20 text-cyan-300' : 'bg-slate-800/90 text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                        {item.code}
                      </span>
                      {item.badge && (
                        <span className="text-[10px] font-medium px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <div
                      className={`text-sm font-semibold mt-0.5 truncate ${
                        active ? 'text-white' : 'text-slate-200'
                      }`}
                    >
                      {item.label}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 line-clamp-2 leading-relaxed">
                      {item.sublabel}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Chân Sidebar: Chỉ ADMIN mới thấy công cụ kỹ thuật APDU & EEPROM */}
      <div className="p-4 border-t border-slate-800/80 space-y-2.5">
        {isAdmin ? (
          <>
            <button
              onClick={() => {
                setInspectorTab('apdu');
                setDrawerOpen(true);
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-200 transition"
            >
              <span className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-cyan-400" />
                APDU Log & Console
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-cyan-500/20 text-cyan-300">
                {apduLogs.length}
              </span>
            </button>

            <button
              onClick={() => {
                setInspectorTab('memory');
                setDrawerOpen(true);
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-xs font-semibold text-amber-200 transition"
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                Crypto Inspector (AES & RSA)
              </span>
              <span className="text-[10px] font-mono text-amber-300">Mốc 2</span>
            </button>
          </>
        ) : (
          <button
            onClick={logoutSession}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-rose-950/50 border border-slate-700 hover:border-rose-500/40 text-xs font-semibold text-slate-200 hover:text-rose-200 transition"
          >
            <LogOut className="w-4 h-4" />
            Rút Thẻ / Đổi Vai Trò
          </button>
        )}

        <div className="px-2 pt-1 flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span>AID: 112233445501</span>
          <span>{isAdmin ? 'Mốc 3 • SQLite' : 'KIOSK'}</span>
        </div>
      </div>
    </aside>
  );
};
