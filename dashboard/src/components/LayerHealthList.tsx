import { motion } from 'framer-motion';
import { series } from '../demo';
import { Analysis } from '../types';
import { spring } from '../motion';

const DOT = { ok: 'var(--good)', warn: 'var(--warn)', bad: 'var(--bad)' };

function spark(values: number[]) {
  const max = Math.max(...values), min = Math.min(...values), span = max - min || 1;
  return values.map((v, i) => `${i === 0 ? 'M' : 'L'}${((i / (values.length - 1)) * 80).toFixed(1)} ${(20 - ((v - min) / span) * 16).toFixed(1)}`).join(' ');
}

/** Every layer at a glance: status dot, its main number, a tiny trend line. Click to select. */
export default function LayerHealthList({ analysis, index, onIndex }: { analysis: Analysis; index: number; onIndex: (i: number) => void }) {
  return (
    <div className="panel health-list" role="list">
      {analysis.layers.map((l, i) => {
        const m = l.metric;
        const realHistory = m.real && m.history && m.history.length > 0 ? m.history.map((p) => p.v) : null;
        const original = realHistory ? (realHistory.length >= 2 ? realHistory : [realHistory[0], realHistory[0]]) : series(m, i + 1).original;
        return (
          <button key={l.kind} role="listitem" className={'health-row' + (i === index ? ' on' : '')} onClick={() => onIndex(i)}>
            {i === index && <motion.span layoutId="health-row-bg" className="health-bg" transition={spring.snappy} />}
            <i style={{ background: DOT[l.status] }} />
            <span className="health-name">{l.name}</span>
            <span className="mono health-val">{m.original.toFixed(m.decimals ?? 0)} {m.unit}</span>
            <svg width="80" height="22" viewBox="0 0 80 22" aria-hidden="true"><path d={spark(original)} fill="none" stroke="var(--original)" strokeWidth="1.6" /></svg>
          </button>
        );
      })}
    </div>
  );
}
