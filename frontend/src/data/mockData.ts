import rawData from './rawDatasets.json';
import {
  UserProfile,
  CareerAnalysisResult,
  RoadmapStep,
  AnalysisHistoryItem,
  ChatMessage,
  AIExposureDetail,
  SkillDemandItem,
  RolePrioritySkill
} from '../types';

export const ALL_ROLES: string[] = rawData.roles;
export const ALL_SKILL_DEMANDS: SkillDemandItem[] = rawData.skill_demand;
export const ALL_AI_EXPOSURES: AIExposureDetail[] = rawData.ai_exposure as AIExposureDetail[];
export const ROLE_PRIORITIES_DA: RolePrioritySkill[] = rawData.role_priorities as RolePrioritySkill[];

// Default Demo User: Alex Morgan
export const DEFAULT_USER_PROFILE: UserProfile = {
  name: 'Alex Morgan',
  title: 'Data & Analytics Specialist',
  targetRole: 'Data Architect',
  currentSkills: ['python', 'sql', 'git', 'javascript', 'machine learning'],
  experienceLevel: 'Mid-Level',
  email: 'alex.morgan@example.dev',
  profileCompletion: 82,
  resumeFileName: 'Alex_Morgan_Resume_2026.pdf',
  resumeUploadedDate: 'Oct 24, 2026',
};

// Initial Roadmap generated from learning_roadmap.csv
export const INITIAL_ROADMAP_STEPS: RoadmapStep[] = rawData.learning_roadmap.map((item, idx) => ({
  step: item.priority || idx + 1,
  skill: item.skill,
  phase: item.learning_phase || (item.requirement_level === 'Core' ? 'Phase 1 - Core Skills' : 'Phase 2 - Important Skills'),
  requirement_level: item.requirement_level as any,
  role_demand_pct: item.skill_demand_pct,
  priority_score: item.role_priority_score,
  status: idx === 0 ? 'in_progress' : idx === 1 ? 'completed' : 'not_started',
  reason: `Required for enterprise pipeline modeling and high-throughput data architectures in ${item.skill_demand_pct.toFixed(0)}% of postings.`,
  estimated_effort: item.requirement_level === 'Core' ? '4-6 weeks' : '2-3 weeks',
}));

// Baseline Analysis Result for Data Architect
export const DEFAULT_ANALYSIS_RESULT: CareerAnalysisResult = {
  target_role: 'Data Architect',
  current_skill_count: 5,
  matched_skill_count: 3, // python, sql, git
  missing_skill_count: 58,
  match_percentage: 38.5,
  matched_skills: ['python', 'sql', 'git'],
  missing_skills: [
    { skill: 'etl', requirement_level: 'Core', role_demand_pct: 53.6, priority_score: 0.3881, category: 'Data Engineering' },
    { skill: 'communication', requirement_level: 'Common', role_demand_pct: 39.3, priority_score: 0.6724, category: 'Soft Skills' },
    { skill: 'snowflake', requirement_level: 'Common', role_demand_pct: 39.3, priority_score: 0.2745, category: 'Data Warehousing' },
    { skill: 'data warehousing', requirement_level: 'Common', role_demand_pct: 35.7, priority_score: 0.2456, category: 'Data Architecture' },
    { skill: 'databricks', requirement_level: 'Common', role_demand_pct: 28.6, priority_score: 0.2154, category: 'Big Data' },
    { skill: 'data pipelines', requirement_level: 'Common', role_demand_pct: 25.0, priority_score: 0.2149, category: 'Data Engineering' },
    { skill: 'agile', requirement_level: 'Common', role_demand_pct: 25.0, priority_score: 0.4528, category: 'Methodology' },
    { skill: 'collaboration', requirement_level: 'Common', role_demand_pct: 25.0, priority_score: 0.4224, category: 'Soft Skills' },
    { skill: 'power bi', requirement_level: 'Supporting', role_demand_pct: 17.9, priority_score: 0.1784, category: 'Business Intelligence' },
    { skill: 'kafka', requirement_level: 'Supporting', role_demand_pct: 10.7, priority_score: 0.1555, category: 'Distributed Systems' },
    { skill: 'data visualization', requirement_level: 'Supporting', role_demand_pct: 14.3, priority_score: 0.1533, category: 'Business Intelligence' },
    { skill: 'oracle', requirement_level: 'Supporting', role_demand_pct: 10.7, priority_score: 0.1805, category: 'Database Systems' },
  ],
  resilience_score: 68.4,
  market_demand_score: 74.2,
  transferability_score: 65.0,
  ai_exposure_score: 36.5,
};

