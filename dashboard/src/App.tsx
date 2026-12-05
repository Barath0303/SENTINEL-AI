import { AnimatePresence, motion, PresenceContext } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from './api';
import type { Incident, IncidentStatus } from './api';
import * as live from './live';
import Analysing, { AnalyseRequest } from './components/Analysing';
import CompareView from './components/CompareView';
import Creating from './components/Creating';
import { Back, Compare as CompareIcon } from './components/Icons';
import Landing from './components/Landing';
import { TestState } from './components/RecCard';
import FullReport from './components/FullReport';
import LiveIncident from './components/LiveIncident';
import Report from './components/Report';
import ReviewSheet, { Change } from './components/ReviewSheet';
import TopBar, { Tone } from './components/TopBar';
import Workspace from './components/Workspace';
import * as mock from './mock';
import { screenVariants, spring } from './motion';
import { Analysis, Rec } from './types';
import { useLiveLayers } from './useLiveLayers';

type Screen = 'landing' | 'analysing' | 'report' | 'fullreport' | 'creating' | 'workspace' | 'compare' | 'live';
const STEP_MS = 650; // how fast a fix's steps tick on the card while the backend tests it (visual only)
const SHEET_STATUSES: IncidentStatus[] = ['applying', 'verifying', 'resolved', 'failed'];

