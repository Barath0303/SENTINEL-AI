import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Analysis } from '../types';
import { easeOut, spring } from '../motion';
import { Check } from './Icons';

const TINT = ['#ffffff', '#e0e7ff', '#ede9fe', '#ccfbf1', '#fef3c7'];
const LIFT = 46;            // px between plates in 3D
const COL_W = 460;          // width of each stack column
const RIGHT_X = 560;        // where the Shadow Box column starts
const STEP_MS = 1100;       // time to copy one layer
const STAGE_H = 500;

/**
 * The core moment: every layer of the live app is scanned and copied,
 * one by one, into an isolated Shadow Box.
 * phase: -1 = intro, 0..4 = copying layer i, 5 = ready
 */
export default function Creating({ analysis, onDone }: { analysis: Analysis; onDone: () => void }) {
  const [phase, setPhase] = useState(-1);
  const [copied, setCopied] = useState<number[]>([]);
  const started = useRef(false);
  const layers = analysis.layers;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const t0 = 700;
    layers.forEach((_, i) => {
      setTimeout(() => setPhase(i), t0 + i * STEP_MS);
      setTimeout(() => setCopied((c) => [...c, i]), t0 + i * STEP_MS + STEP_MS * 0.78);
    });
    setTimeout(() => setPhase(5), t0 + layers.length * STEP_MS + 150);
  }, [layers]);

  useEffect(() => {
    if (phase !== 5) return;
    const t = setTimeout(onDone, 2600);
    return () => clearTimeout(t);
  }, [phase, onDone]);

  const ready = phase === 5;
  const current = phase >= 0 && phase < 5 ? layers[phase] : null;
  const anchorY = (i: number) => STAGE_H / 2 + 70 - 0.85 * (4 - i) * LIFT; // screen y of plate i centre

  return (
    <div className="creating">
      <div className="creating-stage" style={{ width: RIGHT_X + COL_W, height: STAGE_H }}>
        {/* ORIGINAL */}
        <div className="iso-col" style={{ left: 0, width: COL_W }}>
          <motion.div className="iso" initial={{ rotateX: 58, rotateZ: -34, y: 70, opacity: 0 }} animate={{ rotateX: 58, rotateZ: -34, y: 70, opacity: 1 }} transition={spring.gentle}>
            {[4, 3, 2, 1, 0].map((i) => (
              <motion.div key={i} className="slice" style={{ background: TINT[i] }} initial={{ z: (4 - i) * LIFT }} animate={{ z: (4 - i) * LIFT, borderColor: phase === i ? '#7c3aed' : '#d4d8de', boxShadow: phase === i ? '0 0 0 3px rgba(124,58,237,.25), 0 20px 40px rgba(15,23,42,.12)' : '0 20px 40px rgba(15,23,42,.12)' }} transition={{ duration: 0.3 }}>
                <Plate i={i} />
                {phase === i && (
                  <motion.div className="scan" initial={{ left: '-30%' }} animate={{ left: '110%' }} transition={{ duration: STEP_MS / 1000 * 0.7, ease: 'easeInOut' }} />
                )}
              </motion.div>
            ))}
          </motion.div>
          <div className="iso-caption"><span className="chip" style={{ background: 'var(--original-soft)', color: 'var(--original)' }}>ORIGINAL · LIVE</span></div>
        </div>

        {/* PARTICLES — data flowing across */}
        <div className="particles" aria-hidden="true">
          <AnimatePresence>
            {current && Array.from({ length: 12 }, (_, k) => {
              const y = anchorY(phase);
              return (
                <motion.span key={phase + '-' + k} className="particle"
                  initial={{ left: 300, top: y, opacity: 0, scale: 0.6 }}
                  animate={{ left: [300, (300 + RIGHT_X + 160) / 2, RIGHT_X + 160], top: [y, y - 70 - (k % 3) * 18, y], opacity: [0, 1, 0], scale: [0.6, 1, 0.6] }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.75, delay: 0.12 + k * 0.045, ease: easeOut }} />
              );
            })}
          </AnimatePresence>
        </div>

        {/* SHADOW BOX */}
        <div className="iso-col" style={{ left: RIGHT_X, width: COL_W }}>
          <motion.div className="iso" initial={{ rotateX: 58, rotateZ: -34, y: 70 }} animate={{ rotateX: 58, rotateZ: -34, y: 70 }}>
            {[4, 3, 2, 1, 0].map((i) => {
              const begun = phase >= i;
              const done = copied.includes(i);
              return (
                <motion.div key={i} className="slice"
                  initial={{ z: (4 - i) * LIFT, opacity: 0, clipPath: 'inset(0 100% 0 0)' }}
                  animate={{
                    z: (4 - i) * LIFT,
                    opacity: begun ? 1 : 0,
                    clipPath: begun ? 'inset(0 0% 0 0)' : 'inset(0 100% 0 0)',
                    background: done ? '#f5f3ff' : 'rgba(245,243,255,0)',
                    borderColor: '#a78bfa',
                    boxShadow: ready ? '0 0 0 3px rgba(124,58,237,.35), 0 24px 60px rgba(124,58,237,.25)' : '0 20px 40px rgba(15,23,42,.10)',
                  }}
                  transition={{ duration: 0.55, ease: easeOut }}
                  style={{ borderStyle: done ? 'solid' : 'dashed', borderWidth: 1.5 }}>
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: done ? 1 : 0 }} transition={{ duration: 0.3 }} style={{ position: 'absolute', inset: 0 }}>
                    <Plate i={i} shadow />
                  </motion.div>
                  <AnimatePresence>
                    {done && (
                      <motion.span className="slice-label" style={{ color: 'var(--shadow)' }} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={spring.snappy}>
                        ✓ {layers[i].name}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </motion.div>
          <div className="iso-caption"><span className="chip" style={{ background: 'var(--shadow-soft)', color: 'var(--shadow)' }}>SHADOW BOX · COPY</span></div>
        </div>
      </div>

      {/* status under the scene */}
      <div className="creating-info">
        <AnimatePresence mode="wait">
          {!ready ? (
            <motion.div key={'c' + phase} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 20, fontWeight: 700 }}>{current ? `Copying layer ${phase + 1} of ${layers.length} · ${current.name}` : 'Preparing an isolated copy…'}</div>
              <div style={{ fontSize: 13.5, color: 'var(--text-2)', marginTop: 4 }}>{current ? current.details[0] : `${analysis.repo.fullName} · same version as live`}</div>
            </motion.div>
          ) : (
            <motion.div key="ready" initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring.gentle} style={{ textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--shadow)' }}>Shadow Box ready</div>
              <div className="ready-facts">
                {['Same version as live', 'Isolated — no real visitors', 'Test traffic ready'].map((f, k) => (
                  <motion.span key={f} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.snappy, delay: 0.15 + k * 0.1 }}><Check size={14} color="var(--good)" /> {f}</motion.span>
                ))}
              </div>
              <motion.button className="btn btn-shadow" style={{ marginTop: 14 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} onClick={onDone}>Open workspace →</motion.button>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="seg-progress">
          {layers.map((l, i) => (
            <span key={l.kind}><motion.i initial={{ width: 0 }} animate={{ width: copied.includes(i) ? '100%' : phase === i ? '60%' : '0%' }} transition={{ duration: phase === i ? STEP_MS / 1000 * 0.75 : 0.3, ease: 'easeOut' }} /></span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Plate({ i, shadow = false }: { i: number; shadow?: boolean }) {
  if (i === 0) {
    return (
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: shadow ? '#f5f3ff' : '#f1f5f9', borderRadius: 14, overflow: 'hidden' }}>
        <div style={{ height: 26, background: shadow ? '#6d28d9' : '#1e293b' }} />
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 8, padding: 10 }}>
          {(shadow ? ['#a78bfa', '#c4b5fd', '#a78bfa', '#c4b5fd'] : ['#0f766e', '#e11d48', '#dc2626', '#1d4ed8']).map((c, k) => <div key={k} style={{ background: c, borderRadius: 8 }} />)}
        </div>
      </div>
    );
  }
  const line = shadow ? '#a78bfa' : ['', '#a5b4fc', '#c4b5fd', '#5eead4', '#fcd34d'][i];
  return (
    <div style={{ position: 'absolute', inset: 16, display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10 }}>
      {Array.from({ length: 6 }, (_, k) => <div key={k} style={{ borderRadius: 8, border: '1.5px dashed ' + line }} />)}
    </div>
  );
}
