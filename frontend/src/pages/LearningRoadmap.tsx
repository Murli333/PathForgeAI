import React, { useState } from 'react';
import {
  Milestone,
  CheckCircle2,
  Clock,
  Circle,
  Search,
  Filter,
  ArrowRight,
  Sparkles,
  BookOpen,
  Info
} from 'lucide-react';
import { SkillBadge } from '../components/common/SkillBadge';
import { RoadmapStep, RequirementLevel } from '../types';

interface LearningRoadmapProps {
  steps: RoadmapStep[];
  onToggleStatus: (stepNumber: number) => void;
  targetRole: string;
}

export const LearningRoadmap: React.FC<LearningRoadmapProps> = ({
  steps,
  onToggleStatus,
  targetRole,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPhaseFilter, setSelectedPhaseFilter] = useState<string>('All');

  const phases = [
    { id: 'Phase 1 - Core Skills', label: 'Phase 1: Core', desc: '≥50% Job Requirement' },
    { id: 'Phase 2 - Important Skills', label: 'Phase 2: Important', desc: '20% - 49% Common Demand' },
    { id: 'Phase 3 - Supporting Skills', label: 'Phase 3: Supporting', desc: '5% - 19% Supporting Competencies' },
    { id: 'Phase 4 - Optional Skills', label: 'Phase 4: Optional', desc: '<5% Rare / Specialized' },
  ];

  // Filtering
  const filteredSteps = steps.filter((step) => {
    const matchesSearch = step.skill.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesPhase = selectedPhaseFilter === 'All' || step.phase.startsWith(selectedPhaseFilter);
    return matchesSearch && matchesPhase;
  });

  // Calculate Overall Progress
  const completedCount = steps.filter((s) => s.status === 'completed').length;
  const inProgressCount = steps.filter((s) => s.status === 'in_progress').length;
  const overallPct = Math.round((completedCount / (steps.length || 1)) * 100);

  return (
    <div className="space-y-6 pb-12">
      {/* Disclaimer Banner */}
      <div className="p-4 rounded-xl bg-[#0f1422] border border-white/5 text-xs text-slate-400 flex items-start space-x-2.5">
        <Info className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="text-slate-200">Curriculum Structure Notice:</strong> Phases reflect role priority and market presence in the 6,520 tech job postings, not strict pedagogical prerequisites. Learning resources below provide recommended study outlines.
        </div>
      </div>

      {/* Progress Overview Card */}
      <div className="p-6 rounded-2xl bg-[#0f1422] border border-white/5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs uppercase tracking-wider font-semibold text-indigo-400">
                Personalized Progression Track
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
              <span className="text-xs text-slate-300 font-medium">{targetRole}</span>
            </div>
            <h2 className="text-xl font-bold text-white tracking-tight mt-1">
              Roadmap Velocity & Milestone Tracker
            </h2>
            <p className="text-xs text-slate-400 mt-1 max-w-xl">
              Track competency acquisition sequentially. Mark milestones complete as you gain project evidence or certifications.
            </p>
          </div>

          <div className="flex items-center space-x-6 shrink-0">
            <div>
              <div className="text-2xl font-bold text-white">{completedCount} <span className="text-sm font-normal text-slate-400">/ {steps.length}</span></div>
              <div className="text-[11px] text-slate-400">Completed Skills</div>
            </div>
            <div className="h-10 w-px bg-white/10" />
            <div>
              <div className="text-2xl font-bold text-indigo-400">{overallPct}%</div>
              <div className="text-[11px] text-slate-400">Roadmap Progress</div>
            </div>
          </div>
        </div>

        {/* Global Progress Bar */}
        <div className="mt-6 w-full bg-slate-900 rounded-full h-2 overflow-hidden border border-white/5">
          <div
            className="bg-indigo-500 h-2 rounded-full transition-all duration-500"
            style={{ width: `${overallPct}%` }}
          />
        </div>
      </div>

      {/* Search and Phase Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Phase Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSelectedPhaseFilter('All')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              selectedPhaseFilter === 'All'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white bg-[#0f1422] border border-white/5'
            }`}
          >
            All Phases ({steps.length})
          </button>
          {phases.map((p, idx) => {
            const count = steps.filter((s) => s.phase.startsWith(`Phase ${idx + 1}`)).length;
            const isSelected = selectedPhaseFilter === `Phase ${idx + 1}`;
            return (
              <button
                key={p.id}
                onClick={() => setSelectedPhaseFilter(isSelected ? 'All' : `Phase ${idx + 1}`)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center space-x-1.5 ${
                  isSelected
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white bg-[#0f1422] border border-white/5'
                }`}
              >
                <span>{p.label}</span>
                <span className="text-[10px] opacity-75 font-normal">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search roadmap skills..."
            className="pl-8 pr-3 py-1.5 rounded-lg bg-[#0f1422] border border-white/10 text-white text-xs placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 w-56"
          />
        </div>
      </div>

      {/* Roadmap Steps Grid */}
      <div className="space-y-4">
        {filteredSteps.length > 0 ? (
          filteredSteps.map((step) => {
            const isCompleted = step.status === 'completed';
            const isInProgress = step.status === 'in_progress';

            return (
              <div
                key={step.step}
                className={`p-5 rounded-xl border transition-all ${
                  isCompleted
                    ? 'bg-[#0f1422]/60 border-emerald-500/30'
                    : isInProgress
                    ? 'bg-[#0f1422] border-indigo-500/40 shadow-sm shadow-indigo-500/5'
                    : 'bg-[#0f1422] border-white/5 hover:border-white/10'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  {/* Left: Step indicator, Name, Phase */}
                  <div className="flex items-start space-x-3.5">
                    <button
                      type="button"
                      onClick={() => onToggleStatus(step.step)}
                      className="mt-0.5 focus:outline-none transition-transform hover:scale-110"
                      title={isCompleted ? 'Mark as Not Completed' : 'Mark as Completed'}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : isInProgress ? (
                        <div className="w-5 h-5 rounded-full border-2 border-indigo-400 flex items-center justify-center">
                          <div className="w-2 h-2 rounded-full bg-indigo-400 animate-pulse" />
                        </div>
                      ) : (
                        <Circle className="w-5 h-5 text-slate-500 hover:text-slate-300" />
                      )}
                    </button>

                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-[11px] font-mono text-slate-400">
                          Step {step.step}
                        </span>
                        <span className="text-white font-bold text-sm uppercase tracking-wide">
                          {step.skill}
                        </span>
                        <SkillBadge
                          label={step.requirement_level}
                          variant={step.requirement_level}
                          size="sm"
                        />
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-medium ${
                            isCompleted
                              ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/30'
                              : isInProgress
                              ? 'bg-indigo-950/80 text-indigo-300 border border-indigo-500/30'
                              : 'bg-white/5 text-slate-400'
                          }`}
                        >
                          {isCompleted
                            ? 'Completed'
                            : isInProgress
                            ? 'In Progress'
                            : 'Pending'}
                        </span>
                      </div>

                      <p className="mt-1.5 text-xs text-slate-400 leading-relaxed max-w-2xl">
                        {step.reason}
                      </p>

                      <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                        <span>Phase: <strong className="text-slate-300">{step.phase}</strong></span>
                        <span>Role Demand: <strong className="text-slate-300">{step.role_demand_pct}%</strong></span>
                        <span>Priority Score: <strong className="text-slate-300 font-mono">{step.priority_score.toFixed(4)}</strong></span>
                        <span>Estimated Commitment: <strong className="text-slate-300">{step.estimated_effort}</strong></span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Learning Resource Placeholder & Toggle */}
                  <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-white/5">
                    <button
                      type="button"
                      onClick={() => onToggleStatus(step.step)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        isCompleted
                          ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                      }`}
                    >
                      {isCompleted ? 'Mark Incomplete' : 'Mark as Completed'}
                    </button>

                    <span className="inline-flex items-center text-[11px] text-slate-400">
                      <BookOpen className="w-3 h-3 mr-1" />
                      <span>Curated Outline Available</span>
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-12 text-center rounded-xl bg-[#0f1422] border border-white/5 text-slate-400 text-xs">
            No roadmap steps found matching the selected phase or search query.
          </div>
        )}
      </div>
    </div>
  );
};
