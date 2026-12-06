// ─────────────────────────────────────────────────────────────
// In-browser stand-in for the Sentinel backend's Shadow Box, used while
// VITE_USE_MOCK is on. It answers api.ts with contract-v3 shapes; the
// timers live HERE, the UI only reacts to what it polls.
//
// Mock-only conventions (never in the real backend):
//   • loadAnalysis(): the real backend builds its own recommendations;
//     the mock borrows the ones the repo analysis produced.
//   • PIN "0000" → 403 wrong PIN. Any other non-empty PIN is accepted.
//   • A fix marked willFail fails until its options are changed.
// ─────────────────────────────────────────────────────────────
import { ApiError } from './apiError';
import type { Incident, IncidentStatus, TestRequest } from './api';
import type { Analysis, Rec } from './types';

const STEP_MS = 650; // per step of a fix's flow
const APPLY_MS = 1600; // swapping traffic
const VERIFY_MS = 3000; // the real check after a swap is 20 s
const LATENCY = 80;

let incident: Incident | null = null;
let analysis: Analysis | null = null;
let generation = 0;
let nextId = 1;
const failedWith: Record<string, string> = {}; // rec id → options that failed
const timers: ReturnType<typeof setTimeout>[] = [];

const iso = () => new Date().toISOString();
const reply = <T>(fn: () => T): Promise<T> =>
  new Promise((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(structuredClone(fn()));
      } catch (e) {
        reject(e);
      }
    }, LATENCY),
  );

function later(ms: number, fn: () => void) {
  const gen = generation;
  timers.push(setTimeout(() => gen === generation && fn(), ms));
}
const step = (s: string) => incident?.timeline.push({ step: s, timestamp: iso() });
const setStatus = (s: IncidentStatus) => { if (incident) incident.status = s; };
const recOf = (id: string): Rec | undefined => analysis?.recs.find((r) => r.id === id);

/** Mock-only: the Shadow Box was created for this analysis. */
export function loadAnalysis(a: Analysis) {
  generation++;
  timers.forEach(clearTimeout);
  timers.length = 0;
  analysis = a;
  for (const k of Object.keys(failedWith)) delete failedWith[k];
  incident = {
    id: String(nextId++),
    scenario_hidden: false,
    status: 'awaiting_test',
    dependency_note: null,
    crash_eta_s: null,
    diagnosis: null,
    recommendations: a.recs.map((r) => ({
      id: r.id,
      layer_id: a.layers[r.layer]?.kind ?? String(r.layer),
      title: r.title,
      detail: r.why,
      impact: r.impact,
      trust: r.evidence + r.history,
      tag: r.source,
      test: 'idle',
    })),
    sandbox: null,
    timeline: [{ step: 'shadow box created', timestamp: iso() }],
    pr_url: null,
    revealed_scenario: null,
  };
}

export function getIncident(): Promise<Incident | null> {
  return reply(() => incident);
}

export function testFix(req: TestRequest): Promise<void> {
  return reply(() => {
    if (!('rec_id' in req)) throw new ApiError(400, 'manual_not_supported', 'Manual tests are not part of this flow');
    if (!incident || !analysis || !['awaiting_test', 'awaiting_approval', 'needs_review'].includes(incident.status)) {
      throw new ApiError(409, 'not_testable', 'A test is already running, or nothing can be tested now');
    }
    const r = incident.recommendations.find((x) => x.id === req.rec_id);
    const def = recOf(req.rec_id);
    if (!r || !def) throw new ApiError(404, 'unknown_rec', 'Unknown recommendation');

    const opts = JSON.stringify(req.options ?? {});
    const passes = !def.willFail || (def.options.length > 0 && failedWith[r.id] !== undefined && failedWith[r.id] !== opts);
    const recId = r.id;
    r.test = 'testing';
    setStatus('testing');

    later(Math.max(1, def.flow.length) * STEP_MS, () => {
      if (!incident || !analysis) return;
      const x = incident.recommendations.find((y) => y.id === recId);
      if (!x) return;
      x.test = passes ? 'passed' : 'failed';
      if (passes) x.trust = Math.min(100, x.trust + 40); // "Shadow Box test" part of the score
      else failedWith[recId] = opts;
      const m = analysis.layers[def.layer]?.metric;
      if (m) incident.sandbox = { before: { [m.label]: m.original }, after: { [m.label]: passes ? m.shadow : m.original * 0.97 }, passed: passes };
      step(`tested: ${x.title} ${passes ? 'passed' : 'failed'}`);
      const passed = incident.recommendations.filter((y) => y.test === 'passed');
      setStatus(passed.some((y) => y.trust >= 60) ? 'awaiting_approval' : passed.length ? 'needs_review' : 'awaiting_test');
    });
  });
}

export function approve(pin: string, rec_ids: string[]): Promise<Incident> {
  return reply(() => {
    if (!incident || incident.status !== 'awaiting_approval') throw new ApiError(409, 'not_approvable', 'Nothing to approve');
    const ok = rec_ids.length > 0 && rec_ids.every((id) => incident!.recommendations.find((r) => r.id === id)?.test === 'passed');
    if (!ok) throw new ApiError(409, 'not_approvable', 'Only fixes that passed the Shadow Box can be applied');
    if (!pin) throw new ApiError(400, 'pin_required', 'PIN required');
    if (pin === '0000') throw new ApiError(403, 'wrong_pin', 'Wrong PIN');
    step('approved');
    setStatus('applying');
    later(APPLY_MS, () => {
      step('swapped');
      setStatus('verifying');
      later(VERIFY_MS, () => {
        step('verified');
        setStatus('resolved');
        // Mock: point at the repo's pull requests page rather than inventing a PR number.
        if (incident && analysis && !analysis.repo.demo) incident.pr_url = `${analysis.repo.url.replace(/\/+$/, '')}/pulls`;
      });
    });
    return incident;
  });
}

export function undo(pin: string): Promise<Incident> {
  return reply(() => {
    if (!incident || !['verifying', 'resolved', 'failed'].includes(incident.status)) throw new ApiError(409, 'not_undoable', 'Nothing to undo');
    if (!pin) throw new ApiError(400, 'pin_required', 'PIN required');
    if (pin === '0000') throw new ApiError(403, 'wrong_pin', 'Wrong PIN');
    generation++; // cancel a pending verify
    incident.pr_url = null;
    step('undone: traffic back on the original');
    setStatus('awaiting_approval'); // the passed fixes are still there to apply again
    return incident;
  });
}
