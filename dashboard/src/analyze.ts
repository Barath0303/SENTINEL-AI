// Turns a fetched repo into the 5 layers + recommendations.
// The code checks are REAL (they read the repo's files).
// Runtime numbers (speed, memory) are SIMULATED until the Sentinel
// backend actually runs the app — the UI labels them that way.

import { RawRepo } from './github';
import { Analysis, FileInfo, Health, LayerInfo, LayerKind, Rec, Route } from './types';

const IMG = /\.(png|jpe?g|gif|webp|avif|bmp|tiff?)$/i;

function classify(path: string): LayerKind | null {
  const p = path.toLowerCase();
  if (/(^|\/)(models?|migrations?|schemas?|entities|prisma|db|database)\//.test(p) || /\.sql$/.test(p) || /(^|\/)(models\.py|schema\.prisma)$/.test(p)) return 'database';
  if (/(^|\/)(routes?|api|controllers?|handlers?|endpoints?|middlewares?)\//.test(p)) return 'api';
  if (/(^|\/)(dockerfile|(docker-)?compose\.ya?ml|procfile|requirements\.txt|pyproject\.toml|package\.json|\.env.*|nginx\.conf)$/.test(p) || /(^|\/)(server|app|main|wsgi|asgi)\.(js|ts|py)$/.test(p)) return 'server';
  if (/\.(jsx|tsx|vue|svelte)$/.test(p) || /(^|\/)(components?|pages?|views?|templates?|layouts?|screens?)\//.test(p)) return 'layout';
  if (/\.(html?|css|scss|sass|less)$/.test(p) || /(^|\/)(public|static|assets)\//.test(p) || IMG.test(p)) return 'website';
  return null;
}

function hash(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
const kb = (n: number) => (n >= 1_000_000 ? (n / 1_000_000).toFixed(1) + ' MB' : Math.round(n / 1000) + ' KB');
const base = (p: string) => p.split('/').pop() || p;

function parseRoutes(files: Record<string, string>): Route[] {
  const out: Route[] = [];
  for (const [file, text] of Object.entries(files)) {
    if (!/\.(js|ts|py)$/.test(file)) continue;
    for (const m of text.matchAll(/\b(?:app|router|server|api)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)/gi)) out.push({ method: m[1].toUpperCase(), path: m[2], file });
    for (const m of text.matchAll(/@\w+\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)/gi)) out.push({ method: m[1].toUpperCase(), path: m[2], file });
    for (const m of text.matchAll(/@\w+\.route\(\s*['"]([^'"]+)['"](?:[^)]*methods\s*=\s*\[([^\]]+)\])?/gi)) {
      const methods = m[2] ? m[2].replace(/['"\s]/g, '').split(',') : ['GET'];
      methods.forEach((mm) => out.push({ method: mm.toUpperCase(), path: m[1], file }));
    }
  }
  const seen = new Set<string>();
  return out.filter((r) => { const k = r.method + r.path; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 14);
}

function parseModels(files: Record<string, string>): string[] {
  const out = new Set<string>();
  for (const text of Object.values(files)) {
    for (const m of text.matchAll(/^model\s+(\w+)\s*\{/gm)) out.add(m[1]);
    for (const m of text.matchAll(/class\s+(\w+)\((?:[\w.]*Model|Base|db\.Model)\)/g)) out.add(m[1]);
    for (const m of text.matchAll(/model\(\s*['"](\w+)['"]/g)) out.add(m[1]);
    for (const m of text.matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+[`"]?(\w+)/gi)) out.add(m[1]);
  }
  return [...out].slice(0, 12);
}

function detectStack(deps: string, files: Record<string, string>, langs: string[]): string[] {
  const s: string[] = [];
  const has = (re: RegExp) => re.test(deps);
  if (has(/"next"/)) s.push('Next.js'); else if (has(/"react"/)) s.push('React');
  if (has(/"vue"/)) s.push('Vue');
  if (has(/"svelte"/)) s.push('Svelte');
  if (has(/"express"/)) s.push('Express');
  if (has(/"fastify"/)) s.push('Fastify');
  if (/flask/i.test(deps)) s.push('Flask');
  if (/fastapi/i.test(deps)) s.push('FastAPI');
  if (/django/i.test(deps)) s.push('Django');
  if (has(/"prisma"|"@prisma\/client"/)) s.push('Prisma');
  if (has(/"mongoose"/)) s.push('MongoDB');
  if (/sqlalchemy/i.test(deps)) s.push('SQLAlchemy');
  if (/(postgres|psycopg|"pg")/i.test(deps)) s.push('PostgreSQL');
  if (Object.keys(files).some((f) => /dockerfile$/i.test(f))) s.push('Docker');
  if (!s.length) s.push(...langs.slice(0, 3));
  return s;
}

/** Simulated runtime number, stable per repo so the demo looks the same every time. */
function sim(seed: number, kind: LayerKind, status: Health) {
  const bad = status === 'bad' ? 1 : status === 'warn' ? 0.5 : 0;
  const j = (seed % 7) / 10;
  switch (kind) {
    case 'website': return { label: 'Page load', original: +(1.1 + bad * 2.3 + j).toFixed(1), shadow: +(0.9 + j / 2).toFixed(1), unit: 's', decimals: 1 };
    case 'layout': return { label: 'Time to interactive', original: +(0.9 + bad * 2 + j).toFixed(1), shadow: +(0.8 + j / 2).toFixed(1), unit: 's', decimals: 1 };
    case 'api': return { label: 'Slowest route', original: +(0.2 + bad * 1.6 + j / 3).toFixed(1), shadow: 0.2, unit: 's', decimals: 1 };
    case 'server': return { label: 'Memory', original: Math.round(98 + bad * 116 + j * 20), shadow: Math.round(96 + j * 10), unit: 'MB' };
    case 'database': return { label: 'Query time', original: Math.round(11 + bad * 40), shadow: 11, unit: 'ms' };
  }
}

const META: Record<LayerKind, { name: string; subtitle: string }> = {
  website: { name: 'Website', subtitle: 'What visitors see' },
  layout: { name: 'Layout & interactions', subtitle: 'Components, pages, clicks' },
  api: { name: 'API', subtitle: 'Routes between site and server' },
  server: { name: 'App server', subtitle: 'Container, config, dependencies' },
  database: { name: 'Database', subtitle: 'Models and queries' },
};
const ORDER: LayerKind[] = ['website', 'layout', 'api', 'server', 'database'];

export function buildAnalysis(r: RawRepo): Analysis {
  const blobs: FileInfo[] = r.tree.filter((t) => t.type === 'blob').map((t) => ({ path: t.path, size: t.size ?? 0 }));
  const by: Record<LayerKind, FileInfo[]> = { website: [], layout: [], api: [], server: [], database: [] };
  blobs.forEach((f) => { const k = classify(f.path); if (k) by[k].push(f); });

  const fileText = (re: RegExp) => Object.entries(r.files).find(([p]) => re.test(p))?.[1] ?? '';
  const pkg = fileText(/(^|\/)package\.json$/);
  const py = fileText(/(^|\/)(requirements\.txt|pyproject\.toml)$/);
  const deps = pkg + '\n' + py;
  const docker = fileText(/(^|\/)Dockerfile$/);
  const compose = fileText(/(^|\/)(docker-)?compose\.ya?ml$/);
  const routes = parseRoutes(r.files);
  const models = parseModels(r.files);
  const totalLang = Object.values(r.languages).reduce((a, b) => a + b, 0) || 1;
  const languages = Object.entries(r.languages).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => ({ name, pct: Math.round((n / totalLang) * 100) }));
  const stack = detectStack(deps, r.files, languages.map((l) => l.name));
  const isPy = /python/i.test(languages[0]?.name ?? '') || !!py;
  const has = (re: RegExp) => blobs.some((b) => re.test(b.path));

  const recs: Rec[] = [];
  const add = (rec: Omit<Rec, 'id'>) => recs.push({ ...rec, id: 'r' + recs.length });
  const L = (k: LayerKind) => ORDER.indexOf(k);

  // ── Website ──
  const bigImgs = blobs.filter((b) => IMG.test(b.path) && b.size > 300_000).sort((a, b) => b.size - a.size);
  if (bigImgs.length) add({
    layer: L('website'), source: 'code', title: `Compress ${bigImgs.length} large image${bigImgs.length > 1 ? 's' : ''}`,
    why: `Largest is ${base(bigImgs[0].path)} at ${kb(bigImgs[0].size)}. Big images slow the first page load.`,
    impact: `−${kb(bigImgs.reduce((a, b) => a + b.size, 0) * 0.6)} page weight`, evidence: 34, history: 12,
    options: [{ id: 'fmt', label: 'Format', choices: ['WebP', 'AVIF', 'Keep'], value: 0 }, { id: 'q', label: 'Quality', choices: ['70%', '80%', '90%'], value: 1 }],
    flow: ['Convert images', 'Rebuild site', 'Load in Shadow Box', 'Compare page weight'],
  });
  // ── Layout ──
  const comps = by.layout.filter((f) => /\.(jsx|tsx|vue|svelte|js|ts|html)$/.test(f.path)).sort((a, b) => b.size - a.size);
  const bigComps = comps.filter((c) => c.size > 25_000);
  if (bigComps.length) add({
    layer: L('layout'), source: 'code', title: `Split ${bigComps.length} oversized component${bigComps.length > 1 ? 's' : ''}`,
    why: `${base(bigComps[0].path)} is ${kb(bigComps[0].size)} — huge files re-render slowly and are hard to change safely.`,
    impact: 'Faster clicks', evidence: 22, history: 8,
    options: [{ id: 'lazy', label: 'Load later', choices: ['Lazy-load', 'Keep eager'], value: 0 }],
    flow: ['Split into parts', 'Lazy-load heavy parts', 'Click-test in Shadow Box', 'Compare interaction time'],
  });
  // ── API ──
  if (routes.length || by.api.length) {
    if (!/redis|cache|lru|flask-caching|apicache/i.test(deps)) add({
      layer: L('api'), source: 'code', title: 'Cache read-only routes',
      why: `${routes.filter((x) => x.method === 'GET').length || 'Several'} GET routes and no caching library in your dependencies.`,
      impact: '−50% repeat calls', evidence: 20, history: 14,
      options: [{ id: 'ttl', label: 'Keep for', choices: ['10 s', '30 s', '60 s'], value: 1 }, { id: 'scope', label: 'Apply to', choices: ['All GET', 'Slowest only'], value: 1 }],
      flow: ['Add cache layer', 'Warm cache', 'Replay traffic in Shadow Box', 'Compare response time'],
    });
    if (!/rate-?limit|limiter|throttl/i.test(deps)) add({
      layer: L('api'), source: 'code', title: 'Add rate limiting',
      why: 'No rate-limit package found — one noisy visitor can slow everyone down.',
      impact: 'Survives traffic floods', evidence: 18, history: 10,
      options: [{ id: 'rate', label: 'Limit', choices: ['50/min', '100/min', '200/min'], value: 1 }],
      flow: ['Add limiter', 'Flood test in Shadow Box', 'Check normal users unaffected'],
    });
  }
  // ── Server ──
  if (has(/(^|\/)\.env$/)) add({
    layer: L('server'), source: 'code', title: 'Remove the committed .env file',
    why: 'A .env file is in the repo — secrets may be public. Rotate any keys inside it.',
    impact: 'Closes a security hole', evidence: 40, history: 15, options: [],
    flow: ['Move secrets to env vars', 'Add .env to .gitignore', 'Rotate keys', 'Start Shadow Box with new config'],
  });
  if (!docker) add({
    layer: L('server'), source: 'code', title: 'Add a Dockerfile',
    why: 'No Dockerfile found — Sentinel needs one to run copies of your app.',
    impact: 'Enables Shadow Box', evidence: 40, history: 20,
    options: [{ id: 'img', label: 'Base image', choices: isPy ? ['python:3.12-slim', 'python:3.12'] : ['node:20-slim', 'node:20'], value: 0 }],
    flow: ['Generate Dockerfile', 'Build image', 'Start in Shadow Box', 'Health check'],
  });
  else {
    if (!/HEALTHCHECK/i.test(docker)) add({
      layer: L('server'), source: 'code', title: 'Add a health check',
      why: 'The Dockerfile has no HEALTHCHECK line, so a frozen app still looks "running".',
      impact: 'Faster failure detection', evidence: 34, history: 16,
      options: [{ id: 'int', label: 'Check every', choices: ['10 s', '30 s'], value: 0 }],
      flow: ['Add HEALTHCHECK', 'Rebuild image', 'Freeze app in Shadow Box', 'Confirm it is caught'],
    });
    if (!/mem_limit|memory:|--memory/i.test(compose + docker)) add({
      layer: L('server'), source: 'code', title: 'Set a memory cap',
      why: 'No memory limit is set — a leak can freeze the whole machine instead of one container.',
      impact: 'Contains memory leaks', evidence: 30, history: 18,
      options: [{ id: 'cap', label: 'Cap', choices: ['256 MB', '512 MB', '1 GB'], value: 0 }],
      flow: ['Set memory cap', 'Restart in Shadow Box', 'Run load test', 'Watch memory stay flat'],
    });
  }
  if (pkg && !has(/(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/)) add({
    layer: L('server'), source: 'code', title: 'Pin dependency versions',
    why: 'package.json has no lock file, so every build can pull different versions.',
    impact: 'Repeatable builds', evidence: 20, history: 10, options: [],
    flow: ['Generate lock file', 'Rebuild in Shadow Box', 'Run smoke test'],
  });
  // ── Database ──
  const hasDb = by.database.length > 0 || models.length > 0;
  if (hasDb && !has(/(^|\/)migrations?\//i)) add({
    layer: L('database'), source: 'code', title: 'Add database migrations',
    why: 'Models exist but there is no migrations folder — schema changes are risky to roll back.',
    impact: 'Safe rollbacks', evidence: 24, history: 9, options: [],
    flow: ['Create first migration', 'Apply in Shadow Box copy', 'Roll back and forward'],
  });

  const seed = hash(r.meta.full_name);
  const layers: LayerInfo[] = ORDER.map((kind, i) => {
    const mine = recs.filter((x) => x.layer === i);
    const status: Health = mine.some((x) => x.evidence >= 30) ? 'bad' : mine.length ? 'warn' : 'ok';
    const files = by[kind];
    const empty = files.length === 0;
    const summary = mine.length ? mine[0].title : empty ? `No ${META[kind].name.toLowerCase()} files found` : 'Looks healthy';
    const details = [
      `${files.length} file${files.length === 1 ? '' : 's'} in this layer`,
      ...mine.map((x) => x.why),
      ...(kind === 'api' && routes.length ? [`${routes.length} routes found`] : []),
      ...(kind === 'database' && models.length ? [`Models: ${models.slice(0, 4).join(', ')}`] : []),
    ].slice(0, 4);
    return {
      kind, ...META[kind], status, summary, fixedSummary: mine.length ? 'Fixed in the Shadow Box' : 'Healthy', details,
      files, tech: stack, metric: sim(seed + i, kind, status),
      routes: kind === 'api' ? routes : undefined,
      components: kind === 'layout' ? comps.slice(0, 24) : undefined,
      dockerfile: kind === 'server' ? docker.split('\n').filter((l) => l.trim()).slice(0, 12).join('\n') : undefined,
      models: kind === 'database' ? models : undefined,
    };
  });

  const score = Math.max(20, 100 - layers.reduce((a, l) => a + (l.status === 'bad' ? 16 : l.status === 'warn' ? 7 : 0), 0));
  const { meta } = r;
  const hasRootIndex = blobs.some((b) => /^(index\.html|docs\/index\.html)$/i.test(b.path));
  const preview = meta.homepage && /^https?:/.test(meta.homepage)
    ? { url: meta.homepage, source: 'Live site (repo homepage)' }
    : meta.has_pages ? { url: `https://${r.owner}.github.io/${r.name}/`, source: 'GitHub Pages' }
    : hasRootIndex ? { url: `https://raw.githack.com/${r.owner}/${r.name}/${meta.default_branch}/${blobs.find((b) => /^(index\.html|docs\/index\.html)$/i.test(b.path))!.path}`, source: 'index.html from the repo' }
    : { url: null, source: 'No live page — showing page outline' };

  return {
    repo: { fullName: meta.full_name, description: meta.description ?? '', branch: meta.default_branch, stars: meta.stargazers_count, url: meta.html_url, languages, fileCount: blobs.length, demo: false },
    preview, stack, layers, recs, score,
  };
}
