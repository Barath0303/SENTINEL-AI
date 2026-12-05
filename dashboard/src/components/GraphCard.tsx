import { motion } from 'framer-motion';
import { series } from '../demo';
import { LayerInfo } from '../types';
import { draw, spring } from '../motion';

const W = 300;
const H = 70;

function toPath(values: number[], max: number, min: number) {
  const span = max - min || 1;
  return values.map((v, i) => `${i === 0 ? 'M' : 'L'}${((i / (values.length - 1)) * W).toFixed(1)} ${(H - 6 - ((v - min) / span) * (H - 16)).toFixed(1)}`).join(' ');
}

/** One small graph: Original vs Shadow Box for the selected layer. */
export default function GraphCard({ layer, index, shadowFixed, single = false }: { layer: LayerInfo; index: number; shadowFixed: boolean; single?: boolean }) {
  const m = layer.metric;
  const realHistory = m.real && m.history && m.history.length > 0 ? m.history.map((p) => p.v) : null;
  const { original, shadow } = realHistory
    ? { original: realHistory.length >= 2 ? realHistory : [realHistory[0], realHistory[0]], shadow: [m.shadow, m.shadow] }
    : series(m, index + 1);
  const all = [...original, ...shadow];
  const max = Math.max(...all) * 1.05;
  const min = Math.min(0, Math.min(...all));
  const dOriginal = toPath(original, max, min);
  const dShadow = shadowFixed ? toPath(shadow, max, min) : dOriginal;
  const d = (v: number) => v.toFixed(m.decimals ?? 0);

  return (
    <div className="panel graph">
      <div style={{ fontSize: 12, color: 'var(--text-3)' }}>{layer.name} · {m.label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, margin: '4px 0 8px' }}>
        <span className="mono" style={{ fontSize: 18, color: 'var(--original)' }}>{d(m.original)} {m.unit}</span>
        {!single && <span style={{ color: 'var(--text-3)' }}>→</span>}
        {!single && <motion.span key={String(shadowFixed)} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mono" style={{ fontSize: 18, color: shadowFixed ? 'var(--shadow)' : 'var(--text-3)' }}>
          {shadowFixed ? `${d(m.shadow)} ${m.unit}` : 'not tested'}
        </motion.span>}
      </div>
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${m.label}: original vs Shadow Box`}>
        <line x1="0" y1={H - 6} x2={W} y2={H - 6} stroke="var(--line)" />
        <motion.path d={dShadow} fill="none" stroke="var(--shadow)" strokeWidth={2.5} strokeDasharray="6 4" initial={{ d: dShadow, opacity: shadowFixed ? 1 : 0 }} animate={{ d: dShadow, opacity: shadowFixed ? 1 : 0 }} transition={spring.gentle} />
        <motion.path d={dOriginal} fill="none" stroke="var(--original)" strokeWidth={2.5} initial={{ d: dOriginal, ...draw(0) }} animate={{ d: dOriginal, ...draw(1) }} transition={{ ...spring.gentle, pathLength: { duration: 0.8 } }} />
      </svg>
      <div className="legend">
        <span><i style={{ background: 'var(--original)' }} />Original</span>
        {!single && <span><i style={{ background: 'var(--shadow)' }} />Shadow Box</span>}
        <span>{realHistory ? 'live · measured just now' : 'last 60 s · simulated'}</span>
      </div>
    </div>
  );
}
