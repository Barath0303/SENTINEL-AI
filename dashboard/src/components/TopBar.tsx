import { AnimatePresence, motion } from 'framer-motion';
import { ReactNode } from 'react';
import { spring } from '../motion';
import { Logo } from './Icons';

export type Tone = 'neutral' | 'bad' | 'shadow' | 'good' | 'accent';

interface Props {
  repo: string | null;
  status: { text: string; tone: Tone } | null;
  children?: ReactNode; // screen-specific buttons on the right
}

export default function TopBar({ repo, status, children }: Props) {
  return (
    <header className="topbar">
      <div className="brand"><Logo /> <span className="brand-word">Shadow Sentinel</span></div>
      <AnimatePresence>
        {repo && (
          <motion.span
            className="repo-pill"
            initial={{ opacity: 0, scale: 0.8, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={spring.gentle}
          >
            {repo.replace(/^https?:\/\/(www\.)?github\.com\//, '')}
          </motion.span>
        )}
      </AnimatePresence>
      <div className="spacer" />
      {children}
      <AnimatePresence mode="popLayout">
        {status && (
          <motion.span
            key={status.text}
            className={'status tone-' + status.tone}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={spring.snappy}
          >
            <span className="dot" /> {status.text}
          </motion.span>
        )}
      </AnimatePresence>
    </header>
  );
}
