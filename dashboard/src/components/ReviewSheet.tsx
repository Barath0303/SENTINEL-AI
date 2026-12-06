import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { ApiError, IncidentStatus, USE_MOCK } from '../api';
import { draw, spring } from '../motion';
import { Check, Cross, Git } from './Icons';

export interface Change { id: string; title: string; layer: string; impact: string }

export interface Report {
  before: Record<string, number> | null;
  after: Record<string, number> | null;
  timeToResolve: number | null;
}

interface Props {
  changes: Change[];
  status: IncidentStatus | null; // drives which stage is shown
  prUrl: string | null;
  canUndo?: boolean; // false once a real brain.py fix was applied — it has no /undo
  report?: Report | null; // real before/after metrics — only set for the one real live fix
  onApprove: (pin: string, recIds: string[]) => Promise<void>;
  onUndo: (pin: string) => Promise<void>;
  onClose: () => void;
}

const fmt = (v: number) => (Number.isInteger(v) ? v : v.toFixed(2));

function ReportCard({ report }: { report: Report }) {
  if (!report.before) return null;
  return (
    <div className="pr-card" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
      <strong>Before → after</strong>
      {Object.entries(report.before).map(([k, before]) => {
        const after = report.after?.[k];
        const better = after != null && after < before;
        const worse = after != null && after > before;
        return (
          <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ color: 'var(--text-2)', textTransform: 'capitalize' }}>{k}</span>
            <span className="mono">
              {fmt(before)}
              {after != null && (
                <> {'→'} <strong style={{ color: better ? 'var(--good)' : worse ? 'var(--bad)' : 'inherit' }}>{fmt(after)}</strong></>
              )}
            </span>
          </div>
        );
      })}
      {report.timeToResolve != null && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
          <span style={{ color: 'var(--text-2)' }}>Time to resolve</span>
          <span className="mono">{report.timeToResolve.toFixed(1)}s</span>
        </div>
      )}
    </div>
  );
}

type Stage = 'review' | 'swapping' | 'verifying' | 'done' | 'failed';

function stageFor(status: IncidentStatus | null): Stage {
  switch (status) {
    case 'applying': return 'swapping';
    case 'verifying': return 'verifying';
    case 'resolved': return 'done';
    case 'failed': return 'failed';
    default: return 'review';
  }
}

/** The server's answer, in plain words. Nothing is checked here except "did you type something". */
function explain(e: unknown, what: string) {
  const ae = e instanceof ApiError ? e : null;
  if (ae?.status === 403) return 'Wrong PIN. Try again.';
  if (ae?.status === 409) return `Can’t ${what} right now. The Shadow Box has moved on.`;
  if (ae?.status === 0) return 'Backend offline. Nothing was changed.';
  return `Could not ${what}. Nothing was changed.`;
}

