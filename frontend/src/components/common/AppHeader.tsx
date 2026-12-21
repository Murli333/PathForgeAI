import React from 'react';
import { Menu, Bell, User, Sparkles } from 'lucide-react';
import { NavItemKey } from './AppSidebar';

interface AppHeaderProps {
  currentNav: NavItemKey;
  targetRole: string;
  onOpenMobile: () => void;
  onSelectNav: (key: NavItemKey) => void;
}

const pageTitles: Record<NavItemKey, { title: string; subtitle: string }> = {
  overview: {
    title: 'Overview Dashboard',
    subtitle: 'Career readiness, skill matching, and resilience health',
  },
  analysis: {
    title: 'Career Analysis',
    subtitle: 'Extract resume skills, select targets, and evaluate readiness',
  },
  gap: {
    title: 'Skill Gap Analysis',
    subtitle: 'Identify missing competencies and prioritize skill acquisitions',
  },
  resilience: {
    title: 'Career Resilience & AI Exposure',
    subtitle: 'Task-level automation exposure, market demand & transferability',
  },
  roadmap: {
    title: 'Personalized Learning Roadmap',
    subtitle: 'Milestone-driven roadmap organized by role criticality',
  },
  market: {
    title: 'Market Intelligence',
    subtitle: 'Aggregated analytics across 6,520 real technology job postings',
  },
  profile: {
    title: 'Profile & Resume Intelligence',
    subtitle: 'Manage skill profile, uploaded resumes, and analysis history',
  },
  assistant: {
    title: 'AI Career Assistant',
    subtitle: 'Domain-trained reasoning for career resilience and skill prioritization',
  },
  settings: {
    title: 'System Settings',
    subtitle: 'FastAPI backend connection, mock toggles, and dataset configuration',
  },
};

export const AppHeader: React.FC<AppHeaderProps> = ({
  currentNav,
  targetRole,
  onOpenMobile,
  onSelectNav,
}) => {
  const { title, subtitle } = pageTitles[currentNav] || {
    title: 'PathForgeAI',
    subtitle: 'Career Intelligence Platform',
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-[#090d16]/90 backdrop-blur-md border-b border-white/5 px-4 lg:px-8 flex items-center justify-between">
      {/* Left: Mobile Toggle & Page Title */}
      <div className="flex items-center space-x-3">
        <button
          onClick={onOpenMobile}
          className="lg:hidden p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-sm lg:text-base font-semibold text-white tracking-tight">
              {title}
            </h1>
            <span className="hidden sm:inline-flex text-[10px] font-medium tracking-wide uppercase px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
              Demo Sandbox
            </span>
          </div>
          <p className="hidden md:block text-xs text-slate-400">
            {subtitle}
          </p>
        </div>
      </div>

      {/* Right: Target Role Pill, Status, Profile */}
      <div className="flex items-center space-x-3">
        {/* Target Role indicator */}
        <button
          onClick={() => onSelectNav('analysis')}
          className="hidden sm:flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-[#0f1422] border border-white/5 hover:border-white/10 text-xs transition-colors"
          title="Click to change target role"
        >
          <span className="text-slate-400">Target:</span>
          <span className="font-medium text-slate-200">{targetRole}</span>
          <Sparkles className="w-3 h-3 text-indigo-400 ml-1" />
        </button>

        {/* Notifications */}
        <button
          className="relative p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          aria-label="Notifications"
          title="3 System updates"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-indigo-500 ring-2 ring-[#090d16]"></span>
        </button>

        {/* User Pill */}
        <button
          onClick={() => onSelectNav('profile')}
          className="flex items-center space-x-2.5 p-1.5 pl-2.5 rounded-lg hover:bg-white/5 border border-transparent hover:border-white/5 transition-all text-left"
        >
          <div className="hidden md:block text-right">
            <div className="text-xs font-medium text-slate-200">Alex Morgan</div>
            <div className="text-[10px] text-slate-400">Data Architect Aspirant</div>
          </div>
          <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white text-xs font-semibold shadow-inner">
            <User className="w-3.5 h-3.5" />
          </div>
        </button>
      </div>
    </header>
  );
};
