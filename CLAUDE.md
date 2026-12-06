# Shadow Sentinel (SENTINEL-AI) — context for Claude Code

This is a 12-hour hackathon build (TRIVORA 2026, "Autonomous AI Operations" track). Two people, two laptops, working in parallel.

**Before doing anything else, read:**
1. `.plans/final_sentinal.md` — the full build spec. This is the single source of truth; everything below just points into it.
2. Then read **your own track file**, depending on which laptop this is:
   - High-spec laptop (Docker, Sentinel brain, AI diagnosis) → `.plans/track-A-highspec-backend.md`
   - Low-spec laptop (React dashboard, docs, demo) → `.plans/track-B-lowspec-frontend.md`

If you don't know which track this machine owns, ask the user before writing code — the two tracks have different hour-by-hour plans and must not collide on the same files.

## Non-negotiables (don't re-derive these, they're already decided)

- AI diagnosis: **Adaption Inference Stack is primary**, Claude is fallback, Gemini is further fallback (§2b of the spec) — not Claude-first.
- The shared API contract (`/status`, `/incident`, `POST /approve`, `/history`) is fixed — see either track file. Changing a field name breaks the other laptop's build.
- PIN lives only in the backend `.env`, never in frontend/React source.
- `restart: "no"` on every shop-app container — Sentinel, not Docker, restarts them.
