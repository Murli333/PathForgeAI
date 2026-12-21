import React, { useState } from 'react';
import {
  TrendingUp,
  Search,
  Filter,
  BarChart3,
  Layers,
  ArrowUpDown,
  Info,
  Database,
  ExternalLink
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  Cell,
  PieChart,
  Pie
} from 'recharts';
import { ALL_SKILL_DEMANDS } from '../data/mockData';
import { SkillDemandItem } from '../types';

export const MarketIntelligence: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'demand' | 'jobs' | 'name'>('demand');
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  // Extract categories
  const categories = Array.from(new Set(ALL_SKILL_DEMANDS.map((s) => s.category))).filter(Boolean);

  // Filter skills
  const filteredSkills = ALL_SKILL_DEMANDS.filter((item) => {
    const matchesSearch = item.skill.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCat = selectedCategory === 'All' || item.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  // Sort
  filteredSkills.sort((a, b) => {
    let comp = 0;
    if (sortBy === 'demand') comp = b.demand_pct - a.demand_pct;
    else if (sortBy === 'jobs') comp = b.job_count - a.job_count;
    else comp = a.skill.localeCompare(b.skill);
    return sortAsc ? -comp : comp;
  });

  // Top 10 for bar chart
  const top10Skills = ALL_SKILL_DEMANDS.slice(0, 10).map((s) => ({
    name: s.skill,
    demand: parseFloat(s.demand_pct.toFixed(1)),
    jobs: s.job_count,
  }));

  // Group by category counts
  const categoryStats = categories.map((cat) => {
    const items = ALL_SKILL_DEMANDS.filter((s) => s.category === cat);
    const avgDemand = items.reduce((acc, curr) => acc + curr.demand_pct, 0) / (items.length || 1);
    return {
      category: cat,
      count: items.length,
      avgDemand: parseFloat(avgDemand.toFixed(1)),
    };
  }).sort((a, b) => b.count - a.count);

  return (
    <div className="space-y-6 pb-12">
      {/* Dataset Attribution Disclaimer Banner */}
      <div className="p-4 rounded-xl bg-indigo-950/20 border border-indigo-500/20 text-xs text-indigo-300 flex items-start space-x-2.5">
        <Database className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="text-white">Dataset Grounding Notice:</strong> Analytics presented here reflect empirical frequencies from PathForgeAI's index of <strong>6,520 cleaned technology job postings</strong>. This dataset models technology hiring demand and is not intended as an exhaustive global macroeconomic census.
        </div>
      </div>

      {/* Top 10 Chart & Category Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top 10 In-Demand Skills Bar Chart */}
        <div className="lg:col-span-2 rounded-xl bg-[#0f1422] border border-white/5 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Top 10 Most Demanded Skills</h3>
              <p className="text-xs text-slate-400">Percentage frequency across 6,520 technology jobs</p>
            </div>
            <span className="text-[10px] text-slate-400">Total Skills Indexed: 240</span>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={top10Skills} margin={{ top: 10, right: 20, left: 10, bottom: 25 }}>
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                />
                <YAxis
                  unit="%"
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  domain={[0, 50]}
                />
                <RechartsTooltip
                  contentStyle={{ backgroundColor: '#0b0f19', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                  formatter={(val: any) => [`${val}%`, 'Job Market Frequency']}
                />
                <Bar dataKey="demand" fill="#6366f1" radius={[4, 4, 0, 0]}>
                  {top10Skills.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={index === 0 ? '#10b981' : index === 1 ? '#6366f1' : '#4338ca'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 text-xs text-slate-400 border-t border-white/5 pt-3 flex items-center justify-between">
            <span>#1 Communication (44.5%)</span>
            <span>#2 Python (39.1%)</span>
            <span>#3 SQL (33.0%)</span>
            <span>#4 Agile (26.1%)</span>
          </div>
        </div>

        {/* Category Share Distribution */}
        <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white mb-1">Competency Domains</h3>
            <p className="text-xs text-slate-400 mb-3">Indexed skill clusters</p>

            <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
              {categoryStats.map((cat) => (
                <div
                  key={cat.category}
                  onClick={() => setSelectedCategory(selectedCategory === cat.category ? 'All' : cat.category)}
                  className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                    selectedCategory === cat.category
                      ? 'bg-indigo-600/20 border-indigo-500/50 text-white'
                      : 'bg-white/[0.02] border-white/5 hover:border-white/10 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium truncate">{cat.category}</span>
                    <span className="text-[11px] text-slate-400 shrink-0 ml-2">{cat.count} skills</span>
                  </div>
                  <div className="mt-1 text-[10px] text-slate-400">
                    Avg Role Presence: {cat.avgDemand}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          {selectedCategory !== 'All' && (
            <button
              onClick={() => setSelectedCategory('All')}
              className="mt-3 w-full py-1.5 text-center text-xs text-indigo-400 hover:underline"
            >
              Reset Category Filter (Viewing: {selectedCategory})
            </button>
          )}
        </div>
      </div>

      {/* Full 240 Skills Market Table */}
      <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Full Skill Market Inventory ({filteredSkills.length})</h3>
            <p className="text-xs text-slate-400">Empirical counts across verified tech job postings</p>
          </div>

          <div className="flex items-center space-x-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search 240 skills..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-[#090d16] border border-white/10 text-white text-xs placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 w-48 sm:w-60"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0f1422] border-b border-white/5 text-slate-400">
              <tr>
                <th className="pb-2.5 font-medium">Skill Name</th>
                <th className="pb-2.5 font-medium">Domain Category</th>
                <th className="pb-2.5 font-medium">
                  <button
                    onClick={() => {
                      if (sortBy === 'jobs') setSortAsc(!sortAsc);
                      else { setSortBy('jobs'); setSortAsc(false); }
                    }}
                    className="flex items-center space-x-1 hover:text-white"
                  >
                    <span>Job Count</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="pb-2.5 font-medium">
                  <button
                    onClick={() => {
                      if (sortBy === 'demand') setSortAsc(!sortAsc);
                      else { setSortBy('demand'); setSortAsc(false); }
                    }}
                    className="flex items-center space-x-1 hover:text-white"
                  >
                    <span>Market Frequency</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="pb-2.5 font-medium text-right">Relative Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredSkills.slice(0, 35).map((item) => (
                <tr key={item.skill} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-2.5 font-medium text-white capitalize">
                    {item.skill}
                  </td>
                  <td className="py-2.5 text-slate-400">
                    <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px]">
                      {item.category}
                    </span>
                  </td>
                  <td className="py-2.5 text-slate-300 font-mono">
                    {item.job_count.toLocaleString()}
                  </td>
                  <td className="py-2.5 font-semibold text-indigo-400">
                    {item.demand_pct.toFixed(2)}%
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-block w-24 bg-slate-800 rounded-full h-1.5 overflow-hidden align-middle">
                      <div
                        className="bg-indigo-500 h-1.5 rounded-full"
                        style={{ width: `${Math.min(100, item.demand_pct * 2)}%` }}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
