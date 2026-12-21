// One place for every call to the PathForge backend.
// Pages never use fetch directly; they call these functions and handle ApiError.

import {
  Application,
  ApplyResult,
  ChatTurn,
  CopilotReply,
  EmployerAccount,
  FindResult,
  HunterInfo,
  Journey,
  PermissionId,
  Plan,
  PrepareResult,
  Profile,
  ResumeProfile,
  SkillOutlook,
} from '../types';

// The backend runs on port 8000 of the same machine that served this page, so a phone on the
// same Wi-Fi reaches it too. Set VITE_API_BASE_URL to point somewhere else (e.g. a hosted API).
export const API_BASE_URL: string =
  (import.meta as any).env?.VITE_API_BASE_URL || `${window.location.protocol}//${window.location.hostname}:8000`;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 30000): Promise<T> {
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

export const api = {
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
    forget: (profileId: string) =>
      request<{ removed: boolean }>(`/progress/${encodeURIComponent(profileId)}`, { method: 'DELETE' }),
  },

  hunter: {
    info: () => request<HunterInfo>('/job-hunter/info'),
    find: (p: Profile, permissions: PermissionId[]) =>
      post<FindResult>('/job-hunter/find', hunterBase(p, permissions), 60000),
    prepare: (p: Profile, permissions: PermissionId[], jobKeys: string[]) =>
      post<PrepareResult>('/job-hunter/prepare', { ...hunterBase(p, permissions), job_keys: jobKeys }, 90000),
    approve: (profileId: string, items: { job_key: string; package_hash: string }[]) =>
      post<{ approval_id: string }>('/job-hunter/approve', { profile_id: profileId, items, confirmed: true }),
    apply: (profileId: string, approvalId: string, permissions: PermissionId[]) =>
      post<ApplyResult>('/job-hunter/apply', { profile_id: profileId, approval_id: approvalId, permissions }),
    /** Employers this profile has an account with. Never passwords. */
    accounts: (profileId: string) =>
      request<{ accounts: EmployerAccount[] }>(
        `/job-hunter/accounts?profile_id=${encodeURIComponent(profileId)}`,
      ).then((r) => r.accounts),
    /** `check` is only the outcome of the in-browser breach check, never the password. */
    saveAccount: (profileId: string, jobKey: string, hasAccount: boolean, check: 'passed' | 'compromised' | null) =>
      post<{ account: EmployerAccount }>('/job-hunter/accounts', {
        profile_id: profileId, job_key: jobKey, has_account: hasAccount, check,
      }).then((r) => r.account),
    forgetAccount: (profileId: string, employer: string) =>
      post<{ accounts: EmployerAccount[] }>('/job-hunter/accounts/forget', { profile_id: profileId, employer })
        .then((r) => r.accounts),
    applications: (profileId: string) =>
      request<{ applications: Application[] }>(
        `/job-hunter/applications?profile_id=${encodeURIComponent(profileId)}`,
      ).then((r) => r.applications),
    markSubmitted: (profileId: string, jobKey: string) =>
      post<{ applications: Application[] }>('/job-hunter/applications/mark-submitted', {
        profile_id: profileId, job_key: jobKey,
      }).then((r) => r.applications),
    cancel: (profileId: string, jobKey: string) =>
      post<{ applications: Application[] }>('/job-hunter/applications/cancel', {
        profile_id: profileId, job_key: jobKey,
      }).then((r) => r.applications),
    clear: (profileId: string) => post<{ removed: number }>('/job-hunter/applications/clear', { profile_id: profileId }),
    /** Sends only the first 5 characters of the password's SHA-1 hash. */
    pwnedRange: (prefix: string) =>
      post<{ suffixes: string[] }>('/job-hunter/security/pwned-range', { prefix }, 15000).then((r) => r.suffixes),
  },
};
