// Replaces the simulated per-layer metric.original with a genuinely measured
// one wherever a live measurement is actually obtainable, while the report
// screen is open. Falls back to the existing simulated placeholder (still
// labeled as such in the UI) whenever nothing real is reachable — this never
// pretends an unrelated pasted repo is our own running demo app.
import { useEffect, useRef, useState } from 'react';
import * as live from './live';
import { Analysis, LayerInfo, LayerKind, Rec } from './types';

const HISTORY_LEN = 20;
const PREVIEW_POLL_MS = 4000;
const BACKEND_POLL_MS = 1000;

// Our own known demo app — the only repo for which the real backend's
// memory/latency/db-latency genuinely describe what's shown here.
const DEMO_REPOS = new Set(['mdn360x-cook/shop-app']);

// Which layer each of the 4 scenarios actually shows up in, matching the
// metric that layer already displays (server: memory, database: query
// time, api: latency/errors).
const SCENARIO_LAYER: Record<string, LayerKind> = {
  memory_leak: 'server',
  slow_db: 'database',
  traffic_flood: 'api',
  bad_update: 'api',
};
const INCIDENT_IN_PROGRESS = new Set(['diagnosing', 'awaiting_approval', 'applying', 'verifying']);

// The real fix's Shadow Box steps — not a flow a human picks, brain.py already runs this on its own.
const LIVE_FLOW = ['Detect the real incident', 'Diagnose with AI', 'Test the fix in the real sandbox', 'Wait for approval'];

export interface LiveRec {
  rec: Rec;
  recommendation: live.LiveRecommendation;
}

/** after.memory/after.latency from sandbox.py, mapped to the unit each layer's metric already uses. */
function afterValueFor(kind: LayerKind, sandboxResult: NonNullable<live.LiveRecommendation['sandbox_result']>): number | null {
  const after = sandboxResult.after;
  if (!after) return null;
  if (kind === 'server') return after.memory != null ? Math.round(after.memory) : null;
  if (kind === 'database') return after.latency != null ? Math.round(after.latency) : null;
  if (kind === 'api') return after.latency != null ? +(after.latency / 1000).toFixed(3) : null;
  return null;
}

