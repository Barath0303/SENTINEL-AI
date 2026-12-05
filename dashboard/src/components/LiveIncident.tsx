import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import * as live from '../live';
import { BrainIncident, BrainMetrics } from '../live';
import { draw, spring } from '../motion';
import { Back, Check, Cross, Spark } from './Icons';

const POLL_MS = 1000;
const HISTORY_LEN = 60; // ~1 minute at the poll interval
const TRUST_THRESHOLD = 60; // sentinel/trust.py's own threshold

type VitalPoint = { t: number } & BrainMetrics;
const VITALS: { key: keyof BrainMetrics; label: string; unit: string }[] = [
  { key: 'latency', label: 'latency', unit: 'ms' },
  { key: 'memory', label: 'memory', unit: 'MB' },
  { key: 'cpu', label: 'cpu', unit: '%' },
  { key: 'errors', label: 'errors', unit: '' },
  { key: 'in_flight', label: 'in flight', unit: '' },
];

interface Props {
  onBack: () => void;
  /** false = opened via a bad layer's gate — ask before revealing the live diagnosis/fix detail. */
  startConfirmed?: boolean;
  issueLayer?: string | null;
}

/** New screen — watches the REAL shop-app live. Trigger a scenario from a
 * terminal (curl .../break/<scenario>, or load_generator.py for traffic_flood);
 * this screen only polls and reacts, it never starts anything itself. */
