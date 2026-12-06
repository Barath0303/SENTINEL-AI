import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { parseRepoUrl } from '../github';
import { spring } from '../motion';
import { Git } from './Icons';

// Floating, text-free tiles — each a small picture of the product:
// shield, layers, original → shadow copy, health ring, passed check, pull request, pulse.
type Pos = { left?: string; right?: string; top: string };
const W = { fill: 'none', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const TILES: { pos: Pos; rotate: number; cls: string; art: JSX.Element }[] = [
  { pos: { left: '8%', top: '16%' }, rotate: -8, cls: 'tile t-violet', art: (
    <svg width="54" height="54" viewBox="0 0 24 24" {...W} stroke="#fff"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" /><path d="M7 12h3l1.5-3 2 6 1.5-3h2" /></svg>
  ) },
  { pos: { left: '20%', top: '40%' }, rotate: 6, cls: 'tile t-white', art: (
    <div className="layers-art">{['#8b3dff', '#5c55f4', '#00c4cc'].map((c, i) => <span key={c} style={{ background: c, transform: `translate(${i * 6}px, ${i * -12}px)` }} />)}</div>
  ) },
  { pos: { left: '6%', top: '62%' }, rotate: 0, cls: 'tile t-round t-white', art: (
    <svg width="74" height="74" viewBox="0 0 64 64"><defs><linearGradient id="lg-ring" x1="0" x2="1"><stop offset="0" stopColor="#8b3dff" /><stop offset="1" stopColor="#00c4cc" /></linearGradient></defs>
      <circle cx="32" cy="32" r="24" fill="none" stroke="#efeaf9" strokeWidth="8" />
      <circle cx="32" cy="32" r="24" fill="none" stroke="url(#lg-ring)" strokeWidth="8" strokeLinecap="round" strokeDasharray="110 151" transform="rotate(-90 32 32)" /></svg>
  ) },
  { pos: { right: '8%', top: '14%' }, rotate: 7, cls: 'tile t-white t-wide', art: (
    <div className="copy-art">
      <div className="win" style={{ borderColor: '#00c4cc' }}><b style={{ background: '#00c4cc' }} /><i /><i /></div>
      <div className="win shadow" style={{ borderColor: '#8b3dff' }}><b style={{ background: '#8b3dff' }} /><i /><i /></div>
    </div>
  ) },
  { pos: { right: '22%', top: '34%' }, rotate: 0, cls: 'tile t-round t-green', art: (
    <svg width="44" height="44" viewBox="0 0 24 24" {...W} strokeWidth={2.8} stroke="#fff"><path d="M5 12l5 5L20 7" /></svg>
  ) },
  { pos: { right: '6%', top: '56%' }, rotate: -6, cls: 'tile t-dark', art: (
    <svg width="48" height="48" viewBox="0 0 24 24" {...W} stroke="#fff"><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="12" r="2" /><path d="M6 8v8M8 6h4a4 4 0 0 1 4 4v0" /></svg>
  ) },
  { pos: { right: '19%', top: '68%' }, rotate: 5, cls: 'tile t-pink t-wide', art: (
    <svg width="110" height="40" viewBox="0 0 110 40" {...W} strokeWidth={3} stroke="#fff"><path d="M2 22h22l8-14 12 26 9-18 6 6h49" /></svg>
  ) },
];

export default function Landing({ onAnalyse, onDemo }: { onAnalyse: (owner: string, name: string) => void; onDemo: () => void }) {
  const [repo, setRepo] = useState('');
  const parsed = parseRepoUrl(repo);

  return (
    <div className="landing">
      {TILES.map((t, i) => (
        <motion.div key={i} className={t.cls + ' tile-float'} aria-hidden
          style={{ ...t.pos, '--tile-rotate': `${t.rotate}deg`, '--float-dur': `${5 + (i % 3)}s`, '--float-delay': `${i * 0.3}s` } as any}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 + i * 0.08 }}>
          {t.art}
        </motion.div>
      ))}
      <div className="landing-inner">
        <motion.h1 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}>Shadow Sentinel.</motion.h1>
        <motion.p className="tagline" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.04 }}>
          Break the copy, not the app.
        </motion.p>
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