export function useLiveLayers(analysis: Analysis | null): { analysis: Analysis | null; liveRec: LiveRec | null; liveIncidentStatus: string | null } {
  const [layers, setLayers] = useState(analysis?.layers ?? []);
  const [liveRec, setLiveRec] = useState<LiveRec | null>(null);
  // The raw incident status, independent of `liveRec`/`badKind` below — those both
  // need `scenario` to be known (set only once diagnosis finishes, several seconds
  // in), so without this a screen that isn't LiveIncident.tsx shows nothing at all
  // for that whole window, even though an incident already exists and is visible
  // on the Live screen. This lets every screen react the instant one starts.
  const [liveIncidentStatus, setLiveIncidentStatus] = useState<string | null>(null);
  const histories = useRef<Partial<Record<LayerKind, { t: number; v: number }[]>>>({});
  const baseLayers = useRef(analysis?.layers ?? []); // the static, code-derived layers to fall back to once an incident clears

  useEffect(() => {
    baseLayers.current = analysis?.layers ?? [];
    setLayers(analysis?.layers ?? []);
    setLiveRec(null);
    setLiveIncidentStatus(null);
    histories.current = {};
  }, [analysis]);

  useEffect(() => {
    if (!analysis) return;
    let stopped = false;
    const previewUrl = analysis.preview.url;
    const isDemoRepo = DEMO_REPOS.has(analysis.repo.fullName.toLowerCase());

    const applyReal = (kind: LayerKind, value: number) => {
      const h = [...(histories.current[kind] ?? []), { t: Date.now(), v: value }].slice(-HISTORY_LEN);
      histories.current[kind] = h;
      setLayers((prev) => prev.map((l) => (l.kind === kind ? { ...l, metric: { ...l.metric, original: value, real: true, history: h } } : l)));
    };

    const pollPreview = async () => {
      if (!previewUrl) return;
      try {
        const t0 = performance.now();
        await fetch(previewUrl, { mode: 'no-cors', cache: 'no-store' });
        if (stopped) return;
        const seconds = (performance.now() - t0) / 1000;
        applyReal('website', +seconds.toFixed(2));
        applyReal('layout', +seconds.toFixed(2)); // same static page, no separate hydration step to time
      } catch { /* preview unreachable from the browser (CORS/offline) — leave simulated */ }
    };

    const applyIncident = (badKind: LayerKind | null, scenario: string | null) => {
      setLayers((prev) => prev.map((l) => {
        const base = baseLayers.current.find((b) => b.kind === l.kind) as LayerInfo;
        if (badKind && l.kind === badKind) {
          return {
            ...l, status: 'bad',
            summary: `Live incident: ${scenario}`,
            details: [`Sentinel detected a real ${scenario?.replace('_', ' ')} incident and is fixing it now`, ...base.details],
          };
        }
        return { ...l, status: base.status, summary: base.summary, details: base.details };
      }));
    };

    const pollBackend = async () => {
      if (!isDemoRepo) return;
      try {
        const [status, db, incident, rec] = await Promise.all([live.getStatus(), live.getDbLatency(), live.getIncident(), live.getRecommendation()]);
        if (stopped) return;
        applyReal('api', +(status.metrics.latency / 1000).toFixed(3));
        applyReal('server', Math.round(status.metrics.memory));
        applyReal('database', Math.round(db.db_latency_ms));

        setLiveIncidentStatus(incident && INCIDENT_IN_PROGRESS.has(incident.status) ? incident.status : null);

        const active = incident && incident.scenario && INCIDENT_IN_PROGRESS.has(incident.status);
        const badKind = active ? SCENARIO_LAYER[incident!.scenario!] ?? null : null;
        applyIncident(badKind, active ? incident!.scenario : null);

        // Deliberately NOT gated on `active`/badKind: the layer card should flip back to
        // healthy once resolved (that's what badKind above is for), but the live rec itself
        // — and with it the Review sheet's resolved/failed outcome and PR link — must survive
        // past that point, or approving it makes the result disappear right when it lands.
        const recKind = rec ? SCENARIO_LAYER[rec.scenario] ?? null : null;
        if (rec && recKind) {
          if (rec.sandbox_result) {
            const after = afterValueFor(recKind, rec.sandbox_result);
            if (after != null) {
              setLayers((prev) => prev.map((l) => (l.kind === recKind ? { ...l, metric: { ...l.metric, shadow: after } } : l)));
            }
          }
          const layerIndex = baseLayers.current.findIndex((l) => l.kind === recKind);
          setLiveRec({
            recommendation: rec,
            rec: {
              id: rec.id, layer: layerIndex, title: rec.title, why: rec.detail ?? 'Diagnosed live by Sentinel from the real running app.',
              source: 'runtime', impact: rec.impact, evidence: 40, history: 0, options: [], flow: LIVE_FLOW, real: true,
            },
          });
        } else {
          setLiveRec(null);
        }
      } catch { setLiveRec(null); setLiveIncidentStatus(null); /* brain.py not running locally right now — leave simulated */ }
    };

    pollPreview();
    pollBackend();
    const id1 = setInterval(pollPreview, PREVIEW_POLL_MS);
    const id2 = setInterval(pollBackend, BACKEND_POLL_MS);
    return () => { stopped = true; clearInterval(id1); clearInterval(id2); };
  }, [analysis]);

  if (!analysis) return { analysis: null, liveRec: null, liveIncidentStatus: null };
  const score = Math.max(20, 100 - layers.reduce((a, l) => a + (l.status === 'bad' ? 16 : l.status === 'warn' ? 7 : 0), 0));
  const recs = liveRec && liveRec.rec.layer >= 0 ? [...analysis.recs, liveRec.rec] : analysis.recs;
  return { analysis: { ...analysis, layers, score, recs }, liveRec, liveIncidentStatus };
}
