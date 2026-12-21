import React, { useState } from 'react';
import {
  Server,
  Activity,
  RefreshCw,
  Database,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ShieldAlert
} from 'lucide-react';
import {
  API_BASE_URL,
  checkBackendHealth,
  setForcedMockMode,
  getForcedMockMode,
  BackendHealthResponse
} from '../services/api';

interface SettingsPageProps {
  onResetDemoData: () => void;
  isLiveApi: boolean;
  onRefreshHealth: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  onResetDemoData,
  isLiveApi,
  onRefreshHealth,
}) => {
  const [isForcedMock, setIsForcedMock] = useState(getForcedMockMode());
  const [healthStatus, setHealthStatus] = useState<BackendHealthResponse | null>(null);
  const [isPinging, setIsPinging] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  const handleToggleMock = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.checked;
    setIsForcedMock(val);
    setForcedMockMode(val);
    onRefreshHealth();
  };

  const handlePingBackend = async () => {
    setIsPinging(true);
    const res = await checkBackendHealth();
    setHealthStatus(res);
    setIsPinging(false);
    onRefreshHealth();
  };

  const handleTriggerReset = () => {
    onResetDemoData();
    setResetSuccess(true);
    setTimeout(() => setResetSuccess(false), 3000);
  };

  return (
    <div className="space-y-6 pb-12 max-w-4xl">
      {/* Header */}
      <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5">
        <h2 className="text-base font-semibold text-white">System Settings & API Configuration</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Manage FastAPI backend connectivity, mock fallback modes, and prototype state.
        </p>
      </div>

      {/* Backend Integration Status Card */}
      <div className="p-6 rounded-2xl bg-[#0f1422] border border-white/5 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">FastAPI Core Service</h3>
              <p className="text-xs text-slate-400">Endpoint: {API_BASE_URL}</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                isLiveApi
                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-950/70 text-amber-300 border border-amber-500/30'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full mr-1.5 ${
                  isLiveApi ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {isLiveApi ? 'Online (FastAPI Live)' : 'Offline / Mock Active'}
            </span>
          </div>
        </div>

        {/* Toggle Mode */}
        <div className="p-4 rounded-xl bg-[#090d16] border border-white/5 flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-white">Force Standalone Mock Fallback</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Disable live requests to local FastAPI and use client-side authentic mock data.
            </div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={isForcedMock}
              onChange={handleToggleMock}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
          </label>
        </div>

        {/* Ping Button & Output */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            onClick={handlePingBackend}
            disabled={isPinging}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center space-x-2 transition-colors"
          >
            <Activity className={`w-3.5 h-3.5 ${isPinging ? 'animate-spin' : ''}`} />
            <span>{isPinging ? 'Pinging /health...' : 'Test Backend Connection'}</span>
          </button>

          {healthStatus && (
            <div
              className={`text-xs p-2.5 rounded-lg border flex items-center space-x-2 ${
                healthStatus.status === 'healthy'
                  ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                  : 'bg-amber-950/40 border-amber-500/30 text-amber-300'
              }`}
            >
              {healthStatus.status === 'healthy' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-400" />
              )}
              <span>{healthStatus.message}</span>
            </div>
          )}
        </div>
      </div>

      {/* Dataset Specifications Card */}
      <div className="p-6 rounded-2xl bg-[#0f1422] border border-white/5 space-y-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 rounded-xl bg-indigo-500/10 text-indigo-400">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">PathForgeAI Machine Learning & Data Pipeline</h3>
            <p className="text-xs text-slate-400">Indexed models and verified dataset artifacts</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#090d16] border border-white/5">
            <div className="text-slate-400 text-[11px]">Jobs Corpus</div>
            <div className="text-sm font-semibold text-white mt-0.5">6,520 Tech Postings</div>
            <div className="text-[10px] text-slate-400 mt-0.5">Cleaned & deduplicated</div>
          </div>
          <div className="p-3 rounded-lg bg-[#090d16] border border-white/5">
            <div className="text-slate-400 text-[11px]">Vector Index</div>
            <div className="text-sm font-semibold text-white mt-0.5">FAISS 384-d L2 Normalized</div>
            <div className="text-[10px] text-slate-400 mt-0.5">all-MiniLM-L6-v2 embeddings</div>
          </div>
          <div className="p-3 rounded-lg bg-[#090d16] border border-white/5">
            <div className="text-slate-400 text-[11px]">Role-Skill Graph</div>
            <div className="text-sm font-semibold text-white mt-0.5">135 Roles · 240 Core Skills</div>
            <div className="text-[10px] text-slate-400 mt-0.5">req_skill_graph.csv</div>
          </div>
          <div className="p-3 rounded-lg bg-[#090d16] border border-white/5">
            <div className="text-slate-400 text-[11px]">AI Exposure Model</div>
            <div className="text-sm font-semibold text-white mt-0.5">60 Verified Skills (Task-Level)</div>
            <div className="text-[10px] text-slate-400 mt-0.5">ai_exposure_results.csv</div>
          </div>
        </div>
      </div>

      {/* Danger Zone / Reset Demo Data */}
      <div className="p-6 rounded-2xl bg-[#0f1422] border border-rose-500/20 space-y-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 rounded-xl bg-rose-500/10 text-rose-400">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">Reset Prototype State</h3>
            <p className="text-xs text-slate-400">
              Restore default candidate profile (Alex Morgan, Data Architect) and reset all roadmap milestones.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <button
            onClick={handleTriggerReset}
            className="px-4 py-2 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center space-x-1.5 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Demo Data</span>
          </button>

          {resetSuccess && (
            <span className="text-xs text-emerald-400 flex items-center space-x-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Data restored successfully!</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
