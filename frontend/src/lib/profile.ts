// Small helpers: what the browser remembers, how skills are written, and the breach check.

import { api } from '../services/api';
import { Profile } from '../types';

const STORAGE_KEY = 'pathforge.profile.v1';

function newProfile(): Profile {
  return {
    profileId: crypto.randomUUID(), // random id; only separates this browser from others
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

// -------------------------------------------------------------- breach check
async function sha1Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/**
 * Has this password appeared in a known data breach?
 * The password is hashed here in the browser. Only the first 5 of the hash's 40
 * characters are sent; the matching is done locally against the returned list.
 * The password itself, and its full hash, never leave this device.
 */
export async function passwordIsBreached(password: string): Promise<boolean> {
  const hash = await sha1Hex(password);
  const suffixes = await api.hunter.pwnedRange(hash.slice(0, 5));
  const mine = hash.slice(5);
  return suffixes.some((line) => {
    const [suffix, count] = line.split(':');
    return suffix === mine && Number(count) > 0; // padded entries have a count of 0
  });
}
