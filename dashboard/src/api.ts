// ─────────────────────────────────────────────────────────────
// Everything the UI still SIMULATES goes through here: testing a fix
// in the Shadow Box, the swap + 20 s check + pull request, the PIN
// check and undo. Shapes follow the Sentinel API contract v3
// (see ../sentinel-ui/TRACK_B.md §3).
//
// VITE_USE_MOCK (default true) answers every call from mock.ts.
// At the merge point: VITE_USE_MOCK=false + VITE_API_URL=<tunnel URL>.
//
// Reading the GitHub repo is NOT here: that part is real (github.ts / analyze.ts).
// The PIN is only ever forwarded; it is never checked or stored in the browser.
// ─────────────────────────────────────────────────────────────
import { ApiError } from './apiError';
import * as mock from './mock';

export { ApiError };

// ── types (contract v3) ──

export type IncidentStatus =
  | 'detected'
  | 'diagnosing'
  | 'awaiting_test'
  | 'testing'
  | 'awaiting_approval'
  | 'needs_review'
  | 'applying'
  | 'verifying'
  | 'resolved'
  | 'failed';

export type TestState = 'idle' | 'testing' | 'passed' | 'failed';
export type AiSource = 'adaption' | 'claude-fallback';

export interface Recommendation {
  id: string;
  layer_id: string;
  title: string;
  detail: string;
  impact: string;
  trust: number; // 0–100, calculated by the backend
  tag: string | null;
  test: TestState;
}

export interface Sandbox {
  before: Record<string, number>; // metric label → value
  after: Record<string, number>;
  passed: boolean;
}

export interface TimelineStep {
  step: string;
  timestamp: string;
}

export interface Diagnosis {
  cause: string;
  evidence: string[];
  similar_cases: number;
  ai_source: AiSource;
  model: string;
}

export interface Incident {
  id: string;
  scenario_hidden: boolean;
  status: IncidentStatus;
  dependency_note: string | null;
  crash_eta_s: number | null;
  diagnosis: Diagnosis | null;
  recommendations: Recommendation[];
  sandbox: Sandbox | null;
  timeline: TimelineStep[];
  pr_url: string | null;
  revealed_scenario: string | null;
}

/**
 * Contract: { rec_id } | { manual: {...} }.
 * `options` (the choices picked on the fix card, label → choice) is an ADDITION
 * to contract v3 — confirm with Track A before the merge.
 */
export type TestRequest =
  | { rec_id: string; options?: Record<string, string> }
  | { manual: { memory_cap: number; copies: number; cache: boolean; version: string } };

// ── transport ──

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
export const POLL_MS = 1000;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  } catch {
    throw new ApiError(0, 'offline', 'Backend unreachable');
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const code = body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : null;
    throw new ApiError(res.status, code, `${init?.method ?? 'GET'} ${path} → ${res.status}`);
  }
  return body as T;
}

const post = <T>(path: string, body: unknown) => request<T>(path, { method: 'POST', body: JSON.stringify(body) });

// ── endpoints ──

export const getIncident = (): Promise<Incident | null> => (USE_MOCK ? mock.getIncident() : request('/incident'));

/** 202, then poll /incident for the result. */
export const testFix = (req: TestRequest): Promise<void> => (USE_MOCK ? mock.testFix(req) : post('/test', req));

/** 403 = wrong PIN. */
export const approve = (pin: string, rec_ids: string[]): Promise<Incident> =>
  USE_MOCK ? mock.approve(pin, rec_ids) : post('/approve', { pin, rec_ids });

export const undo = (pin: string): Promise<Incident> => (USE_MOCK ? mock.undo(pin) : post('/undo', { pin }));
