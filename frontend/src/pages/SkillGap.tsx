import React, { useState } from 'react';
import {
  Search,
  ArrowUpDown,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Milestone,
  Sparkles,
  Info
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip as RechartsTooltip
} from 'recharts';
import { SkillBadge } from '../components/common/SkillBadge';
import { CareerAnalysisResult, MissingSkill, RequirementLevel } from '../types';
import { NavItemKey } from '../components/common/AppSidebar';

interface SkillGapProps {
  analysis: CareerAnalysisResult;
  onNavigate: (page: NavItemKey) => void;
}

export const SkillGap: React.FC<SkillGapProps> = ({
  analysis,
  onNavigate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'priority' | 'demand' | 'name'>('priority');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'missing' | 'matched'>('missing');

  // Filter missing skills
  const filteredMissing = analysis.missing_skills.filter((skill) => {
    const matchesSearch = skill.skill.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesLevel = levelFilter === 'All' || skill.requirement_level === levelFilter;
    return matchesSearch && matchesLevel;
  });

  // Sort
  filteredMissing.sort((a, b) => {
    let comp = 0;
    if (sortBy === 'priority') comp = b.priority_score - a.priority_score;
    else if (sortBy === 'demand') comp = b.role_demand_pct - a.role_demand_pct;
    else comp = a.skill.localeCompare(b.skill);
    return sortAsc ? -comp : comp;
  });

  // Level counts
  const coreCount = analysis.missing_skills.filter((s) => s.requirement_level === 'Core').length;
  const commonCount = analysis.missing_skills.filter((s) => s.requirement_level === 'Common').length;
  const supportingCount = analysis.missing_skills.filter((s) => s.requirement_level === 'Supporting').length;
  const rareCount = analysis.missing_skills.filter((s) => s.requirement_level === 'Rare').length;

  const donutData = [
    { name: 'Core Required', value: Math.max(coreCount, 1), color: '#10b981' },
    { name: 'Common Required', value: Math.max(commonCount, 1), color: '#6366f1' },
    { name: 'Supporting', value: Math.max(supportingCount, 1), color: '#64748b' },
    { name: 'Rare', value: Math.max(rareCount, 1), color: '#334155' },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-xl bg-[#0f1422] border border-white/5">
        <div>
          <div className="flex items-center space-x-2">
            <h2 className="text-base font-semibold text-white">Skill Gap Analysis</h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-medium">
              {analysis.target_role}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare candidate competencies against real job market requirements classified by critical weight.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <div className="text-right">
            <div className="text-xs text-slate-400">Match Percentage</div>
            <div className="text-base font-bold text-indigo-400">{analysis.match_percentage}%</div>
          </div>
          <button
            onClick={() => onNavigate('roadmap')}
            className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center space-x-1.5 transition-colors"
          >
            <Milestone className="w-3.5 h-3.5" />
            <span>Generate Roadmap</span>
          </button>
        </div>
      </div>

      {/* Requirement Level Classification Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            level: 'Core',
            desc: '≥50% job frequency',
            count: coreCount,
            color: 'emerald',
            active: levelFilter === 'Core',
          },
          {
            level: 'Common',
            desc: '20% - 49% job frequency',
            count: commonCount,
            color: 'indigo',
            active: levelFilter === 'Common',
          },
          {
            level: 'Supporting',
            desc: '5% - 19% job frequency',
            count: supportingCount,
            color: 'slate',
            active: levelFilter === 'Supporting',
          },
          {
            level: 'Rare',
            desc: '<5% specialized frequency',
            count: rareCount,
            color: 'zinc',
            active: levelFilter === 'Rare',
          },
        ].map((item) => (
          <button
            key={item.level}
            onClick={() => setLevelFilter(levelFilter === item.level ? 'All' : item.level)}
            className={`p-4 rounded-xl text-left border transition-all ${
              item.active
                ? 'bg-indigo-600/10 border-indigo-500/50 shadow-sm ring-1 ring-indigo-500/30'
                : 'bg-[#0f1422] border-white/5 hover:border-white/10'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300">{item.level} Skills</span>
              <SkillBadge label={item.level} variant={item.level} size="sm" />
            </div>
            <div className="mt-2 text-2xl font-bold text-white">{item.count}</div>
            <div className="text-[11px] text-slate-400 mt-1">{item.desc}</div>
          </button>
        ))}
      </div>

      {/* Donut and Coverage Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Gap Composition Donut */}
        <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5">
          <h3 className="text-sm font-semibold text-white mb-1">Gap Level Distribution</h3>
          <p className="text-xs text-slate-400 mb-4">Breakdown of missing competencies by weight</p>

          <div className="h-44 relative flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={70}
                  paddingAngle={4}
                  dataKey="value"
                  stroke="none"
                >
                  {donutData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <RechartsTooltip
                  contentStyle={{ backgroundColor: '#0b0f19', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold text-white">{analysis.missing_skill_count}</span>
              <span className="text-[10px] text-slate-400 uppercase">Total Gaps</span>
            </div>
          </div>

          <div className="mt-2 space-y-1.5 text-xs text-slate-400">
            <div className="flex items-center justify-between">
              <span className="flex items-center"><span className="w-2 h-2 rounded-full bg-emerald-400 mr-2" />Core Gaps</span>
              <span className="text-white font-medium">{coreCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center"><span className="w-2 h-2 rounded-full bg-indigo-400 mr-2" />Common Gaps</span>
              <span className="text-white font-medium">{commonCount}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center"><span className="w-2 h-2 rounded-full bg-slate-400 mr-2" />Supporting</span>
              <span className="text-white font-medium">{supportingCount}</span>
            </div>
          </div>
        </div>

        {/* Matched vs Missing Tabs & Table */}
        <div className="lg:col-span-2 rounded-xl bg-[#0f1422] border border-white/5 p-5">
          {/* Tabs & Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/5">
            <div className="flex items-center space-x-2">
              <button
                onClick={() => setActiveTab('missing')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'missing'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-white bg-white/5'
                }`}
              >
                Missing Gaps ({analysis.missing_skill_count})
              </button>
              <button
                onClick={() => setActiveTab('matched')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === 'matched'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white bg-white/5'
                }`}
              >
                Matched Competencies ({analysis.matched_skill_count})
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search skills..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[#090d16] border border-white/10 text-white text-xs placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 w-44 sm:w-56"
              />
            </div>
          </div>

          {activeTab === 'missing' ? (
            <div className="mt-4">
              {/* Sort Bar */}
              <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
                <div className="flex items-center space-x-2">
                  <span>Filter:</span>
                  <span className="text-indigo-400 font-medium">{levelFilter}</span>
                  {levelFilter !== 'All' && (
                    <button
                      onClick={() => setLevelFilter('All')}
                      className="text-slate-400 hover:text-white underline"
                    >
                      (Clear)
                    </button>
                  )}
                </div>
                <div className="flex items-center space-x-2">
                  <span>Sort by:</span>
                  <button
                    onClick={() => {
                      if (sortBy === 'priority') setSortAsc(!sortAsc);
                      else { setSortBy('priority'); setSortAsc(false); }
                    }}
                    className={`flex items-center space-x-1 ${sortBy === 'priority' ? 'text-indigo-400 font-semibold' : 'text-slate-400'}`}
                  >
                    <span>Priority</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => {
                      if (sortBy === 'demand') setSortAsc(!sortAsc);
                      else { setSortBy('demand'); setSortAsc(false); }
                    }}
                    className={`flex items-center space-x-1 ${sortBy === 'demand' ? 'text-indigo-400 font-semibold' : 'text-slate-400'}`}
                  >
                    <span>Demand %</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#0f1422] border-b border-white/5 text-slate-400">
                    <tr>
                      <th className="pb-2 font-medium">Competency</th>
                      <th className="pb-2 font-medium">Requirement Level</th>
                      <th className="pb-2 font-medium">Target Role Demand</th>
                      <th className="pb-2 font-medium">Priority Score</th>
                      <th className="pb-2 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredMissing.length > 0 ? (
                      filteredMissing.map((item) => (
                        <tr key={item.skill} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-2.5 font-medium text-white capitalize">
                            {item.skill}
                          </td>
                          <td className="py-2.5">
                            <SkillBadge label={item.requirement_level} variant={item.requirement_level} size="sm" />
                          </td>
                          <td className="py-2.5 text-slate-300">
                            {item.role_demand_pct}%
                          </td>
                          <td className="py-2.5 font-mono text-slate-400">
                            {item.priority_score.toFixed(4)}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              onClick={() => onNavigate('roadmap')}
                              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
                            >
                              Add to Plan
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          No missing skills found matching your filter criteria.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <p className="text-xs text-slate-400">
                Skills identified in your uploaded resume that align with verified expectations for {analysis.target_role}:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[360px] overflow-y-auto">
                {analysis.matched_skills.map((skill) => (
                  <div
                    key={skill}
                    className="p-3 rounded-lg bg-white/[0.02] border border-emerald-500/20 flex items-center justify-between"
                  >
                    <div className="flex items-center space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-semibold text-white capitalize">{skill}</span>
                    </div>
                    <span className="text-[10px] text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/30">
                      Verified Match
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
