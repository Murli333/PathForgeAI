import React from 'react';
import {
  LayoutDashboard,
  Compass,
  GitCompare,
  ShieldCheck,
  Milestone,
  TrendingUp,
  UserCheck,
  Bot,
  Settings,
  X,
  Target,
  Sparkles
} from 'lucide-react';

export type NavItemKey =
  | 'overview'
  | 'analysis'
  | 'gap'
  | 'resilience'
  | 'roadmap'
  | 'market'
  | 'profile'
  | 'assistant'
  | 'settings';

interface AppSidebarProps {
  currentNav: NavItemKey;
  onSelectNav: (key: NavItemKey) => void;
  targetRole: string;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  isLiveApi: boolean;
}

const navItems: { key: NavItemKey; label: string; icon: React.ElementType; badge?: string }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'analysis', label: 'Career Analysis', icon: Compass },
  { key: 'gap', label: 'Skill Gap', icon: GitCompare },
  { key: 'resilience', label: 'Career Resilience', icon: ShieldCheck, badge: 'Key' },
  { key: 'roadmap', label: 'Learning Roadmap', icon: Milestone },
  { key: 'market', label: 'Market Intelligence', icon: TrendingUp },
  { key: 'profile', label: 'Profile & Resume', icon: UserCheck },
  { key: 'assistant', label: 'AI Career Assistant', icon: Bot, badge: 'AI' },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export const AppSidebar: React.FC<AppSidebarProps> = ({
  currentNav,
  onSelectNav,
  targetRole,
  isMobileOpen,
  onCloseMobile,
  isLiveApi,
}) => {
  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-64 bg-[#0b0f19] border-r border-white/5 flex flex-col transition-transform duration-200 ease-in-out lg:translate-x-0 ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-6 flex items-center justify-between border-b border-white/5">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <Sparkles className="w-4 h-4 text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center space-x-1.5">
                <span className="font-semibold text-sm tracking-tight text-white">
                  PathForge
                </span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                  AI
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">Career Intelligence</p>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/5"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Platform Menu
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentNav === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  onSelectNav(item.key);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group ${
                  isActive
                    ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center space-x-3">
                  <Icon
                    className={`w-4 h-4 transition-colors ${
                      isActive
                        ? 'text-indigo-400'
                        : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                      isActive
                        ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                        : 'bg-white/5 text-slate-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer Target Role Card */}
        <div className="p-3 border-t border-white/5 bg-[#090d16]/50">
          <div className="p-3 rounded-lg bg-[#0f1422] border border-white/5">
            <div className="flex items-center justify-between text-slate-400 text-[11px] mb-1">
              <span className="flex items-center space-x-1">
                <Target className="w-3 h-3 text-indigo-400" />
                <span>Target Career</span>
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            </div>
            <div className="text-xs font-semibold text-white truncate">
              {targetRole}
            </div>
            <div className="mt-2 pt-2 border-t border-white/5 flex items-center justify-between text-[10px] text-slate-400">
              <span>Backend Engine</span>
              <span
                className={`inline-flex items-center font-medium ${
                  isLiveApi ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full mr-1 ${
                    isLiveApi ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                  }`}
                />
                {isLiveApi ? 'Live API' : 'Mock Mode'}
              </span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
