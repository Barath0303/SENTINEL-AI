import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { buildAnalysis } from '../analyze';
import { demoAnalysis } from '../demo';
import { fetchRepo } from '../github';
import { Analysis } from '../types';
import { spring } from '../motion';

const NAMES = ['Website', 'Layout & interactions', 'API', 'App server', 'Database'];
const TINT = ['#ffffff', '#e3e9ff', '#ede3ff', '#d4f7f9', '#fef3c7'];

export type AnalyseRequest = { owner: string; name: string } | null; // null = demo

/**
 * Really fetches the repo while the website "splits" into 5 layers in 3D.
 * Falls back to the built-in demo if GitHub can't be reached.
 */
export default function Analysing({ request, onDone }: { request: AnalyseRequest; onDone: (a: Analysis) => void }) {
  const [phase, setPhase] = useState(0);
  const [msg, setMsg] = useState(request ? `Connecting to GitHub…` : 'Loading the demo shop app…');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice in dev
    started.current = true;
    // Spaced across ~11s (not the repo fetch's real ~1-2s) so the layer-by-layer
    // reveal and its captions read as real analysis happening, not an instant flash
    // followed by a long frozen caption while minWait is still ticking down.
    const steps: { t: number; msg: string }[] = [
      { t: 900, msg: 'Splitting the website layer…' },
      { t: 2600, msg: 'Mapping layout & interactions…' },
      { t: 4300, msg: 'Tracing API routes…' },
      { t: 6000, msg: 'Inspecting the app server & Dockerfile…' },
      { t: 7700, msg: 'Checking the database layer…' },
      { t: 9400, msg: 'Cross-checking dependencies…' },
      { t: 10800, msg: 'Finishing up…' },
    ];
    steps.forEach(({ t, msg }, i) => setTimeout(() => { setPhase(i + 1); setMsg(msg); }, t));
    const minWait = new Promise((r) => setTimeout(r, 11300));
    const work: Promise<Analysis> = request
      ? fetchRepo(request.owner, request.name, setMsg).then((raw) => { setMsg('Sorting files into layers and checking the code…'); return buildAnalysis(raw); })
          .catch((e: Error) => demoAnalysis(`Couldn't read ${request.owner}/${request.name}: ${e.message}. Showing the built-in demo instead.`))
      : Promise.resolve(demoAnalysis());
    Promise.all([work, minWait]).then(([a]) => {
      setMsg(`${a.recs.length} things to improve across ${a.layers.filter((l) => l.status !== 'ok').length} layers`);
      setTimeout(() => onDone(a), 700);
    });
  }, [request, onDone]);

  const separated = Math.max(0, phase - 1);

  return (
    <div className="analyse">
      <div className="iso-stage">
        <motion.div className="iso" initial={false} animate={phase >= 1 ? { rotateX: 58, rotateZ: -34, y: 90 } : { rotateX: 0, rotateZ: 0, y: 0 }} transition={spring.gentle}>
          {[4, 3, 2, 1, 0].map((i) => {
            const out = i < separated || phase >= 6;
            return (
              <motion.div key={i} className="slice" initial={false} animate={{ z: out ? (4 - i) * 54 : 0, opacity: phase === 0 && i !== 0 ? 0 : 1 }} transition={spring.gentle} style={{ background: TINT[i] }}>
                {i === 0 ? <MiniSite /> : <Grid i={i} />}
                <AnimatePresence>
                  {out && phase >= 1 && (
                    <motion.span className="slice-label" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={spring.snappy}>{NAMES[i]}</motion.span>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </motion.div>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={msg} className="analyse-status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>{msg}</motion.div>
      </AnimatePresence>
      <div className="progress"><motion.div initial={{ width: '0%' }} animate={{ width: Math.min(100, (phase / 7) * 100) + '%' }} transition={spring.gentle} /></div>
    </div>
  );
}

function MiniSite() {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: '#f1f5f9' }}>
      <div style={{ height: 30, background: '#1e293b' }} />
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, padding: 10 }}>
        {['#0f766e', '#e11d48', '#dc2626', '#1d4ed8'].map((c) => <div key={c} style={{ background: c, borderRadius: 8 }} />)}
      </div>
      <div style={{ height: 40, margin: '0 10px 10px', background: '#fff', borderRadius: 8 }} />
    </div>
  );
}

function Grid({ i }: { i: number }) {
  const line = ['', '#9fb4ff', '#d4bfff', '#5fdde5', '#fcd34d'][i];
  return (
    <div style={{ position: 'absolute', inset: 16, display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10 }}>
      {Array.from({ length: 6 }, (_, k) => <div key={k} style={{ borderRadius: 8, border: '1.5px dashed ' + line }} />)}
    </div>
  );
}
