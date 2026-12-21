import React, { useState } from 'react';
import {
  UploadCloud,
  FileText,
  Search,
  Plus,
  X,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Info
} from 'lucide-react';
import { ALL_ROLES } from '../data/mockData';
import { CareerAnalysisResult, UserProfile } from '../types';
import { NavItemKey } from '../components/common/AppSidebar';

interface CareerAnalysisProps {
  user: UserProfile;
  currentAnalysis: CareerAnalysisResult;
  onUpdateAnalysis: (result: CareerAnalysisResult) => void;
  onNavigate: (page: NavItemKey) => void;
  onRunAnalysis: (role: string, skills: string[]) => Promise<CareerAnalysisResult>;
}

export const CareerAnalysis: React.FC<CareerAnalysisProps> = ({
  user,
  currentAnalysis,
  onUpdateAnalysis,
  onNavigate,
  onRunAnalysis,
}) => {
  const [selectedRole, setSelectedRole] = useState(user.targetRole);
  const [roleSearchQuery, setRoleSearchQuery] = useState('');
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);
  const [skillsList, setSkillsList] = useState<string[]>(user.currentSkills);
  const [newSkillInput, setNewSkillInput] = useState('');

  // Upload state
  const [fileName, setFileName] = useState<string>(user.resumeFileName);
  const [isDragging, setIsDragging] = useState(false);

  // Analysis execution state
  const [isLoading, setIsLoading] = useState(false);
  const [analysisStage, setAnalysisStage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasCompleted, setHasCompleted] = useState(false);

  // Filter roles by query
  const filteredRoles = ALL_ROLES.filter((r) =>
    r.toLowerCase().includes(roleSearchQuery.toLowerCase())
  );

  const handleAddSkill = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = newSkillInput.trim().toLowerCase();
    if (clean && !skillsList.includes(clean)) {
      setSkillsList([...skillsList, clean]);
      setNewSkillInput('');
    }
  };

  const handleRemoveSkill = (skillToRemove: string) => {
    setSkillsList(skillsList.filter((s) => s !== skillToRemove));
  };

  const handleSimulatedFileUpload = (uploadedName: string) => {
    setFileName(uploadedName);
    // Simulate extracted skills from resume
    const sampleExtracted = ['python', 'sql', 'git', 'javascript', 'machine learning', 'docker', 'aws'];
    setSkillsList(sampleExtracted);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleSimulatedFileUpload(e.dataTransfer.files[0].name);
    }
  };

  const handleTriggerAnalysis = async () => {
    if (!selectedRole) {
      setErrorMsg('Please select a target career role.');
      return;
    }
    if (skillsList.length === 0) {
      setErrorMsg('Please provide at least one extracted or manual skill.');
      return;
    }

    setErrorMsg(null);
    setIsLoading(true);
    setHasCompleted(false);

    try {
      setAnalysisStage('Extracting vector representations & querying role-skill graph...');
      await new Promise((r) => setTimeout(r, 600));

      setAnalysisStage('Evaluating requirement levels (Core, Common, Supporting)...');
      await new Promise((r) => setTimeout(r, 600));

      setAnalysisStage('Calculating task-based AI exposure & career resilience...');
      const result = await onRunAnalysis(selectedRole, skillsList);

      onUpdateAnalysis(result);
      setHasCompleted(true);
    } catch {
      setErrorMsg('Unable to complete analysis. Verify backend connection or continue in mock mode.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Info */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-xl bg-[#0f1422] border border-white/5">
        <div>
          <h2 className="text-base font-semibold text-white">Career Analysis Workspace</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Align candidate profile skills with target role expectations from the 6,520 verified job postings.
          </p>
        </div>
        <div className="flex items-center space-x-2 text-xs text-slate-400">
          <Info className="w-4 h-4 text-indigo-400" />
          <span>Active Role: <strong className="text-white">{selectedRole}</strong></span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            onClick={() => setErrorMsg(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {hasCompleted && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/30 text-emerald-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Analysis complete for <strong>{selectedRole}</strong>! Found {currentAnalysis.matched_skill_count} matched competencies and {currentAnalysis.missing_skill_count} prioritized gaps.
            </span>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              onClick={() => onNavigate('gap')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium flex items-center space-x-1"
            >
              <span>View Skill Gaps</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              onClick={() => onNavigate('resilience')}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium"
            >
              Check Resilience
            </button>
          </div>
        </div>
      )}

      {/* Main Workflow Form: 2 Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Step 1: Resume Upload & Extraction */}
        <div className="space-y-4">
          <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">1. Resume Ingestion</h3>
                <p className="text-xs text-slate-400">PDF, DOCX, or Plain Text</p>
              </div>
              <span className="text-[10px] uppercase font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                Step 1
              </span>
            </div>

            {/* Drag & Drop Area */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-6 text-center transition-all ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-500/5'
                  : 'border-white/10 hover:border-white/20 bg-white/[0.01]'
              }`}
            >
              <UploadCloud className="w-8 h-8 text-indigo-400 mx-auto mb-2" />
              <p className="text-xs font-medium text-slate-200">
                Drag and drop your resume here, or{' '}
                <label className="text-indigo-400 hover:underline cursor-pointer">
                  browse files
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleSimulatedFileUpload(e.target.files[0].name);
                      }
                    }}
                  />
                </label>
              </p>
              <p className="text-[10px] text-slate-400 mt-1">
                Max file size: 10MB. Text is parsed securely client-side/via endpoint.
              </p>
            </div>

            {/* Current Active File Card */}
            {fileName && (
              <div className="flex items-center justify-between p-3 rounded-lg bg-white/[0.02] border border-white/5 text-xs">
                <div className="flex items-center space-x-2.5 overflow-hidden">
                  <div className="p-2 rounded bg-indigo-500/10 text-indigo-400">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="truncate">
                    <p className="font-medium text-slate-200 truncate">{fileName}</p>
                    <p className="text-[10px] text-slate-400">Uploaded & extracted</p>
                  </div>
                </div>
                <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 shrink-0">
                  Parsed
                </span>
              </div>
            )}
          </div>

          {/* Step 2: Target Role Selector with Search */}
          <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">2. Target Role Selection</h3>
                <p className="text-xs text-slate-400">Selected from 135 benchmark job archetypes</p>
              </div>
              <span className="text-[10px] uppercase font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                Step 2
              </span>
            </div>

            {/* Combobox Search */}
            <div className="relative">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={roleSearchQuery || selectedRole}
                  onChange={(e) => {
                    setRoleSearchQuery(e.target.value);
                    setIsRoleDropdownOpen(true);
                  }}
                  onFocus={() => setIsRoleDropdownOpen(true)}
                  placeholder="Search target roles (e.g., Data Architect, Machine Learning Engineer)..."
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#090d16] border border-white/10 text-white text-xs placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 transition-colors"
                />
              </div>

              {isRoleDropdownOpen && (
                <div className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto rounded-lg bg-[#0b0f19] border border-slate-700 shadow-xl py-1 divide-y divide-white/5 text-xs">
                  {filteredRoles.length > 0 ? (
                    filteredRoles.map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => {
                          setSelectedRole(role);
                          setRoleSearchQuery('');
                          setIsRoleDropdownOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 hover:bg-indigo-600/20 transition-colors flex items-center justify-between ${
                          selectedRole === role ? 'text-indigo-400 font-medium' : 'text-slate-300'
                        }`}
                      >
                        <span>{role}</span>
                        {selectedRole === role && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />}
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-3 text-slate-400 text-center">
                      No matching roles found in the dataset.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-400 flex items-center justify-between">
              <span>Selected Target: <strong className="text-white">{selectedRole}</strong></span>
              <button
                type="button"
                onClick={() => setSelectedRole('Data Architect')}
                className="text-indigo-400 hover:underline"
              >
                Reset to Data Architect
              </button>
            </div>
          </div>
        </div>

        {/* Step 3: Editable Skills & Start Analysis */}
        <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">3. Review & Edit Extracted Skills</h3>
                <p className="text-xs text-slate-400">
                  Verify competencies before comparing against role benchmarks ({skillsList.length} loaded)
                </p>
              </div>
              <span className="text-[10px] uppercase font-bold text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20">
                Step 3
              </span>
            </div>

            {/* Manual Add Input */}
            <form onSubmit={handleAddSkill} className="flex space-x-2">
              <input
                type="text"
                value={newSkillInput}
                onChange={(e) => setNewSkillInput(e.target.value)}
                placeholder="Add missing skill (e.g. Kubernetes, Snowflake, Kafka)..."
                className="flex-1 px-3 py-2 rounded-lg bg-[#090d16] border border-white/10 text-white text-xs placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-medium border border-white/10 flex items-center space-x-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>

            {/* Skills Chip List */}
            <div className="min-h-[160px] max-h-[220px] overflow-y-auto p-3 rounded-lg bg-[#090d16] border border-white/5">
              <div className="flex flex-wrap gap-2">
                {skillsList.map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-950/60 text-indigo-300 border border-indigo-500/30 group"
                  >
                    <span className="capitalize">{skill}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSkill(skill)}
                      className="text-indigo-400 hover:text-white focus:outline-none"
                      aria-label={`Remove ${skill}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{skillsList.length} skills will be evaluated</span>
              <button
                type="button"
                onClick={() => setSkillsList(['python', 'sql', 'git', 'javascript', 'machine learning'])}
                className="text-indigo-400 hover:underline"
              >
                Reset to default profile
              </button>
            </div>
          </div>

          {/* Action Button & Loading Progress */}
          <div className="pt-4 border-t border-white/5 space-y-3">
            {isLoading && (
              <div className="p-3 rounded-lg bg-indigo-950/30 border border-indigo-500/20 text-xs text-indigo-300 flex items-center space-x-3">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                <span className="animate-pulse">{analysisStage}</span>
              </div>
            )}

            <button
              type="button"
              disabled={isLoading}
              onClick={handleTriggerAnalysis}
              className="w-full py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold shadow-lg shadow-indigo-600/20 flex items-center justify-center space-x-2 transition-all cursor-pointer"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Evaluating Career Intelligence Graph...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Run Career & Resilience Analysis for {selectedRole}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
