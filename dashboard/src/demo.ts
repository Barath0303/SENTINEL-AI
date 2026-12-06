// Example (used when you click "Use the demo" or GitHub can't be reached).
import { Analysis } from './types';

export const DEMO_REPO = 'MDN360X-cook/shop-app';

export function demoAnalysis(note?: string): Analysis {
  return {
    repo: {
      fullName: DEMO_REPO,
      description: 'Small online shop — Flask API, React front end, PostgreSQL',
      branch: 'main', stars: 0, url: 'https://github.com/MDN360X-cook/shop-app',
      languages: [{ name: 'Python', pct: 46 }, { name: 'JavaScript', pct: 38 }, { name: 'CSS', pct: 11 }, { name: 'Dockerfile', pct: 5 }],
      fileCount: 64, demo: true, note,
    },
    preview: { url: null, source: 'Demo shop page' },
    stack: ['React', 'Flask', 'PostgreSQL', 'Docker'],
    score: 58,
    layers: [
      {
        kind: 'website', name: 'Website', subtitle: 'What visitors see', status: 'bad',
        summary: 'Add to cart is slow', fixedSummary: 'Fast again',
        details: ['12 files in this layer', 'Add to cart takes 1.8 s (normal is 0.2 s)', '3 errors on the product grid since v2'],
        files: [], tech: [], metric: { label: 'Page load', original: 3.4, shadow: 1.1, unit: 's', decimals: 1 },
      },
      {
        kind: 'layout', name: 'Layout & interactions', subtitle: 'Components, pages, clicks', status: 'warn',
        summary: 'Checkout waits on a slow call', fixedSummary: 'Clicks respond instantly',
        details: ['18 components', 'Checkout button waits for /cart', 'ProductGrid.jsx is 41 KB'],
        files: [], tech: [], metric: { label: 'Time to interactive', original: 2.9, shadow: 0.9, unit: 's', decimals: 1 },
        components: [
          { path: 'src/components/ProductGrid.jsx', size: 41000 }, { path: 'src/pages/Checkout.jsx', size: 22000 },
          { path: 'src/components/Cart.jsx', size: 18000 }, { path: 'src/components/Header.jsx', size: 9000 },
          { path: 'src/pages/Home.jsx', size: 14000 }, { path: 'src/components/DealTile.jsx', size: 7000 },
          { path: 'src/components/Search.jsx', size: 6000 }, { path: 'src/pages/Orders.jsx', size: 11000 },
          { path: 'src/components/Footer.jsx', size: 3000 }, { path: 'src/components/Button.jsx', size: 2000 },
        ],
      },
      {
        kind: 'api', name: 'API', subtitle: 'Routes between site and server', status: 'bad',
        summary: '/cart is 9× slower than normal', fixedSummary: 'All routes normal',
        details: ['6 routes found', '/cart takes 1.8 s since 11:29', 'No caching on /products'],
        files: [], tech: [], metric: { label: 'Slowest route', original: 1.8, shadow: 0.2, unit: 's', decimals: 1 },
        routes: [
          { method: 'GET', path: '/products', file: 'api/products.py' }, { method: 'GET', path: '/products/<id>', file: 'api/products.py' },
          { method: 'POST', path: '/cart', file: 'api/cart.py' }, { method: 'GET', path: '/cart', file: 'api/cart.py' },
          { method: 'POST', path: '/checkout', file: 'api/checkout.py' }, { method: 'GET', path: '/health', file: 'app.py' },
        ],
      },
      {
        kind: 'server', name: 'App server', subtitle: 'Container, config, dependencies', status: 'bad',
        summary: 'Memory is leaking', fixedSummary: 'Memory flat under the cap',
        details: ['Memory climbs 38 MB/min while traffic is flat', 'No memory cap in docker-compose.yml', 'Crash expected in ~2:41'],
        files: [], tech: [], metric: { label: 'Memory', original: 214, shadow: 101, unit: 'MB' },
        dockerfile: 'FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install -r requirements.txt\nCOPY . .\nEXPOSE 5000\nCMD ["gunicorn", "-b", "0.0.0.0:5000", "app:app"]',
      },
      {
        kind: 'database', name: 'Database', subtitle: 'Models and queries', status: 'ok',
        summary: 'Healthy', fixedSummary: 'Healthy',
        details: ['4 models', '3 of 20 connections used', 'Queries average 12 ms'],
        files: [], tech: [], metric: { label: 'Query time', original: 12, shadow: 11, unit: 'ms' },
        models: ['Product', 'CartItem', 'Order', 'User'],
      },
    ],
    recs: [
      {
        id: 'd1', layer: 3, source: 'runtime', title: 'Restart on a fresh copy with a memory cap',
        why: 'Memory climbs 38 MB/min while traffic is flat — a leak. This stops it for now (temporary).',
        impact: '−53% memory', evidence: 36, history: 14,
        options: [{ id: 'cap', label: 'Memory cap', choices: ['256 MB', '512 MB'], value: 0 }, { id: 'copies', label: 'Copies', choices: ['1', '2'], value: 0 }],
        flow: ['Start fresh copy', 'Apply memory cap', 'Send test traffic', 'Watch memory 60 s'],
      },
      {
        id: 'd2', layer: 2, source: 'runtime', title: 'Cache the product list',
        why: 'The same /products call repeats 40× a minute.', impact: '−50% /products', evidence: 22, history: 12,
        options: [{ id: 'ttl', label: 'Keep for', choices: ['10 s', '30 s', '60 s'], value: 1 }],
        flow: ['Add cache', 'Replay traffic', 'Compare response time'],
      },
      {
        id: 'd3', layer: 0, source: 'runtime', title: 'Roll back v2-buggy → v1-good',
        why: 'Errors started right after the last update.', impact: '0 errors', evidence: 30, history: 10,
        options: [{ id: 'ver', label: 'Version', choices: ['v1-good', 'v1.9'], value: 0 }],
        flow: ['Start v1-good copy', 'Load test', 'Compare errors'],
      },
      {
        id: 'd4', layer: 1, source: 'code', title: 'Lazy-load ProductGrid',
        why: 'ProductGrid.jsx is 41 KB and loads before anything else.', impact: '−1.2 s interactive', evidence: 20, history: 6,
        options: [{ id: 'lazy', label: 'Load', choices: ['On scroll', 'After first paint'], value: 1 }],
        flow: ['Split component', 'Rebuild', 'Click test', 'Compare'],
      },
      {
        id: 'd5', layer: 3, source: 'code', title: 'Add a health check',
        why: 'Dockerfile has no HEALTHCHECK line.', impact: 'Faster detection', evidence: 34, history: 16,
        options: [{ id: 'int', label: 'Check every', choices: ['10 s', '30 s'], value: 0 }],
        flow: ['Add HEALTHCHECK', 'Rebuild', 'Freeze app', 'Confirm caught'],
        willFail: false,
      },
      {
        id: 'd6', layer: 4, source: 'code', title: 'Add an index on orders.user_id',
        why: 'Database is healthy — low-priority guess.', impact: '−1 ms', evidence: 10, history: 4, options: [],
        flow: ['Add index', 'Replay queries', 'Compare'], willFail: true,
      },
    ],
  };
}

/** Simulated chart series for the graph (labelled as simulated in the UI). */
export function series(metric: { original: number; shadow: number }, seed: number) {
  const wave = (i: number, s: number) => Math.sin(i * 0.9 + s) * 0.5 + Math.sin(i * 2.3 + s * 2) * 0.25;
  const start = metric.shadow + (metric.original - metric.shadow) * 0.25;
  const original = Array.from({ length: 24 }, (_, i) => start + ((metric.original - start) * i) / 23 + wave(i, seed) * metric.original * 0.05);
  const shadow = Array.from({ length: 24 }, (_, i) => metric.shadow + wave(i, seed + 3) * metric.shadow * 0.06);
  return { original, shadow };
}
