import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface TooltipProps {
  content: string;
  children?: React.ReactNode;
}

export const Tooltip: React.FC<TooltipProps> = ({ content, children }) => {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div 
      className="relative inline-flex items-center"
      onMouseEnter={() => setIsVisible(true)}
      onMouseLeave={() => setIsVisible(false)}
    >
      {children || (
        <button 
          type="button" 
          aria-label="Info tooltip"
          className="text-slate-400 hover:text-slate-200 transition-colors focus:outline-none"
        >
          <HelpCircle className="w-3.5 h-3.5 ml-1" />
        </button>
      )}

      {isVisible && (
        <div className="absolute z-50 bottom-full left-1/2 transform -translate-x-1/2 mb-2 w-64 p-2.5 bg-slate-900 text-slate-200 text-xs rounded-lg shadow-xl border border-slate-700/80 leading-relaxed pointer-events-none animate-in fade-in duration-150">
          {content}
          <div className="absolute top-full left-1/2 transform -translate-x-1/2 -mt-1 border-4 border-transparent border-t-slate-900"></div>
        </div>
      )}
    </div>
  );
};
