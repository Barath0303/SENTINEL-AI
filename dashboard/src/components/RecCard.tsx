import { AnimatePresence, motion } from 'framer-motion';
import { forwardRef } from 'react';
import { NEEDED_TO_APPLY, Rec, recScore } from '../types';
import { spring } from '../motion';
import { Check, Cross } from './Icons';

export type TestState = 'idle' | 'testing' | 'passed' | 'failed';

interface Props {
  rec: Rec;
  state: TestState;
  flowStep: number;              // how far the test has got (while testing)
  approved?: boolean;            // for a real rec: has the human actually approved it yet
  open: boolean;
  onToggle: () => void;
  onOption: (optId: string, value: number) => void;
  onTest: () => void;
}

/**
 * One recommendation. Collapsed = what + expected result + readiness.
 * Open = why, the score explained in plain words, options you can change,
 * and the steps the fix will run through (they light up while testing).
 */
const RecCard = forwardRef<HTMLDivElement, Props>(function RecCard({ rec, state, flowStep, approved, open, onToggle, onOption, onTest }, ref) {
  const tested = state === 'passed';
  const score = recScore(rec, tested);
  const parts = [
    { label: 'Proof found', sub: rec.source === 'code' ? 'in your code' : 'in live numbers', val: rec.evidence, max: 40, color: 'var(--original)' },
    { label: 'Shadow Box test', sub: tested ? 'passed' : state === 'failed' ? 'did not help' : 'not run yet', val: tested ? 40 : 0, max: 40, color: 'var(--shadow)' },
    { label: 'Seen before', sub: 'in past incidents', val: rec.history, max: 20, color: 'var(--text-3)' },
  ];

  return (
    <motion.div ref={ref} layout transition={spring.normal} className={'rec state-' + state + (open ? ' open' : '')}>
      <button className="rec-top" onClick={onToggle} aria-expanded={open}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="chip" style={{ background: rec.source === 'code' ? 'var(--accent-soft)' : 'var(--warn-soft)', color: rec.source === 'code' ? 'var(--accent)' : 'var(--warn)' }}>
            {rec.source === 'code' ? 'From your code' : rec.real ? 'From the live incident' : 'From live numbers (simulated)'}
          </span>
          <span style={{ flex: 1 }} />
          <motion.span animate={{ rotate: open ? 180 : 0 }} style={{ color: 'var(--text-3)', fontSize: 14 }}>▾</motion.span>
        </div>
        <h3>{rec.title}</h3>
        <div className="rec-summary">
          <Status state={state} impact={rec.impact} />
          <span className="readiness" title="Needs 60 to apply">
            <span className="mono">{score}</span>/100
          </span>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring.normal} style={{ overflow: 'hidden' }}>
            <div className="rec-body">
              <p className="why">{rec.why}</p>

              <div className="sec-title">Why this score</div>
              <div className="score-stack" aria-label={`Score ${score} of 100, needs ${NEEDED_TO_APPLY}`}>
                {parts.map((p) => <motion.span key={p.label} animate={{ width: p.val + '%' }} transition={spring.gentle} style={{ background: p.color }} />)}
                <span className="threshold" style={{ left: NEEDED_TO_APPLY + '%' }}><em>needs {NEEDED_TO_APPLY}</em></span>
              </div>
              <div className="score-parts">
                {parts.map((p) => (
                  <div key={p.label}>
                    <i style={{ background: p.color }} />
                    <span><b>{p.label}</b> <small>{p.sub}</small></span>
                    <span className="mono">{p.val}/{p.max}</span>
                  </div>
                ))}
              </div>

              {rec.options.length > 0 && (
                <>
                  <div className="sec-title">Options</div>
                  {rec.options.map((o) => (
                    <div key={o.id} className="opt">
                      <span>{o.label}</span>
                      <div className="seg" role="radiogroup" aria-label={o.label}>
                        {o.choices.map((c, k) => (
                          <button key={c} role="radio" aria-checked={o.value === k} className={o.value === k ? 'on' : ''} disabled={state === 'testing'} onClick={() => onOption(o.id, k)}>
                            {o.value === k && <motion.span layoutId={rec.id + o.id} className="thumb" transition={spring.snappy} />}
                            <span style={{ position: 'relative' }}>{c}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              )}

              <div className="sec-title">What happens in the Shadow Box</div>
              <ol className="flow">
                {rec.flow.map((s, k) => {
                  // the real fix's last step is "Wait for approval" — only genuinely done once it has been
                  const isLiveWaitStep = rec.real && k === rec.flow.length - 1;
                  const done = isLiveWaitStep ? !!approved : tested || (state === 'testing' && k < flowStep) || (state === 'failed' && k < rec.flow.length - 1);
                  const active = state === 'testing' && k === flowStep;
                  const failedHere = state === 'failed' && k === rec.flow.length - 1;
                  return (
                    <li key={s} className={(done ? 'done ' : '') + (active ? 'active ' : '') + (failedHere ? 'fail' : '')}>
                      <motion.span className="node" animate={active ? { scale: [1, 1.25, 1] } : { scale: 1 }} transition={active ? { duration: 0.8, repeat: Infinity } : spring.snappy}>
                        {done ? <Check size={11} color="#fff" /> : failedHere ? <Cross size={11} color="#fff" /> : k + 1}
                      </motion.span>
                      <span>{s}</span>
                    </li>
                  );
                })}
              </ol>

              <motion.button className="btn btn-shadow" style={{ width: '100%', marginTop: 12 }} whileTap={{ scale: 0.98 }} disabled={state === 'testing' || tested} onClick={onTest}>
                {state === 'testing' ? 'Testing…' : tested ? 'Passed ✓' : state === 'failed' ? 'Try again with other options' : 'Test in Shadow Box'}
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
});

export default RecCard;

function Status({ state, impact }: { state: TestState; impact: string }) {
  if (state === 'testing') return <span className="chip" style={{ background: 'var(--shadow-soft)', color: 'var(--shadow)' }}>Testing…</span>;
  if (state === 'passed') return <span className="chip" style={{ background: 'var(--good-soft)', color: 'var(--good)' }}><Check size={12} /> {impact}</span>;
  if (state === 'failed') return <span className="chip" style={{ background: 'var(--bad-soft)', color: 'var(--bad)' }}><Cross size={12} /> No improvement</span>;
  return <span className="chip" style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}>Expected: {impact}</span>;
}
