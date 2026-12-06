import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { Analysis, LayerInfo } from '../types';
import { spring } from '../motion';

interface Props {
  layer: LayerInfo;
  analysis: Analysis;
  w: number; // design width in px (drawn at real size, then scaled by ScaledFrame)
  h: number;
  fixed?: boolean;
}

const METHOD_COLOR: Record<string, string> = { GET: '#2563eb', POST: '#16a34a', PUT: '#d97706', PATCH: '#d97706', DELETE: '#dc2626' };

/** The picture inside a layer card, drawn at a real screen size. */
export default function LayerVisual({ layer, analysis, w, h, fixed = false }: Props) {
  const narrow = w < 700;
  switch (layer.kind) {
    case 'website':
      if (analysis.preview.url) {
        return (
          <div style={{ width: w, height: h, position: 'relative', background: '#fff' }}>
            <PageOutline analysis={analysis} w={w} h={h} />
            <iframe title={`${analysis.repo.fullName} preview`} src={analysis.preview.url} sandbox="allow-scripts allow-same-origin" loading="lazy"
              style={{ position: 'absolute', inset: 0, width: w, height: h, border: 0, background: 'transparent', pointerEvents: 'none' }} />
          </div>
        );
      }
      return analysis.repo.demo ? <ShopMock w={w} h={h} narrow={narrow} /> : <PageOutline analysis={analysis} w={w} h={h} />;

    case 'layout': {
      const comps = layer.components ?? [];
      const max = Math.max(1, ...comps.map((c) => c.size));
      return (
        <div style={{ width: w, height: h, padding: 40, boxSizing: 'border-box', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Title>Components &amp; pages <Muted>{comps.length} found · box size = file size</Muted></Title>
          <div style={{ flex: 1, display: 'flex', flexWrap: 'wrap', alignContent: 'flex-start', gap: 14 }}>
            {comps.length === 0 && <Muted>No component files found in this repo.</Muted>}
            {comps.map((c, i) => {
              const big = c.size > 25_000;
              const s = 0.35 + 0.65 * Math.sqrt(c.size / max);
              return (
                <div key={c.path} style={{ flex: `0 0 ${Math.round((narrow ? 300 : 260) * s)}px`, height: Math.round(150 * s) + 40, borderRadius: 14, border: `2px ${big && !fixed ? 'solid #fca5a5' : 'dashed #cbd5e1'}`, background: i % 3 === 0 ? '#eef2ff' : '#fff', padding: 14, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <span style={{ fontWeight: 700, fontSize: 18, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.path.split('/').pop()}</span>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 15, color: big && !fixed ? '#dc2626' : '#64748b' }}>{Math.round(c.size / 1000)} KB</span>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case 'api': {
      const routes = layer.routes ?? [];
      const worst = layer.status !== 'ok' && !fixed;
      return (
        <div style={{ width: w, height: h, padding: 40, boxSizing: 'border-box', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Title>Routes <Muted>{routes.length} found in code · times simulated</Muted></Title>
          {routes.length === 0 && <Muted>No routes detected — the API may live in another repo.</Muted>}
          {routes.slice(0, narrow ? 8 : 9).map((r, i) => {
            const t = worst && i === Math.min(2, routes.length - 1) ? layer.metric.original : 0.12 + ((i * 37) % 9) / 100;
            return (
              <div key={r.method + r.path} style={{ display: 'grid', gridTemplateColumns: narrow ? '90px 1fr 80px' : '100px 1fr 280px 110px', gap: 18, alignItems: 'center', background: '#fff', borderRadius: 12, padding: '14px 18px', border: '1px solid #e6e8ec' }}>
                <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: 16, color: METHOD_COLOR[r.method] ?? '#334155' }}>{r.method}</span>
                <span style={{ fontFamily: 'var(--mono)', fontSize: 18, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.path}</span>
                {!narrow && <span style={{ height: 10, background: '#e6e8ec', borderRadius: 99, overflow: 'hidden' }}><motion.span style={{ display: 'block', height: '100%', borderRadius: 99, background: t > 1 ? '#dc2626' : '#2563eb' }} animate={{ width: Math.min(100, (t / 2) * 100) + '%' }} transition={spring.gentle} /></span>}
                <span style={{ fontFamily: 'var(--mono)', fontSize: 17, textAlign: 'right', color: t > 1 ? '#dc2626' : '#0f172a' }}>{t.toFixed(2)} s</span>
              </div>
            );
          })}
        </div>
      );
    }

    case 'server': {
      const mem = fixed ? layer.metric.shadow : layer.metric.original;
      const memPct = Math.min(100, (mem / 256) * 100);
      return (
        <div style={{ width: w, height: h, padding: 40, boxSizing: 'border-box', background: '#f8fafc', display: 'grid', gridTemplateColumns: narrow ? '1fr' : '1.3fr 1fr', gap: 24 }}>
          <div style={{ background: '#0f172a', borderRadius: 16, padding: 26, color: '#e2e8f0', fontFamily: 'var(--mono)', fontSize: 17, lineHeight: 1.7, overflow: 'hidden', whiteSpace: 'pre' }}>
            <div style={{ color: '#94a3b8', marginBottom: 10, fontFamily: 'var(--font)', fontWeight: 600 }}>Dockerfile</div>
            {layer.dockerfile || <span style={{ color: '#fca5a5', fontFamily: 'var(--font)', whiteSpace: 'normal' }}>No Dockerfile in this repo.</span>}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <Gauge label="Memory · cap 256 MB" value={`${mem} MB`} pct={memPct} color={mem > 180 ? '#dc2626' : '#16a34a'} />
            <Gauge label="CPU" value={fixed ? '15%' : layer.status === 'ok' ? '14%' : '41%'} pct={fixed ? 15 : layer.status === 'ok' ? 14 : 41} color={fixed || layer.status === 'ok' ? '#16a34a' : '#d97706'} />
            <div style={{ fontSize: 15, color: '#8b93a1' }}>Runtime numbers are simulated until Shadow Sentinel runs this app.</div>
          </div>
        </div>
      );
    }

    case 'database': {
      const models = layer.models ?? [];
      return (
        <div style={{ width: w, height: h, padding: 40, boxSizing: 'border-box', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <Title>Data models <Muted>{models.length} found</Muted></Title>
          {models.length === 0 && <Muted>No database models detected.</Muted>}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${narrow ? 2 : 4}, 1fr)`, gap: 16 }}>
            {models.map((m) => (
              <div key={m} style={{ background: '#fff', border: '1px solid #e6e8ec', borderRadius: 14, padding: 20 }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: '#fef3c7', marginBottom: 14 }} />
                <div style={{ fontWeight: 700, fontSize: 20 }}>{m}</div>
                <div style={{ fontFamily: 'var(--mono)', fontSize: 14, color: '#8b93a1' }}>table</div>
              </div>
            ))}
          </div>
        </div>
      );
    }
  }
}

const Title = ({ children }: { children: ReactNode }) => <div style={{ fontSize: 26, fontWeight: 700, display: 'flex', alignItems: 'baseline', gap: 14 }}>{children}</div>;
const Muted = ({ children }: { children: ReactNode }) => <span style={{ fontSize: 16, fontWeight: 400, color: '#8b93a1' }}>{children}</span>;

function Gauge({ label, value, pct, color }: { label: string; value: string; pct: number; color: string }) {
  return (
    <div style={{ background: '#fff', border: '1px solid #e6e8ec', borderRadius: 16, padding: 22 }}>
      <div style={{ fontSize: 16, color: '#8b93a1' }}>{label}</div>
      <div style={{ fontFamily: 'var(--mono)', fontSize: 36, margin: '6px 0 14px' }}>{value}</div>
      <div style={{ height: 12, background: '#e6e8ec', borderRadius: 99, overflow: 'hidden' }}>
        <motion.div style={{ height: '100%', borderRadius: 99, background: color }} animate={{ width: pct + '%' }} transition={spring.gentle} />
      </div>
    </div>
  );
}

/** Used when the repo has no live page: an outline built from the repo itself. */
function PageOutline({ analysis, w, h }: { analysis: Analysis; w: number; h: number }) {
  return (
    <div style={{ width: w, height: h, background: '#fff', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 72, borderBottom: '1px solid #e6e8ec', display: 'flex', alignItems: 'center', padding: '0 36px', gap: 24 }}>
        <span style={{ fontWeight: 800, fontSize: 24 }}>{analysis.repo.fullName.split('/')[1]}</span>
        <span style={{ flex: 1 }} />
        {[1, 2, 3].map((i) => <span key={i} style={{ width: 80, height: 12, borderRadius: 6, background: '#e6e8ec' }} />)}
      </div>
      <div style={{ padding: 48, display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ fontSize: 44, fontWeight: 800, maxWidth: w - 96 }}>{analysis.repo.description || analysis.repo.fullName}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{analysis.stack.map((s) => <span key={s} style={{ fontSize: 16, padding: '6px 14px', borderRadius: 99, background: '#eef2ff', color: '#4f46e5', fontWeight: 600 }}>{s}</span>)}</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${w < 700 ? 1 : 3}, 1fr)`, gap: 20, marginTop: 20 }}>
          {[0, 1, 2].map((i) => <div key={i} style={{ height: 180, borderRadius: 16, background: '#f1f5f9' }} />)}
        </div>
      </div>
    </div>
  );
}

function ShopMock({ w, h, narrow }: { w: number; h: number; narrow: boolean }) {
  const tiles = [['Under ₹499', '#0f766e'], ['Under ₹299', '#e11d48'], ['Under ₹999', '#dc2626'], ['Win ₹300', '#1d4ed8']];
  return (
    <div style={{ width: w, height: h, background: '#f1f5f9', display: 'flex', flexDirection: 'column' }}>
      <div style={{ height: 68, background: '#1e293b', color: '#fff', display: 'flex', alignItems: 'center', gap: 24, padding: '0 28px', fontWeight: 800, fontSize: 24 }}>
        ShopApp <span style={{ flex: 1, height: 40, background: '#fff', borderRadius: 8 }} /> {!narrow && <span style={{ fontSize: 18 }}>Orders</span>}<span style={{ fontSize: 18 }}>Cart</span>
      </div>
      {!narrow && <div style={{ height: 44, background: '#334155', display: 'flex', alignItems: 'center', gap: 28, padding: '0 28px', color: '#cbd5e1', fontSize: 16 }}>{['All', 'Mobiles', "Today's deals", 'Fashion', 'Electronics', 'Home'].map((t) => <span key={t}>{t}</span>)}</div>}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${narrow ? 2 : 4}, 1fr)`, gap: 18, padding: 24 }}>
        {tiles.map(([t, c]) => (
          <div key={t} style={{ background: c, borderRadius: 16, padding: 20, color: '#fff', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span style={{ fontSize: 28, fontWeight: 800 }}>{t}</span>
            <span style={{ flex: 1, borderRadius: 12, background: 'rgba(255,255,255,.2)' }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 18, padding: '0 24px 24px' }}>
        <div style={{ flex: 1, height: 90, background: '#fff', borderRadius: 14, display: 'flex', alignItems: 'center', padding: '0 22px', fontSize: 20, fontWeight: 700 }}>Trending deals</div>
        <div style={{ flex: 1, height: 90, background: '#fff', borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', padding: '0 22px' }}>
          <span style={{ background: '#f59e0b', borderRadius: 99, padding: '12px 24px', fontSize: 18, fontWeight: 800 }}>Add to cart</span>
        </div>
      </div>
    </div>
  );
}
