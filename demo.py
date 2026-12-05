"""10-run scorecard: exercises the built scenarios against the live
Sentinel stack and records whether the AI's diagnosis matched the real
cause, whether the fix passed its sandbox test, and how long it took.
This - not the trust score alone - is what satisfies the brief's
"evaluate AI outputs" requirement. See final_sentinal.md §6a.

Prereqs (start these first, this script does not manage them):
  docker compose up -d shop-db shop-app-blue
  python router/router.py &
  python sentinel/brain.py &

Usage: python demo.py --runs 10
"""
import argparse
import os
import subprocess
import sys
import time

import requests
from dotenv import load_dotenv

load_dotenv()

# Docker Desktop's CLI isn't always on PATH in this environment - add it so
# `docker compose` resolves regardless of how this script's shell was set up.
_DOCKER_BIN = r"C:\Program Files\Docker\Docker\resources\bin"
if os.path.isdir(_DOCKER_BIN) and _DOCKER_BIN not in os.environ.get("PATH", ""):
    os.environ["PATH"] += os.pathsep + _DOCKER_BIN

ROOT = os.path.dirname(os.path.abspath(__file__))
ROUTER_URL = "http://127.0.0.1:8080"
BLUE_URL = "http://127.0.0.1:5001"
DB_URL = "http://127.0.0.1:5003"
BRAIN_URL = "http://127.0.0.1:9000"
PIN = os.environ.get("PIN", "")

SCENARIOS = ["memory_leak", "traffic_flood", "slow_db", "bad_update"]
WARMUP_SECONDS = 22  # matches watcher.py's BASELINE_WINDOW at its 2s poll interval
DETECT_TIMEOUT_SECONDS = 150  # must cover accumulation time (memory_leak alone took ~40s observed) *and* the full diagnose+sandbox cycle
RESOLVE_TIMEOUT_SECONDS = 150
FLOOD_CONCURRENCY = 15  # Flask's dev server doesn't keep-alive connections, so every request opens a
                        # fresh one; 30 exhausted Windows' ephemeral port pool before the lifecycle finished.
                        # ~11 concurrent in-flight requests is enough to trip the 3x latency threshold.
FLOOD_DURATION_SECONDS = 80  # only needs to outlast detect+diagnose+sandbox-test (~60-70s observed) - once
                             # approved and swapped, the health check doesn't need the flood still running

RESULTS_PATH = os.path.join(ROOT, "results", "scorecard.md")


def _reset_environment() -> None:
    """Recreate Blue clean, point the router back at it, and clear any
    leftover slow-DB flag, so every run starts from the same healthy state."""
    # bad_update's rollback (brain.py's break_scenario) replaces Blue via the
    # Docker SDK directly (docker_control.run_container), not through compose -
    # that container carries no compose labels, so `compose up --force-recreate`
    # refuses to touch it ("name already in use") on the next run. Force-remove
    # by name first so compose can always recreate cleanly either way.
    subprocess.run(["docker", "rm", "-f", "shop-app-blue"], cwd=ROOT, capture_output=True)
    subprocess.run(
        ["docker", "compose", "up", "-d", "--force-recreate", "shop-app-blue"],
        cwd=ROOT, check=True, capture_output=True,
    )
    requests.post(f"{ROUTER_URL}/_router/config", json={"active_urls": [BLUE_URL]}, timeout=5)
    requests.post(f"{DB_URL}/reset", timeout=5)

    deadline = time.time() + 20
    while time.time() < deadline:
        try:
            if requests.get(f"{BLUE_URL}/health", timeout=2).status_code == 200:
                return
        except requests.RequestException:
            pass
        time.sleep(1)
    raise RuntimeError("shop-app-blue never became healthy after reset")


def _trigger(scenario: str):
    """Returns the flood subprocess (so the caller can clean it up), or None."""
    if scenario == "traffic_flood":
        # no container-state "break" for this one - it's real concurrent load,
        # see load_generator.py's own docstring. Popen is non-blocking on its
        # own; the caller must terminate it explicitly when the run ends,
        # otherwise a crash orphans it running for the rest of its duration
        # (Windows does not cascade-kill child processes on parent exit).
        script = os.path.join(ROOT, "shop-app", "load_generator.py")
        return subprocess.Popen(
            [sys.executable, script, ROUTER_URL, str(FLOOD_CONCURRENCY), str(FLOOD_DURATION_SECONDS)],
            cwd=ROOT,
        )
    requests.post(f"{BRAIN_URL}/break/{scenario}", timeout=5)
    return None


