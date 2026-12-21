import React, { useState } from 'react';
import {
  User,
  FileText,
  Mail,
  Briefcase,
  Target,
  Clock,
  Sparkles,
  Edit3,
  UploadCloud,
  CheckCircle2,
  Trash2,
  History
} from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { DEMO_ANALYSIS_HISTORY } from '../data/mockData';
import { UserProfile, AnalysisHistoryItem } from '../types';
import { NavItemKey } from '../components/common/AppSidebar';

interface ProfileResumeProps {
  user: UserProfile;
  onUpdateUser: (updated: UserProfile) => void;
  onNavigate: (page: NavItemKey) => void;
}

export const ProfileResume: React.FC<ProfileResumeProps> = ({
  user,
  onUpdateUser,
  onNavigate,
}) => {
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editName, setEditName] = useState(user.name);
  const [editTitle, setEditTitle] = useState(user.title);
  const [editTargetRole, setEditTargetRole] = useState(user.targetRole);
  const [editEmail, setEditEmail] = useState(user.email);
  const [editExperience, setEditExperience] = useState(user.experienceLevel);

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateUser({
      ...user,
      name: editName,
      title: editTitle,
      targetRole: editTargetRole,
      email: editEmail,
      experienceLevel: editExperience as any,
    });
    setIsEditModalOpen(false);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* User Header Profile Card */}
      <div className="p-6 rounded-2xl bg-[#0f1422] border border-white/5 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start sm:items-center space-x-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-violet-500 flex items-center justify-center text-white text-2xl font-bold shadow-lg shadow-indigo-600/20 shrink-0">
            {user.name.charAt(0)}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-lg font-bold text-white">{user.name}</h2>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Verified Candidate
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{user.title}</p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-2">
              <span className="flex items-center space-x-1">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>{user.email}</span>
              </span>
              <span>·</span>
              <span className="flex items-center space-x-1">
                <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                <span>{user.experienceLevel}</span>
              </span>
              <span>·</span>
              <span className="flex items-center space-x-1">
                <Target className="w-3.5 h-3.5 text-indigo-400" />
                <span className="text-slate-200">Target: {user.targetRole}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={() => setIsEditModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold border border-white/10 flex items-center space-x-1.5 transition-colors"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Profile</span>
          </button>
          <button
            onClick={() => onNavigate('analysis')}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm flex items-center space-x-1.5 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Re-evaluate Skills</span>
          </button>
        </div>
      </div>

      {/* Profile Completion Meter */}
      <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5">
        <div className="flex items-center justify-between text-xs mb-2">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-white">Profile & Resume Completeness</span>
            <span className="text-indigo-400 font-bold">{user.profileCompletion}%</span>
          </div>
          <span className="text-slate-400 text-[11px]">8 of 10 verification signals completed</span>
        </div>
        <div className="w-full bg-slate-900 rounded-full h-2 overflow-hidden border border-white/5">
          <div
            className="bg-indigo-500 h-2 rounded-full transition-all duration-500"
            style={{ width: `${user.profileCompletion}%` }}
          />
        </div>
      </div>

      {/* 2 Column: Active Resume & Extracted Competencies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active Resume Card */}
        <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Attached Resume File</h3>
            <span className="text-[10px] text-slate-400">PDF Document</span>
          </div>

          <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="p-2.5 rounded-lg bg-indigo-500/10 text-indigo-400">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <div className="text-xs font-semibold text-white">{user.resumeFileName}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Uploaded on {user.resumeUploadedDate} · 245 KB
                </div>
              </div>
            </div>
            <button
              onClick={() => onNavigate('analysis')}
              className="text-xs text-indigo-400 hover:underline font-medium"
            >
              Replace
            </button>
          </div>

          <div className="text-xs text-slate-400 space-y-2">
            <div className="flex items-center justify-between py-1 border-b border-white/5">
              <span>Text Parsing Engine</span>
              <span className="text-slate-200">SentenceTransformer (384-d normalized)</span>
            </div>
            <div className="flex items-center justify-between py-1 border-b border-white/5">
              <span>FAISS Similarity Index</span>
              <span className="text-emerald-400">PathForge.index (Active)</span>
            </div>
            <div className="flex items-center justify-between py-1">
              <span>Role Grounding Graph</span>
              <span className="text-slate-200">req_skill_graph.csv (135 roles)</span>
            </div>
          </div>
        </div>

        {/* Current Verified Skills Profile */}
        <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Extracted Skill Profile</h3>
              <p className="text-xs text-slate-400">Recognized by the skill extraction model</p>
            </div>
            <span className="text-xs text-slate-400 font-mono">{user.currentSkills.length} competencies</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {user.currentSkills.map((skill) => (
              <span
                key={skill}
                className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-medium bg-white/[0.04] text-slate-200 border border-white/10"
              >
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                <span className="capitalize">{skill}</span>
              </span>
            ))}
          </div>

          <div className="pt-3 border-t border-white/5">
            <button
              onClick={() => onNavigate('analysis')}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium"
            >
              + Edit skills or add new certificates →
            </button>
          </div>
        </div>
      </div>

      {/* Analysis History */}
      <div className="p-5 rounded-xl bg-[#0f1422] border border-white/5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <History className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-semibold text-white">Previous Analysis History</h3>
          </div>
          <span className="text-xs text-slate-400">Last 3 evaluations</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/5 text-slate-400">
              <tr>
                <th className="pb-2.5 font-medium">Timestamp</th>
                <th className="pb-2.5 font-medium">Target Role</th>
                <th className="pb-2.5 font-medium">Match Ratio</th>
                <th className="pb-2.5 font-medium">Resilience Score</th>
                <th className="pb-2.5 font-medium">Missing Competencies</th>
                <th className="pb-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {DEMO_ANALYSIS_HISTORY.map((hist) => (
                <tr key={hist.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 text-slate-400">{hist.timestamp}</td>
                  <td className="py-3 font-semibold text-white">{hist.targetRole}</td>
                  <td className="py-3 text-indigo-400 font-medium">{hist.matchPercentage}%</td>
                  <td className="py-3 text-emerald-400 font-bold">{hist.resilienceScore}</td>
                  <td className="py-3 text-slate-300">{hist.missingCount} skills</td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => onNavigate('analysis')}
                      className="text-xs text-indigo-400 hover:underline"
                    >
                      Reload
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Profile Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title="Edit Candidate Profile"
        description="Update personal information, target role aspiration, and experience level."
        maxWidth="md"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
          <div>
            <label className="block text-slate-300 mb-1 font-medium">Full Name</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#090d16] border border-white/10 text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-slate-300 mb-1 font-medium">Professional Title</label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#090d16] border border-white/10 text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-slate-300 mb-1 font-medium">Target Role Aspiration</label>
            <input
              type="text"
              value={editTargetRole}
              onChange={(e) => setEditTargetRole(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#090d16] border border-white/10 text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-slate-300 mb-1 font-medium">Contact Email</label>
            <input
              type="email"
              value={editEmail}
              onChange={(e) => setEditEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#090d16] border border-white/10 text-white focus:outline-none focus:border-indigo-500"
              required
            />
          </div>

          <div>
            <label className="block text-slate-300 mb-1 font-medium">Experience Level</label>
            <select
              value={editExperience}
              onChange={(e) => setEditExperience(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg bg-[#090d16] border border-white/10 text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="Entry-Level">Entry-Level (0-2 years)</option>
              <option value="Mid-Level">Mid-Level (3-5 years)</option>
              <option value="Senior">Senior (6-9 years)</option>
              <option value="Lead">Lead / Architect (10+ years)</option>
            </select>
          </div>

          <div className="pt-3 border-t border-white/5 flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={() => setIsEditModalOpen(false)}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
