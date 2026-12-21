import React from 'react';
import {
  ShieldCheck,
  TrendingUp,
  Milestone,
  ArrowRight,
  Flame,
  Clock,
  Sparkles,
  Info
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip
} from 'recharts';
import { StatCard } from '../components/common/StatCard';
import { SkillBadge } from '../components/common/SkillBadge';
import { CareerAnalysisResult, RoadmapStep, UserProfile } from '../types';
import { NavItemKey } from '../components/common/AppSidebar';

interface OverviewDashboardProps {
  user: UserProfile;
  analysis: CareerAnalysisResult;
  roadmap: RoadmapStep[];
  onNavigate: (page: NavItemKey) => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  user,
  analysis,
  roadmap,
  onNavigate,
}) => {
  // Chart data for Match Donut
  const matchPieData = [
    { name: 'Matched', value: analysis.matched_skill_count, color: '#6366f1' },
    { name: 'Missing', value: analysis.missing_skill_count, color: '#1e293b' },
  ];

  // Top 5 Missing Skills ranked by priority
  const topPrioritySkills = analysis.missing_skills.slice(0, 5);

  // Resilience Component Bar Chart
  const resilienceComponents = [
    { name: 'Market Demand', score: analysis.market_demand_score, fill: '#10b981' },
    { name: 'Transferability', score: analysis.transferability_score, fill: '#6366f1' },
    { name: 'Task AI Resistance', score: Math.round(100 - analysis.ai_exposure_score), fill: '#38bdf8' },
  ];

  const completedSteps = roadmap.filter((r) => r.status === 'completed').length;
  const inProgressSteps = roadmap.filter((r) => r.status === 'in_progress').length;
  const roadmapPct = Math.round((completedSteps / (roadmap.length || 1)) * 100);

  return (
    <div className="space-y-6 pb-12">
      {/* Disclaimer Banner */}
      <div className="flex items-start justify-between p-4 rounded-xl bg-indigo-950/20 border border-indigo-500/20 text-xs text-indigo-300">
        <div className="flex items-center space-x-2.5">
          <Info className="w-4 h-4 text-indigo-400 shrink-0" />
          <span>
            <strong>Simulated Assessment Mode:</strong> Metrics displayed are derived from the 6,520 tech job postings dataset and sample candidate resume profile for <em>{user.targetRole}</em>.
          </span>
        </div>
        <button
          onClick={() => onNavigate('analysis')}
          className="underline font-semibold hover:text-white ml-3 shrink-0"
        >
          Run New Analysis
        </button>
      </div>

      {/* Hero Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0f1422] via-[#121829] to-[#0f1422] border border-white/5 p-6 lg:p-8">
        <div className="max-w-2xl">
          <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-xs text-slate-300 mb-3">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Target Role Evaluation Active</span>
          </div>
          <h2 className="text-xl lg:text-2xl font-bold text-white tracking-tight">
            Welcome back, {user.name}
          </h2>
          <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">
            PathForgeAI evaluated your skills against <span className="text-slate-200 font-medium">{user.targetRole}</span> benchmarks. You currently match <span className="text-indigo-400 font-semibold">{analysis.match_percentage}%</span> of required competencies with an overall career resilience score of <span className="text-emerald-400 font-semibold">{analysis.resilience_score}</span>.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate('analysis')}
              className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm transition-colors"
            >
              <span>Upload / Re-evaluate Resume</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onNavigate('resilience')}
              className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold border border-white/10 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Inspect AI Exposure</span>
            </button>
          </div>
        </div>
      </div>

      {/* Key Metric Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Skill Match Ratio"
          value={`${analysis.match_percentage}%`}
          subValue={`${analysis.matched_skill_count} matched of ${analysis.matched_skill_count + analysis.missing_skill_count} evaluated`}
          badge={{ text: 'Moderate Match', variant: 'accent' }}
          tooltipText="Percentage of target role competencies satisfied by your current skill profile."
        />
        <StatCard
          label="Career Resilience"
          value={`${analysis.resilience_score}`}
          subValue="Combines demand, transferability & task AI risk"
          badge={{ text: 'Strong Moat', variant: 'positive' }}
          tooltipText="Resilience = 100 × (0.40 × Demand + 0.30 × Transferability + 0.30 × [1 - AI Exposure])"
        />
        <StatCard
          label="Missing Competencies"
          value={analysis.missing_skill_count}
          subValue="Prioritized into 4 actionable learning phases"
          badge={{ text: `${topPrioritySkills.filter(s => s.requirement_level === 'Core').length} Core Gaps`, variant: 'warning' }}
          tooltipText="Skills extracted from job postings for this role that are missing in your profile."
        />
        <StatCard
          label="Roadmap Velocity"
          value={`${roadmapPct}%`}
          subValue={`${completedSteps} done · ${inProgressSteps} in progress`}
          badge={{ text: 'Phase 1 Active', variant: 'neutral' }}
          tooltipText="Progress through prioritized milestones in your personalized learning track."
        />
      </div>

      {/* Middle Row: Visual Analytics & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Skill Match Donut */}
        <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Target Match Breakdown</h3>
              <p className="text-xs text-slate-400">Current vs Required for {user.targetRole}</p>
            </div>
            <button
              onClick={() => onNavigate('gap')}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium flex items-center space-x-1"
            >
              <span>View Gap Details</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="h-48 relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={matchPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={75}
                  paddingAngle={4}
                  dataKey="value"
                  stroke="none"
                >
                  {matchPieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <RechartsTooltip
                  contentStyle={{ backgroundColor: '#0b0f19', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold text-white">{analysis.match_percentage}%</span>
              <span className="text-[10px] text-slate-400 uppercase tracking-wider">Coverage</span>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
              <div className="text-slate-400 text-[11px]">Matched Skills</div>
              <div className="text-sm font-semibold text-indigo-400 mt-0.5">{analysis.matched_skill_count}</div>
              <div className="text-[10px] text-slate-400 truncate mt-0.5">
                {analysis.matched_skills.join(', ')}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
              <div className="text-slate-400 text-[11px]">Missing Gaps</div>
              <div className="text-sm font-semibold text-slate-200 mt-0.5">{analysis.missing_skill_count}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">Needs prioritization</div>
            </div>
          </div>
        </div>

        {/* Center: Resilience Pillar Chart */}
        <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Resilience Dimensions</h3>
              <p className="text-xs text-slate-400">Provisional tri-factor scoring model</p>
            </div>
            <button
              onClick={() => onNavigate('resilience')}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium flex items-center space-x-1"
            >
              <span>Explore AI Model</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={resilienceComponents} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 5 }}>
                <XAxis type="number" domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis dataKey="name" type="category" width={110} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <RechartsTooltip
                  contentStyle={{ backgroundColor: '#0b0f19', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                />
                <Bar dataKey="score" radius={[0, 4, 4, 0]} barSize={16}>
                  {resilienceComponents.map((entry, index) => (
                    <Cell key={`bar-${index}`} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 text-xs text-slate-400 leading-relaxed border-t border-white/5 pt-3">
            <p>
              Task-based AI exposure score: <strong className="text-slate-200">{analysis.ai_exposure_score}%</strong>. Most architectural workflows remain human-augmented rather than automatable.
            </p>
          </div>
        </div>

        {/* Right: Quick Action Learning Milestone */}
        <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Active Learning Milestone
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-950/70 text-indigo-300 border border-indigo-500/30">
                In Progress
              </span>
            </div>

            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
              <div className="flex items-center justify-between">
                <span className="text-base font-bold text-white uppercase tracking-wide">
                  {roadmap[0]?.skill || 'ETL'}
                </span>
                <SkillBadge label="Core" variant="Core" size="sm" />
              </div>
              <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                Foundational for Data Architect roles. Observed in 53.6% of verified job postings.
              </p>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                <span>Phase 1: Core Skills</span>
                <span className="text-indigo-400 font-medium">Estimated: 4-6 wks</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
            <button
              onClick={() => onNavigate('roadmap')}
              className="w-full py-2 px-3 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 text-xs font-medium border border-indigo-500/30 flex items-center justify-center space-x-2 transition-colors"
            >
              <Milestone className="w-3.5 h-3.5" />
              <span>Open Complete Roadmap ({roadmap.length} Steps)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Row: Top 5 Priority Skills Table & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Priority Gaps List */}
        <div className="lg:col-span-2 rounded-xl bg-[#0f1422] border border-white/5 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Top 5 Acquisition Priorities</h3>
              <p className="text-xs text-slate-400">Ranked by target role demand & requirement weight</p>
            </div>
            <button
              onClick={() => onNavigate('gap')}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
            >
              View all {analysis.missing_skill_count} gaps →
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/5 text-slate-400">
                  <th className="pb-2.5 font-medium">Skill</th>
                  <th className="pb-2.5 font-medium">Requirement</th>
                  <th className="pb-2.5 font-medium">Role Demand</th>
                  <th className="pb-2.5 font-medium">Priority Score</th>
                  <th className="pb-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {topPrioritySkills.map((skill) => (
                  <tr key={skill.skill} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 font-medium text-white capitalize">
                      {skill.skill}
                    </td>
                    <td className="py-3">
                      <SkillBadge label={skill.requirement_level} variant={skill.requirement_level} size="sm" />
                    </td>
                    <td className="py-3 text-slate-300">
                      {skill.role_demand_pct}%
                    </td>
                    <td className="py-3 text-slate-400 font-mono">
                      {skill.priority_score.toFixed(4)}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => onNavigate('roadmap')}
                        className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
                      >
                        Plan Learn
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Market Demand Snapshot */}
        <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Market Pulse</h3>
              <span className="text-[10px] text-slate-400">6,520 Tech Jobs</span>
            </div>

            <div className="space-y-3">
              {[
                { name: 'Python', pct: 39.1, tag: 'High Growth' },
                { name: 'SQL', pct: 33.0, tag: 'Essential' },
                { name: 'Machine Learning', pct: 13.8, tag: 'Emerging' },
                { name: 'Docker / Kubernetes', pct: 11.1, tag: 'Cloud Core' },
              ].map((item) => (
                <div key={item.name} className="p-2.5 rounded-lg bg-white/[0.02] border border-white/5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">{item.name}</span>
                    <span className="text-slate-400">{item.pct}% demand</span>
                  </div>
                  <div className="mt-2 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-indigo-500 h-1.5 rounded-full"
                      style={{ width: `${item.pct * 2}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/5">
            <button
              onClick={() => onNavigate('market')}
              className="w-full text-center text-xs text-slate-400 hover:text-slate-200 font-medium transition-colors"
            >
              Explore Full Market Intelligence Dashboard →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
