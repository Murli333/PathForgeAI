import React from 'react';
import { RequirementLevel, AIExposureClassification } from '../../types';

interface SkillBadgeProps {
  label: string;
  type?: 'requirement' | 'exposure' | 'category' | 'status';
  variant?: RequirementLevel | AIExposureClassification | string;
  size?: 'sm' | 'md';
}

export const SkillBadge: React.FC<SkillBadgeProps> = ({
  label,
  type = 'requirement',
  variant,
  size = 'md',
}) => {
  const sizeClasses = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';

  if (type === 'requirement') {
    switch (variant || label) {
      case 'Core':
        return (
          <span className={`inline-flex items-center font-medium rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 ${sizeClasses}`}>
            <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-emerald-400"></span>
            Core
          </span>
        );
      case 'Common':
        return (
          <span className={`inline-flex items-center font-medium rounded-full bg-indigo-950/60 text-indigo-300 border border-indigo-500/30 ${sizeClasses}`}>
            <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-indigo-400"></span>
            Common
          </span>
        );
      case 'Supporting':
        return (
          <span className={`inline-flex items-center font-medium rounded-full bg-slate-800/80 text-slate-300 border border-slate-700/60 ${sizeClasses}`}>
            <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-slate-400"></span>
            Supporting
          </span>
        );
      case 'Rare':
        return (
          <span className={`inline-flex items-center font-medium rounded-full bg-zinc-900 text-zinc-400 border border-zinc-700/40 ${sizeClasses}`}>
            <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-zinc-500"></span>
            Rare
          </span>
        );
    }
  }

  if (type === 'exposure') {
    switch (variant || label) {
      case 'AI-complementary':
        return (
          <span className={`inline-flex items-center font-medium rounded-full bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 ${sizeClasses}`}>
            <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-emerald-400"></span>
            AI-Complementary
          </span>
        );
      case 'AI-augmented':
        return (
          <span className={`inline-flex items-center font-medium rounded-full bg-amber-950/60 text-amber-300 border border-amber-500/30 ${sizeClasses}`}>
            <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-amber-400"></span>
            AI-Augmented
          </span>
        );
      case 'AI-substitutable':
        return (
          <span className={`inline-flex items-center font-medium rounded-full bg-rose-950/60 text-rose-300 border border-rose-500/30 ${sizeClasses}`}>
            <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-rose-400"></span>
            AI-Substitutable
          </span>
        );
      default:
        return (
          <span className={`inline-flex items-center font-medium rounded-full bg-slate-800/80 text-slate-400 border border-slate-700/50 ${sizeClasses}`}>
            <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-slate-500"></span>
            Analysis Pending
          </span>
        );
    }
  }

  return (
    <span className={`inline-flex items-center font-medium rounded-full bg-slate-800/70 text-slate-300 border border-slate-700/50 ${sizeClasses}`}>
      {label}
    </span>
  );
};
