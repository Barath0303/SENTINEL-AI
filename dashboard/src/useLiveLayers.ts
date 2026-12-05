// Replaces the simulated per-layer metric.original with a genuinely measured
// one wherever a live measurement is actually obtainable, while the report
// screen is open. Falls back to the existing simulated placeholder (still
// labeled as such in the UI) whenever nothing real is reachable — this never
// pretends an unrelated pasted repo is our own running demo app.
import { useEffect, useRef, useState } from 'react';
import * as live from './live';
import { Analysis, LayerInfo, LayerKind } from './types';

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

export function useLiveLayers(analysis: Analysis | null): Analysis | null {
  const [layers, setLayers] = useState(analysis?.layers ?? []);
  const histories = useRef<Partial<Record<LayerKind, { t: number; v: number }[]>>>({});
  const baseLayers = useRef(analysis?.layers ?? []); // the static, code-derived layers to fall back to once an incident clears

  useEffect(() => {
    baseLayers.current = analysis?.layers ?? [];
    setLayers(analysis?.layers ?? []);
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
        const [status, db, incident] = await Promise.all([live.getStatus(), live.getDbLatency(), live.getIncident()]);
        if (stopped) return;
        applyReal('api', +(status.metrics.latency / 1000).toFixed(3));
        applyReal('server', Math.round(status.metrics.memory));
        applyReal('database', Math.round(db.db_latency_ms));

        const active = incident && incident.scenario && INCIDENT_IN_PROGRESS.has(incident.status);
        applyIncident(active ? SCENARIO_LAYER[incident!.scenario!] ?? null : null, active ? incident!.scenario : null);
      } catch { /* brain.py not running locally right now — leave simulated */ }
    };

    pollPreview();
    pollBackend();
    const id1 = setInterval(pollPreview, PREVIEW_POLL_MS);
    const id2 = setInterval(pollBackend, BACKEND_POLL_MS);
    return () => { stopped = true; clearInterval(id1); clearInterval(id2); };
  }, [analysis]);

  if (!analysis) return null;
  const score = Math.max(20, 100 - layers.reduce((a, l) => a + (l.status === 'bad' ? 16 : l.status === 'warn' ? 7 : 0), 0));
  return { ...analysis, layers, score };
}
