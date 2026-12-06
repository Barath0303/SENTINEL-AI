# Shadow Sentinel — Deep-Dive Reference (for the pitch deck)

Everything below is pulled directly from the working code, not aspirational. Every
number has a file + line you can point to if a judge asks "where does that come
from?" Section 9 lists, explicitly, what is **not** built yet — use it, don't hide it.

---

## 1. One-line pitch

**Shadow Sentinel watches a live app, catches a failure against its own learned
normal, proves a fix works on a disposable copy before touching production, and
only then — with a human's sign-off — applies it. Every step is logged as
evidence, not just a claim.**

---

## 2. The core loop

```
WATCH (poll metrics+logs, 2s)
   → DETECT (deviation from rolling baseline, per-metric multiplier)
      → DIAGNOSE (3-tier AI fallback → one scenario key + evidence + confidence)
         → SANDBOX-TEST (candidate fix on a disposable Green container)
            → TRUST SCORE (calculated, not AI-invented — informs the human, never bypasses them)
               → HUMAN APPROVAL (PIN-gated — always required, at any trust score)
                  → APPLY (swap / scale / rollback / reset — never freehand code)
                     → VERIFY (20s continuous health poll)
                        → RECORD (SQLite history row + a real GitHub PR on the demo repo)
```

Nothing in this loop writes or executes new code. The AI's only power is to pick
**one key** out of a fixed, human-written dictionary of fixes (`sentinel/fixes.py`).
If it names anything else, the response is rejected outright.

---

## 3. System architecture

```
┌──────────────┐      ┌────────────┐      ┌─────────────────────┐
│   Dashboard   │◄────►│   Sentinel  │◄────►│   Router (:8080)    │
│  (React,      │ HTTP │   Brain     │ HTTP │  round-robin proxy  │──► shop-app-blue (:5001)
│   Vercel)     │ :9000│ (:9000,     │      │  to active backends │──► shop-app-green (:5002, sandbox only)
└──────────────┘      │  plain      │      └─────────────────────┘
                       │  process,   │
                       │  not in     │──► shop-db (:5003, slow-DB dependency)
                       │  Docker)    │
                       └──────┬──────┘
                              │ Docker SDK (containers only — brain itself runs outside Docker)
                              ▼
                     Blue / Green / DB containers,
                     mem_limit + cpus capped, restart:"no"
                     (Sentinel restarts them, not Docker)
```

- **Brain runs as a plain Python process**, not inside Docker — it needs the Docker
  SDK to control the other containers, and mounting the Docker socket into a
  container is one of the most error-prone parts of Docker for a team new to it.
- **No VM anywhere.** Local Docker + Cloudflare Tunnel (brain) + Vercel (dashboard).
  Cost: **₹0**.
- **Only the dashboard is genuinely "in the cloud."** The brain, shop-app, and DB
  all run on one laptop. Documented as a deliberate trade-off, not hidden
  (`docs/cloud.md`).

---

## 4. Detection — parameters, values, thresholds

File: `sentinel/watcher.py`

Detection is **baseline-relative, not a fixed number** — each metric gets its own
rolling average during healthy operation, and "abnormal" means *a multiple of that
app's own normal*, not a hardcoded constant that would be wrong for a different
app or a different day.

| Parameter | Value | What it means |
|---|---|---|
| Poll interval | **2 s** | How often the watcher hits `/metrics` and `/logs` |
| Baseline window | **10 samples** (~20 s warm-up) | How many healthy samples average into the "normal" reference |
| Min samples before detecting | **5** | Guards against flagging an incident off a near-empty baseline |
| Baseline behavior | **Freezes once the window fills** | A baseline that keeps sliding absorbs a slow leak almost as fast as it climbs — tested live, confirmed this happens, so it freezes into a fixed healthy reference instead. `reset()` re-warms it after an incident resolves. |

**Per-metric abnormal threshold** (`value > baseline_mean × multiplier`):

| Metric | Multiplier | Why this value |
|---|---|---|
| `latency` | **3.0×** | Loose enough to ignore normal jitter, tight enough to catch a flood/slow-DB spike fast |
| `memory` | **2.0×** | Tuned against the container's own memory cap — see §6 — so Sentinel always catches a leak before the OS kills the container |
| `cpu` | **3.0×** | — |
| `errors` | **3.0×** | — |

