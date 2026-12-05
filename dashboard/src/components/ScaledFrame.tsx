import { ReactNode, useLayoutEffect, useRef, useState } from 'react';

interface Props {
  /** The page's design size. In "fill" mode it is the MINIMUM size. */
  width: number;
  height: number;
  bg?: string;
  /**
   * fill = the page takes the whole box, like a real browser window:
   * it is drawn wider/taller to match the box's shape, so nothing is
   * squashed and there is no empty space around it.
   */
  fill?: boolean;
  children: ReactNode | ((w: number, h: number) => ReactNode);
}

/** Draws children at a real screen size, then scales the whole thing evenly to fit. */
export default function ScaledFrame({ width, height, bg = 'var(--surface-2)', fill = false, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 0, w: width, h: height });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const cw = el.clientWidth, ch = el.clientHeight;
      if (!cw || !ch) return;
      const scale = Math.min(cw / width, ch / height);
      setSize(fill ? { scale, w: cw / scale, h: ch / scale } : { scale, w: width, h: height });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, [width, height, fill]);

  const { scale, w, h } = size;
  return (
    <div ref={box} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: bg, overflow: 'hidden' }}>
      <div style={{ width: w * scale, height: h * scale, position: 'relative', overflow: 'hidden' }}>
        <div style={{ width: w, height: h, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'absolute', left: 0, top: 0 }}>
          {scale > 0 && (typeof children === 'function' ? children(w, h) : children)}
        </div>
      </div>
    </div>
  );
}
