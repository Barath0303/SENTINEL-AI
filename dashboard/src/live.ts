// ─────────────────────────────────────────────────────────────
// Direct client for the REAL Sentinel brain (sentinel/brain.py) — its own
// already-built, already-tested incident lifecycle (detect → diagnose →
// sandbox-test → awaiting_approval → applying → verifying → resolved).
// This is deliberately separate from api.ts/mock.ts (Barath's contract-v3,
// still mock-only): the brain's contract already exists and is not mocked.
// Point VITE_BRAIN_URL at the brain — defaults to localhost for the demo.
// ─────────────────────────────────────────────────────────────

const BRAIN_URL = (import.meta.env.VITE_BRAIN_URL ?? 'http://127.0.0.1:9000').replace(/\/+$/, '');

export interface BrainMetrics {
  latency: number;
  memory: number;
  cpu: number;
  errors: number;
  in_flight?: number;
  timestamp: number;
}

export interface BrainStatus {
  health: 'ok' | 'incident';
  metrics: BrainMetrics;
  timestamp: number;
}

export type BrainIncidentStatus = 'diagnosing' | 'awaiting_approval' | 'applying' | 'verifying' | 'resolved' | 'failed';

export interface BrainIncident {
  id: number;
  scenario: string | null;
  diagnosis: { guess: string | null; evidence: string; confidence: number } | null;
  sandbox_result: { before: Record<string, number>; after: Record<string, number> | null; passed: boolean } | null;
  dependency_note: string | null;
  timeline: { step: string; timestamp: number }[];
  status: BrainIncidentStatus;
  trust_score?: number;
  pr_url?: string | null;
}

export interface LiveRecommendation {
  id: string;
  scenario: string;
  title: string;
  impact: string;
  detail: string | null;
  trust_score: number | null;
  status: BrainIncidentStatus;
  test: 'testing' | 'passed' | 'failed';
  sandbox_result: BrainIncident['sandbox_result'];
  pr_url: string | null;
  before_metrics: Record<string, number> | null;
  after_metrics: Record<string, number> | null;
  time_to_resolve: number | null;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(BRAIN_URL + path);
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}

export const getStatus = () => get<BrainStatus>('/status');
export const getIncident = () => get<BrainIncident | null>('/incident');
export const getDbLatency = () => get<{ db_latency_ms: number }>('/db-latency');
export const getRecommendation = () => get<LiveRecommendation | null>('/recommendation');

export async function reset(): Promise<void> {
  await fetch(BRAIN_URL + '/reset', { method: 'POST' });
}

export async function approve(pin: string): Promise<BrainIncident> {
  const res = await fetch(BRAIN_URL + '/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(body?.error ?? `approve -> ${res.status}`), { status: res.status });
  return body;
}
