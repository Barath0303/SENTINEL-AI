# AI usage in Shadow Sentinel

## Provider chain

Diagnosis tries providers in this order, falling through on any failure:

1. **Adaption Inference Stack** (primary) — `qwen3.5-397b` via the Adaption `responses.create` API.
2. **Claude** (fallback) — `claude-sonnet-5-5`.
3. **Gemini** (further fallback) — `gemini-2.0-flash`.

If all three fail, Sentinel does **not** guess — it returns an honest "diagnosis inconclusive" result and falls back to a plain restart rather than fabricating a scenario. See `sentinel/diagnosis.py`.

## What the AI is given

On every incident, `sentinel/diagnosis.py` builds a JSON payload of:
- current metrics (latency, memory, cpu, errors)
- which specific metrics look abnormal, and by how much vs. baseline
- the last 20 log lines from the affected container

Before anything leaves the process, emails, long token-like strings, and anything matching a `password` pattern are regex-masked (`mask_secrets`). The model is also called at `temperature=0` for determinism.

## What the AI is and isn't allowed to decide

The AI **only** picks one key from a fixed, pre-written dictionary of fixes (`sentinel/fixes.py`):

| Scenario key | Fix applied |
|---|---|
| `memory_leak` | restart with a memory cap (honest mitigation, not a real fix) |
| `traffic_flood` | scale out a second container |
| `slow_db` | reset the dependency's slow-query flag (a real fix) |
| `bad_update` | roll back to the last known-good image |

The model **never writes or runs new code** — the system prompt enumerates exactly these four keys and the response is rejected if it names anything else (`_parse_response` raises on an unknown guess).

### A real lesson from building this

Two of the four scenarios (`slow_db` and `bad_update`) produce an *identical* metrics shape in this simulation — latency up, CPU/memory flat. Metrics alone can't tell them apart; the deciding evidence is the log content (an application error line vs. nothing). Two bugs surfaced from this while testing live:

1. The model initially under-weighted log evidence in favor of the latency pattern — fixed by making the system prompt explicit that application-error log lines are the decisive signal.
2. Diagnosis originally ran on the snapshot captured at the instant of detection, before the ambient error-log thread had fired even once (detection fires almost immediately on redeploy; log evidence takes a few seconds to appear). Fixed by waiting briefly and re-polling for a fresher snapshot before calling the AI (`EVIDENCE_WAIT_SECONDS` in `sentinel/brain.py`).

## Trust score (§5)

After diagnosis and the sandbox test, `sentinel/trust.py` computes a **calculated, not AI-invented** score out of 100 — an independent check on top of the model's own confidence:

- **+40** — the raw metrics/logs actually match the expected pattern for the guessed scenario (a deterministic rule per scenario, not the model's self-reported confidence)
- **+40** — the sandbox comparison showed a real improvement
- **+20** — this exact failure type has resolved successfully before, per `history.db`

Below **60**, the backend will not auto-apply the fix even after the 5-minute no-response timeout — a human must approve manually regardless. A human can always approve manually at any score; the threshold only blocks the *automatic* bypass.

## Future work (out of scope for 12 hours)

A learning loop / AutoScientist-style capability — where Sentinel would propose *new* fixes or tune its own thresholds from accumulated incident history, rather than picking from a fixed catalogue — was explicitly out of scope given the timeline. The current design (fixed fix catalogue, calculated trust score, mandatory human approval below threshold) is a deliberate, safer substitute: every action Sentinel can take was written and reviewed by a human in advance.
