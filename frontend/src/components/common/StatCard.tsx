import React from 'react';
import { LucideIcon } from 'lucide-react';
import { Tooltip } from './Tooltip';

interface StatCardProps {
  label: string;
  value: string | number;
  subValue?: string;
  icon?: LucideIcon;
  tooltipText?: string;
  badge?: {
    text: string;
    variant: 'positive' | 'warning' | 'neutral' | 'accent';
  };
  className?: string;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subValue,
  icon: Icon,
  tooltipText,
  badge,
  className = '',
}) => {
  const getBadgeClass = (variant: string) => {
    switch (variant) {
      case 'positive':
        return 'bg-emerald-950/70 text-emerald-400 border-emerald-500/30';
      case 'warning':
        return 'bg-amber-950/70 text-amber-400 border-amber-500/30';
      case 'accent':
        return 'bg-indigo-950/70 text-indigo-300 border-indigo-500/30';
      default:
        return 'bg-slate-800 text-slate-300 border-slate-700';
    }
  };

  return (
    <div
      className={`relative overflow-hidden rounded-xl bg-[#0f1422] p-5 border border-white/5 hover:border-white/10 transition-all duration-200 shadow-sm ${className}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-1.5">
          <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {label}
          </span>
          {tooltipText && <Tooltip content={tooltipText} />}
        </div>
        {Icon && (
          <div className="p-2 rounded-lg bg-white/5 text-slate-400">
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>

      <div className="mt-3 flex items-baseline justify-between">
        <div className="text-2xl font-bold tracking-tight text-white">
          {value}
        </div>
        {badge && (
          <span
            className={`text-xs px-2 py-0.5 rounded-full border font-medium ${getBadgeClass(
              badge.variant
            )}`}
          >
            {badge.text}
          </span>
        )}
      </div>

      {subValue && (
        <p className="mt-1.5 text-xs text-slate-400 flex items-center">
          {subValue}
        </p>
      )}
    </div>
  );
};
