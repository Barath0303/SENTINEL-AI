# Proof Sentinel — Progress Log

Status snapshot of this build session. Supplements `.plans/final_sentinal.md` (the spec) — this file records what's actually been *done*, not what's planned.

## Backend (`sentinel/brain.py`)

- **`POST /reset`** — clears a finished (resolved/failed) incident back to a clean "healthy" slate. Refuses with 409 while an incident is genuinely in flight, so a real result can never be erased mid-run. Called automatically by the dashboard whenever a repo link is pasted or Demo is clicked, so every fresh paste starts clean for judges.
- **`_ensure_blue_only()`** — forces routing back to `shop-app-blue` at the top of every `/break/<scenario>` call. Fixes a recurring bug where a previous incident's fix (`restart_green`/`rollback_v1`/`scale_green`) left routing on green, so the next break (which always hits blue) went completely undetected by the watcher. Deliberately does **not** reset the learned baseline — doing that right before inducing a break would let the break's own abnormal readings get learned in as "healthy," permanently blinding detection.
- **`GET /db-latency`** — real (not simulated) DB round-trip timing for the dashboard's analyzer.
- **Approval flow reverted to manual-only**: regardless of trust score, every tested fix now sets `status = "awaiting_approval"` and waits for a human PIN approval via `POST /approve`. Auto-apply-at-trust≥60 (built earlier) was explicitly reversed per instruction — trust score is informational only now, not a gate.

## Backend (`sentinel/sandbox.py`)

- Fixed a real flakiness bug in `test_fix()`: it required memory to *strictly* decrease after a fix, but normal sampling noise (~1–2MB) was failing genuinely-successful fixes, causing a silent infinite retry loop (re-running AI diagnosis every ~35s). Added `MEMORY_NOISE_TOLERANCE_MB = 5` so only a real regression beyond noise fails the test.

## Frontend — "Shadow Paging" flow

New UX gate, built per explicit instruction: opening the live incident view is no longer automatic.

- `FullReport.tsx` — clicking a **bad** layer now routes through `onLayerIssue` instead of jumping straight to detail; healthy/warn layers still go direct.
- `App.tsx` — tracks `liveConfirmed` / `liveIssueLayer`; routes a bad-layer click into the live screen unconfirmed, and calls `live.reset()` on every repo paste / Demo click.
- `LiveIncident.tsx` — when entered unconfirmed, shows a **"Start Shadow Paging?"** card ("Sentinel found an issue in `<layer>` and is already diagnosing it...") with Cancel / Start buttons, before revealing diagnosis, sandbox results, trust score, or the approve flow. The live vitals panel stays visible regardless of confirm state.
- `live.ts` — added `reset()` client call.

## Bugs fixed this session

| Bug | Cause | Fix |
|---|---|---|
| Re-pasting repo link showed stale resolved incident | nothing cleared `_incident` on new analysis | `/reset` endpoint, auto-called on paste/demo |
| `curl .../break/<scenario>` had no visible effect (recurring) | router left pointed at green from the previous fix | `_ensure_blue_only()` on every break |
| `memory_leak` break showed no change (2nd occurrence) | my own fix reset the learned baseline right before the break, so abnormal samples got learned as healthy | removed the `reset_baselines()` call |
| Sandbox test failing good fixes, looping forever | memory noise (~1-2MB) treated as regression | `MEMORY_NOISE_TOLERANCE_MB` tolerance |
| `docker restart shop-app-blue` didn't heal `bad_update` | restart only restarts the process, not the deployed image (`v2-buggy` stayed) | redeploy `shop-app:v1-good` via `docker_control.run_container()` |

## Audited against `.plans/final_sentinal.md` — confirmed gaps

- **`docs/credits.md`** — missing (required, §6a).
- **`docs/architecture.md`** — missing (required, §6a).
- **Auto-reset on stuck `awaiting_approval`** — removed earlier when auto-apply made it look dead, now a real regression against spec §2a #9 ("not cuttable"). An incident can hang forever if nobody approves it. **Not yet restored.**
- **Uncommitted changes** — every edit above (`brain.py`, `sandbox.py`, `App.tsx`, `FullReport.tsx`, `LiveIncident.tsx`, `live.ts`, plus carried-over changes to `GraphCard.tsx`, `LayerHealthList.tsx`, `Report.tsx`, `types.ts`, and new `useLiveLayers.ts`) are **sitting in the working tree, nothing committed or pushed**.
- Everything else checked (router round-robin, docker-compose limits/restart policy, secret masking, CORS, `.env.example`) already satisfied the spec as-is.

## Still open

1. Restore `_auto_reset_loop()` in `brain.py` (safety net for live demo).
2. Write `docs/credits.md` and `docs/architecture.md`.
3. Decide on committing/pushing the working tree.
4. Optional: re-run the 10-run scorecard (`results/scorecard.md` predates the sandbox/approval changes above).
