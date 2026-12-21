import React, { useState, useEffect } from 'react';
import {
  AppSidebar,
  NavItemKey
} from './components/common/AppSidebar';
import { AppHeader } from './components/common/AppHeader';
import { OverviewDashboard } from './pages/OverviewDashboard';
import { CareerAnalysis } from './pages/CareerAnalysis';
import { SkillGap } from './pages/SkillGap';
import { CareerResilience } from './pages/CareerResilience';
import { LearningRoadmap } from './pages/LearningRoadmap';
import { MarketIntelligence } from './pages/MarketIntelligence';
import { ProfileResume } from './pages/ProfileResume';
import { CareerAssistant } from './pages/CareerAssistant';
import { SettingsPage } from './pages/SettingsPage';

import {
  DEFAULT_USER_PROFILE,
  DEFAULT_ANALYSIS_RESULT,
  INITIAL_ROADMAP_STEPS
} from './data/mockData';
import {
  UserProfile,
  CareerAnalysisResult,
  RoadmapStep
} from './types';
import {
  checkBackendHealth,
  analyzeSkills,
  generateRoadmap
} from './services/api';

export function App() {
  const [currentNav, setCurrentNav] = useState<NavItemKey>('overview');
  const [user, setUser] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [analysis, setAnalysis] = useState<CareerAnalysisResult>(DEFAULT_ANALYSIS_RESULT);
  const [roadmap, setRoadmap] = useState<RoadmapStep[]>(INITIAL_ROADMAP_STEPS);
  const [isLiveApi, setIsLiveApi] = useState<boolean>(false);
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);

  // Check backend health on mount
  const refreshHealth = async () => {
    try {
      const health = await checkBackendHealth();
      setIsLiveApi(health.status === 'healthy');
    } catch {
      setIsLiveApi(false);
    }
  };

  useEffect(() => {
    refreshHealth();
  }, []);

  // Handle roadmap status toggle
  const handleToggleRoadmapStatus = (stepNumber: number) => {
    setRoadmap((prev) =>
      prev.map((step) => {
        if (step.step === stepNumber) {
          const nextStatus =
            step.status === 'not_started'
              ? 'in_progress'
              : step.status === 'in_progress'
              ? 'completed'
              : 'not_started';
          return { ...step, status: nextStatus };
        }
        return step;
      })
    );
  };

  // Run analysis and auto-update roadmap
  const handleRunAnalysis = async (role: string, skills: string[]): Promise<CareerAnalysisResult> => {
    const analysisRes = await analyzeSkills(role, skills);
    const roadmapRes = await generateRoadmap(role, skills);

    setAnalysis(analysisRes);
    setRoadmap(roadmapRes);
    setUser((prev) => ({
      ...prev,
      targetRole: role,
      currentSkills: skills,
    }));

    return analysisRes;
  };

  // Reset to default demo data
  const handleResetDemoData = () => {
    setUser(DEFAULT_USER_PROFILE);
    setAnalysis(DEFAULT_ANALYSIS_RESULT);
    setRoadmap(INITIAL_ROADMAP_STEPS);
  };

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex">
      {/* Sidebar Navigation */}
      <AppSidebar
        currentNav={currentNav}
        onSelectNav={setCurrentNav}
        targetRole={user.targetRole}
        isMobileOpen={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
        isLiveApi={isLiveApi}
      />

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        <AppHeader
          currentNav={currentNav}
          targetRole={user.targetRole}
          onOpenMobile={() => setIsMobileOpen(true)}
          onSelectNav={setCurrentNav}
        />

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          {currentNav === 'overview' && (
            <OverviewDashboard
              user={user}
              analysis={analysis}
              roadmap={roadmap}
              onNavigate={setCurrentNav}
            />
          )}

          {currentNav === 'analysis' && (
            <CareerAnalysis
              user={user}
              currentAnalysis={analysis}
              onUpdateAnalysis={setAnalysis}
              onNavigate={setCurrentNav}
              onRunAnalysis={handleRunAnalysis}
            />
          )}

          {currentNav === 'gap' && (
            <SkillGap
              analysis={analysis}
              onNavigate={setCurrentNav}
            />
          )}

          {currentNav === 'resilience' && (
            <CareerResilience
              analysis={analysis}
            />
          )}

          {currentNav === 'roadmap' && (
            <LearningRoadmap
              steps={roadmap}
              onToggleStatus={handleToggleRoadmapStatus}
              targetRole={user.targetRole}
            />
          )}

          {currentNav === 'market' && (
            <MarketIntelligence />
          )}

          {currentNav === 'profile' && (
            <ProfileResume
              user={user}
              onUpdateUser={setUser}
              onNavigate={setCurrentNav}
            />
          )}

          {currentNav === 'assistant' && (
            <CareerAssistant
              analysis={analysis}
              targetRole={user.targetRole}
              currentSkills={user.currentSkills}
            />
          )}

          {currentNav === 'settings' && (
            <SettingsPage
              onResetDemoData={handleResetDemoData}
              isLiveApi={isLiveApi}
              onRefreshHealth={refreshHealth}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