export const DEMO_ANALYSIS_HISTORY: AnalysisHistoryItem[] = [
  {
    id: 'hist-1',
    timestamp: '2026-10-24 14:30',
    targetRole: 'Data Architect',
    matchPercentage: 38.5,
    resilienceScore: 68.4,
    missingCount: 58,
  },
  {
    id: 'hist-2',
    timestamp: '2026-10-18 09:15',
    targetRole: 'Data Engineer',
    matchPercentage: 62.0,
    resilienceScore: 72.1,
    missingCount: 22,
  },
  {
    id: 'hist-3',
    timestamp: '2026-09-30 18:40',
    targetRole: 'Machine Learning Engineer',
    matchPercentage: 45.0,
    resilienceScore: 61.8,
    missingCount: 35,
  },
];

// Predefined AI Career Assistant Knowledge Base
export const PREDEFINED_ASSISTANT_REPLIES: Record<string, string> = {
  resilience_score: `Your **Career Resilience Score (68.4 / 100)** measures your long-term occupational viability against market shifts and task automation.

It is computed provisional to PathForgeAI's formula:
**Resilience = 100 × [0.40 × Market Demand + 0.30 × Transferability + 0.30 × (1 - Task Exposure)]**

• **Market Demand (74.2)**: High hiring volume for core skills like Python and SQL across 6,520 tech job postings.
• **Transferability (65.0)**: These skills map across Data Engineering, Backend, and Systems Architecture.
• **AI Exposure (36.5%)**: Moderate exposure. Routine scripting is augmented by LLMs, but complex schema design and distributed data modeling remain human-directed.`,

  sql_vs_scripting: `While AI tools (e.g., Copilot) can draft routine SQL queries or boilerplate scripts rapidly, **SQL in Enterprise Data Architecture** remains highly resilient:

1. **Schema & Normalization**: Designing multi-terabyte data warehouses requires domain-specific business knowledge that AI cannot infer.
2. **Data Integrity & Governance**: Human engineers bear legal and compliance responsibility (e.g., GDPR, HIPAA) for database integrity.
3. **Performance Optimization**: Execution plan tuning in production requires physical cluster context.`,

  missing_skill_priority: `For **Data Architect**, your immediate top 3 recommended priority skills are:

1. **ETL (Extract, Transform, Load)**: Required by 53.6% of roles (Core requirement). Foundational for building ingestion pipelines.
2. **Snowflake / Cloud Data Warehouses**: Required by 39.3% of roles (Common requirement). High demand in modern enterprise data stacks.
3. **Data Warehousing Patterns (Kimball/Inmon)**: 35.7% demand. Critical for scalable dimensional modeling.`,

  ai_exposure_difference: `PathForgeAI classifies skills using three granular, task-based exposure levels:

• **AI-Substitutable (Weight 1.00)**: Tasks where AI can independently generate outputs with minimal supervision (e.g., routine boilerplate generation, standard unit test authoring, syntax linting).
• **AI-Augmented (Weight 0.60)**: Tasks where human professionals use AI to accelerate workflow, but human context and architectural review remain mandatory (e.g., Python pipeline debugging, SQL query tuning).
• **AI-Complementary (Weight 0.20)**: High-touch human domains where AI acts as a peripheral tool (e.g., stakeholder negotiation, cross-team data governance, systems leadership).`,

  methodology: `**PathForgeAI Methodology**:
1. **6,520 Real Job Postings**: Cleaned and parsed for actual tech industry requirements.
2. **Role-Skill Graph**: Evaluates whether a skill is *Core* (≥50% frequency), *Common* (20-49%), *Supporting* (5-19%), or *Rare* (<5%).
3. **Task-Based AI Exposure**: 60 benchmark skills evaluated across sub-tasks, avoiding simplistic "job will disappear" claims.`,
};

export const INITIAL_ASSISTANT_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-1',
    sender: 'assistant',
    text: `Hello Alex! I am your **PathForge Career Intelligence Assistant**. 

I can explain your **Skill Gap Analysis**, break down your **Career Resilience Score (68.4)**, clarify **Task-Based AI Exposure**, or help you prioritize your next learning phase for **Data Architect**. 

Feel free to ask a question or select one of the suggested prompts below.`,
    timestamp: '18:30',
    suggestedActions: [
      'Explain my Career Resilience score',
      'Which missing skill should I learn first?',
      'Explain AI-augmented vs AI-substitutable',
      'Why is SQL resilient to automation?',
      'How does PathForgeAI determine Core skills?'
    ]
  }
];
