# Track A — High-Spec Laptop (Backend / Docker / Brain)

You own everything that runs Docker containers. This laptop needs the most RAM/CPU headroom in the project — the traffic-flood scenario alone runs 3+ containers at once, plus the shop app, plus the brain process. That's why this half is yours.

Full technical detail for everything below lives in **`final_sentinel.md`** — read §2a, §3, §4, §5, §8 before you start. This document is your hour-by-hour work order, not a replacement for that spec.

---

## What you own

- The shop app + its break switches + the pre-written fixes (memory leak, traffic flood, slow DB, bad update/rollback) — §3, §4
- All Docker setup: resource caps, `restart: "no"` on shop containers, the two versioned image tags (`v1-good`/`v2-buggy`) — §8 points 6, §2a #10, #11
- The router/pointer-flip script, including list-of-backends support for the flood scenario — §8 point 4, §2a #8
- The Sentinel brain (plain Python process, not in Docker): watcher, AI diagnosis (**Adaption Inference Stack primary, Claude then Gemini fallback** — §2b), sandbox tester, comparison logic, trust score, PIN check, break rate limit, 60-second post-swap health check, watchdog — §2a #1–6, #9, §2b, §5, §8 point 5
- `sentinel/boss_mode.py` — one Adaption call after fix verification, attaches `incident["boss_summary"]` (§2b #2)
- Running the Cloudflare Tunnel (it points at *your* machine, since the Docker/brain live here)
- Running the scripted 10-run scorecard — §2a #12, §6a

## The shared API contract (do not change without telling your teammate)

Your brain exposes these endpoints. Your teammate is building the whole dashboard against this exact shape using mock data, starting at hour 0 — if you change a field name later, their UI silently breaks.

```
GET  /status
  → { health: "ok" | "incident", metrics: { latency, memory, cpu, errors }, timestamp }

GET  /incident
  → null, or:
  { id, scenario, diagnosis: { guess, evidence, confidence },
    sandbox_result: { before: {...metrics}, after: {...metrics}, passed: bool },
    dependency_note: string | null,
    timeline: [ { step, timestamp } ],
    status: "awaiting_approval" | "applying" | "verifying" | "resolved" | "failed" }

POST /approve
  body: { pin: string }
  → updated incident object, or 403 if PIN is wrong

GET  /history
  → [ { id, scenario, cause, fix, time_to_resolve, resolved_at } ]
```

- PIN check happens server-side against your `.env` value — never send or log the PIN anywhere else.
- CORS: once your teammate has a Vercel domain, add it to your allowed-origins list (§8 point 7).

## Your timeline (your own clock, 12 hours)

| Hours | Task |
|---|---|
| 0–0.5 | Repo (shared with teammate), your `.env` (`ADAPTION_API_KEY`, `CLAUDE_API_KEY`, `GEMINI_API_KEY`, `PIN`), confirm API keys work with a test call. **Agree the API contract above with your teammate right now, in writing, before either of you writes real code against it.** |
| 0.5–2 | Shop app running in Docker at all (`docker-compose up`). Set memory/CPU caps and `restart: "no"` on every shop container from the start (§8 point 6, §2a #10). |
| 2–4 | Break switches + pre-written fixes: memory leak + traffic flood first (priority order, §3). Use `v1-good`/`v2-buggy` tags, label the memory-leak fix honestly as "temporary mitigation" (§2a #7). Router supports a list of backends for flood (§2a #8). Tune the leak to hit the memory cap in ~2–3 minutes (§2a #11). |
| 4–5 | Watcher: metrics + app logs (§2a #2), rolling-baseline detection, not a fixed number (§2a #3). |
| 5–7 | AI diagnosis: **Adaption Inference Stack primary**, Claude fallback, Gemini further fallback (§2b #1), secrets masked, temperature 0 (§2a #5). Returns the `/incident` shape above. If time allows, add `sentinel/boss_mode.py` now; otherwise push it to 10.75–11.25 (§2b #2). |
| 7–9 | Green sandbox container (+ second flood copy) + comparison logic + router pointer-flip + group same-incident alerts with a dependency note (§2a #4). **This is the core payoff — protect this slot above all else.** |
| 9–9.25 | PIN check, break rate limit + auto-reset, 60-second post-swap health check (§2a #1, #6, #9) — not cuttable, these are compliance, not polish. |
| 9.25–10.25 | **Merge point with your teammate** (see below). Start the Cloudflare Tunnel. Enable CORS for their Vercel domain. In parallel, kick off the scripted 10-run scorecard in the background — before the tunnel goes public (§2a #12). |
| 10.25–10.75 | Send your teammate the tunnel URL. Confirm their dashboard is actually receiving real data, not mock data, through it. Keep this laptop awake and the tunnel running from here on — don't restart it. |
| 10.75–11.25 | Stretch: watchdog only (cheapest, §5). Only attempt trust score next if genuinely ahead of schedule. |
| 11.25–11.75 | Write `docs/ai.md` (disclose Adaption as primary, Claude/Gemini as fallback — §2b #5) and `docs/cloud.md` (you know the implementation details better than your teammate does) — hand the scorecard results to them for `results/scorecard.md`. |
| 11.75–12 | Join the final end-to-end test and demo recording. |

## Merge point (hour 9.25) — do this exactly

1. Start the Cloudflare Tunnel against your local brain API port.
2. Send your teammate the tunnel URL (it will not change again — don't restart the tunnel after this).
3. Add their Vercel domain to your CORS allow-list and restart the brain process.
4. Have them point their dashboard's `fetch` calls at your tunnel URL instead of mock data.
5. Together, click through the full loop once for real: break → detect → diagnose → sandbox-test → PIN-gated approve → swap → verify. If this works once, it'll work for judging.