def _current_incident_id():
    incident = requests.get(f"{BRAIN_URL}/incident", timeout=5).json()
    return incident["id"] if incident else None


def _poll_until(predicate, timeout: float):
    deadline = time.time() + timeout
    while time.time() < deadline:
        incident = requests.get(f"{BRAIN_URL}/incident", timeout=5).json()
        if incident and predicate(incident):
            return incident
        time.sleep(2)
    return None


def run_once(scenario: str, run_number: int) -> dict:
    print(f"[{run_number}] resetting environment...", flush=True)
    _reset_environment()
    print(f"[{run_number}] warming baseline ({WARMUP_SECONDS}s)...", flush=True)
    time.sleep(WARMUP_SECONDS)

    # brain.py keeps diagnosing/testing in its own background thread even
    # after this script gives up waiting on a slow run - without excluding
    # that leftover incident's id, its eventual terminal status gets
    # misattributed to this run instead of being recognized as stale.
    prior_id = _current_incident_id()

    print(f"[{run_number}] triggering {scenario}...", flush=True)
    started = time.time()
    flood_proc = _trigger(scenario)

    try:
        incident = _poll_until(
            lambda i: i["id"] != prior_id and i["status"] in ("awaiting_approval", "failed"),
            DETECT_TIMEOUT_SECONDS,
        )
        if incident is None:
            return {"scenario": scenario, "diagnosis_correct": False, "fix_passed": False,
                    "time_to_resolve": None, "note": "no incident detected within timeout"}

        this_id = incident["id"]
        guess = (incident.get("diagnosis") or {}).get("guess")
        diagnosis_correct = guess == scenario
        fix_passed = bool((incident.get("sandbox_result") or {}).get("passed"))
        print(f"[{run_number}] diagnosed as {guess} (correct={diagnosis_correct}), sandbox passed={fix_passed}", flush=True)

        if incident["status"] != "awaiting_approval":
            return {"scenario": scenario, "diagnosis_correct": diagnosis_correct, "fix_passed": fix_passed,
                    "time_to_resolve": None, "note": "sandbox test failed, nothing to approve"}

        requests.post(f"{BRAIN_URL}/approve", json={"pin": PIN}, timeout=5)
        resolved = _poll_until(
            lambda i: i["id"] == this_id and i["status"] in ("resolved", "failed"),
            RESOLVE_TIMEOUT_SECONDS,
        )
        time_to_resolve = (time.time() - started) if resolved and resolved["status"] == "resolved" else None
        note = "" if time_to_resolve is not None else "did not resolve within timeout"

        return {"scenario": scenario, "diagnosis_correct": diagnosis_correct, "fix_passed": fix_passed,
                "time_to_resolve": time_to_resolve, "note": note}
    finally:
        if flood_proc is not None and flood_proc.poll() is None:
            flood_proc.terminate()


def _write_scorecard(results: list) -> None:
    total = len(results)
    correct = sum(1 for r in results if r["diagnosis_correct"])
    passed = sum(1 for r in results if r["fix_passed"])
    times = [r["time_to_resolve"] for r in results if r["time_to_resolve"] is not None]
    avg_time = round(sum(times) / len(times), 1) if times else None

    summary = f"{correct}/{total} correct diagnosis, {passed}/{total} fix succeeded"
    if avg_time is not None:
        summary += f", avg {avg_time}s"
    summary += "."

    lines = [
        "# Sentinel 10-run scorecard",
        "",
        f"**{summary}**",
        "",
        "| # | Scenario | Diagnosis correct | Fix passed | Time to resolve (s) | Note |",
        "|---|---|---|---|---|---|",
    ]
    for i, r in enumerate(results, 1):
        ttr = round(r["time_to_resolve"], 1) if r["time_to_resolve"] is not None else "-"
        lines.append(f"| {i} | {r['scenario']} | {r['diagnosis_correct']} | {r['fix_passed']} | {ttr} | {r['note']} |")

    os.makedirs(os.path.dirname(RESULTS_PATH), exist_ok=True)
    with open(RESULTS_PATH, "w") as f:
        f.write("\n".join(lines) + "\n")
    print(f"\nwrote {RESULTS_PATH}")
    print(summary)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--runs", type=int, default=10)
    args = parser.parse_args()

    results = []
    for i in range(1, args.runs + 1):
        scenario = SCENARIOS[(i - 1) % len(SCENARIOS)]
        results.append(run_once(scenario, i))

    _write_scorecard(results)


if __name__ == "__main__":
    main()
