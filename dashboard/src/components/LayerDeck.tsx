import { motion, PanInfo } from 'framer-motion';
import { useRef, useState, type WheelEvent } from 'react';
import { Analysis } from '../types';
import { spring } from '../motion';
import LayerCard, { Variant } from './LayerCard';

interface Props {
  analysis: Analysis;
  index: number;
  onIndex: (i: number) => void;
  variant?: Variant;
  size?: 'xl' | 'lg' | 'md' | 'sm';
  fixedLayers?: Set<number>;
  testingLayer?: number | null;
  interactive?: boolean;
  showMetric?: boolean;
}

const VISIBLE_BEHIND = 3;

/**
 * Card deck of layers ("Apple Wallet" feel).
 * Next = top card lifts up, tilts back and fades; the rest rise one slot.
 * Input = drag up/down, wheel/trackpad, the side rail, or ↑ ↓ keys (in App).
 */
export default function LayerDeck({ analysis, index, onIndex, variant = 'original', size = 'lg', fixedLayers = new Set(), testingLayer = null, interactive = true, showMetric = false }: Props) {
  const layers = analysis.layers;
  const lastWheel = useRef(0);
  const [bump, setBump] = useState({ n: 0, dir: 0 });
  const step = size === 'sm' ? 9 : size === 'md' ? 13 : size === 'xl' ? 18 : 16;

  const go = (dir: 1 | -1) => {
    const next = index + dir;
    if (next < 0 || next >= layers.length) return setBump((b) => ({ n: b.n + 1, dir }));
    onIndex(next);
  };

  const onWheel = (e: WheelEvent) => {
    if (!interactive || Math.abs(e.deltaY) < 8) return;
    const now = Date.now();
    if (now - lastWheel.current < 550) return;
    lastWheel.current = now;
    go(e.deltaY > 0 ? 1 : -1);
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.y < -70 || info.velocity.y < -500) go(1);
    else if (info.offset.y > 70 || info.velocity.y > 500) go(-1);
  };

  return (
    <div className={'deck deck-' + size} onWheel={onWheel} role="group" aria-roledescription="layer deck" aria-label={`Layer ${index + 1} of ${layers.length}: ${layers[index].name}`}>
      {layers.map((layer, i) => {
        const offset = i - index;
        const gone = offset < 0;
        const hidden = offset > VISIBLE_BEHIND;
        const k = Math.min(offset, VISIBLE_BEHIND);
        const target = gone
          ? { y: '-112%', scale: 1.04, rotateX: 14, opacity: 0 }
          : { y: k * step, scale: 1 - k * 0.05, rotateX: 0, opacity: hidden ? 0 : offset === 0 ? 1 : 1 - offset * 0.22 };
        const isTop = offset === 0;
        return (
          <motion.div
            key={layer.kind}
            className={'deck-card' + (isTop && interactive ? ' is-top' : '')}
            style={{ zIndex: gone ? 50 + i : 40 - offset, pointerEvents: isTop ? 'auto' : 'none', transformPerspective: 1200 }}
            initial={false}
            animate={target}
            transition={{ ...spring.normal, delay: gone ? 0 : Math.max(0, offset) * 0.035 }}
            aria-hidden={!isTop}
          >
            <motion.div
              key={isTop ? 'bump-' + bump.n : 'still'}
              style={{ height: '100%' }}
              animate={isTop && bump.n > 0 ? { y: [0, bump.dir > 0 ? -14 : 14, 0] } : { y: 0 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
            >
              <motion.div style={{ height: '100%' }} drag={isTop && interactive ? 'y' : false} dragSnapToOrigin dragElastic={0.35} dragConstraints={{ top: 0, bottom: 0 }} onDragEnd={onDragEnd}>
                {/* only render the top 2 cards' pictures — keeps it smooth */}
                {offset <= 1 && !gone ? (
                  <LayerCard analysis={analysis} layer={layer} index={i} variant={variant} fixed={fixedLayers.has(i)} testing={testingLayer === i} showMetric={showMetric} />
                ) : (
                  <div className="lc" />
                )}
              </motion.div>
            </motion.div>
          </motion.div>
        );
      })}
    </div>
  );
}

/** Side list of layer names with a status dot — click to jump. */
export function LayerRail({ analysis, index, onIndex, fixedLayers }: { analysis: Analysis; index: number; onIndex: (i: number) => void; fixedLayers?: Set<number> }) {
  return (
    <div className="rail" role="tablist" aria-label="Layers">
      {analysis.layers.map((l, i) => {
        const ok = l.status === 'ok' || fixedLayers?.has(i);
        return (
          <button key={l.kind} role="tab" aria-selected={i === index} className={i === index ? 'on' : ''} onClick={() => onIndex(i)}>
            <span className="pip" style={{ background: ok ? 'var(--good)' : l.status === 'warn' ? 'var(--warn)' : 'var(--bad)', opacity: i === index ? 1 : 0.55 }} />
            {l.name}
          </button>
        );
      })}
    </div>
  );
}
