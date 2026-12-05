import { animate } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';

// One family of springs used everywhere — change the feel of the
// whole app here.
export const spring = {
  normal: { type: 'spring', stiffness: 300, damping: 30 } as const, // cards, panels
  gentle: { type: 'spring', stiffness: 170, damping: 26 } as const, // big screen moves
  snappy: { type: 'spring', stiffness: 500, damping: 35 } as const, // buttons, chips
};

export const easeOut = [0.22, 1, 0.36, 1] as const;

/** Screen-to-screen transition. */
export const screenVariants = {
  initial: { opacity: 0, y: 16, scale: 0.99 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { ...spring.gentle } },
  exit: { opacity: 0, y: -12, scale: 0.99, transition: { duration: 0.2 } },
};

/** Animated number that counts from its previous value to the new one. */
export function useCountUp(value: number, decimals = 0) {
  const [display, setDisplay] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    const controls = animate(prev.current, value, {
      duration: 0.8,
      ease: easeOut,
      onUpdate: (v) => setDisplay(v),
    });
    prev.current = value;
    return () => controls.stop();
  }, [value]);
  return display.toFixed(decimals);
}

/** SVG line-drawing target. framer-motion 11 + TS 5.9 mistype `pathLength`; valid at runtime. */
export const draw = (v: number) => ({ pathLength: v }) as unknown as Record<string, never>;
