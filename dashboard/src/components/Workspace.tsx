import { AnimatePresence, motion } from 'framer-motion';
import { useRef, useState } from 'react';
import { Analysis, Rec } from '../types';
import { easeOut, spring } from '../motion';
import GraphCard from './GraphCard';
import LayerCard from './LayerCard';
import LayerDeck from './LayerDeck';
import RecCard, { TestState } from './RecCard';

interface Props {
  analysis: Analysis;
  index: number;
  onIndex: (i: number) => void;
  recState: Record<string, TestState>;
  flowStep: Record<string, number>;
  approved: boolean; // the real fix (if any) has actually been approved, not just tested
  onOption: (recId: string, optId: string, value: number) => void;
  onTestRec: (rec: Rec) => void;
  fixedLayers: Set<number>;
  testingLayer: number | null;
  flipped: boolean; // centre card shows the Shadow Box side
  error?: string | null; // why the last test could not start
}

interface Flight { rec: Rec; from: DOMRect; to: DOMRect }

/**
 * Screen 6 — fixes for THIS layer (left), the big centre card (right of it),
 * and one small Original-vs-Shadow graph. While a fix is tested the centre
 * card flips over to show the Shadow Box, then flips back.
 */
export default function Workspace(p: Props) {
  const a = p.analysis;
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const centreRef = useRef<HTMLDivElement | null>(null);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const here = a.recs.filter((r) => r.layer === p.index);
  const firstOpen = openId === '' ? null : here.find((r) => r.id === openId)?.id ?? here[0]?.id ?? null;
  const layer = a.layers[p.index];
  const passed = a.recs.filter((r) => p.recState[r.id] === 'passed').length;

  const test = (rec: Rec) => {
    const st = p.recState[rec.id];
    if (st === 'testing' || st === 'passed' || flight || p.testingLayer !== null) return; // the backend tests one fix at a time
    const from = cardRefs.current[rec.id]?.getBoundingClientRect();
    const to = centreRef.current?.getBoundingClientRect();
    if (!from || !to) return p.onTestRec(rec);
    setFlight({ rec, from, to });
  };

  return (
    <div className="workspace">
      {/* LEFT — fixes for the selected layer only */}
      <section className="col" aria-label="Recommended changes">
        <div className="col-title">Recommended for this layer</div>
        <div className="layer-filter" role="tablist" aria-label="Filter by layer">
          {a.layers.map((l, i) => {
            const n = a.recs.filter((r) => r.layer === i).length;
            return (
              <button key={l.kind} role="tab" aria-selected={i === p.index} className={i === p.index ? 'on' : ''} onClick={() => { p.onIndex(i); setOpenId(null); }}>
                {i === p.index && <motion.span layoutId="filter-thumb" className="thumb" transition={spring.snappy} />}
                <span style={{ position: 'relative' }}>{l.name.split(' ')[0]}{n > 0 && <b>{n}</b>}</span>
              </button>
            );
          })}
        </div>
        {p.error && <p className="err" role="alert" style={{ margin: '0 0 8px' }}>{p.error}</p>}
        <div className="recs">
          <AnimatePresence mode="popLayout" initial={false}>
            {here.length === 0 && (
              <motion.div key={'empty' + p.index} className="empty" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <div style={{ fontSize: 28 }}>✓</div>
                Nothing to fix in <b>{layer.name}</b>.
              </motion.div>
            )}
            {here.map((rec, k) => (
              <motion.div key={rec.id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: flight?.rec.id === rec.id ? 0.5 : 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ ...spring.normal, delay: k * 0.05 }}>
                <RecCard
                  ref={(el) => { cardRefs.current[rec.id] = el; }}
                  rec={rec}
                  state={p.recState[rec.id] ?? 'idle'}
                  flowStep={p.flowStep[rec.id] ?? 0}
                  approved={p.approved}
                  open={firstOpen === rec.id}
                  onToggle={() => setOpenId(firstOpen === rec.id ? '' : rec.id)}
                  onOption={(o, v) => p.onOption(rec.id, o, v)}
                  onTest={() => test(rec)}
                />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </section>

      {/* CENTRE — one big card that flips to the Shadow Box while testing */}
      <section className="center" aria-label="App layer">
        <div className="col-title" style={{ marginBottom: 12 }}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={String(p.flipped)} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} style={{ color: p.flipped ? 'var(--shadow)' : 'var(--original)' }}>
              {p.flipped ? '● Shadow Box · testing on the copy' : '● Original · live'}
            </motion.span>
          </AnimatePresence>
          <span>↑ ↓ to change layer</span>
        </div>
        <div ref={centreRef} className="flip-stage">
          <motion.div className="flip-inner" initial={false} animate={{ rotateY: p.flipped ? 180 : 0 }} transition={{ type: 'spring', stiffness: 120, damping: 18 }}>
            <motion.div className="flip-face" initial={false} animate={{ opacity: p.flipped ? 0 : 1 }} transition={{ duration: 0.1, delay: 0.18 }}>
              <LayerDeck analysis={a} index={p.index} onIndex={p.onIndex} size="xl" />
            </motion.div>
            <motion.div className="flip-face flip-back" initial={false} animate={{ opacity: p.flipped ? 1 : 0 }} transition={{ duration: 0.1, delay: 0.18 }}>
              <div className="deck deck-xl" style={{ height: '100%' }}>
                <div className="deck-card">
                  <LayerCard analysis={a} layer={layer} index={p.index} variant="shadow" fixed={p.fixedLayers.has(p.index)} testing={p.testingLayer === p.index} />
                </div>
              </div>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* RIGHT — one small graph + a calm status */}
      <section className="col side" aria-label="Original vs Shadow Box">
        <GraphCard layer={layer} index={p.index} shadowFixed={p.fixedLayers.has(p.index)} />
        <div className="panel shadow-status">
          <span className="chip" style={{ background: 'var(--shadow-soft)', color: 'var(--shadow)' }}>SHADOW BOX</span>
          <div style={{ fontSize: 13.5, marginTop: 10, lineHeight: 1.6 }}>
            <div>● Running · same version as live</div>
            <div>● {passed} fix{passed === 1 ? '' : 'es'} passed</div>
            <div style={{ color: 'var(--text-3)' }}>● Original untouched until you approve</div>
          </div>
        </div>
      </section>

      <AnimatePresence>
        {flight && (() => {
          const dx = flight.to.left + flight.to.width / 2 - (flight.from.left + flight.from.width / 2);
          const dy = flight.to.top + flight.to.height * 0.35 - flight.from.top;
          return (
            <motion.div key="flyer" className="flyer" style={{ left: flight.from.left, top: flight.from.top, width: Math.min(flight.from.width, 320) }}
              initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
              animate={{ x: [0, dx * 0.55, dx], y: [0, Math.min(0, dy) - 100, dy], scale: [1, 0.85, 0.4], opacity: [1, 1, 0] }}
              transition={{ duration: 0.7, ease: easeOut, times: [0, 0.5, 1] }}
              onAnimationComplete={() => { const r = flight.rec; setFlight(null); p.onTestRec(r); }}>
              {flight.rec.title}
            </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
