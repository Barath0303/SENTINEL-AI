import { AnimatePresence, motion, PanInfo, useAnimationControls } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Analysis } from '../types';
import { spring } from '../motion';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check } from './Icons';
import LayerVisual from './LayerVisual';
import ScaledFrame from './ScaledFrame';

const FMT = { w: 1440, h: 900 }; // one fixed desktop size

interface Props {
  analysis: Analysis;
  side: 0 | 1;
  onSide: (s: 0 | 1) => void;
  index: number;
  onIndex: (i: number) => void;
  fixedLayers: Set<number>;
  canReview: boolean;
  onReview: () => void;
}

const GAP = 40;
const CHROME = 40; // browser bar height in px (on screen)
const LABEL = 34;

/**
 * Screen 6 — Original vs Shadow Box at an EXACT screen format.
 * Swipe mode: one in focus, the other peeking (drag sideways, ← →).
 * Side by side: both at the same size.  ↑ ↓ changes layer on both.
 */
export default function CompareView({ analysis, side, onSide, index, onIndex, fixedLayers, canReview, onReview }: Props) {
  const [mode, setMode] = useState<'swipe' | 'split'>('swipe');
  const fmt = FMT;
  const viewport = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const controls = useAnimationControls();
  const prevIndex = useRef(index);
  const dir = index >= prevIndex.current ? 1 : -1;
  useEffect(() => { prevIndex.current = index; }, [index]);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const fit = () => setVp({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, []);

  // size of one browser frame so the page keeps its exact aspect ratio
  const maxW = mode === 'swipe' ? vp.w * 0.8 : (vp.w - GAP) / 2;
  const maxPageH = vp.h - CHROME - LABEL - 12;
  const pageScale = Math.max(0.05, Math.min(maxW / fmt.w, maxPageH / fmt.h));
  const frameW = fmt.w * pageScale;
  const frameH = fmt.h * pageScale + CHROME;

  const x0 = mode === 'swipe' ? (vp.w - frameW) / 2 : (vp.w - (frameW * 2 + GAP)) / 2;
  const x1 = mode === 'swipe' ? x0 - frameW - GAP : x0;
  const targetX = side === 0 || mode === 'split' ? x0 : x1;

  const first = useRef(true);
  useEffect(() => {
    if (!vp.w) return;
    if (first.current) { controls.set({ x: targetX }); first.current = false; return; }
    controls.start({ x: targetX, transition: { type: 'spring', stiffness: 200, damping: 26 } });
  }, [targetX, vp.w, controls]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    let next = side;
    if (info.offset.x < -frameW * 0.25 || info.velocity.x < -500) next = 1;
    else if (info.offset.x > frameW * 0.25 || info.velocity.x > 500) next = 0;
    if (next === side) controls.start({ x: targetX, transition: spring.normal });
    else onSide(next as 0 | 1);
  };

  const layer = analysis.layers[index];
  const fixed = fixedLayers.has(index);
  const n = analysis.layers.length;

  return (
    <div className="compare">
      <div className="compare-head">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Seg value={mode} onChange={(v) => setMode(v as 'swipe' | 'split')} options={[['swipe', 'Swipe'], ['split', 'Side by side']]} id="mode" />
          {mode === 'swipe' && (
            <Seg value={String(side)} onChange={(v) => onSide(Number(v) as 0 | 1)} options={[['0', '● Original'], ['1', '● Shadow Box']]} id="side" colors={['var(--original)', 'var(--shadow)']} />
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="icon-btn" style={{ width: 36, height: 36 }} onClick={() => onIndex(Math.max(0, index - 1))} aria-label="Previous layer"><ArrowUp size={16} /></button>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={layer.kind} initial={{ opacity: 0, y: dir * 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -dir * 10 }} transition={spring.snappy} style={{ fontSize: 14, fontWeight: 600, minWidth: 200, textAlign: 'center' }}>
              Layer {index + 1} / {n} · {layer.name}
            </motion.span>
          </AnimatePresence>
          <button className="icon-btn" style={{ width: 36, height: 36 }} onClick={() => onIndex(Math.min(n - 1, index + 1))} aria-label="Next layer"><ArrowDown size={16} /></button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {fixed && <span className="chip" style={{ background: 'var(--good-soft)', color: 'var(--good)' }}><Check size={12} /> passed on this layer</span>}
          <motion.button className="btn btn-primary" disabled={!canReview} whileTap={{ scale: 0.97 }} onClick={onReview}>Review &amp; apply →</motion.button>
        </div>
      </div>

      <div className="compare-viewport" ref={viewport}>
        {vp.w > 0 && (
          <motion.div className="compare-track" animate={controls} drag={mode === 'swipe' ? 'x' : false} dragMomentum={false} dragElastic={0.12} dragConstraints={{ left: x1 - 80, right: x0 + 80 }} onDragEnd={onDragEnd} style={{ gap: GAP, cursor: mode === 'swipe' ? 'grab' : 'default' }}>
            {(['original', 'shadow'] as const).map((variant, s) => {
              const focus = mode === 'split' || side === s;
              const isShadow = s === 1;
              return (
                <motion.div key={variant} className="compare-pane" style={{ width: frameW, transformPerspective: 1600 }} animate={{ scale: focus ? 1 : 0.8, opacity: focus ? 1 : 0.4, rotateY: focus ? 0 : s === 0 ? 8 : -8 }} transition={{ type: 'spring', stiffness: 200, damping: 26 }} onClick={() => !focus && onSide(s as 0 | 1)}>
                  <div className="pane-label" style={{ height: LABEL }}>
                    <span className="chip" style={{ background: isShadow ? 'var(--shadow-soft)' : 'var(--original-soft)', color: isShadow ? 'var(--shadow)' : 'var(--original)' }}>
                      {isShadow ? 'SHADOW BOX · test traffic' : 'ORIGINAL · live'}
                    </span>
                  </div>
                  <motion.div className="browser" layout transition={spring.normal} style={{ height: frameH, borderColor: isShadow ? '#d4bfff' : 'var(--line)' }}>
                    <div className="browser-bar" style={{ height: CHROME, background: isShadow ? '#f9f5ff' : 'var(--surface-2)' }}>
                      <i /><i /><i />
                      <span className="url mono">{isShadow ? 'shadow.' : ''}{analysis.repo.fullName.split('/')[1]}.app/{layer.kind === 'website' ? '' : layer.kind}</span>
                      {isShadow && fixed && <span className="chip" style={{ background: 'var(--good-soft)', color: 'var(--good)' }}><Check size={12} /> fix applied</span>}
                    </div>
                    <div style={{ position: 'relative', height: frameH - CHROME }}>
                      <AnimatePresence initial={false}>
                        <motion.div key={layer.kind} style={{ position: 'absolute', inset: 0 }} initial={{ y: dir * 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -dir * 40, opacity: 0 }} transition={spring.normal}>
                          <ScaledFrame width={fmt.w} height={fmt.h} bg="#fff">
                            <LayerVisual layer={layer} analysis={analysis} w={fmt.w} h={fmt.h} fixed={isShadow && fixed} />
                          </ScaledFrame>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </motion.div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
        {mode === 'swipe' && (
          <>
            <button className="icon-btn arrow-l" onClick={() => onSide(0)} aria-label="Show Original" style={{ opacity: side === 0 ? 0.3 : 1 }}><ArrowLeft /></button>
            <button className="icon-btn arrow-r" onClick={() => onSide(1)} aria-label="Show Shadow Box" style={{ opacity: side === 1 ? 0.3 : 1 }}><ArrowRight /></button>
          </>
        )}
      </div>

    </div>
  );
}

function Seg({ value, onChange, options, id, colors }: { value: string; onChange: (v: string) => void; options: string[][]; id: string; colors?: string[] }) {
  return (
    <div className="seg" role="tablist">
      {options.map(([v, label], k) => (
        <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)} style={{ padding: '7px 12px' }}>
          {value === v && <motion.span layoutId={'seg-' + id} className="thumb" transition={spring.snappy} />}
          <span style={{ position: 'relative' }}>
            {colors && label.startsWith('●') ? <><span style={{ color: colors[k] }}>●</span>{label.slice(1)}</> : label}
          </span>
        </button>
      ))}
    </div>
  );
}