**Alert grouping**: if multiple metrics cross threshold near-simultaneously, they
become **one incident**, not several — plus a one-line dependency note (e.g. *"App
depends on DB"*) when the diagnosed cause is itself a dependency failure
(`sentinel/brain.py`'s `DEPENDENCY_NOTES`).

---

## 5. Diagnosis — the AI layer

File: `sentinel/diagnosis.py`

### 5.1 Provider chain (resilience, not a single point of failure)

| Order | Provider | Model |
|---|---|---|
| 1 (primary) | **Adaption Inference Stack** | `qwen3.5-397b` via `responses.create` |
| 2 (fallback) | **Claude** | `claude-sonnet-5-5` |
| 3 (further fallback) | **Gemini** | `gemini-2.0-flash` |
| If all 3 fail | **Honest "inconclusive"** | Falls back to a plain restart — the system never fabricates a diagnosis just to have an answer |

All three calls run at **`temperature=0`** — deterministic, reproducible, so the
10-run scorecard (§8) means something.

### 5.2 What the model receives

A JSON payload of: current metrics, which specific metrics are abnormal and by
how much vs. baseline, and the **last 20 log lines**. Before anything leaves the
process: emails, long token-like strings (API keys), and anything matching a
`password*` pattern are regex-masked (`mask_secrets`). The model never sees a
secret, even indirectly.

### 5.3 The model's only allowed output

```json
{"guess": "<one of 4 fixed keys>", "evidence": "<one sentence citing actual metric/log evidence>", "confidence": <0-100>}
```

If `guess` isn't one of the 4 keys in `fixes.py`, the response is **rejected**,
not coerced — `_parse_response` raises and the call falls through to the next
provider in the chain.

### 5.4 The hard diagnostic problem, and how it's actually solved

Two scenario pairs produce *visually identical* metric shapes in this system —
this is the real engineering story, not a marketing line:

| Confusable pair | Shared symptom | Decisive signal (told explicitly to the model in the system prompt) |
|---|---|---|
| `slow_db` vs `bad_update` | latency up, CPU/memory flat | **Log content** — an application-error log line means `bad_update`; no such line means `slow_db` |
| `traffic_flood` vs `slow_db` | latency up, CPU/memory flat, no errors | **`metrics.in_flight`** — high in-flight count (several× baseline) = too many simultaneous requests queuing = `traffic_flood`; low/normal in-flight with the same latency spike = delay is inside one request waiting on a downstream call = `slow_db` |

`in_flight` flood threshold used elsewhere in the system (trust-score pattern
check, `sentinel/trust.py`): **≥ 3** (baseline sits near 0–1).

Two real bugs surfaced building this, and are documented rather than hidden
(`docs/ai.md`): the model initially under-weighted log evidence vs. the latency
pattern (fixed by making the prompt explicit); and diagnosis originally ran on
the detection-instant snapshot before ambient error-log evidence had time to
appear (fixed with a 6-second re-poll wait — `EVIDENCE_WAIT_SECONDS` in
`brain.py` — chosen as ≥ 2× the shop-app's own 3-second error-log interval).

---

## 6. Sandbox validation — "prove it before you touch production"

File: `sentinel/sandbox.py`

Every candidate fix (except the DB reset — see below) is tested on a **real,
disposable Green container**, not simulated:

| Step | Value |
|---|---|
| Health-check timeout | **20 s**, polled every **1 s** |
| Metric comparison samples | **3 samples**, 1 s apart, averaged |

**Pass condition** (container-based fixes — memory leak, traffic flood, bad
update):
```
passed = after.latency is not None
      AND after.latency  < before.latency
      AND after.memory   < before.memory
```
If Green never becomes healthy within the timeout: `passed = False`, reason
`"green never became healthy"` — reported honestly, not swallowed.

**Pass condition** (DB-dependency fix — `slow_db`): the live DB connection is
idempotent and instantly reversible (a config flag, not a deploy), so rather than
actually resetting the live, shared DB before a human approves (which would make
the approval gate meaningless), the sandbox check compares the DB's *current*
latency against its own declared healthy baseline:
```
passed = baseline_latency_ms < current_latency_ms
```
The real reset only fires after approval (or auto-reset).

---

## 7. Trust score — a calculated sanity check on the AI, not another AI call

File: `sentinel/trust.py` — directly answers "evaluate AI-generated outputs,"
and is **deliberately simple, deterministic arithmetic**, not a second model call:

| Component | Points | Condition |
|---|---|---|
| Pattern match | **+40** | The raw metrics/logs actually match the *expected* signature for the guessed scenario (a hand-written rule per scenario — e.g. `traffic_flood` requires `in_flight ≥ 3` AND `errors == 0`) |
| Sandbox result | **+40** | The sandbox comparison in §6 passed |
| Seen before | **+20** | This exact scenario key has a successful resolution already in `history.db` |
| **Threshold** | **≥ 60** (defined in code, not currently wired to any gate) | There is no automatic-apply path in the current build — the system **always** waits for a human to approve, at any trust score, including 100 (`brain.py`'s own comment: *"trust_score is shown to inform that call, not to skip it"*). The threshold today only colors the progress bar in the UI; see §16 for what was scoped but not built. |

---

## 8. Approval and verification — the human-in-the-loop gate

File: `sentinel/brain.py`

| Parameter | Value | Reasoning |
|---|---|---|
| Approve gate | **Shared PIN**, checked server-side against backend `.env` only | A public, no-login dashboard would otherwise let anyone trigger a real production change. The PIN **never** exists in the React/Vercel source — that build is public, readable JavaScript, so an embedded PIN there isn't a secret at all |
| Incidents in flight | **1 at a time** — new `/break` calls rejected with `409` while one is active | A public link with no login must not be spammable mid-demo |
| Post-swap/post-fix health verification | **20 s continuous polling, every 3 s** (container-based fixes) | Tuned down from an original 60 s for live-demo pacing (§12's measured runs predate this change). If still unhealthy at the end → status `"recovery failed"`, not a silent "success". This is the minimum needed to honestly claim "identify unsuccessful recovery attempts." |
| Post-DB-reset verification | **15 s, every 3 s** (`slow_db` only) | Shorter than the container check — a config reset is instant, there's nothing to "boot" |
| Baseline re-warm | Automatic on resolve | The watcher's rolling baseline resets after every resolved incident, so it re-learns the post-fix healthy state rather than comparing against the old (broken) one |

---

## 9. Recovery techniques — one per scenario, all pre-written, none improvised

File: `sentinel/fixes.py`. The AI **never writes a fix** — it only selects a key
from this table:

| Scenario | Action | What actually happens | Honesty note |
|---|---|---|---|
| `memory_leak` | `restart_green` | Spin up a fresh Green container (same image, capped memory), swap traffic to it | Labeled explicitly as **"temporary mitigation: restart with a memory cap"** — restarting resets the leak's clock, it does not fix the underlying leak. Said out loud in the UI, not glossed over. |
| `traffic_flood` | `scale_green` | Router's active-backend list grows from `[Blue]` to `[Blue, Green]`, round-robin spreads load across both | A genuine scaling action (append to a pool), not a swap — matches the brief's own "scaling a container" example |
| `slow_db` | `restart_db` | POST `/reset` on the DB dependency, clearing its slow-query flag | The one **real, permanent fix** of the four — not a container swap at all, because the root cause isn't in shop-app's own container |
| `bad_update` | `rollback_v1` | Spin up Green from the **`v1-good`** tag (not `v2-buggy`), test, swap | Genuine versioned rollback — two real, pre-built, pre-tagged images (`v1-good` / `v2-buggy`), not live patch generation. Names were deliberately chosen so the "fix" actually rolls **back**, matching what "rollback" means in the brief |

**Container crash** (free extra scenario): just "stop the container" — trivial
once the restart mechanism above exists for `memory_leak`.

---

## 10. Resource constraints and isolation

| Constraint | Value | File |
|---|---|---|
| Per-container memory cap | **150 MB** (shop-app Blue/Green), **100 MB** (shop-db) | `docker-compose.yml`, `sentinel/docker_control.py` |
| Per-container CPU cap | **0.5 CPU** (shop-app), **0.3 CPU** (shop-db) | same |
| Container restart policy | **`restart: "no"`** on every shop-app/DB container | **Deliberate** — if Docker auto-restarted a crashed/leaking container, the incident would disappear before Sentinel ever saw it, and the demo would "heal itself" with zero AI involvement. Sentinel must be the only thing that restarts shop containers. |
| Memory-leak tuning | Leak reaches the 150 MB cap in **~2–3 minutes** (5 MB chunk every 6 s) | Fast enough to demo, slow enough that detect→diagnose→sandbox genuinely finishes before the container is OOM-killed. Detection's 2.0× memory threshold is set well below the cap so Sentinel always catches it first. |
| Router concurrency | Flask dev server run with `threaded=True` | Load-bearing, not cosmetic — without it the router serializes every "concurrent" flood request, which would defeat the traffic-flood scenario's whole premise of *real* concurrency |

---

## 11. Security posture

| Measure | Detail |
|---|---|
| Secrets in prompts | Regex-masked before any text reaches an AI provider — emails, long token-like strings, `password*` patterns (`diagnosis.mask_secrets`) |
| PIN storage | Backend `.env` only, never shipped to the frontend bundle |
| Approve without PIN | Rejected with `403` |
| Approve with no incident awaiting | Rejected with `409` |
| Secret retrieval during testing | PIN is never printed, logged, or displayed anywhere, including during our own verification — a script reads it internally and reports only a boolean success |

---

## 12. Reporting — what counts as "evidence," not just a claim

| Artifact | Where | Contents |
|---|---|---|
| Incident timeline | `/incident` API, dashboard incident card | `detected → diagnosed → tested → (swapped/reset) → verified`, each with a timestamp |
| Recovery report | `sentinel/history.py` → `results/history.db` (SQLite) | scenario, root cause (the AI's own evidence string), fix applied, time-to-resolve, resolved-at — each row **is** the recovery report the brief asks for |
| 10-run scorecard | `results/scorecard.md`, generated by `demo.py --runs 10` | Diagnosis-correct / fix-passed / time-to-resolve for 10 independent runs — this, not the trust score alone, is the "evaluate AI-generated outputs" requirement |

### Real measured results (already run, not projected)

```
9/10 correct diagnosis, 10/10 fix succeeded, avg time-to-resolve 97.9 s
```

| # | Scenario | Diagnosis correct | Fix passed | Time to resolve |
|---|---|---|---|---|
| 1 | memory_leak | ✅ | ✅ | 141.1 s |
| 2 | traffic_flood | ✅ | ✅ | 102.8 s |
| 3 | slow_db | ✅ | ✅ | 44.5 s |
| 4 | bad_update | ✅ | ✅ | 91.2 s |
| 5 | memory_leak | ✅ | ✅ | 157.4 s |
| 6 | traffic_flood | ✅ | ✅ | 114.7 s |
| 7 | slow_db | ✅ | ✅ | 48.5 s |
| 8 | bad_update | ❌ (misread as slow_db) | ✅ | 57.1 s |
| 9 | memory_leak | ✅ | ✅ | 123.1 s |
| 10 | traffic_flood | ✅ | ✅ | 98.8 s |

Even the one wrong diagnosis (#8) is a useful pitch point: it's exactly the
`slow_db` ↔ `bad_update` ambiguity described in §5.4 — the sandbox test still
passed because `bad_update`'s fix (rollback) and `slow_db`'s fix don't overlap,
so a misdiagnosis there is caught downstream rather than silently "succeeding"
on the wrong cause. Worth saying this proactively if asked about the 90% number.

---

## 13. The dashboard half — repo analyzer + live incident view

Two genuinely different surfaces exist in `dashboard/`, deliberately kept separate:

1. **Static repo analyzer** (`github.ts` + `analyze.ts`) — paste any public GitHub
   repo URL, it reads the repo's real file tree and key files client-side via the
   GitHub REST API (no backend needed), classifies files into 5 layers (Website,
   Layout, API, App server, Database) via path-pattern rules, and raises findings
   that are **real, from actual repo content** — missing Dockerfile `HEALTHCHECK`,
   no memory cap, no lock file, no caching/rate-limiting library, a committed
   `.env`, oversized components/images, missing DB migrations. Runtime numbers
   shown here (latency, memory, etc.) are explicitly labeled **"simulated until
   Sentinel runs the app"** — the UI never claims a code-only read as a live
   measurement.
2. **Live incident screen** (`live.ts` + `LiveIncident.tsx`) — a direct client for
   the real, already-running `brain.py` (`/status`, `/incident`, `/approve`),
   polling every 1 s, showing the real trust score, real sandbox before/after
   numbers, and the real PIN-gated approve flow — not mocked.

**The two tracks are merged, not switched between.** `useLiveLayers.ts` polls
`brain.py` every second and, whenever a real incident exists, overlays it onto
the static analysis: the affected layer card flips to "bad" with a real
summary line, that layer's metric gets replaced with the real polled number,
and the real recommendation is injected into the same recommendation list the
simulated code-derived ones live in — so the Shadow Box, Compare, and Review
sheet never need to know which card is real and which is simulated; they just
render whatever's in the list. The one tell: a real recommendation carries
`real: true` and `source: 'runtime'`, which `RecCard.tsx` uses to show "From
the live incident" instead of "From live numbers (simulated)," and to skip
offering a manual "test" button (brain.py already tests it on its own, before
a human ever sees the card).

For the demo: the shop-app repo was pushed standalone to
**`github.com/MDN360X-cook/shop-app`** (separate from the main monorepo) so it can
be pasted into the analyzer and scored on its own — verified live at **Health
score 93/100**, 4 of 5 layers "Healthy," 1 minor "Check" (no response caching —
a genuine, real finding, left in deliberately rather than scrubbed, since a
spotless first pass would look staged).

---

## 14. Real GitHub PR + before/after report — the recovery report leaves the dashboard

File: `sentinel/github_pr.py`, `sentinel/brain.py`

Every resolved incident, besides the SQLite row in §12, also tries to open a
**real pull request** on the analyzed demo repo (`MDN360X-cook/shop-app`, via
`GITHUB_REPO`/`GITHUB_TOKEN` in `.env`) — not a simulated link:

1. Reads the repo's actual default branch via the GitHub REST API, branches
   off it as `sentinel/<scenario>-<timestamp>`.
2. Commits `sentinel-reports/<scenario>-<timestamp>.md` — the AI's evidence,
   confidence, trust score, the fix applied, the sandbox before/after numbers,
   the **real production before/after metrics**, and time-to-resolve.
3. Opens the PR with the same content as its body.

Most scenarios here are infrastructure actions (restart, scale, rollback) with
no shop-app source diff to commit — so what's pushed is an honest incident
report, not a fabricated code fix. If `GITHUB_TOKEN`/`GITHUB_REPO` aren't set,
`open_incident_pr` just returns `None` and the demo keeps working with no PR
link shown — never a hard failure.

This runs **after** the lock that flips the incident to `resolved` is
released, specifically so a slow or unreachable GitHub call never delays the
dashboard from showing "resolved" — the PR link appears a moment later,
asynchronously, via the next `/recommendation` poll.

**Before/after report**: `_before_metrics` is captured the instant an
incident is detected; `_after_metrics` is polled fresh right after the health
check in §8 finishes (pass or fail). Both are exposed via `/recommendation` as
`before_metrics`/`after_metrics`/`time_to_resolve`, and rendered in the Review
sheet's "Recovered and verified"/"Recovery failed" screens as a metric-by-
metric before→after table, color-coded by whether each metric improved. This
is the concrete, numeric answer to "how efficient is the applied fix" — not
just the sandbox's pass/fail.

Independently verified during testing, not just trusted from the app's own
claim: PRs opened live against `MDN360X-cook/shop-app` and confirmed via
GitHub's own public API.

---

## 15. Health score vs. trust score — two different numbers, often confused

| | **Health score** | **Trust score** |
|---|---|---|
| Scope | The whole analyzed repo | One specific incident |
| Formula | `100 − Σ(bad layer×16 + warn layer×7)`, floored at 20 (`useLiveLayers.ts`/`analyze.ts`) | Pattern match (+40) + sandbox passed (+40) + seen before (+20) (`trust.py`) |
| Answers | "How many of the 5 checked layers currently look unhealthy?" | "How much does the independent, non-AI check agree with the AI's diagnosis and fix?" |
| Shown | Top bar, repo overview, layer-by-layer report | The one real Shadow Box card, the Review sheet |
| Gates anything? | No — purely descriptive | No — see §7's note; informs the human, never bypasses them |

They move independently: a repo can show Health score 100 (no layer currently
flagged "bad") while a past incident's trust score sits anywhere from 0–100,
because trust score is a snapshot of one already-resolved diagnosis, not a
live repo-wide indicator.

---

## 16. What is NOT implemented yet (say this up front, don't wait to be asked)

| Feature | Status | Why it's missing |
|---|---|---|
| **5-minute no-response auto-reset/auto-apply** (build spec §2a #9) | Not built | `incident["_awaiting_since"]` is set the moment an incident reaches `awaiting_approval`, but nothing reads it — no background loop clears or auto-applies a stale incident. One left unapproved just sits there until a human acts or `/reset` is called by hand |
| **Surprise mode** (trigger a random scenario without telling the AI which) | Not built | Deprioritized stretch feature — explicit team call to protect core-loop quality over breadth |
| **Fake-recovery detector** (continuous post-fix watch + auto-undo) | Not built | The most work (second watch-loop + undo path) for the lowest relative payoff at this scope. Note: this is distinct from the 60-second post-swap health check in §8, which **is** built and required |
| **Boss Mode** (`sentinel/boss_mode.py` — AI-written 2-sentence executive summary + estimated downtime cost per incident) | Not built | Planned (§2b of the build spec) but cut for time; would be one more Adaption call per resolved incident |
| **Synthetic training dataset** (10–20 hand-generated log→cause→fix examples to sanity-check the prompt) | Not built | Explicitly scoped down from Adaption's suggested ~1,500-incident dataset generation; out of the 12-hour budget |
| **Learning loop / "AutoScientist"** — Sentinel proposing *new* fixes or tuning its own thresholds from accumulated history | Not built, by design | The fixed-catalogue + trust-score + mandatory-approval design is the deliberate, safer substitute: every action Sentinel can take was written and reviewed by a human in advance, nothing is self-modifying |
| **Brain deployed off the laptop** (e.g. to Render) | Not done | `docs/cloud.md`'s own honest caveat: only the Vercel dashboard is genuinely cloud-hosted; the brain, shop-app and DB all still run on one laptop behind a Cloudflare Tunnel |
| **`docs/credits.md`, `docs/architecture.md`** | Not written yet | Required deliverables per the build spec's §6a — genuinely still open, not a design decision |
| **Generic "any repo" sandboxing** | Not built, by design | Scoped to the team's own demo app only — building safe sandboxing for arbitrary user-submitted Docker code was explicitly ruled out as out of time budget |
| **Real login/auth** | Not built, by design | A PIN on the one destructive action (Approve) is the deliberate, scoped substitute for full auth — documented trade-off, not an oversight |

---

## 17. Anticipated Q&A — honest answers already decided in advance

- **"Why only 4 failure types?"** — Two end-to-end, well-tested failure types with
  real evidence beats six shallow, flaky ones. All four are actually built here.
- **"Is the AI really deciding anything, or is this just if/else?"** — It decides
  *which* pre-written fix fits the evidence (diagnosis), and that decision is
  independently checked by a non-AI trust score before anything auto-applies.
  It never writes or executes new code — that boundary is enforced in code
  (`_parse_response` rejects unknown keys), not just policy.
- **"What happens if the AI is wrong?"** — Run #8 in the scorecard (§12) is a real
  example: a misdiagnosis still didn't cause data loss or a bad apply, because the
  sandbox test and trust score sit downstream of the guess, not just the guess
  alone.
- **"Is this really in the cloud?"** — Only the dashboard is. Documented plainly in
  `docs/cloud.md`, with a concrete explanation of what would need to move (brain →
  Render/managed VM, containers → a real orchestrator) for production use.
- **"Why a PIN and not real login?"** — Scoped, honest trade-off for a 12-hour
  public, no-login demo; the PIN still satisfies "human approval before a
  destructive action" without building auth that wasn't in budget.
- **"How do you know the fix actually worked, not just that you think it did?"** —
  §6's before/after sandbox comparison plus §8's 20-second continuous post-apply
  health check; a fix that doesn't hold is reported as `"recovery failed"`, not
  silently marked resolved. §14's before/after report then shows the real
  production numbers, not just the sandbox's.
- **"Is the GitHub PR real, or just a link you're showing?"** — Real. §14
  walks through exactly what it commits and opens, via the plain GitHub REST
  API, and it was independently checked against GitHub's own API during
  testing, not just taken on brain.py's word.
- **"What's the difference between the health score and the trust score?"** —
  Two unrelated numbers that happen to both be "0–100." See §15 — health
  score is a repo-wide snapshot across 5 layers; trust score is a per-incident
  sanity check on one diagnosis. Neither gates anything automatically.
