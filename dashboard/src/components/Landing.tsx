import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { parseRepoUrl } from '../github';
import { spring } from '../motion';
import { Git } from './Icons';

export default function Landing({ onAnalyse, onDemo }: { onAnalyse: (owner: string, name: string) => void; onDemo: () => void }) {
  const [repo, setRepo] = useState('');
  const parsed = parseRepoUrl(repo);

  return (
    <div className="landing">
      <div className="landing-inner">
        <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}>Shadow Sentinel</motion.h1>
        <motion.p className="lead" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.06 }}>
          To check, paste a public GitHub repo. We split it into layers, find what's wrong, and prove each fix on a copy.
        </motion.p>
        <motion.form className={'repo-box' + (parsed ? ' glow' : '')} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.12 }}
          onSubmit={(e) => { e.preventDefault(); if (parsed) onAnalyse(parsed.owner, parsed.name); }}>
          <Git size={20} color="var(--text-3)" />
          <label htmlFor="repo" className="sr-only">GitHub repository link</label>
          <input id="repo" autoFocus placeholder="https://github.com/owner/repo" value={repo} onChange={(e) => setRepo(e.target.value)} />
          <AnimatePresence>
            {parsed && (
              <motion.button type="submit" className="btn btn-primary" style={{ height: 48 }} initial={{ opacity: 0, x: 24, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: 24, scale: 0.95 }} transition={spring.snappy}>
                Analyse →
              </motion.button>
            )}
          </AnimatePresence>
        </motion.form>
        <div className="try-demo">
          No repo handy? <button type="button" onClick={onDemo}>Use the built-in demo</button>
        </div>
      </div>
    </div>
  );
}
