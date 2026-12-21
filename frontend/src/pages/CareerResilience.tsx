import React, { useState } from 'react';
import {
  ShieldCheck,
  TrendingUp,
  Cpu,
  Layers,
  Info,
  ChevronRight,
  Search,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  ExternalLink
} from 'lucide-react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip as RechartsTooltip,
  Cell,
  PieChart,
  Pie
} from 'recharts';
import { StatCard } from '../components/common/StatCard';
import { SkillBadge } from '../components/common/SkillBadge';
import { Tooltip } from '../components/common/Tooltip';
import { Modal } from '../components/common/Modal';
import { ALL_AI_EXPOSURES, ROLE_PRIORITIES_DA } from '../data/mockData';
import { CareerAnalysisResult, RolePrioritySkill, AIExposureDetail } from '../types';

interface CareerResilienceProps {
  analysis: CareerAnalysisResult;
}

export const CareerResilience: React.FC<CareerResilienceProps> = ({ analysis }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSkillDetail, setSelectedSkillDetail] = useState<AIExposureDetail | null>(null);

  // Filter skills from Data Architect role priorities
  const tableData: RolePrioritySkill[] = ROLE_PRIORITIES_DA.filter((item) =>
    item.skill.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Scatter plot data: Market Demand Score (0-100) vs Task AI Exposure (0-100)
  const scatterData = ROLE_PRIORITIES_DA.filter(
    (item) => item.market_demand_score !== null && item.task_based_score !== null
  ).map((item) => {
    const demand = Math.round((item.market_demand_score || 0) * 100);
    const exposure = Math.round((item.task_based_score || 0) * 100);
    let fill = '#38bdf8'; // Complementary
    if (exposure >= 65) fill = '#f43f5e'; // Substitutable
    else if (exposure >= 40) fill = '#f59e0b'; // Augmented

    return {
      skill: item.skill,
      demand,
      exposure,
      resilience: item.resilience_score ? Math.round(item.resilience_score) : 50,
      fill,
    };
  });

  // Pie chart counts for the 60 analyzed skills
  const substitutableCount = ALL_AI_EXPOSURES.filter((a) => a.classification === 'AI-substitutable').length;
  const augmentedCount = ALL_AI_EXPOSURES.filter((a) => a.classification === 'AI-augmented').length;
  const complementaryCount = ALL_AI_EXPOSURES.filter((a) => a.classification === 'AI-complementary').length;

  const exposurePieData = [
    { name: 'AI-Complementary', value: complementaryCount, color: '#10b981' },
    { name: 'AI-Augmented', value: augmentedCount, color: '#f59e0b' },
    { name: 'AI-Substitutable', value: substitutableCount, color: '#f43f5e' },
  ];

  const handleOpenDetail = (skillName: string) => {
    const found = ALL_AI_EXPOSURES.find(
      (a) => a.skill.toLowerCase() === skillName.toLowerCase()
    );
    if (found) {
      setSelectedSkillDetail(found);
    } else {
      // Pending state fallback detail
      setSelectedSkillDetail({
        skill: skillName,
        classification: 'Pending analysis',
        exposure_score: null,
        summary: `Analysis pending for ${skillName}. PathForgeAI has completed formal task-level AI exposure breakdown for 60 benchmark skills; remaining skills are undergoing verification.`,
        tasks: [],
      });
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Disclaimer Alert */}
      <div className="p-4 rounded-xl bg-[#0f1422] border border-amber-500/20 text-xs text-amber-200/90 flex items-start space-x-3">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="text-amber-300">Methodological Note on AI Exposure:</strong> PathForgeAI measures <em>task-based</em> exposure across discrete professional responsibilities. High exposure indicates that AI tools significantly automate syntax or boilerplate, not that human architects or developers will disappear. Strategic judgment, governance, and architecture remain fundamentally human.
        </div>
      </div>

      {/* Hero Resilience Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Overall Career Resilience"
          value={`${analysis.resilience_score}`}
          subValue="Scale 0 - 100 (Provisional Index)"
          badge={{ text: 'Resilient Tier', variant: 'positive' }}
          icon={ShieldCheck}
          tooltipText="Resilience = 100 × (0.40 × Demand + 0.30 × Transferability + 0.30 × [1 - Task AI Exposure])."
        />
        <StatCard
          label="Market Demand Factor"
          value={`${analysis.market_demand_score}`}
          subValue="Weight: 40% of Resilience"
          badge={{ text: 'High Demand', variant: 'accent' }}
          icon={TrendingUp}
          tooltipText="Hiring volume and presence across 6,520 verified technology postings."
        />
        <StatCard
          label="Skill Transferability"
          value={`${analysis.transferability_score}`}
          subValue="Weight: 30% of Resilience"
          badge={{ text: 'Cross-Domain', variant: 'neutral' }}
          icon={Layers}
          tooltipText="Cross-occupational applicability across Data, Backend, DevOps, and Platform roles."
        />
        <StatCard
          label="Task-Based AI Exposure"
          value={`${analysis.ai_exposure_score}%`}
          subValue="Weight: 30% inverted resistance"
          badge={{ text: 'Human-Augmented', variant: 'warning' }}
          icon={Cpu}
          tooltipText="Task-weighted automation vulnerability. Lower exposure yields higher career resilience."
        />
      </div>

      {/* Formula Explanation Callout */}
      <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5 space-y-2">
        <div className="flex items-center space-x-2 text-xs font-semibold text-white">
          <SparkleFormulaIcon />
          <span>Provisional Resilience Scoring Engine</span>
        </div>
        <p className="text-xs text-slate-400 font-mono bg-[#090d16] p-3 rounded-lg border border-white/5">
          Resilience = 100 × [ 0.40 × Market_Demand + 0.30 × Transferability + 0.30 × (1 - Task_Exposure) ]
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-slate-400 pt-1">
          <div className="flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            <span>AI-Complementary (Weight: 0.20) — High Human Moat</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span>AI-Augmented (Weight: 0.60) — Workflow Accelerated</span>
          </div>
          <div className="flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-400" />
            <span>AI-Substitutable (Weight: 1.00) — High Routine Automation</span>
          </div>
        </div>
      </div>

      {/* Charts Row: Scatter Plot & Exposure Pie */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Scatter Plot: Demand vs Exposure */}
        <div className="lg:col-span-2 rounded-xl bg-[#0f1422] border border-white/5 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Market Demand vs. AI Exposure Matrix</h3>
              <p className="text-xs text-slate-400">Positioning for skills in {analysis.target_role}</p>
            </div>
            <span className="text-[10px] text-slate-400">Click dot or row to inspect tasks</span>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 20, bottom: 20, left: 10 }}>
                <XAxis
                  type="number"
                  dataKey="exposure"
                  name="AI Exposure %"
                  unit="%"
                  domain={[20, 90]}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  label={{ value: 'Task-Based AI Exposure (Low → High)', position: 'insideBottom', offset: -10, fill: '#94a3b8', fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="demand"
                  name="Market Demand"
                  domain={[0, 100]}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  label={{ value: 'Market Demand Score', angle: -90, position: 'insideLeft', fill: '#94a3b8', fontSize: 11 }}
                />
                <ZAxis type="number" dataKey="resilience" range={[60, 200]} name="Resilience" />
                <RechartsTooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ payload }) => {
                    if (payload && payload.length) {
                      const data = payload[0].payload;
                      return (
                        <div className="p-2.5 rounded-lg bg-[#0b0f19] border border-slate-700 text-xs shadow-xl space-y-1">
                          <p className="font-bold text-white capitalize">{data.skill}</p>
                          <p className="text-slate-300">AI Exposure: <strong className="text-indigo-300">{data.exposure}%</strong></p>
                          <p className="text-slate-300">Demand Score: <strong className="text-emerald-300">{data.demand}</strong></p>
                          <p className="text-slate-300">Resilience: <strong className="text-amber-300">{data.resilience}</strong></p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Scatter
                  name="Skills"
                  data={scatterData}
                  onClick={(e: any) => {
                    const skillName = e?.payload?.skill || e?.skill;
                    if (skillName) handleOpenDetail(skillName);
                  }}
                  className="cursor-pointer"
                >
                  {scatterData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 flex items-center justify-between text-xs text-slate-400 border-t border-white/5 pt-3">
            <span className="text-emerald-400">Top-Left Quadrant: Sweet Spot (High Demand, Low Exposure)</span>
            <span className="text-rose-400">Bottom-Right: Higher Automation Risk</span>
          </div>
        </div>

        {/* AI Exposure Classification Distribution */}
        <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white mb-1">60 Benchmark Skills Breakdown</h3>
            <p className="text-xs text-slate-400 mb-4">Classifications verified from task evidence</p>

            <div className="h-44 relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={exposurePieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={70}
                    paddingAngle={4}
                    dataKey="value"
                    stroke="none"
                  >
                    {exposurePieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    contentStyle={{ backgroundColor: '#0b0f19', borderColor: '#334155', borderRadius: '8px', fontSize: '12px' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-xl font-bold text-white">60</span>
                <span className="text-[10px] text-slate-400 uppercase">Evaluated</span>
              </div>
            </div>

            <div className="mt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 mr-2" />
                  AI-Complementary
                </span>
                <span className="font-semibold text-white">{complementaryCount} skills ({Math.round(complementaryCount / 60 * 100)}%)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 mr-2" />
                  AI-Augmented
                </span>
                <span className="font-semibold text-white">{augmentedCount} skills ({Math.round(augmentedCount / 60 * 100)}%)</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400 mr-2" />
                  AI-Substitutable
                </span>
                <span className="font-semibold text-white">{substitutableCount} skills ({Math.round(substitutableCount / 60 * 100)}%)</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-white/5 text-[11px] text-slate-400">
            Majority of engineering skills fall into <strong>AI-Augmented</strong>.
          </div>
        </div>
      </div>

      {/* Skill Resilience Ranking Table */}
      <div className="rounded-xl bg-[#0f1422] border border-white/5 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-white">Skill Resilience Rankings ({analysis.target_role})</h3>
            <p className="text-xs text-slate-400">Detailed component scores from role priorities dataset</p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search skill rankings..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#090d16] border border-white/10 text-white text-xs placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 w-52"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0f1422] border-b border-white/5 text-slate-400">
              <tr>
                <th className="pb-2.5 font-medium">Skill</th>
                <th className="pb-2.5 font-medium">Requirement</th>
                <th className="pb-2.5 font-medium">Demand Score</th>
                <th className="pb-2.5 font-medium">Transferability</th>
                <th className="pb-2.5 font-medium">Task AI Exposure</th>
                <th className="pb-2.5 font-medium">Resilience Score</th>
                <th className="pb-2.5 font-medium text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {tableData.slice(0, 25).map((row) => (
                <tr
                  key={row.skill}
                  onClick={() => handleOpenDetail(row.skill)}
                  className="hover:bg-white/[0.02] cursor-pointer transition-colors"
                >
                  <td className="py-3 font-medium text-white capitalize">
                    {row.skill}
                  </td>
                  <td className="py-3">
                    <SkillBadge label={row.requirement_level} variant={row.requirement_level} size="sm" />
                  </td>
                  <td className="py-3 text-slate-300">
                    {row.market_demand_score !== null ? (row.market_demand_score * 100).toFixed(0) : '—'}
                  </td>
                  <td className="py-3 text-slate-300">
                    {row.transferability_score !== null ? (row.transferability_score * 100).toFixed(0) : '—'}
                  </td>
                  <td className="py-3">
                    {row.task_based_score !== null ? (
                      <span className="text-slate-200">{(row.task_based_score * 100).toFixed(0)}%</span>
                    ) : (
                      <span className="text-[11px] text-slate-400 italic">Pending analysis</span>
                    )}
                  </td>
                  <td className="py-3 font-bold">
                    {row.resilience_score !== null ? (
                      <span className="text-emerald-400">{row.resilience_score.toFixed(1)}</span>
                    ) : (
                      <span className="text-slate-400 text-[11px]">Insufficient data</span>
                    )}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenDetail(row.skill);
                      }}
                      className="text-xs text-indigo-400 hover:text-indigo-300 font-medium inline-flex items-center space-x-1"
                    >
                      <span>Tasks</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Drawer Modal for Task Breakdown */}
      {selectedSkillDetail && (
        <Modal
          isOpen={!!selectedSkillDetail}
          onClose={() => setSelectedSkillDetail(null)}
          title={`AI Exposure Assessment: ${selectedSkillDetail.skill.toUpperCase()}`}
          description={`Overall Classification: ${selectedSkillDetail.classification}`}
          maxWidth="xl"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 rounded-lg bg-[#090d16] border border-white/5">
              <div className="text-xs text-slate-400">
                Exposure Score:{' '}
                <strong className="text-white text-sm">
                  {selectedSkillDetail.exposure_score !== null
                    ? `${(selectedSkillDetail.exposure_score * 100).toFixed(0)}%`
                    : 'Pending Analysis'}
                </strong>
              </div>
              <SkillBadge
                label={selectedSkillDetail.classification}
                type="exposure"
                variant={selectedSkillDetail.classification}
              />
            </div>

            <div className="p-3.5 rounded-lg bg-white/[0.02] border border-white/5 text-xs text-slate-300 leading-relaxed">
              <p className="font-semibold text-slate-200 mb-1">Qualitative Summary:</p>
              {selectedSkillDetail.summary}
            </div>

            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Discrete Task Evaluations ({selectedSkillDetail.tasks?.length || 0})
              </h4>

              {selectedSkillDetail.tasks && selectedSkillDetail.tasks.length > 0 ? (
                <div className="space-y-2.5">
                  {selectedSkillDetail.tasks.map((task, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-lg bg-[#090d16] border border-white/5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          {task.task}
                        </span>
                        <SkillBadge
                          label={task.classification}
                          type="exposure"
                          variant={task.classification}
                          size="sm"
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {task.reason}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-400 text-center">
                  Detailed task extraction for this skill is queued in the PathForgeAI evaluation pipeline.
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

const SparkleFormulaIcon = () => (
  <svg className="w-4 h-4 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
  </svg>
);
