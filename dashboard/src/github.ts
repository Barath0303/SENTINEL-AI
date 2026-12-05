// Reads a PUBLIC GitHub repo straight from the browser.
// Uses 3 GitHub API calls (limit: 60/hour per network without a token)
// and raw.githubusercontent.com for file contents (no limit).
// Optional: put VITE_GITHUB_TOKEN=... in a .env file for 5,000/hour.

export interface RawRepo {
  owner: string;
  name: string;
  meta: {
    full_name: string;
    description: string | null;
    default_branch: string;
    stargazers_count: number;
    html_url: string;
    homepage: string | null;
    has_pages: boolean;
  };
  languages: Record<string, number>;
  tree: { path: string; type: string; size?: number }[];
  files: Record<string, string>; // path -> text (only the few we read)
}

export function parseRepoUrl(input: string): { owner: string; name: string } | null {
  const m = input.trim().match(/github\.com[/:]([^/\s]+)\/([^/\s#?]+)/i) || input.trim().match(/^([\w.-]+)\/([\w.-]+)$/);
  if (!m) return null;
  return { owner: m[1], name: m[2].replace(/\.git$/, '') };
}

const token = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_GITHUB_TOKEN;

async function api<T>(path: string): Promise<T> {
  const res = await fetch('https://api.github.com' + path, {
    headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  });
  if (res.status === 404) throw new Error('Repo not found (is it public?)');
  if (res.status === 403 || res.status === 429) throw new Error('GitHub rate limit reached — try again later or add a token');
  if (!res.ok) throw new Error('GitHub error ' + res.status);
  return res.json() as Promise<T>;
}

async function raw(owner: string, name: string, branch: string, path: string): Promise<string | null> {
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${owner}/${name}/${branch}/${path}`);
    if (!res.ok) return null;
    const text = await res.text();
    return text.slice(0, 60_000);
  } catch {
    return null;
  }
}

/** Which files are worth reading (small, and tell us the most). */
export function pickFilesToRead(tree: RawRepo['tree']): string[] {
  const blobs = tree.filter((t) => t.type === 'blob');
  const want: string[] = [];
  const add = (p?: string) => { if (p && !want.includes(p)) want.push(p); };
  const byName = (re: RegExp) => blobs.filter((b) => re.test(b.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length);

  add(byName(/(^|\/)package\.json$/)[0]?.path);
  add(byName(/(^|\/)requirements\.txt$/)[0]?.path);
  add(byName(/(^|\/)pyproject\.toml$/)[0]?.path);
  add(byName(/(^|\/)Dockerfile$/)[0]?.path);
  add(byName(/(^|\/)(docker-)?compose\.ya?ml$/)[0]?.path);
  add(byName(/(^|\/)schema\.prisma$/)[0]?.path);

  const routeFiles = blobs
    .filter((b) => (b.size ?? 0) < 60_000 && /\.(js|ts|py)$/.test(b.path) && !/node_modules|test|spec|\.d\.ts$/.test(b.path))
    .filter((b) => /(routes?|api|controllers?|handlers?|endpoints?)\//i.test(b.path) || /(^|\/)(app|server|main|index|api)\.(js|ts|py)$/.test(b.path))
    .slice(0, 6);
  routeFiles.forEach((f) => add(f.path));

  const modelFiles = blobs
    .filter((b) => (b.size ?? 0) < 60_000 && (/(models?|schemas?|entities)\//i.test(b.path) || /(^|\/)models\.py$/.test(b.path) || /\.sql$/.test(b.path)))
    .slice(0, 4);
  modelFiles.forEach((f) => add(f.path));
  return want.slice(0, 16);
}

export async function fetchRepo(owner: string, name: string, onStep: (msg: string) => void): Promise<RawRepo> {
  onStep(`Fetching ${owner}/${name}…`);
  const meta = await api<RawRepo['meta']>(`/repos/${owner}/${name}`);
  const languages = await api<Record<string, number>>(`/repos/${owner}/${name}/languages`).catch(() => ({}));
  onStep('Reading the file tree…');
  const treeRes = await api<{ tree: RawRepo['tree'] }>(`/repos/${owner}/${name}/git/trees/${encodeURIComponent(meta.default_branch)}?recursive=1`);
  const tree = treeRes.tree.filter((t) => !/(^|\/)(node_modules|\.git|dist|build|vendor|__pycache__)\//.test(t.path));
  onStep(`Found ${tree.filter((t) => t.type === 'blob').length} files · reading key files…`);
  const paths = pickFilesToRead(tree);
  const contents = await Promise.all(paths.map((p) => raw(owner, name, meta.default_branch, p)));
  const files: Record<string, string> = {};
  paths.forEach((p, i) => { if (contents[i] != null) files[p] = contents[i] as string; });
  return { owner, name, meta, languages, tree, files };
}
