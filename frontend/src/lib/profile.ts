// Small helpers: what the browser remembers and how skills are written.

import { Profile } from '../types';

const STORAGE_KEY = 'pathforge.profile.v1';

/**
 * A random id for this browser. crypto.randomUUID exists only on secure pages (https or
 * localhost), so a phone on home Wi-Fi (http://192.168.x.x) falls back to getRandomValues.
 */
function randomId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function newProfile(): Profile {
  return {
    profileId: randomId(), // random id; only separates this browser from others
    skills: [],
    evidence: {},
    learned: [],
    targetRole: null,
    fileName: null,
    feedback: [],
  };
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...newProfile(), ...JSON.parse(raw) };
  } catch {
    /* fall through to a fresh profile */
  }
  return newProfile();
}

export function saveProfile(profile: Profile): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
}

export function resetProfile(): Profile {
  localStorage.removeItem(STORAGE_KEY);
  return newProfile();
}

// ------------------------------------------------------------------ wording
const SPECIAL: Record<string, string> = {
  sql: 'SQL', etl: 'ETL', html: 'HTML', css: 'CSS', php: 'PHP', c: 'C', r: 'R', aws: 'AWS',
  mlops: 'MLOps', 'ci/cd': 'CI/CD', iot: 'IoT', nltk: 'NLTK', dbt: 'dbt', sap: 'SAP', dns: 'DNS', vpn: 'VPN',
  javascript: 'JavaScript', typescript: 'TypeScript', postgresql: 'PostgreSQL', mysql: 'MySQL',
  mongodb: 'MongoDB', pytorch: 'PyTorch', tensorflow: 'TensorFlow', fastapi: 'FastAPI', numpy: 'NumPy',
  github: 'GitHub', gitlab: 'GitLab', graphql: 'GraphQL', 'power bi': 'Power BI', xgboost: 'XGBoost',
  'rest api': 'REST APIs', 'node.js': 'Node.js', 'asp.net': 'ASP.NET', opencv: 'OpenCV', 'c++': 'C++', 'c#': 'C#',
  'amazon web services': 'AWS', 'google cloud platform': 'Google Cloud', 'microsoft azure': 'Azure',
  'microsoft sql server': 'SQL Server', 'object-oriented programming': 'Object-oriented programming',
  'data structures and algorithms': 'Data structures & algorithms', 'natural language processing': 'NLP',
};

/** 'power bi' -> 'Power BI', 'machine learning' -> 'Machine learning' */
export function skillName(skill: string): string {
  const key = skill.toLowerCase();
  if (SPECIAL[key]) return SPECIAL[key];
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function listSkills(skills: string[], max = 4): string {
  const names = skills.slice(0, max).map(skillName);
  return names.join(', ') + (skills.length > max ? ' and more' : '');
}
