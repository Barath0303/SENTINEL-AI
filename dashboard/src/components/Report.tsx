import { motion } from 'framer-motion';
import { Analysis } from '../types';
import { spring } from '../motion';
import GraphCard from './GraphCard';
import LayerDeck, { LayerRail } from './LayerDeck';
import LayerHealthList from './LayerHealthList';

interface Props {
  analysis: Analysis;
  index: number;
  onIndex: (i: number) => void;
  onFullReport: () => void;
}

/**
 * Screen 3 — big layer card (left), layer list (middle),
 * this layer's graph + every layer at a glance (right).
 * "View full report" sits bottom-right.
 */
export default function Report({ analysis, index, onIndex, onFullReport }: Props) {
  const a = analysis;
  const layer = a.layers[index];
  const anyReal = a.layers.some((l) => l.metric.real);

  return (
    <div className="layers-screen">
      <div className="ls-main">
        <div className="col-title ls-title">
          <span style={{ color: 'var(--original)' }}>● Live · {a.repo.demo ? 'demo shop app' : a.repo.fullName}</span>
          <span>↑ ↓ to change layer</span>
        </div>
        <motion.div className="ls-deck" initial={{ opacity: 0, scale: 0.96, y: 24 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={spring.gentle}>
          <LayerDeck analysis={a} index={index} onIndex={onIndex} size="xl" showMetric />
        </motion.div>
      </div>

      <motion.div className="ls-rail" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring.gentle, delay: 0.15 }}>
        <LayerRail analysis={a} index={index} onIndex={onIndex} />
      </motion.div>

      <motion.aside className="ls-side" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring.gentle, delay: 0.1 }}>
        <GraphCard layer={layer} index={index} shadowFixed={false} single />
        <LayerHealthList analysis={a} index={index} onIndex={onIndex} />
        <p className="ls-note">
          {anyReal ? 'Numbers marked live are measured from the running app; others stay simulated until reachable. ' : 'Numbers are simulated until Sentinel runs the app. '}
          Layers and findings are read from the repo.
        </p>
      </motion.aside>

      <motion.button className="btn btn-primary report-cta" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.3 }} whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={onFullReport}>
        View full report →
      </motion.button>
    </div>
  );
}
