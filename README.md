# SENTINEL-AI (Shadow Sentinel)

AI ops system: watches a demo app, detects induced failures, diagnoses root cause (Adaption AI primary, Claude/Gemini fallback), tests the fix on a sandboxed Green copy before touching the live Blue app, requires human PIN-gated approval, then swaps traffic and verifies recovery.

TRIVORA 2026 hackathon — "Autonomous AI Operations" track. 12-hour build, 2 people.

## Start here

- Full build spec: [`.plans/final_sentinal.md`](.plans/final_sentinal.md)
- High-spec laptop (Docker/brain): [`.plans/track-A-highspec-backend.md`](.plans/track-A-highspec-backend.md)
- Low-spec laptop (dashboard/docs): [`.plans/track-B-lowspec-frontend.md`](.plans/track-B-lowspec-frontend.md)

Opening this repo in Claude Code will auto-load `CLAUDE.md`, which points to the same files.

## Setup

1. Copy `.env.example` to `.env` and fill in `ADAPTION_API_KEY`, `CLAUDE_API_KEY`, `GEMINI_API_KEY`, `PIN`.
2. Follow your track file's hour-0 steps.