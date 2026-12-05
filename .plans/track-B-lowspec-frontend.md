# Track B — Low-Spec Laptop (Dashboard / Docs / Demo)

You own everything that doesn't need Docker. A React dev server and a browser is light work — no containers run on this machine at all, which is why this half is yours.

Full technical detail for everything below lives in **`final_sentinel.md`** — read §6, §6a before you start. This document is your hour-by-hour work order, not a replacement for that spec.

---

## What you own

- The React dashboard: status panel, incident panel (diagnosis, evidence, sandbox before/after, dependency note, timestamped timeline, PIN field, Approve button), history panel — §6
- Deploying the dashboard to Vercel, including the tunnel-URL environment variable — §8 point 8
- Required docs: `docs/credits.md`, `docs/architecture.md` (diagram), and `docs/ai.md`/`docs/cloud.md` jointly with your teammate — §6a
- Summarizing the 10-run scorecard into `results/scorecard.md` once your teammate's script finishes — §6a
- Demo video recording/editing, README, and the submission checklist — §11

## The shared API contract (build against this from hour 0 — do not wait for your teammate)

Your teammate's brain will expose exactly this shape. Build your whole dashboard against **mock JSON matching this contract** today; you only swap the data source at the merge point, not the UI.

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

- The PIN field submits to `/approve` — you never store or validate the PIN yourself, the backend does. Just send whatever the user typed.
- Write a tiny mock server (or a static JSON file + a few `setTimeout`s to fake state changes) that returns this exact shape, so your UI behaves realistically before the real backend exists.

## Your timeline (your own clock, 12 hours)

| Hours | Task |
|---|---|
| 0–0.5 | Repo (shared with teammate), agree the API contract above in writing before building. Scaffold the React app. |
| 0.5–2 | Build a quick mock/fake data server or static JSON matching the contract exactly — this is what you build the whole UI against today. |
| 2–5 | Status panel + incident panel (diagnosis, evidence, sandbox before/after numbers, dependency note, PIN field) against the mock data — §6. |
| 5–7 | History panel + the timestamped incident timeline UI — §6. |
| 7–9 | Polish the incident flow end-to-end against mock data: break → red status → guesses appear → sandbox numbers appear → PIN + Approve → "Recovered." Make sure every state the contract can return actually renders correctly, including `failed`. |
| 9–9.25 | Start setting up your Vercel project and deployment pipeline so it's ready the moment the tunnel URL arrives. |
| 9.25–10.25 | **Merge point with your teammate** (see below). Swap your `fetch` calls from mock data to the real tunnel URL. |
| 10.25–10.75 | Set the tunnel URL as a Vercel environment variable (not hardcoded), deploy, test the live link from a phone on mobile data — §8 point 8. |
| 10.75–11.25 | While your teammate's scorecard script finishes running, start drafting `docs/credits.md` and the architecture diagram. |
| 11.25–11.75 | Finish `docs/architecture.md`, `docs/credits.md`, and `results/scorecard.md` (summarize the numbers your teammate hands you) — §6a. Help with `ai.md`/`cloud.md` if your teammate needs a second pair of eyes. |
| 11.75–12 | Record the demo video, finish the README, run through the submission checklist — §11. |

## Merge point (hour 9.25) — do this exactly

1. Get the tunnel URL from your teammate.
2. Confirm your Vercel domain has been added to their CORS allow-list — if you get blocked network errors in the browser console, this is almost always why.
3. Swap your dashboard's `fetch` calls from the mock server to the tunnel URL.
4. Together, click through the full loop once for real: break → detect → diagnose → sandbox-test → PIN-gated approve → swap → verify. If this works once, it'll work for judging.

## If you get blocked waiting on your teammate

Don't sit idle — these are useful even before the merge:
- Start the Vercel project and get a placeholder deploy live early, so the domain name exists for the CORS step.
- Draft `docs/credits.md` and the architecture diagram now — neither depends on the backend being finished.
- Write the demo video script/storyboard in advance so recording at hour 11.75 is fast.