export default function LiveIncident({ onBack, startConfirmed = true, issueLayer = null }: Props) {
  const [confirmed, setConfirmed] = useState(startConfirmed);
  const viaGate = issueLayer !== null; // entered through a bad layer's gate, not "Watch it live" — gets its own badge/heading throughout
  const [online, setOnline] = useState(true);
  const [metrics, setMetrics] = useState<BrainMetrics | null>(null);
  const [health, setHealth] = useState<'ok' | 'incident'>('ok');
  const [incident, setIncident] = useState<BrainIncident | null>(null);
  const [history, setHistory] = useState<VitalPoint[]>([]);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      try {
        const [s, i] = await Promise.all([live.getStatus(), live.getIncident()]);
        if (stopped) return;
        setOnline(true);
        setHealth(s.health);
        setMetrics(s.metrics);
        setIncident(i);
        setHistory((h) => [...h, { t: Date.now(), ...s.metrics }].slice(-HISTORY_LEN));
      } catch {
        if (!stopped) setOnline(false);
      }
    };
    poll();
    const id = setInterval(poll, POLL_MS);
    return () => { stopped = true; clearInterval(id); };
  }, []);

  const submit = async () => {
    if (sending) return;
    if (!pin) return setErr('Enter the team PIN.');
    setErr('');
    setSending(true);
    try {
      setIncident(await live.approve(pin));
    } catch (e) {
      const status = (e as { status?: number }).status;
      setErr(status === 403 ? 'Wrong PIN. Try again.' : status === 409 ? 'Nothing awaiting approval right now.' : 'Backend offline. Nothing was changed.');
    } finally {
      setPin('');
      setSending(false);
    }
  };

  return (
    <div className="live-screen" style={{ height: '100%', overflow: 'auto', padding: 28 }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn btn-ghost" style={{ height: 38 }} onClick={onBack}><Back size={16} /> Report</button>
          {viaGate && (
            <span className="chip" style={{ background: 'var(--shadow-soft)', color: 'var(--shadow)' }}>
              <Spark size={12} /> Shadow Paging
            </span>
          )}
          <span className="chip" style={{ background: online ? (health === 'ok' ? 'var(--good-soft)' : 'var(--bad-soft)') : 'var(--surface-2)', color: online ? (health === 'ok' ? 'var(--good)' : 'var(--bad)') : 'var(--text-2)' }}>
            <Spark size={12} /> {online ? (health === 'ok' ? 'Live · healthy' : 'Live · incident') : 'Backend offline'}
          </span>
        </div>

        <div className="panel" style={{ padding: 18 }}>
          <div style={{ fontSize: 12, color: 'var(--text-3)', marginBottom: 12 }}>shop-app · live vitals</div>
          <div className="fr-stats">
            {VITALS.map(({ key, label, unit }) => {
              const v = metrics?.[key];
              const shown = v == null ? '—' : key === 'latency' ? v.toFixed(1) : v.toFixed(0);
              return (
                <div key={key}>
                  <div style={{ fontSize: 13, marginBottom: 6 }}>
                    <span style={{ color: 'var(--text-3)' }}>{label}</span>{' '}
                    <span className="mono">{shown}{v != null ? unit : ''}</span>
                  </div>
                  <LiveSpark points={history} accessor={(p) => p[key] ?? 0} bad={health === 'incident'} />
                </div>
              );
            })}
          </div>
        </div>

        {!confirmed && (
          <motion.div className="panel" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle} style={{ padding: 20 }}>
            <h2 style={{ margin: '0 0 8px' }}>Start Shadow Paging?</h2>
            <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--text-2)' }}>
              Sentinel found an issue{issueLayer ? ` in ${issueLayer}` : ''} and is already diagnosing it. Open Shadow Paging to watch the live diagnosis and sandbox test, and approve the fix yourself.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-ghost" onClick={onBack}>Cancel</button>
              <button className="btn btn-primary" onClick={() => setConfirmed(true)}>Start Shadow Paging</button>
            </div>
          </motion.div>
        )}

        {confirmed && !incident && (
          <div className="empty">Healthy. Break something from a terminal (curl .../break/&lt;scenario&gt;, or load_generator.py) to watch Sentinel react here.</div>
        )}

        <AnimatePresence>
          {confirmed && incident && (
            <motion.div key={incident.id} className="panel" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring.gentle} style={{ padding: 20 }}>
              {viaGate && (
                <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color: 'var(--shadow)', marginBottom: 10 }}>Shadow Paging</div>
              )}
              <StatusHeader incident={incident} />

              {incident.diagnosis && (
                <>
                  <p style={{ margin: '14px 0 0', fontSize: 14, color: 'var(--text-2)' }}>{incident.diagnosis.evidence}</p>
                  {incident.dependency_note && <p className="note" style={{ marginTop: 10 }}>{incident.dependency_note}</p>}

                  <div className="sec-title">Trust score</div>
                  <div className="score-stack" aria-label={`Trust ${incident.trust_score ?? 0} of 100, needs ${TRUST_THRESHOLD}`}>
                    <motion.span animate={{ width: (incident.trust_score ?? 0) + '%' }} transition={spring.gentle} style={{ background: (incident.trust_score ?? 0) >= TRUST_THRESHOLD ? 'var(--good)' : 'var(--warn)' }} />
                    <span className="threshold" style={{ left: TRUST_THRESHOLD + '%' }}><em>needs {TRUST_THRESHOLD}</em></span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 20 }}>
                    confidence <span className="mono">{incident.diagnosis.confidence}%</span> · trust <span className="mono">{incident.trust_score ?? 0}/100</span>
                  </div>
                </>
              )}

              {incident.sandbox_result?.after && (
                <>
                  <div className="sec-title">Sandbox test</div>
                  <div className="results panel" style={{ background: 'var(--surface-2)', border: 0 }}>
                    {Object.keys(incident.sandbox_result.before).filter((k) => k !== 'timestamp' && k in incident.sandbox_result!.after!).map((k) => (
                      <div key={k} className="result">
                        <span className="k">{k}</span>
                        <span className="from">{incident.sandbox_result!.before[k]}</span>
                        <span style={{ color: 'var(--text-3)' }}>→</span>
                        <span className="to">{incident.sandbox_result!.after![k]}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <div className="sec-title">Timeline</div>
              <ol className="flow">
                {incident.timeline.map((s) => (
                  <li key={s.step + s.timestamp} className="done">
                    <span className="node"><Check size={11} color="#fff" /></span>
                    <span>{s.step}</span>
                  </li>
                ))}
              </ol>

              {incident.status === 'awaiting_approval' && (
                <div style={{ marginTop: 16 }}>
                  <label htmlFor="live-pin" style={{ display: 'block', fontWeight: 600, fontSize: 13, margin: '0 0 8px' }}>Team PIN</label>
                  <input id="live-pin" className="pin" type="password" inputMode="numeric" autoComplete="off" placeholder="••••" value={pin} onChange={(e) => { setPin(e.target.value); setErr(''); }} />
                  {err && <p className="err" role="alert">{err}</p>}
                  <button className="btn btn-primary" style={{ width: '100%', marginTop: 14 }} disabled={sending} onClick={submit}>
                    {sending ? 'Sending…' : 'Approve & swap'}
                  </button>
                </div>
              )}

              {(incident.status === 'applying' || incident.status === 'verifying') && (
                <div style={{ textAlign: 'center', padding: '10px 0 4px' }}>
                  <div className="swap-row">
                    <div className="swap-box" style={{ background: 'var(--original-soft)', color: 'var(--original)' }}><strong>Original</strong><br />stays alive for undo</div>
                    <div className="swap-lane" aria-hidden="true">
                      {[0, 1, 2, 3, 4].map((k) => (
                        <motion.span key={k} initial={{ left: 0, opacity: 0 }} animate={{ left: 112, opacity: [0, 1, 1, 0] }} transition={{ duration: 1, repeat: Infinity, delay: k * 0.2, ease: 'linear' }} />
                      ))}
                    </div>
                    <motion.div className="swap-box" animate={{ background: incident.status === 'verifying' ? 'var(--good-soft)' : 'var(--shadow-soft)', color: incident.status === 'verifying' ? 'var(--good)' : 'var(--shadow)' }} transition={{ duration: 0.5 }}>
                      <strong>{incident.status === 'verifying' ? 'Now live' : 'Shadow Box'}</strong><br />{incident.status === 'verifying' ? 'serving visitors' : 'swapping…'}
                    </motion.div>
                  </div>
                  {incident.status === 'verifying' && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                      <svg className="ring" viewBox="0 0 100 100" aria-hidden="true">
                        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--line)" strokeWidth="8" />
                        <motion.circle cx="50" cy="50" r="42" fill="none" stroke="var(--good)" strokeWidth="8" strokeLinecap="round" style={{ rotate: -90, transformOrigin: '50% 50%' }} initial={draw(0)} animate={draw(1)} transition={{ duration: 60, ease: 'linear' }} />
                      </svg>
                      <div style={{ fontWeight: 600 }}>Confirming recovery for 60 s…</div>
                    </div>
                  )}
                </div>
              )}

              {incident.status === 'resolved' && (
                <div style={{ textAlign: 'center', padding: '14px 0 4px' }}>
                  <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.snappy} style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--good-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
                    <Check size={28} color="var(--good)" />
                  </motion.div>
                  <h2 style={{ margin: 0 }}>Recovered</h2>
                </div>
              )}

              {incident.status === 'failed' && (
                <div style={{ textAlign: 'center', padding: '14px 0 4px' }}>
                  <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.snappy} style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--bad-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px' }}>
                    <Cross size={28} color="var(--bad)" />
                  </motion.div>
                  <h2 style={{ margin: 0 }}>Recovery failed</h2>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<BrainIncident['status'], string> = {
  diagnosing: 'Diagnosing…',
  awaiting_approval: 'Awaiting approval',
  applying: 'Applying fix',
  verifying: 'Verifying',
  resolved: 'Recovered',
  failed: 'Failed',
};

function StatusHeader({ incident }: { incident: BrainIncident }) {
  const tone = incident.status === 'resolved' ? 'good' : incident.status === 'failed' ? 'bad' : incident.status === 'diagnosing' ? 'neutral' : 'shadow';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <span className="chip" style={{ background: `var(--${tone}-soft)`, color: `var(--${tone})` }}>{STATUS_LABEL[incident.status]}</span>
      <h2 style={{ margin: 0, fontSize: 18 }}>{incident.scenario ?? 'identifying scenario…'}</h2>
    </div>
  );
}

/** Tiny rolling sparkline — intentionally separate from GraphCard, which is
 * built for the mock's fixed original/shadow metric object, not a live series.
 * Parameterized by accessor so one component graphs any vital, not just latency. */
function LiveSpark({ points, accessor, bad }: { points: VitalPoint[]; accessor: (p: VitalPoint) => number; bad: boolean }) {
  const W = 160, H = 40;
  if (points.length < 2) return <div style={{ height: H, display: 'flex', alignItems: 'center', color: 'var(--text-3)', fontSize: 12 }}>Waiting…</div>;
  const vs = points.map(accessor);
  const max = Math.max(...vs) * 1.05;
  const min = Math.min(0, Math.min(...vs));
  const span = max - min || 1;
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${((i / (points.length - 1)) * W).toFixed(1)} ${(H - 3 - ((accessor(p) - min) / span) * (H - 6)).toFixed(1)}`).join(' ');
  return (
    <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Live vital">
      <line x1="0" y1={H - 3} x2={W} y2={H - 3} stroke="var(--line)" />
      <motion.path d={d} fill="none" stroke={bad ? 'var(--bad)' : 'var(--good)'} strokeWidth={2} initial={{ d }} animate={{ d }} transition={spring.gentle} />
    </svg>
  );
}