/** Screen 8 — bottom sheet: pick passed changes, PIN → backend, then follow the backend's status. */
export default function ReviewSheet({ changes, status, prUrl, canUndo = true, report = null, onApprove, onUndo, onClose }: Props) {
  const [picked, setPicked] = useState<Record<string, boolean>>(() => Object.fromEntries(changes.map((c) => [c.id, true])));
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);
  const [undoing, setUndoing] = useState(false); // Undo asks for the PIN again
  const stage = stageFor(status);
  const ids = changes.filter((c) => picked[c.id]).map((c) => c.id);
  const count = ids.length;

  const submit = async (action: 'approve' | 'undo') => {
    if (sending) return; // no double submits
    if (action === 'approve' && count === 0) return setErr('Pick at least one change.');
    if (!pin) return setErr('Enter the team PIN.');
    setErr('');
    setSending(true);
    try {
      if (action === 'approve') await onApprove(pin, ids);
      else { await onUndo(pin); setUndoing(false); }
    } catch (e) {
      setErr(explain(e, action === 'approve' ? 'apply this' : 'undo the swap'));
    } finally {
      setPin(''); // never keep the PIN around
      setSending(false);
    }
  };

  const pinField = (
    <>
      <label htmlFor="pin" style={{ display: 'block', fontWeight: 600, fontSize: 13, margin: '20px 0 8px' }}>Team PIN</label>
      <input id="pin" className="pin" type="password" inputMode="numeric" autoComplete="off" placeholder="••••" value={pin} onChange={(e) => { setPin(e.target.value); setErr(''); }} />
      {err && <p className="err" role="alert">{err}</p>}
      <p style={{ fontSize: 12, color: 'var(--text-3)', margin: '8px 0 0' }}>Checked by the server only, never stored here.{USE_MOCK ? ' (Mock: 0000 is the wrong PIN.)' : ''}</p>
    </>
  );
  const closable = stage === 'review' || stage === 'done' || stage === 'failed';

  return (
    <>
      <motion.div className="backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closable && !sending ? onClose : undefined} />
      <motion.div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Review and apply"
        initial={{ y: '100%', x: '-50%' }}
        animate={{ y: 0, x: '-50%' }}
        exit={{ y: '100%', x: '-50%' }}
        transition={spring.normal}
        drag={stage === 'review' ? 'y' : false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.6 }}
        onDragEnd={(_, info) => { if (info.offset.y > 120 || info.velocity.y > 600) onClose(); }}
      >
        <div className="grab" />
        <AnimatePresence mode="wait">
          {stage === 'review' && (
            <motion.div key="review" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <h2 style={{ margin: '0 0 4px', fontSize: 22 }}>Review &amp; apply</h2>
              <p style={{ margin: '0 0 12px', color: 'var(--text-2)', fontSize: 14 }}>These passed in the Shadow Box. Approving swaps live traffic to the fixed copy, then checks it stays healthy for 60 s.</p>
              {changes.map((c, k) => (
                <motion.label key={c.id} className="change" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.normal, delay: 0.05 * k }}>
                  <input type="checkbox" checked={!!picked[c.id]} onChange={(e) => setPicked({ ...picked, [c.id]: e.target.checked })} />
                  <span style={{ flex: 1 }}><strong>{c.title}</strong><br /><span style={{ color: 'var(--text-3)', fontSize: 12.5 }}>{c.layer}</span></span>
                  <span className="chip" style={{ background: 'var(--good-soft)', color: 'var(--good)' }}>{c.impact}</span>
                </motion.label>
              ))}
              {pinField}
              <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
                <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
                <motion.button className="btn btn-primary" style={{ flex: 2 }} whileTap={{ scale: 0.97 }} disabled={sending} onClick={() => submit('approve')}>
                  {sending ? 'Sending…' : <>Approve {count} change{count === 1 ? '' : 's'} &amp; swap</>}
                </motion.button>
              </div>
            </motion.div>
          )}

          {(stage === 'swapping' || stage === 'verifying') && (
            <motion.div key="progress" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ textAlign: 'center', padding: '10px 0 20px' }}>
              <div className="swap-row">
                <div className="swap-box" style={{ background: 'var(--original-soft)', color: 'var(--original)' }}><strong>Original</strong><br />stays alive for undo</div>
                <div className="swap-lane" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((k) => (
                    <motion.span key={k} initial={{ left: 0, opacity: 0 }} animate={{ left: 112, opacity: [0, 1, 1, 0] }} transition={{ duration: 1, repeat: Infinity, delay: k * 0.2, ease: 'linear' }} />
                  ))}
                </div>
                <motion.div className="swap-box" animate={{ background: stage === 'verifying' ? 'var(--good-soft)' : 'var(--shadow-soft)', color: stage === 'verifying' ? 'var(--good)' : 'var(--shadow)' }} transition={{ duration: 0.5 }}>
                  <strong>{stage === 'verifying' ? 'Now live' : 'Shadow Box'}</strong><br />{stage === 'verifying' ? 'serving visitors' : 'taking traffic…'}
                </motion.div>
              </div>
              {stage === 'verifying' && (
                <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={spring.gentle} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                  <svg className="ring" viewBox="0 0 100 100" aria-hidden="true">
                    <circle cx="50" cy="50" r="42" fill="none" stroke="var(--line)" strokeWidth="8" />
                    <motion.circle cx="50" cy="50" r="42" fill="none" stroke="var(--good)" strokeWidth="8" strokeLinecap="round" style={{ rotate: -90, transformOrigin: '50% 50%' }} initial={draw(0)} animate={draw(1)} transition={{ duration: 60, ease: 'linear' }} />
                  </svg>
                  <div style={{ fontWeight: 600 }}>Confirming recovery for 60 s…</div>
                  {USE_MOCK && <div style={{ fontSize: 12, color: 'var(--text-3)' }}>(mock backend: finishes early)</div>}
                </motion.div>
              )}
              {stage === 'swapping' && <div style={{ fontWeight: 600 }}>Swapping live traffic…</div>}
            </motion.div>
          )}

          {stage === 'done' && (
            <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.snappy} style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--good-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '6px auto 12px' }}>
                <Check size={32} color="var(--good)" />
              </motion.div>
              <h2 style={{ textAlign: 'center', margin: '0 0 4px' }}>Recovered and verified</h2>
              <p style={{ textAlign: 'center', color: 'var(--text-2)', margin: '0 0 18px' }}>Healthy for 60 s after the swap.</p>
              <motion.div className="pr-card" initial={{ rotateX: -90, opacity: 0 }} animate={{ rotateX: 0, opacity: 1 }} transition={{ ...spring.normal, delay: 0.25 }} style={{ transformPerspective: 800 }}>
                <Git size={22} />
                <div style={{ flex: 1 }}>
                  <strong>{prUrl ? 'Pull request opened' : 'Incident report saved'}</strong>
                  <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
                    {prUrl ? `${changes.length} change${changes.length === 1 ? '' : 's'} · waiting for team review on GitHub` : 'No pull request link from the backend yet'}
                    {prUrl && USE_MOCK && canUndo ? ' (mock: links to the repo’s pull requests)' : ''}
                  </div>
                </div>
                {prUrl && <a href={prUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', fontWeight: 600, fontSize: 14 }}>View PR →</a>}
              </motion.div>
              {report && <ReportCard report={report} />}
              <UndoRow canUndo={canUndo} undoing={undoing} sending={sending} pinField={pinField} onStart={() => { setUndoing(true); setErr(''); }} onCancel={() => setUndoing(false)} onUndo={() => submit('undo')} onClose={onClose} />
            </motion.div>
          )}

          {stage === 'failed' && (
            <motion.div key="failed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.snappy} style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--bad-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '6px auto 12px' }}>
                <Cross size={32} color="var(--bad)" />
              </motion.div>
              <h2 style={{ textAlign: 'center', margin: '0 0 4px' }}>Recovery failed</h2>
              <p style={{ textAlign: 'center', color: 'var(--text-2)', margin: '0 0 18px' }}>{canUndo ? 'The app was still unhealthy after the swap. Undo to put traffic back on the original.' : 'The app was still unhealthy after the swap.'}</p>
              {report && <ReportCard report={report} />}
              <UndoRow canUndo={canUndo} undoing={undoing} sending={sending} pinField={pinField} onStart={() => { setUndoing(true); setErr(''); }} onCancel={() => setUndoing(false)} onUndo={() => submit('undo')} onClose={onClose} />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </>
  );
}

function UndoRow({ canUndo, undoing, sending, pinField, onStart, onCancel, onUndo, onClose }: { canUndo: boolean; undoing: boolean; sending: boolean; pinField: JSX.Element; onStart: () => void; onCancel: () => void; onUndo: () => void; onClose: () => void }) {
  if (!canUndo) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--text-3)' }}>This was a real applied fix — undo isn’t available.</p>
        <button className="btn btn-primary" onClick={onClose}>Done</button>
      </div>
    );
  }
  if (undoing) {
    return (
      <div>
        {pinField}
        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary" style={{ flex: 2 }} disabled={sending} onClick={onUndo}>{sending ? 'Sending…' : 'Undo swap'}</button>
        </div>
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
      <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onStart}>Undo swap</button>
      <button className="btn btn-primary" style={{ flex: 2 }} onClick={onClose}>Done</button>
    </div>
  );
}
