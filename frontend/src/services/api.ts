// One place for every call to the PathForge backend.
// Pages never use fetch directly; they call these functions and handle ApiError.

import {
  ActivityCategory,
  ActivityLog,
  Application,
  ChatTurn,
  CopilotReply,
  FindResult,
  HunterInfo,
  Journey,
  OpenResult,
  PermissionId,
  Plan,
  Profile,
  QueueResult,
  QueueState,
  Region,
  ResumeProfile,
  SkillOutlook,
} from '../types';

// Where the backend lives:
//  * VITE_API_BASE_URL when set at build time (the hosted site: an https:// address);
//  * otherwise port 8000 of the machine that served this page, but only on localhost or a home
//    network address (so a phone on the same Wi-Fi works);
//  * otherwise nowhere: a hosted copy with no backend configured says so instead of timing out.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.local)$/;
const CONFIGURED: string = (import.meta as any).env?.VITE_API_BASE_URL || '';

export const API_BASE_URL: string =
  CONFIGURED.replace(/\/$/, '') ||
  (LOCAL_HOST.test(window.location.hostname) ? `${window.location.protocol}//${window.location.hostname}:8000` : '');

/** False on a hosted copy of the app that has no backend address configured. */
export const API_CONNECTED = API_BASE_URL !== '';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 30000): Promise<T> {
  if (!API_CONNECTED) {
    throw new ApiError("PathForge's analysis server isn't connected to this site yet.", 0);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...init, signal: controller.signal });
  } catch {
    throw new ApiError("Can't reach PathForge right now. Check that the backend is running.", 0);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let message = 'Something went wrong. Please try again.';
    try {
      const body = await res.json();
      if (typeof body.detail === 'string') message = body.detail;
    } catch {
      /* keep the default message */
    }
    throw new ApiError(message, res.status);
  }
  return (await res.json()) as T;
}

function post<T>(path: string, body: unknown, timeoutMs?: number): Promise<T> {
  return request<T>(
    path,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    timeoutMs,
  );
}

const allSkills = (p: Profile) => Array.from(new Set([...p.skills, ...p.learned]));

function hunterBase(p: Profile, permissions: PermissionId[]) {
  return {
    profile_id: p.profileId,
    permissions,
    target_role: p.targetRole,
    current_skills: allSkills(p),
    skill_evidence: p.evidence,
  };
}

/** A skill employers ask for often (GET /skills/trending). */
export interface TrendingSkill {
  skill: string;
  name: string;
  category: string | null;
  outlook_label: string | null;
  ai_label: string | null;
}

export const api = {
  skills: {
    trending: (limit = 24) =>
      request<{ skills: TrendingSkill[] }>(`/skills/trending?limit=${limit}`).then((r) => r.skills),
  },

  health: () => request<{ status: string }>('/health', {}, 4000),

  roles: () => request<{ roles: string[] }>('/roles').then((r) => r.roles),

  parseResume: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<ResumeProfile>('/resume/parse', { method: 'POST', body: form }, 60000);
  },

  plan: (p: Profile) =>
    post<Plan>('/agents/roadmap', {
      current_skills: allSkills(p),
      skill_evidence: p.evidence,
      target_role: p.targetRole,
      max_skills: 12,
      top_roles: 6,
      use_llm: false,        // the screen already shows these facts; the Copilot does the talking
      plain_language: true,
    }),

  outlook: (skills: string[]) =>
    post<{ skills: SkillOutlook[] }>('/resilience', { skills }).then((r) => r.skills),

  chat: (message: string, history: ChatTurn[], p: Profile, targetRole: string | null) =>
    post<CopilotReply>(
      '/agents/chat',
      {
        message,
        history: history.slice(-12),
        target_role: targetRole,
        current_skills: allSkills(p),
        plain_language: true,
      },
      90000,
    ),

  progress: {
    /** Saves skill names, evidence, learned skills, goal and stage. Never resume text. */
    sync: (p: Profile, stage: string | null) =>
      post<{ saved: boolean }>('/progress/profile', {
        profile_id: p.profileId,
        skills: p.skills,
        evidence: p.evidence,
        learned: p.learned,
        target_role: p.targetRole,
        stage,
      }),
    journey: (profileId: string) => request<Journey>(`/progress/${encodeURIComponent(profileId)}`),
    /** The browser reports what only it sees. Just the kind of event: never the file or the question. */
    report: (profileId: string, kind: 'resume_uploaded' | 'assistant_asked') =>
      post<unknown>('/progress/activity', { profile_id: profileId, kind }).catch(() => undefined),
    activity: (profileId: string, category?: ActivityCategory) =>
      request<ActivityLog>(
        `/progress/${encodeURIComponent(profileId)}/activity${category ? `?category=${category}` : ''}`,
      ),
    forget: (profileId: string) =>
      request<{ removed: boolean }>(`/progress/${encodeURIComponent(profileId)}`, { method: 'DELETE' }),
  },

  hunter: {
    info: () => request<HunterInfo>('/job-hunter/info'),
    find: (p: Profile, permissions: PermissionId[], region: Region) =>
      post<FindResult>('/job-hunter/find', { ...hunterBase(p, permissions), region }, 60000),
    /** The user's yes to "Apply to these jobs?": they go into the apply queue. */
    queueJobs: (profileId: string, permissions: PermissionId[], jobKeys: string[]) =>
      post<QueueResult>('/job-hunter/queue', { profile_id: profileId, permissions, job_keys: jobKeys, confirmed: true }),
    queue: (profileId: string) => request<QueueState>(`/job-hunter/queue?profile_id=${encodeURIComponent(profileId)}`),
    /** The user's yes to "Open this job's site?". Records it; the browser opens the page. */
    open: (profileId: string, permissions: PermissionId[], jobKey: string) =>
      post<OpenResult>('/job-hunter/queue/open', { profile_id: profileId, permissions, job_key: jobKey }),
    skip: (profileId: string, jobKey: string) =>
      post<QueueState>('/job-hunter/queue/skip', { profile_id: profileId, job_key: jobKey }),
    applications: (profileId: string) =>
      request<{ applications: Application[] }>(
        `/job-hunter/applications?profile_id=${encodeURIComponent(profileId)}`,
      ).then((r) => r.applications),
    markSubmitted: (profileId: string, jobKey: string) =>
      post<{ applications: Application[]; next_question: string; applied: string }>(
        '/job-hunter/applications/mark-submitted',
        { profile_id: profileId, job_key: jobKey },
      ),
    cancel: (profileId: string, jobKey: string) =>
      post<{ applications: Application[] }>('/job-hunter/applications/cancel', {
        profile_id: profileId, job_key: jobKey,
      }).then((r) => r.applications),
    clear: (profileId: string) => post<{ removed: number }>('/job-hunter/applications/clear', { profile_id: profileId }),
  },
};
