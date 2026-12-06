export type LayerKind = 'website' | 'layout' | 'api' | 'server' | 'database';
export type Health = 'ok' | 'warn' | 'bad';

export interface FileInfo { path: string; size: number }
export interface Route { method: string; path: string; file: string }

export interface SimMetric {
  label: string;
  original: number;
  shadow: number;
  unit: string;
  decimals?: number;
  real?: boolean;                        // true once a live measurement replaced the simulated placeholder
  history?: { t: number; v: number }[];  // real samples collected while this screen is open, newest last
}

export interface LayerInfo {
  kind: LayerKind;
  name: string;
  subtitle: string;
  status: Health;
  summary: string;        // ONE short line shown on the card
  fixedSummary: string;   // shown on the Shadow Box once a fix passed
  details: string[];      // plain-word findings for the report panel
  files: FileInfo[];
  tech: string[];
  metric: SimMetric;      // runtime number (simulated until the backend runs the app)
  routes?: Route[];
  components?: FileInfo[];
  dockerfile?: string;
  models?: string[];
}

export interface RecOption { id: string; label: string; choices: string[]; value: number }

export interface Rec {
  id: string;
  layer: number;
  title: string;
  why: string;
  source: 'code' | 'runtime';
  impact: string;
  evidence: number; // 0–40  how strong the proof is
  history: number;  // 0–20  seen this before
  options: RecOption[];
  flow: string[];   // the steps the fix runs through in the Shadow Box
  willFail?: boolean;
  real?: boolean;   // true for the one Shadow Box card backed by a genuine brain.py incident, not simulated
}

export interface Analysis {
  repo: {
    fullName: string;
    description: string;
    branch: string;
    stars: number;
    url: string;
    languages: { name: string; pct: number }[];
    fileCount: number;
    demo: boolean;
    note?: string;
  };
  preview: { url: string | null; source: string };
  stack: string[];
  layers: LayerInfo[];
  recs: Rec[];
  score: number;
}

export const NEEDED_TO_APPLY = 60;
export const recScore = (r: Rec, tested: boolean) => r.evidence + r.history + (tested ? 40 : 0);
