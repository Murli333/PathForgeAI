// Shapes returned by the PathForge backend (see backend/schemas).
// The UI shows the word labels (fit_label, importance_label, ...) and never the raw scores.

export interface FeedbackItem {
  severity: 'high' | 'medium' | 'low';
  check: string;
  message: string;
  skills: string[];
}

export interface ResumeProfile {
  file_type: string | null;
  skill_count: number;
  skills: { skill: string; category: string; evidence_strength: string }[];
  feedback: FeedbackItem[];
}

/** What this browser remembers about the user. No resume text is kept. */
export interface Profile {
  profileId: string;
  skills: string[];
  evidence: Record<string, string>; // skill -> demonstrated | certified | listed | mentioned
  learned: string[];                // skills ticked off in the plan
  targetRole: string | null;        // null = let PathForge suggest one
  fileName: string | null;
  feedback: FeedbackItem[];
}

export interface PlanStep {
  step: number;
  skill: string;
  importance_label: string;
  plain_reason: string;
  requirement_level: string;
  builds_on: { skill: string }[];
}

export interface RoleMatch {
  rank: number;
  role: string;
  fit_label: string;
  matched_skills: string[];
  missing_core_skills: string[];
}

export interface Plan {
  target_role: string;
  target_role_source: 'user' | 'best_match';
  where_you_stand: {
    stage: string;
    stage_index: number;
    stage_count: number;
    guidance: string;
    core_status: 'all' | 'some' | 'none' | 'none_required';
  };
  start_here: PlanStep | null;
  quick_wins: { skill: string; builds_on: { skill: string } }[];
  strengths: { skill: string; evidence_strength: string }[];
  strengths_needing_evidence: string[];
  roadmap: PlanStep[];
  relevant_roles: { roles: RoleMatch[] };
}

/** The progress tracker's view of one browser profile (backend/repositories/progress_store.py). */
export interface Journey {
  profile: {
    skills: string[];
    evidence: Record<string, string>;
    learned: string[];
    target_role: string | null;
    stage: string | null;
  } | null;
  started_at: string | null;
  learned_count: number;
  learned_this_week: number;
  streak_days: number;
  week: { day: string; active: boolean }[];
  goal: string | null;
  stage: string | null;
  stage_history: { stage: string; at: string }[];
  timeline: { kind: string; category: ActivityCategory; text: string; at: string }[];
}

export interface SkillOutlook {
  skill: string;
  category: string | null;
  in_dataset: boolean;
  outlook_label: string | null;
  ai_label: string | null;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface CopilotReply {
  reply: string;
  follow_ups: string[];
  source: string;
  note: string | null;
}

// ---------------------------------------------------------------- Job Hunter
export type PermissionId = 'web_search' | 'apply';
export type Region = 'india' | 'both' | 'abroad';
export type Market = 'india' | 'abroad';

export interface HunterInfo {
  name: string;
  tagline: string;
  permissions: { id: PermissionId; title: string; allows: string; if_denied: string }[];
  regions: { id: Region; label: string }[];
  steps: string[];
  novelty: { title: string; text: string }[];
  sources: { name: string; site_url: string; market: Market }[];
  link_sites: { india: string[]; abroad: string[] };
  limits: string[];
}

export interface HunterJob {
  job_key: string;
  title: string;
  company: string;
  location: string | null;
  workplace_type: string;
  source_name: string;
  source_url: string;
  application_url: string;
  apply_site: string;
  posted_at: string | null;
  market: Market;
  excerpt: string;
  fit_label: string;
  matched_skills: string[];
  missing_skills: string[];
  reasons: string[];
  application_status: 'queued' | 'handed_off' | 'applied' | null;
}

export interface HunterOption {
  id: string;
  label: string;
}

export interface SearchLinkGroup {
  role: string;
  links: { site: string; url: string; market: Market }[];
}

export interface FindResult {
  mode: 'search_links' | 'links_only' | 'can_apply';
  region: Region;
  apply_blocked_reason: string | null;
  message: string;
  roles_searched: string[];
  jobs: HunterJob[];
  sources: { name: string; site_url: string; status: string; jobs_found: number; market: Market }[];
  search_links: SearchLinkGroup[];
  options: HunterOption[];
}

/** One entry in the apply queue or the application record. No form data, ever. */
export interface Application {
  job_key: string;
  title: string;
  company: string;
  source_name: string;
  application_url: string;
  apply_site: string;
  status: 'queued' | 'handed_off' | 'applied';
  status_label: string;
  added_at: string;
  updated_at: string;
}

export interface QueueState {
  queue: Application[];
  next: Application | null;
  question: string | null;
}

export interface QueueResult extends QueueState {
  added: number;
  refused: { job_key: string; title: string; company: string; status: string; message: string }[];
}

export interface OpenResult extends QueueState {
  job_key: string;
  application_url: string;
  apply_site: string;
  message: string;
}

// ---------------------------------------------------------------- activity
export type ActivityCategory = 'learning' | 'jobs' | 'assistant';

export interface ActivityEvent {
  kind: string;
  category: ActivityCategory;
  text: string;
  at: string;
}

export interface ActivityLog {
  events: ActivityEvent[];
  counts: Record<ActivityCategory, number>;
  total: number;
}
