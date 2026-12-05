# Proof Sentinel — Build Spec (12-Hour, 2-3 Person Scope)

This spec supersedes the general-purpose `PROOF_SENTINEL_PLAN.md` for actual execution. That file is the full-ambition pitch document; this file is what you can realistically build in **12 hours with 2-3 people, with the team's Docker experience being "shaky / first time."** Where the two documents disagree, follow this one.

---

## 0. The one thing that matters most

**Docker is both the core mechanism of this whole project AND the team's weakest skill area.** Every other decision in this spec is shaped around that fact: simplify everything that touches Docker, budget real debugging time for it, and have a fallback that still demos well if container orchestration fights back.

---

## 1. Confirmed decisions (don't re-litigate these during the build)

| Decision | Choice | Why |
|---|---|---|
| Time budget | **12 hours**, not 24 | Changes every estimate below |
| Team size | **2-3 people** | Less parallelization than the original 4-way split |
| Role split | **Self-assigned live** | No fixed roles prescribed — grab a component from §7 as you go |
| AI provider | **Adaption Inference Stack primary, Claude fallback, Gemini further fallback** | New mandatory hackathon rule (added after the original brief) requires integrating Adaption AI (`adaptionlabs.ai`). Adaption's hosted Inference Stack becomes the real diagnosis brain; Claude and Gemini stay as the resilience chain if Adaption errors or rate-limits during the live demo — see §2b |
| Claude API key | **Already have one** | Not a blocker — start building against the real API from hour 0 |
| Backend language | **Python** (default, no strong team preference stated) | Best Docker SDK + Claude SDK ergonomics; "claude code" was given as the answer, meaning no real language opinion — Python minimizes glue code |
| Dashboard | **React** | Team's explicit choice, despite the time risk — keep it deliberately minimal (see §6) |
| Deploy target | **Local Docker + Cloudflare Tunnel + Vercel dashboard** | No VM setup risk, no credit card needed |
| Public access | **Break/view open to everyone; Approve requires a shared PIN** | A fully open Approve button lets anyone trigger a real change to the live app, which defeats the brief's "human approval before risky actions" requirement (3.4 / Rule 7). A PIN on just that one action is ~15 minutes of work and closes the gap without adding real login/auth complexity |
| PIN storage | **Backend `.env` only — never in the React source** | A React/Vercel build is public, readable JavaScript shipped to the browser; a PIN embedded in frontend code isn't a secret at all. The backend checks the submitted PIN against its own `.env` value |
| Break rate limiting | **One incident in flight at a time + ~5 min auto-reset if nobody approves** | The dashboard is public with no login — without this, anyone with the link can spam simultaneous breaks at your laptop during judging (§2a #9) |
| Repo scope | **Your own demo app only.** Generic "any Dockerfile repo" input is hidden or labeled "coming soon" | Saves real build time; don't build sandboxing for arbitrary user code |
| GitHub repo | **Starting from scratch at hour 0** | See §8 for the first concrete steps |
| Docker comfort | **Shaky / first time** | Drives every simplification in this spec — including running the Sentinel brain as a plain process outside Docker (see §8) |
| Team roster vs. builders | Portal/submission may list **4 members**, only **2-3 actively build** | Fine per the rules (1-4 allowed) — but make sure all 4 listed members can explain the system if a judge asks, not just the 2-3 who coded it |

---

## 2. What you're actually building (the non-negotiable core)

The core loop, and nothing else, is what must work by hour 9-10 so you have buffer left:

```
Watch (metrics) → Break (button) → Detect (threshold) → Diagnose (AI, 1 best guess first)
   → Sandbox-test the guess on a Green copy → Compare before/after
   → Human clicks Approve → Swap traffic Blue→Green → Verify → Save report
```

**Simplification from the original plan:** don't build a rigid "always generate exactly 3 guesses, test all 3 in the sandbox, then compare" pipeline — that's real engineering time you don't have. Instead:

1. Ask the AI for its **single best guess first**, with 1-2 backup guesses only as metadata in case the first fails.
2. Test the best guess in the sandbox.
3. If it passes comparison → proceed to approve/swap.
4. If it fails → try the next guess, if time/complexity allows. **If you're short on time, skip multi-guess retry entirely and go straight to a plain restart as the fallback**, logged honestly as "diagnosis inconclusive, performed basic restart." This was your own call when asked — don't force the rigid 3-guess machinery just to match the original pitch document.

This alone removes a meaningful chunk of state-machine complexity while keeping every graded requirement (diagnosis with evidence, sandbox proof, human approval, verification) intact.

---

## 2a. Requirements-audit corrections (apply these to the core — not optional)

A full compliance pass against the hackathon brief found a handful of real gaps in the plan above. Each one is small (the whole list is roughly 2 hours total — see the updated timeline in §9), but each maps to a specific graded requirement, so these are folded into the core build, not treated as stretch:

1. **PIN on Approve** (3.4 / Rule 7). Covered in §1's "Public access" row — one text input, one backend check before the swap executes. Nothing else needs a login.
2. **Collect logs, not just metrics** (3.1). The brief explicitly asks for "logs, metrics and events." Have the watcher also tail the shop app's stdout/log output, not only poll CPU/memory/latency. This also directly strengthens the "evidence" behind the AI's diagnosis.
3. **Baseline-based detection, not a fixed number** (3.2). Track a rolling average of each metric during healthy operation, and flag "abnormal" as a deviation from *that* baseline (e.g., latency > 3× the rolling average), not one hardcoded number. This is what actually lets you claim you "distinguish normal variation from critical incidents" — and it's barely more code than a fixed threshold.
4. **Group related alerts into one incident + a one-line dependency note** (3.3). If latency and memory both turn red near-simultaneously, show them as **one incident card**, not two separate alerts, and add a one-line note like "App depends on DB" in the incident panel. This directly answers "correlate multiple alerts" and "understand relationships between services" without needing the fuller multi-service architecture that was already scoped out earlier in the project.
5. **Mask secrets before sending anything to Claude/Gemini, and set temperature to 0** (5.1 — responsible AI data handling, and reproducible evaluation). Strip anything resembling an email, API key, or password pattern out of logs before they go into a prompt. Temperature 0 also makes the 10-run scorecard in §6a actually reproducible instead of noisy.
6. **A basic 60-second post-swap health check, in the core loop** (3.5). Different from the stretch "fake-recovery detector" in §5 (which watches continuously and auto-undoes) — this is just: after swapping to Green, keep polling for 60 seconds, and if it's still unhealthy, mark the incident "recovery failed" instead of silently reporting success. ~20 minutes of work, and it's the minimum needed to honestly claim "identify unsuccessful recovery attempts." Keep this in the core regardless of whether you reach the fuller stretch version in §5.
7. **Honest labeling on two specific fixes:**
   - **Rollback scenario tags** (§4): name them **`v1-good`** (the old, working version) and **`v2-buggy`** (the new version with the regression) — not `v1-buggy`/`v2-fixed`. The fix then genuinely *rolls back* to `v1-good`; the original naming had the "fix" rolling forward, which isn't what the brief's own rollback example means.
   - **Memory-leak fix** (§3): switching Green to a fresh container restarts the leak's clock, it doesn't fix the leak. Label this fix in the UI/report honestly as **"temporary mitigation: restart with a memory cap"**, not as a permanent fix — or add a config flag that disables the specific leaky code path if there's time.
8. **Traffic flood needs a real scaling mechanism, not just a 2-way swap** (3.4 / 4.1's "scaling a container" example). A plain Blue/Green swap doesn't fit "scale up" — there's nothing to swap *to*. Fix: have the router (§8) take a **list** of backend URLs instead of a single one, and round-robin across whatever's in that list. The traffic-flood "fix" then becomes: add a second container's URL to the list. Sandbox test: compare 1 copy vs. 2 copies under the same simulated load — same before/after comparison mechanism as every other scenario, just the fix type changes from "swap" to "add to the pool." ~5 extra lines in the router script, no new concept.
9. **Break needs real limits** (robustness, not a graded requirement, but it protects the live demo). Since the dashboard is public with no login (§1), allow only **one incident "in flight" at a time** — reject new break requests while one is already active — and **auto-reset the shop app back to healthy after ~5 minutes** if nobody approves a fix. Without this, anyone with the link can spam your laptop with simultaneous failures before or during judging.
10. **No Docker restart policy on the shop-app containers** (Blue, Green, flood copies) — set `restart: "no"` on them in `docker-compose.yml`. With the memory cap from §8 point 6, a leaking container hits its cap and gets killed; if Docker's restart policy is on, Docker silently restarts it **before Sentinel can detect, diagnose and heal it** — the demo "heals itself" with no AI involved, and the container-crash scenario disappears the same way. **Sentinel must be the only thing that restarts shop containers.** Restart policies are fine only on support pieces (e.g. the router).
11. **Tune the leak speed against the cap.** Make the leak reach the memory cap in roughly **2–3 minutes**: faster and the container dies before detection + diagnosis finish; slower and the demo drags. Set the detection threshold (e.g. memory > 2× the rolling baseline) well below the cap so Sentinel always catches it first.
12. **Run the 10-run scorecard before the public link goes live.** The scorecard script breaks the app 10 times; if it runs while the tunnel is public, it collides with the "one incident in flight" lock (§2a #9) and blocks or confuses anyone testing the live link. Run it in the 9.25–10.25 slot (§9), **before** the tunnel is shared. If it ever has to run later, show a "Self-test running" banner on the dashboard and disable the public Break button until it finishes.

---

## 2b. Mandatory Adaption AI integration (new hackathon rule — not optional)

A rule was added after the original brief: every team must integrate Adaption AI (`adaptionlabs.ai`), using the free credits from the team's referral signup. This is a compliance requirement like §2a, not a stretch feature. Scope it to what fits the 12-hour budget:

1. **Adaption becomes the diagnosis brain, Claude/Gemini become the fallback chain.** At the AI-diagnosis step (§2 step 1, §9's hour 5-7 slot), call Adaption's Inference Stack first via the Responses API (`pip install adaption`, `from adaption import Adaption`, `client.responses.create(model=..., instructions=..., input=...)`, reading `ADAPTION_API_KEY` from env). If that call errors or times out, fall back to Claude, then Gemini — same resilience logic §1 already wanted, just with a new primary.
2. **Boss Mode summary** (`sentinel/boss_mode.py`): after a fix is verified, one more Adaption call turns the incident dict into a 2-sentence plain-English executive summary with an estimated downtime cost, attached as `incident["boss_summary"]`. Low effort — one small file, one API call, one new dashboard field.
3. **Invent a Dataset / training data (stretch, scope down hard):** Adaption's docs describe generating ~1,500 synthetic incidents to train/test the brain. Building the full dataset is out of scope for 12 hours — if there's spare time near the end, generate a small handful (10-20) of synthetic log→cause→fix examples instead, just enough to sanity-check the diagnosis prompt against cases you didn't hand-write. Don't block the core loop on this.
4. **Learning loop / AutoScientist (out of scope):** feeding solved incidents back into the stack and training a specialist model is a real capability of the product, but a genuine training pipeline doesn't fit this timeline. Mention it as a "future work" line in `docs/ai.md` rather than building it.
5. **`.env` needs `ADAPTION_API_KEY`** (see §8). **`docs/ai.md` and `docs/credits.md` must disclose Adaption** as the primary diagnosis provider, per the rules section's third-party-tool disclosure requirement (§6a).

---

## 3. Failure scenarios to build (in priority order)

You selected all four below, plus a note to prioritize what the hackathon brief itself calls out. The brief's own example scenario is literally "increased response times due to excessive resource consumption" and "restarting... or scaling a container" — so build in this order and stop wherever hour 9 arrives:

1. **Memory leak** (do this first — visually clearest, matches the brief's own example almost exactly, easiest for the AI to diagnose from a climbing-memory graph)
2. **Traffic flood** (second — different fix type, scaling instead of restart, also directly named in the brief's example. Needs the router's list-of-backends support from §2a #8 — this is the one scenario that doesn't fit a plain Blue/Green swap)
3. **Slow database** (third — best "root cause vs symptom" story, but needs the app split into at least app+DB layers, which is extra plumbing)
4. **Bad update / rollback** (fourth — you asked for **real versioned rollback**, see §4, which is the most Docker-heavy scenario; build this last and only if the first three are solid)

**Container crash** is free — include it regardless, it's just "stop the container," trivial to add once the restart mechanism exists for scenario 1.

**If hour 9 arrives and you only have scenarios 1-2 working solidly: stop there.** A demo with 2 rock-solid scenarios beats 4 flaky ones.

---

## 4. The rollback scenario, concretely (since you chose the harder real-versioning option)

Because Docker experience is shaky, keep this as simple as possible while still being "real":

1. Tag your app's Docker image twice during the build: `shop-app:v1-good` (the original, working version) and `shop-app:v2-buggy` (a newer version with an intentional regression baked in, e.g. a slow/broken query).
2. "Bad update" break scenario = your router currently points Blue traffic at `v2-buggy` (simulating "we just deployed a bad update").
3. The fix Sentinel applies isn't a sandbox-tested AI-generated patch here — it's simply: **spin up Green from the known-good `v1-good` tag**, test it, compare, swap. This is a genuine *rollback* — traffic moves back to the older, proven version, matching what "rollback" actually means in the brief's own example.
4. This is "real" rollback (you're genuinely switching to a different image version) without needing git-based code patching or dynamic rebuilds live — build both images ahead of time during development, not live during the demo.

---

## 5. Stretch features — build only after §2's core loop fully works

You asked to keep all four, but with explicit instruction to focus on core-loop quality first. Build in this order, stopping whenever time runs out — do not start the next one until the current one works end-to-end once:

1. **Watchdog** (restart Sentinel if it crashes) — cheapest, ~30 min. Since the brain runs as a plain process outside Docker (§8 point 5), this is **just a tiny supervisor script** (a loop that restarts the brain process if it dies) — Docker restart policies are **not** used on the Blue/Green/flood shop containers (see §2a #10) — Sentinel itself restarts those, otherwise Docker would hide every incident before Sentinel sees it. Restart policies apply only to support pieces like the router. Build this one even under time pressure; it's nearly free.
2. **Trust score** (calculated, not AI-invented) — directly answers the brief's "evaluate AI outputs" requirement. Keep the formula dead simple:
   - Logs/metrics match the guess's expected pattern → +40
   - Sandbox comparison shows real improvement → +40
   - This exact failure type was seen before in history → +20
   - **Below 60 total → don't auto-apply, show "needs human review" instead of an Approve button.**
3. **Surprise mode** — a button that triggers one of your built scenarios at random without telling the AI which. Trivial once break-triggers exist (~30 min), but only build it once you have ≥2 scenarios in §3 working, otherwise there's nothing to be "surprised" by.
4. **Fake-recovery detector** — cut this first if time runs short. It's the most work (a second watch-loop plus an undo path) for the feature with the least relative payoff at this team size/timeline. Note: this is *not* the same as the basic 60-second post-swap health check in §2a #6 — that one is required and already in the core; this stretch version is the deeper, continuous, auto-undoing variant.

---

## 6. Dashboard (React) — kept deliberately minimal

Given the time crunch, resist the urge to build this as a "real product." Minimum viable screens:

- **Status panel**: green/red indicator + current metrics (latency, memory, CPU, errors) as simple numbers/sparkline, not a full charting library if time is tight (Chart.js is fine if there's room, but don't block on it).
- **Incident panel**: appears when something breaks — shows the AI's diagnosis + evidence, the sandbox before/after numbers, a one-line dependency note (e.g. "App depends on DB") when alerts are grouped per §2a #4, a timestamped step list (detected → diagnosed → tested → approved → swapped → verified) doubling as the "incident timeline" the brief asks for, and the Approve button gated behind the PIN field from §2a #1.
- **History panel**: a simple list of past incidents from the SQLite log (cause, fix, time-to-resolve) — each entry doubles as the "recovery report" the brief asks for in 3.6.

No routing library, no state management library (Redux/Zustand) — plain `useState`/`fetch` is enough for this scope. No general login/auth screens (public, no login, per your decision) — just the one PIN field gating the Approve action specifically.

**Build this in parallel from hour 0, not starting at hour 9.** The dashboard person should start immediately against **mock/fake JSON** matching the planned API shape (status, incident, history), building out every screen and the PIN field against that fake data. Only at hour 9.25 does this track switch its `fetch` calls over to the real backend through the tunnel. This turns "build the whole dashboard in 1 hour" into "wire up an already-built dashboard in 1 hour," which is the realistic version of that slot.

---

## 6a. Required documentation (graded deliverables, not nice-to-haves)

The brief explicitly lists these as separate deliverables (sections 4, 5.1, and 6, plus the rules section on disclosing third-party tools) — budget real time for them in §9, not an afterthought at hour 11:55:

- **`docs/ai.md`** — which model is primary/fallback (**Adaption Inference Stack primary, Claude then Gemini fallback** — §2b), the prompt structure, exactly what the AI is and isn't allowed to decide (it picks from pre-written fixes per §2, never writes or runs new code live), how the trust score in §5 is calculated, and a short "future work" note on the learning-loop/AutoScientist capability that was out of scope for 12 hours (§2b #4).
- **`docs/cloud.md`** — what runs where (Docker + brain locally, dashboard on Vercel), why (no credit card for a VM, team's Docker inexperience — see §1), cost (₹0), and a few honest sentences on how this would scale or change for real infrastructure. Also note here that the tunnel URL is fixed once at the start of judging and the laptop stays awake for the whole window (see §9) — this is the honest answer if a judge asks about reliability.
- **`docs/credits.md`** — every third-party tool/API used: **Adaption Labs**, Claude, Gemini, Flask, React, Docker, Cloudflare Tunnel, Vercel, and anything else (Chart.js, etc.). Required by the rules section ("existing components, libraries, APIs... must be disclosed") — easy to forget under time pressure, and the Adaption disclosure specifically is a named hackathon rule, not just a general best practice (§2b #5).
- **A simple architecture diagram** — the local+tunnel+Vercel version of the diagram in `PROOF_SENTINEL_PLAN.md` §4/§7 is enough; drop it into `docs/architecture.md` or straight into the README.
- **A 10-run scorecard** (`results/scorecard.md`) — run your built scenarios (repeats included) 10 times total, record: did the AI's best guess match the real cause, did the applied fix pass its sandbox comparison, how long did it take. One summary line, e.g. "8/10 correct diagnosis, 9/10 fix succeeded, avg 38s." This — not the trust score alone — is what actually satisfies the brief's "evaluate AI-generated outputs" requirement; the trust score is a safeguard mechanism, not an accuracy evaluation. **Script this** (e.g. `demo.py --runs 10` looping through your scenarios and writing results to a file) rather than clicking through it by hand — at 1-2 minutes per run, 10 manual runs won't fit in a 30-minute doc slot. Kick it off in the background in the **9.25–10.25 slot, before the tunnel goes public** (§2a #12), so results are ready to summarize, not generate, during the §6a doc-writing slot.

---

## 7. Components to self-assign (2-3 people)

Since you chose to self-assign live, here are the natural seams to split along — pick up whichever is free:

- **Shop app + break switches + pre-written fixes** (Python/Flask, Dockerized, the two versioned tags for rollback)
- **Watcher + AI diagnosis + sandbox-test + comparison logic** (the "brain" — this is the most Python-heavy, API-heavy piece)
- **React dashboard + Cloudflare Tunnel wiring + Vercel deploy**

If only 2 people: merge the first two into one "backend" track and keep the dashboard as its own track — this matches the grouping that minimizes integration back-and-forth.

---

## 8. Hour-0 setup (since you're starting from scratch)

1. Create the GitHub repo, add a `.gitignore` (exclude `.env`, `__pycache__`, `node_modules`).
2. Create a `.env` file (never committed) holding `ADAPTION_API_KEY`, `CLAUDE_API_KEY`, and `GEMINI_API_KEY`.
3. Folder skeleton:
   ```
   proof-sentinel/
   ├── shop-app/        ← the demo app with break switches, two image tags
   ├── sentinel/        ← watcher, AI diagnosis, sandbox tester, fixer
   ├── router/          ← tiny Blue/Green forwarding script (see below)
   ├── dashboard/        ← React app
   ├── docker-compose.yml
   └── results/         ← incident logs / before-after data for the submission
   ```
4. **Skip real Nginx/Traefik.** Given shaky Docker skills and the local+tunnel deploy target, write the "reverse proxy" as a ~30-line script (Python/Node) that forwards HTTP requests to whichever backend URL is currently marked active in a config/flag. For Blue/Green scenarios this flag is a single `ACTIVE_URL`; for the traffic-flood scenario (§2a #8) the same script instead holds a **list** of URLs (`ACTIVE_URLS = [...]`) and round-robins across them — "scaling" just means appending to that list. "Switching the pointer" = flipping the flag or extending the list. This removes an entire unfamiliar tool (Nginx config syntax) from the riskiest part of your stack.
5. **Run the Sentinel brain as a plain Python process on the laptop, not inside a container.** It needs to call the Docker SDK to control the Blue/Green/flood containers — keeping it outside Docker avoids mounting the Docker socket into a container, which is one of the most confusing parts of Docker for a first-time team, and makes the watchdog in §5 a trivial "restart this script if it dies" supervisor instead of a Docker-level concern.
6. **Set a memory/CPU limit on every container** (shop app, Blue, Green, and every flood copy) in `docker-compose.yml` (`mem_limit` / `cpus`). With several containers running at once for the traffic-flood scenario, an uncapped container can freeze the whole laptop mid-demo — a resource cap keeps the failure contained to the demo, not your machine. **Pair this with `restart: "no"` on every shop-app container** (§2a #10), and tune the leak to hit the cap in ~2–3 minutes (§2a #11).
7. **Enable CORS on the brain API** for your Vercel domain. The React dashboard (on Vercel) calling your tunnel URL is a cross-origin request by default, and the browser will silently block it without this — a one-line config addition, but easy to forget until the dashboard mysteriously shows no data.
8. **Store the tunnel URL as a Vercel environment variable**, not hardcoded in the React source. If the tunnel ever restarts (new URL), you only need to update that one env var and redeploy — **test this redeploy once in advance**, so it isn't the first time you're doing it during an actual emergency.

---

## 9. Realistic 12-hour timeline

This includes the ~2 hours of requirements-audit corrections from §2a and §6a, folded into the slots where they naturally belong rather than bolted on as a separate pass — and trims the stretch-feature window accordingly, since the corrections are graded requirements and the stretch features are not.

**Two parallel tracks, not one sequential list.** With 2-3 people, the "Brain/Docker track" below runs on whoever owns §7's app+brain components, while the **dashboard person works in parallel starting at hour 0** against mock JSON (§6), only switching to the real API at hour 9.25. The table lists the brain track's hours; the dashboard person is on their own clock the whole time until the two meet at 9.25.

| Hours | Brain/Docker track | If this slips, cut from §5 first |
|---|---|---|
| 0–0.5 | Repo, `.env`, folder skeleton, confirm API keys work with a test call | — |
| 0.5–2 | Get the shop app running in Docker at all — `docker-compose up` producing a reachable local app. **Budget real learning time here given shaky Docker skills.** Set memory/CPU caps on every container from the start (§8 point 6), and `restart: "no"` on all shop-app containers (§2a #10) | — |
| 2–4 | Build break switches + pre-written fixes for memory leak + traffic flood (priority scenarios), using the honest `v1-good`/`v2-buggy` tags and "temporary mitigation" labeling from §2a #7. Router supports a **list** of backends for the flood scenario (§2a #8) | Drop slow-DB/rollback scenarios |
| 4–5 | Watcher: poll latency/memory/CPU/errors **and tail app logs** (§2a #2), detect against a **rolling baseline, not a fixed number** (§2a #3) | — |
| 5–7 | AI diagnosis: send metrics/logs to **Adaption's Inference Stack first** (Claude fallback, Gemini further fallback — §2b #1) with **secrets masked and temperature 0** (§2a #5), get back best-guess + evidence. Build `sentinel/boss_mode.py` (§2b #2) if this slot finishes early, otherwise push it to the 10.75–11.25 stretch slot | — |
| 7–9 | Green sandbox container (+ second flood copy) + comparison logic + the simple router/pointer-flip script + **group same-incident alerts with a one-line dependency note** (§2a #4) | This is the core payoff — protect this time slot above all else |
| 9–9.25 | **PIN check in backend `.env`** + **break rate limit/auto-reset** + **60-second post-swap health check** (§2a #1, #6, #9) | Not cuttable — these are rule/requirement compliance, not polish |
| 9.25–10.25 | Meet the dashboard track: wire its `fetch` calls to the real backend through the tunnel, **enable CORS for the Vercel domain** (§8 point 7), confirm the PIN field actually hits the backend check. **In parallel, kick off the scripted 10-run scorecard in the background now** — before the tunnel is public (§2a #12) | — |
| 10.25–10.75 | Start Cloudflare Tunnel, **set the tunnel URL as a Vercel env var** (§8 point 8), deploy dashboard to Vercel, test end-to-end from a phone on mobile data. **Do not restart the tunnel after this** — keep the laptop awake for the full judging window | — |
| 10.75–11.25 | Stretch: **watchdog only** (cheapest, see §5) — attempt trust score next only if genuinely ahead of schedule. (The scorecard should already be finished — it ran in the 9.25–10.25 slot, before going public) | Trust score, surprise mode, fake-recovery detector, in that order |
| 11.25–11.75 | Required docs (§6a): `ai.md`, `cloud.md`, `credits.md`, architecture diagram, and summarize the **scorecard results** that finished running in the background | These are deliverables, not optional — if squeezed, write them tersely rather than skipping them |
| 11.75–12 | Demo video/screen recording, minimal README, final end-to-end test | — |

---

## 10. What to be honest about in the pitch (given this scope)

- "We focused on 2 failure types end-to-end rather than spreading thin across 6" is a legitimate, confident answer if asked — don't apologize for it.
- The AI gives one strong diagnosis with evidence and backup guesses, not a mandatory 3-way parallel test — still satisfies "identify potential causes" and "evidence-based explanation" from the brief.
- Rollback uses two pre-built, pre-tagged images rather than live patch generation — still a real, working rollback mechanism, just scoped to be buildable in the time you have.
- The reverse proxy is a small custom script, not Nginx/Traefik — functionally identical for the demo's purposes (atomic pointer flip, instant undo), just simpler to build correctly under time pressure.
- The Approve button is gated by a shared PIN, not real user accounts — enough to satisfy "human approval before destructive actions" without building auth you don't have time for.
- The live demo link depends on the laptop staying awake and the tunnel not being restarted during judging — say so plainly if asked about reliability; it's a deliberate, documented trade-off (see `docs/cloud.md`), not an oversight.
- **The only piece actually "in the cloud" is the static Vercel dashboard** — the brain still runs on the laptop. This is a genuinely weak answer to 5.2's "functional component deployed to cloud infrastructure" if pushed on it, but it's honestly documented in `docs/cloud.md` rather than hidden, which is the acceptable version of this trade-off. **If you finish early**, moving the brain API to Render (it's already a plain Python process per §8, so this is a redeploy, not a rewrite) makes this materially stronger — treat it as the one stretch item worth doing even ahead of §5's list if there's real spare time near the end.

---

## 11. Submission checklist

- [ ] GitHub repo public, README with setup steps tested on a clean checkout
- [ ] Live demo URL (Vercel dashboard + active tunnel) working and tested from a phone on mobile data
- [ ] Short demo video as backup in case the tunnel/WiFi fails live
- [ ] `docs/architecture.md` — diagram + data flow (§6a)
- [ ] `docs/ai.md` — model, prompt, AI's exact decision scope (§6a)
- [ ] `docs/cloud.md` — what runs where, cost, scaling notes, tunnel/laptop caveat (§6a)
- [ ] `docs/credits.md` — every third-party tool/API disclosed, per the rules (§6a)
- [ ] `results/scorecard.md` — 10-run scorecard with correct-diagnosis and fix-success rates (§6a) — this, not the trust score alone, is the "AI output evaluation" requirement
- [ ] PIN on Approve actually wired up and tested, value lives only in backend `.env` (§2a #1, §1 "PIN storage")
- [ ] Secrets/emails masked before any text is sent to Claude/Gemini, temperature set to 0 (§2a #5)
- [ ] Rollback tags renamed to `v1-good`/`v2-buggy`, memory-leak fix labeled "temporary mitigation" (§2a #7)
- [ ] Router supports a list of backends and round-robins for the traffic-flood scenario (§2a #8)
- [ ] Break button limited to one incident in flight + ~5 min auto-reset (§2a #9)
- [ ] CORS enabled on the brain API for the Vercel domain (§8 point 7)
- [ ] Tunnel URL set as a Vercel env var, redeploy tested once in advance (§8 point 8)
- [ ] Memory/CPU caps set on every container (§8 point 6)
- [ ] 10-run scorecard scripted (`demo.py --runs 10`) and run in the background, not by hand, **before the tunnel goes public** (§6a, §2a #12)
- [ ] `restart: "no"` on every shop-app container (Blue, Green, flood copies); restart policies only on support pieces like the router (§2a #10)
- [ ] Leak tuned to reach the memory cap in ~2–3 min, detection threshold well below the cap (§2a #11)
- [ ] Adaption AI integrated as the primary diagnosis call (`ADAPTION_API_KEY` set, Claude/Gemini wired as fallback) and disclosed in `docs/ai.md` + `docs/credits.md` (§2b)