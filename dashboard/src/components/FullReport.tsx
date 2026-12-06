import { motion } from 'framer-motion';
import { Analysis } from '../types';
import { draw, spring, useCountUp } from '../motion';
import { Back, Copy } from './Icons';

interface Props {
  analysis: Analysis;
  onBack: () => void;
  onOpenLayer: (i: number) => void;
  onCreateShadow: () => void;
  onWatchLive: () => void;
  onLayerIssue: (i: number) => void;
}

const LANG_COLORS = ['#2563eb', '#16a34a', '#d97706', '#7d2ae8', '#64748b'];
const STATUS = {
  ok: { text: 'Healthy', bg: 'var(--good-soft)', fg: 'var(--good)' },
  warn: { text: 'Check', bg: 'var(--warn-soft)', fg: 'var(--warn)' },
  bad: { text: 'Needs a fix', bg: 'var(--bad-soft)', fg: 'var(--bad)' },
};

/** Screen 4 — the whole report on one page. Ends with a Watch it live button. */
export default function FullReport({ analysis, onBack, onOpenLayer, onCreateShadow, onWatchLive, onLayerIssue }: Props) {
  const a = analysis;
  const score = useCountUp(a.score);
  const need = a.layers.filter((l) => l.status !== 'ok').length;

  return (
    <div className="fullreport">
      <div className="fr-inner">
        <button className="btn btn-ghost" style={{ height: 38 }} onClick={onBack}><Back size={16} /> Layers</button>

        <motion.header className="fr-head" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={spring.gentle}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="mono" style={{ fontSize: 12, color: 'var(--text-3)' }}>{a.repo.demo ? 'Built-in demo' : `${a.repo.branch} · ${a.repo.fileCount} files · ★ ${a.repo.stars}`}</div>
            <h1>{a.repo.fullName}</h1>
            {a.repo.description && <p className="fr-desc">{a.repo.description}</p>}
            {a.repo.note && <p className="note">{a.repo.note}</p>}
            <div className="lang-bar" style={{ marginTop: 16, maxWidth: 420 }}>
              {a.repo.languages.map((l, i) => <motion.span key={l.name} initial={{ width: 0 }} animate={{ width: l.pct + '%' }} transition={{ ...spring.gentle, delay: 0.2 + i * 0.05 }} style={{ background: LANG_COLORS[i] }} />)}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {a.repo.languages.map((l, i) => <span key={l.name} style={{ fontSize: 12, color: 'var(--text-2)' }}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: LANG_COLORS[i], marginRight: 5 }} />{l.name} {l.pct}%</span>)}
            </div>
          </div>
          <div className="fr-score">
            <svg width="112" height="112" viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="42" fill="none" stroke="var(--line)" strokeWidth="9" />
              <motion.circle cx="50" cy="50" r="42" fill="none" stroke={a.score >= 75 ? 'var(--good)' : a.score >= 55 ? 'var(--warn)' : 'var(--bad)'} strokeWidth="9" strokeLinecap="round" style={{ rotate: -90, transformOrigin: '50% 50%' }} initial={draw(0)} animate={draw(a.score / 100)} transition={{ duration: 1, ease: 'easeOut' }} />
            </svg>
            <div><div className="mono" style={{ fontSize: 36, lineHeight: 1 }}>{score}</div><div style={{ fontSize: 13, color: 'var(--text-2)' }}>Health score</div></div>
          </div>
        </motion.header>

        <div className="fr-stats">
          {[
            [String(a.layers.length), 'layers checked'],
            [String(need), 'need attention'],
            [String(a.recs.length), 'fixes suggested'],
            [a.stack.slice(0, 3).join(' · ') || '—', 'stack'],
          ].map(([v, k], i) => (
            <motion.div key={k} className="panel" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.1 + i * 0.05 }}>
              <div className="fr-stat-v">{v}</div><div className="fr-stat-k">{k}</div>
            </motion.div>
          ))}
        </div>

        <h2 className="fr-h2">Layer by layer</h2>
        <div className="fr-layers">
          {a.layers.map((l, i) => {
            const st = STATUS[l.status];
            const fixes = a.recs.filter((r) => r.layer === i);
            return (
              <motion.button key={l.kind} className="panel fr-layer" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.15 + i * 0.05 }} onClick={() => (l.status === 'bad' ? onLayerIssue(i) : onOpenLayer(i))}>
                <span className="lc-num">{i + 1}</span>
                <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <strong style={{ fontSize: 16 }}>{l.name}</strong>
                    <span className="chip" style={{ background: st.bg, color: st.fg }}>{st.text}</span>
                  </div>
                  <ul className="findings" style={{ marginTop: 8 }}>{l.details.map((d) => <li key={d}>{d}</li>)}</ul>
                  {fixes.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                      {fixes.map((f) => <span key={f.id} className="chip" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>{f.title}</span>)}
                    </div>
                  )}
                </div>
                <span style={{ color: 'var(--text-3)', fontSize: 13, whiteSpace: 'nowrap' }}>{l.metric.label}: <span className="mono">{l.metric.original.toFixed(l.metric.decimals ?? 0)} {l.metric.unit}</span>{!l.metric.real && '*'}</span>
              </motion.button>
            );
          })}
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-3)', margin: '10px 0 0' }}>* Simulated — no live measurement was reachable for this one. Unmarked numbers are measured live. Code findings are read from the repo.</p>

        <motion.section className="fr-ask" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring.gentle, delay: 0.4 }}>
          <span className="fr-ask-icon"><Copy size={24} color="var(--shadow)" /></span>
          <div style={{ flex: 1, minWidth: 260 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>Create a Shadow Box to start fixing?</h2>
            <p style={{ margin: '6px 0 0', color: 'var(--text-2)', fontSize: 14, lineHeight: 1.55 }}>
              We make an exact copy of your app. You try and edit fixes on the copy — the original stays untouched until you approve.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn btn-ghost" onClick={onBack}>Not now</button>
            <button className="btn btn-ghost" onClick={onWatchLive}>Watch it live</button>
            <motion.button className="btn btn-shadow" style={{ height: 50, padding: '0 22px' }} whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={onCreateShadow}>
              <Copy size={18} color="#fff" /> Create Shadow Box
            </motion.button>
          </div>
        </motion.section>
      </div>
    </div>
  );
}