export default function App() {
  const [screen, setScreen] = useState<Screen>('landing');
  const [request, setRequest] = useState<AnalyseRequest>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const liveAnalysis = useLiveLayers(analysis);
  const [layer, setLayer] = useState(0);
  const [side, setSide] = useState<0 | 1>(0);
  const [incident, setIncident] = useState<Incident | null>(null); // the Shadow Box session, from the backend
  const [shadowReady, setShadowReady] = useState(false);
  const [retry, setRetry] = useState<Set<string>>(new Set()); // failed fixes whose options were changed since
  const [flowStep, setFlowStep] = useState<Record<string, number>>({});
  const [justDone, setJustDone] = useState<number | null>(null); // keeps the centre card flipped for a moment
  const [reviewOpen, setReviewOpen] = useState(false);
  const [liveConfirmed, setLiveConfirmed] = useState(true); // false when entered via a bad layer's "Shadow Paging?" gate
  const [liveIssueLayer, setLiveIssueLayer] = useState<string | null>(null);
  const [closedAt, setClosedAt] = useState<IncidentStatus | null>(null); // sheet closed by hand at this status
  const [testErr, setTestErr] = useState<string | null>(null);

  const nLayers = analysis?.layers.length ?? 5;
  const status = incident?.status ?? null;

  // ── poll the backend (or the mock) once the Shadow Box exists ──
  const poll = useCallback(async () => {
    try {
      setIncident(await api.getIncident());
    } catch {
      /* keep the last good state */
    }
  }, []);
  useEffect(() => {
    if (!shadowReady) return;
    poll();
    const id = setInterval(poll, api.POLL_MS);
    return () => clearInterval(id);
  }, [shadowReady, poll]);

  // ── fix states come from the backend ──
  const recState = useMemo(() => {
    const out: Record<string, TestState> = {};
    for (const r of incident?.recommendations ?? []) out[r.id] = r.test === 'failed' && retry.has(r.id) ? 'idle' : r.test;
    return out;
  }, [incident, retry]);

  const testingRec = analysis?.recs.find((r) => recState[r.id] === 'testing') ?? null;

  // steps light up one by one while the backend is testing (stops on the last one until the result arrives)
  useEffect(() => {
    if (!testingRec) return;
    const id = testingRec.id;
    const last = Math.max(0, testingRec.flow.length - 1);
    setFlowStep((f) => ({ ...f, [id]: 0 }));
    const t = setInterval(() => setFlowStep((f) => ({ ...f, [id]: Math.min(last, (f[id] ?? 0) + 1) })), STEP_MS);
    return () => clearInterval(t);
  }, [testingRec?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // when a result arrives, keep the centre card on the Shadow Box side for a moment
  const prevStates = useRef<Record<string, TestState>>({});
  const flipBack = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    for (const r of analysis?.recs ?? []) {
      const now = recState[r.id];
      if (prevStates.current[r.id] === 'testing' && (now === 'passed' || now === 'failed')) {
        setJustDone(r.layer);
        clearTimeout(flipBack.current);
        flipBack.current = setTimeout(() => setJustDone((l) => (l === r.layer ? null : l)), 1800);
      }
    }
    prevStates.current = { ...recState };
  }, [recState, analysis]);
  useEffect(() => () => clearTimeout(flipBack.current), []);

  // ── actions: each only asks the backend; the next poll shows the result ──
  const testRec = useCallback((rec: Rec) => {
    setTestErr(null);
    setRetry((s) => { const n = new Set(s); n.delete(rec.id); return n; });
    const options = Object.fromEntries(rec.options.map((o) => [o.label, o.choices[o.value]]));
    api.testFix({ rec_id: rec.id, options }).then(poll, (e) => {
      const ae = e instanceof api.ApiError ? e : null;
      setTestErr(ae?.status === 409 ? 'One test at a time. Wait for the current one to finish.' : ae?.status === 0 ? 'Backend offline. Try again in a moment.' : 'Test could not start.');
      poll();
    });
  }, [poll]);

  const setOption = useCallback((recId: string, optId: string, value: number) => {
    setAnalysis((a) => a && ({ ...a, recs: a.recs.map((r) => r.id !== recId ? r : { ...r, options: r.options.map((o) => (o.id === optId ? { ...o, value } : o)) }) }));
    setRetry((s) => new Set(s).add(recId)); // a failed fix becomes testable again with new options
  }, []);

  const approve = useCallback(async (pin: string, ids: string[]) => {
    const updated = await api.approve(pin, ids);
    setClosedAt(null);
    setIncident(updated);
    poll();
  }, [poll]);

  const undo = useCallback(async (pin: string) => {
    const updated = await api.undo(pin);
    setIncident(updated);
    setReviewOpen(false);
    poll();
  }, [poll]);

  const fixedLayers = useMemo(() => {
    const s = new Set<number>();
    analysis?.recs.forEach((r) => recState[r.id] === 'passed' && s.add(r.layer));
    return s;
  }, [analysis, recState]);

  const testingLayer = testingRec ? testingRec.layer : null;

  const changes: Change[] = useMemo(() => {
    if (!analysis) return [];
    return analysis.recs.filter((r) => recState[r.id] === 'passed').map((r) => ({
      id: r.id, title: r.title + (r.options.length ? ` (${r.options.map((o) => o.choices[o.value]).join(', ')})` : ''), layer: analysis.layers[r.layer].name, impact: r.impact,
    }));
  }, [analysis, recState]);

  // ── keyboard: ↑ ↓ layers, ← → original / shadow ──
  const sheetVisible = reviewOpen || (status !== null && SHEET_STATUSES.includes(status) && closedAt !== status);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (sheetVisible || t.closest('input, select, textarea')) return;
      if (['report', 'workspace', 'compare'].includes(screen)) {
        if (e.key === 'ArrowDown') { e.preventDefault(); setLayer((i) => Math.min(nLayers - 1, i + 1)); }
        if (e.key === 'ArrowUp') { e.preventDefault(); setLayer((i) => Math.max(0, i - 1)); }
      }
      if (screen === 'compare') {
        if (e.key === 'ArrowRight') setSide(1);
        if (e.key === 'ArrowLeft') setSide(0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, sheetVisible, nLayers]);

  const onAnalysed = useCallback((a: Analysis) => {
    setAnalysis(a);
    setIncident(null); setShadowReady(false); setRetry(new Set()); setFlowStep({}); setJustDone(null); setClosedAt(null); setReviewOpen(false);
    setLayer(Math.max(0, a.layers.findIndex((l) => l.status === 'bad')));
    setScreen('report');
  }, []);

  const createShadow = useCallback(() => {
    // Mock only: the real backend builds its own Shadow Box and recommendations.
    if (api.USE_MOCK && analysis) mock.loadAnalysis(analysis);
    setShadowReady(true);
    setScreen('creating');
  }, [analysis]);

  const goWorkspace = useCallback(() => setScreen('workspace'), []);
  const closeSheet = useCallback(() => { setReviewOpen(false); setClosedAt(status); }, [status]);

  const pill: { text: string; tone: Tone } | null = (() => {
    if (status === 'resolved') return { text: 'Recovered', tone: 'good' };
    if (status === 'failed') return { text: 'Recovery failed', tone: 'bad' };
    if (status === 'applying' || status === 'verifying') return { text: 'Swapping & checking', tone: 'shadow' };
    switch (screen) {
      case 'landing': return null;
      case 'analysing': return { text: 'Analysing', tone: 'accent' };
      case 'report': { const n = liveAnalysis?.layers.filter((l) => l.status !== 'ok').length ?? 0; return { text: `${n} layer${n === 1 ? '' : 's'} need attention`, tone: n ? 'bad' : 'good' }; }
      case 'fullreport': return { text: `Health score ${liveAnalysis?.score ?? ''}`, tone: 'accent' };
      case 'creating': return { text: 'Creating Shadow Box', tone: 'shadow' };
      case 'live': return { text: liveIssueLayer ? 'Shadow Paging' : 'Live', tone: 'shadow' };
      default: return testingLayer !== null ? { text: 'Testing in Shadow Box', tone: 'shadow' } : { text: `${fixedLayers.size} fix${fixedLayers.size === 1 ? '' : 'es'} passed`, tone: fixedLayers.size ? 'good' : 'neutral' };
    }
  })();

  return (
    <div className="app">
      <TopBar repo={analysis?.repo.fullName ?? (request ? `${request.owner}/${request.name}` : null)} status={pill}>
        <AnimatePresence mode="popLayout">
          {screen === 'compare' && (
            <motion.button key="back" className="btn btn-ghost" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={spring.snappy} onClick={() => setScreen('workspace')}>
              <Back size={16} /> Workspace
            </motion.button>
          )}
          {screen === 'workspace' && (
            <motion.button key="compare" className="btn btn-primary" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={spring.snappy} whileTap={{ scale: 0.97 }} onClick={() => { setSide(fixedLayers.has(layer) ? 1 : 0); setScreen('compare'); }}>
              <CompareIcon size={16} color="#fff" /> Compare
            </motion.button>
          )}
        </AnimatePresence>
      </TopBar>

      <div className="screen">
        <AnimatePresence mode="wait">
          <motion.div key={screen} variants={screenVariants} initial="initial" animate="animate" exit="exit" style={{ height: '100%' }}>
            {/* Only this wrapper takes part in the screen exit. framer-motion 11.18 never un-registers motion
                components that unmount mid-screen (e.g. the deck re-keying its cards), which otherwise
                leaves the old screen stuck at opacity 0 and the next one never mounts. */}
            <PresenceContext.Provider value={null}>
              {screen === 'landing' && (
                <Landing
                  onAnalyse={(owner, name) => { live.reset().catch(() => {}); setRequest({ owner, name }); setAnalysis(null); setScreen('analysing'); }}
                  onDemo={() => { live.reset().catch(() => {}); setRequest(null); setAnalysis(null); setScreen('analysing'); }}
                />
              )}
              {screen === 'analysing' && <Analysing request={request} onDone={onAnalysed} />}
              {liveAnalysis && screen === 'report' && <Report analysis={liveAnalysis} index={layer} onIndex={setLayer} onFullReport={() => setScreen('fullreport')} />}
              {liveAnalysis && screen === 'fullreport' && (
                <FullReport analysis={liveAnalysis} onBack={() => setScreen('report')} onOpenLayer={(i) => { setLayer(i); setScreen('report'); }}
                  onCreateShadow={createShadow}
                  onWatchLive={() => { setLiveConfirmed(true); setScreen('live'); }}
                  onLayerIssue={(i) => { setLiveConfirmed(false); setLiveIssueLayer(liveAnalysis.layers[i].name); setScreen('live'); }} />
              )}
              {screen === 'live' && <LiveIncident onBack={() => setScreen(analysis ? 'fullreport' : 'landing')} startConfirmed={liveConfirmed} issueLayer={liveIssueLayer} />}
              {analysis && screen === 'creating' && <Creating analysis={analysis} onDone={goWorkspace} />}
              {analysis && screen === 'workspace' && (
                <Workspace analysis={analysis} index={layer} onIndex={setLayer} recState={recState} flowStep={flowStep} onOption={setOption}
                  onTestRec={testRec} fixedLayers={fixedLayers} testingLayer={testingLayer} flipped={testingLayer === layer || justDone === layer} error={testErr} />
              )}
              {analysis && screen === 'compare' && (
                <CompareView analysis={analysis} side={side} onSide={setSide} index={layer} onIndex={setLayer} fixedLayers={fixedLayers} canReview={changes.length > 0 && status === 'awaiting_approval'} onReview={() => { setClosedAt(null); setReviewOpen(true); }} />
              )}
            </PresenceContext.Provider>
          </motion.div>
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {sheetVisible && (
          <ReviewSheet key={'sheet-' + (incident?.id ?? '')} changes={changes} status={status} prUrl={incident?.pr_url ?? null} onApprove={approve} onUndo={undo} onClose={closeSheet} />
        )}
      </AnimatePresence>
    </div>
  );
}
