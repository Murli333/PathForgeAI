export type RequirementLevel = 'Core' | 'Common' | 'Supporting' | 'Rare';

export type AIExposureClassification = 'AI-substitutable' | 'AI-augmented' | 'AI-complementary' | 'Pending analysis';

export interface TaskBreakdown {
  task: string;
  classification: AIExposureClassification;
  reason: string;
}

export interface AIExposureDetail {
  skill: string;
  classification: AIExposureClassification;
  exposure_score: number | null;
  summary: string;
  tasks: TaskBreakdown[];
}

export interface SkillDemandItem {
  skill: string;
  job_count: number;
  demand_pct: number;
  category: string;
}

export interface RolePrioritySkill {
  role: string;
  skill: string;
  job_count: number;
  role_job_count: number;
  skill_demand_pct: number;
  requirement_level: RequirementLevel;
  market_demand_score: number | null;
  transferability_score: number | null;
  task_based_score: number | null;
  resilience_score: number | null;
  exposure_status: string;
  role_priority_score: number;
}

export interface MissingSkill {
  skill: string;
  requirement_level: RequirementLevel;
  role_demand_pct: number;
  priority_score: number;
  category?: string;
}

export interface RoadmapStep {
  step: number;
  skill: string;
  phase: string;
  requirement_level: RequirementLevel;
  role_demand_pct: number;
  priority_score: number;
  status: 'not_started' | 'in_progress' | 'completed';
  reason?: string;
  estimated_effort?: string;
}

export interface CareerAnalysisResult {
  target_role: string;
  current_skill_count: number;
  matched_skill_count: number;
  missing_skill_count: number;
  match_percentage: number;
  matched_skills: string[];
  missing_skills: MissingSkill[];
  resilience_score: number;
  market_demand_score: number;
  transferability_score: number;
  ai_exposure_score: number;
}

export interface UserProfile {
  name: string;
  title: string;
  targetRole: string;
  currentSkills: string[];
  experienceLevel: 'Entry-Level' | 'Mid-Level' | 'Senior' | 'Lead';
  email: string;
  profileCompletion: number;
  resumeFileName: string;
  resumeUploadedDate: string;
}

export interface AnalysisHistoryItem {
  id: string;
  timestamp: string;
  targetRole: string;
  matchPercentage: number;
  resilienceScore: number;
  missingCount: number;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  suggestedActions?: string[];
}
