import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import * as live from '../live';
import { BrainIncident, BrainMetrics } from '../live';
import { spring } from '../motion';
import { Back, Check, Spark } from './Icons';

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
  /** non-null = opened via a bad layer's gate rather than "Watch it live" — gets a Shadow Paging badge. */
  issueLayer?: string | null;
}

/** New screen — watches the REAL shop-app live. Trigger a scenario from a
 * terminal (curl .../break/<scenario>, or load_generator.py for traffic_flood);
 * this screen only polls and reacts, it never starts anything itself. */
export default function LiveIncident({ onBack, issueLayer = null }: Props) {
  const viaGate = issueLayer !== null; // entered through a bad layer's gate, not "Watch it live" — gets its own badge/heading throughout
  const [online, setOnline] = useState(true);
  const [metrics, setMetrics] = useState<BrainMetrics | null>(null);
  const [health, setHealth] = useState<'ok' | 'incident'>('ok');
  const [incident, setIncident] = useState<BrainIncident | null>(null);
  const [history, setHistory] = useState<VitalPoint[]>([]);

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

  return (
    <div className="live-screen" style={{ height: '100%', overflow: 'auto', padding: 28 }}>
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn btn-ghost" style={{ height: 38 }} onClick={onBack}><Back size={16} /> Report</button>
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

        {/* On "Watch it live" (not Shadow Paging) we skip the vague "Diagnosing…" stage —
            that progress is shown on the Workspace recommendation card instead; this screen
            just stays on the healthy/waiting view until there's something real to show. */}
        {!(incident && (viaGate || incident.status !== 'diagnosing')) && (
          <div className="empty">Healthy. Break something from a terminal (curl .../break/&lt;scenario&gt;, or load_generator.py) to watch Sentinel react here.</div>
        )}

        <AnimatePresence>
          {incident && (viaGate || incident.status !== 'diagnosing') && (
            <motion.div key={incident.id} className="panel" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring.gentle} style={{ padding: 20 }}>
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

              {/* Approving and the applying/verifying/resolved/failed stages that follow are
                  shown once, globally, by ReviewSheet (it overlays every screen once this
                  incident leaves awaiting_approval) — not duplicated here. */}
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
