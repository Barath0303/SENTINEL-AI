import { motion } from 'framer-motion';
import { Analysis, LayerInfo } from '../types';
import { spring } from '../motion';
import LayerVisual from './LayerVisual';
import ScaledFrame from './ScaledFrame';

export type Variant = 'original' | 'shadow';

interface Props {
  analysis: Analysis;
  layer: LayerInfo;
  index: number;
  variant: Variant;
  fixed?: boolean;
  testing?: boolean;
  showMetric?: boolean;
}

const STATUS = {
  ok: { text: 'Healthy', bg: 'var(--good-soft)', fg: 'var(--good)' },
  warn: { text: 'Check', bg: 'var(--warn-soft)', fg: 'var(--warn)' },
  bad: { text: 'Needs a fix', bg: 'var(--bad-soft)', fg: 'var(--bad)' },
};

/** Calm, simple layer card: name, one status, the picture at a true 16:10 size, one line. */
export default function LayerCard({ analysis, layer, index, variant, fixed = false, testing = false, showMetric = false }: Props) {
  const st = fixed ? { text: 'Fixed', bg: 'var(--good-soft)', fg: 'var(--good)' } : STATUS[layer.status];
  const shadow = variant === 'shadow';
  return (
    <div className="lc" style={shadow ? { borderColor: '#e6d9ff' } : undefined}>
      <div className="lc-head">
        <span className="lc-num" style={shadow ? { background: 'var(--shadow-soft)', color: 'var(--shadow)' } : undefined}>{index + 1}</span>
        <div style={{ minWidth: 0 }}>
          <div className="lc-name">{layer.name}</div>
          <div className="lc-sub">{shadow ? 'Shadow Box copy' : layer.subtitle}</div>
        </div>
        <motion.span key={st.text} className="lc-tag" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring.snappy} style={{ background: st.bg, color: st.fg }}>
          {st.text}
        </motion.span>
      </div>
      <div className="lc-visual">
        <ScaledFrame width={1280} height={620} fill>
          {(w, h) => <LayerVisual layer={layer} analysis={analysis} w={w} h={h} fixed={fixed} />}
        </ScaledFrame>
        {testing && <div className="shimmer" style={{ borderRadius: '0.8em' }} />}
      </div>
      <div className="lc-foot">
        <span className="lc-dot" style={{ background: st.fg }} />
        <span className="lc-line">{testing ? 'Testing the fix with test traffic…' : fixed ? layer.fixedSummary : layer.summary}</span>
        {showMetric && (
          <span className="lc-metric">
            <span className="k">{layer.metric.label}</span>
            <span className="v">{(fixed ? layer.metric.shadow : layer.metric.original).toFixed(layer.metric.decimals ?? 0)}<small> {layer.metric.unit}</small></span>
          </span>
        )}
      </div>
    </div>
  );
}
