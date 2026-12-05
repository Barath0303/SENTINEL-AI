/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Sentinel brain (the Cloudflare tunnel). Ignored when mocking. */
  readonly VITE_API_URL?: string;
  /** "false" = talk to the real backend. Anything else (or unset) = in-browser mock. */
  readonly VITE_USE_MOCK?: string;
  readonly VITE_GITHUB_TOKEN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
