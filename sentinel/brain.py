"""The Sentinel brain: runs the core loop (§2) and exposes the API the
dashboard depends on. Plain Python process, not in Docker — §8 point 5.

Adds POST /break/<scenario> beyond the original contract in the two track
files — the dashboard's Break button needs something concrete to call.
"""
import itertools
import threading
import time

import requests
from flask import Flask, jsonify, request
from flask_cors import CORS

import config
import github_pr
import history
import trust
from diagnosis import diagnose
from docker_control import run_container
from fixes import FIXES
from sandbox import test_db_fix, test_fix
from watcher import Watcher

ROUTER_URL = "http://127.0.0.1:8080"  # "localhost" measured ~2s slower per call through the router — see sandbox.py note
BLUE_URL = "http://127.0.0.1:5001"
DB_URL = "http://127.0.0.1:5003"  # brain runs on the host, so it reaches shop-db via its mapped port
GREEN_PORT = 5002
WATCH_POLL_INTERVAL_SECONDS = 1  # tuned down from 2s for faster live-demo detection
EVIDENCE_WAIT_SECONDS = 6  # >= 2x the shop-app error loop's 3s interval, so evidence has landed
IMAGE_TAG = "shop-app:v1-good"  # bad_update/rollback scenario will use v2-buggy later
DEPENDENCY_NOTES = {"slow_db": "App depends on DB"}  # §2a #4
# What each fix actually buys you — shown on the dashboard's one real Shadow
# Box recommendation card (the rest of that screen's cards are simulated
# repo-analysis suggestions with no real fix behind them to connect to).
RECOMMENDATION_IMPACT = {
    "memory_leak": "Frees the leaked memory before the container is OOM-killed",
    "traffic_flood": "Adds capacity so legitimate users aren't starved by the flood",
    "slow_db": "Clears whatever's holding connections and slowing every query",
    "bad_update": "Reverts to the last known-good image",
}

app = Flask(__name__)
CORS(app)

_lock = threading.Lock()
_incident = None  # None, or the dict matching the /incident contract
_last_snapshot = None
_incident_ids = itertools.count(1)
_watcher = Watcher(ROUTER_URL)


def _new_incident(snapshot: dict) -> dict:
    return {
        "id": next(_incident_ids),
        "scenario": None,
        "diagnosis": None,
        "sandbox_result": None,
        "dependency_note": None,
        "timeline": [{"step": "detected", "timestamp": time.time()}],
        "status": "diagnosing",
        "pr_url": None,
        "_before_metrics": snapshot["metrics"],
        "_started_at": time.time(),
    }


def _diagnose_and_test(incident: dict, snapshot: dict) -> None:
    # This whole body runs in a background thread with nothing above it to
    # catch an exception - a bare network blip in diagnose()/test_fix() (seen
    # live: a transient port exhaustion) would otherwise leave the incident
    # stuck in "diagnosing" forever, which break_scenario() treats as still
    # in flight, permanently blocking every future incident until brain.py
    # is restarted by hand. Any failure here must resolve to "failed", never
    # silence.
    try:
        _run_diagnosis_and_sandbox_test(incident, snapshot)
    except Exception as exc:  # noqa: BLE001 - must never leave the incident hanging
        with _lock:
            incident["timeline"].append({"step": f"diagnosis/test error: {exc}", "timestamp": time.time()})
            incident["status"] = "failed"


def _run_diagnosis_and_sandbox_test(incident: dict, snapshot: dict) -> None:
    # detection fires on the very first abnormal poll, but ambient error-log
    # evidence (e.g. a bad deploy's error loop) needs a few seconds to appear —
    # without this wait, diagnosis races ahead of the logs and misreads a
    # genuinely-logged bad_update as slow_db purely from the latency shape.
    time.sleep(EVIDENCE_WAIT_SECONDS)
    try:
        snapshot = _watcher.poll()
    except requests.RequestException:
        pass  # fall back to the detection-time snapshot

    result = diagnose(snapshot)
    guess = result["guess"]
    fix = FIXES.get(guess)

    with _lock:
        incident["scenario"] = guess
        incident["diagnosis"] = {
            "guess": guess,
            "evidence": result["evidence"],
            "confidence": result["confidence"],
        }
        incident["dependency_note"] = DEPENDENCY_NOTES.get(guess)
        incident["timeline"].append({"step": "diagnosed", "timestamp": time.time()})

    # §2 step 4: if diagnosis is inconclusive, fall back to a plain restart rather than guessing
    action = fix["action"] if fix else "restart_green"
    if action == "restart_db":
        sandbox_result = test_db_fix(DB_URL)
    else:
        sandbox_result = test_fix(incident["_before_metrics"], IMAGE_TAG, green_port=GREEN_PORT)

    # §5 #2 — calculated, not AI-invented: an independent sanity check on top
    # of the model's own confidence, used to gate auto-apply below.
    seen_before = any(r["scenario"] == guess for r in history.all_records())
    trust_score = trust.compute(
        guess, snapshot["metrics"], snapshot["abnormal_metrics"], sandbox_result["passed"], seen_before
    )

    with _lock:
        incident["sandbox_result"] = sandbox_result
        incident["trust_score"] = trust_score
        incident["timeline"].append({"step": "tested", "timestamp": time.time()})
        incident["_action"] = action
        if not sandbox_result["passed"]:
            incident["status"] = "failed"
        else:
            # Always wait for a human to open Shadow Paging and approve, even
            # at high trust — trust_score is shown to inform that call, not to
            # skip it.
            incident["status"] = "awaiting_approval"
            incident["_awaiting_since"] = time.time()


def _watch_loop() -> None:
    global _incident, _last_snapshot
    while True:
        try:
            snapshot = _watcher.poll()
        except requests.RequestException:
            time.sleep(WATCH_POLL_INTERVAL_SECONDS)
            continue

        with _lock:
            _last_snapshot = snapshot
            should_start = snapshot["abnormal"] and (_incident is None or _incident["status"] in ("resolved", "failed"))
            if should_start:
                _incident = _new_incident(snapshot)
                incident_ref = _incident
            else:
                incident_ref = None

        if incident_ref is not None:
            threading.Thread(target=_diagnose_and_test, args=(incident_ref, snapshot), daemon=True).start()

        time.sleep(WATCH_POLL_INTERVAL_SECONDS)


def _apply_fix(incident: dict) -> None:
    # Same reasoning as _diagnose_and_test's wrapper: this also runs in an
    # unguarded background thread, and a network blip here would otherwise
    # strand the incident at "applying"/"verifying" forever.
    try:
        _run_apply_fix(incident)
    except Exception as exc:  # noqa: BLE001 - must never leave the incident hanging
        with _lock:
            incident["timeline"].append({"step": f"apply error: {exc}", "timestamp": time.time()})
            incident["status"] = "failed"


def _run_apply_fix(incident: dict) -> None:
    action = incident.get("_action", "restart_green")

    if action == "restart_db":
        requests.post(f"{DB_URL}/reset", timeout=5)
        with _lock:
            incident["status"] = "verifying"
            incident["timeline"].append({"step": "db reset", "timestamp": time.time()})
        healthy = _post_reset_db_check(DB_URL)
    else:
        green_url = f"http://127.0.0.1:{GREEN_PORT}"
        new_urls = [BLUE_URL, green_url] if action == "scale_green" else [green_url]
        requests.post(f"{ROUTER_URL}/_router/config", json={"active_urls": new_urls}, timeout=5)
        with _lock:
            incident["status"] = "verifying"
            incident["timeline"].append({"step": "swapped", "timestamp": time.time()})
        healthy = _post_swap_health_check(new_urls)

    # Real production metrics after the fix, for the before/after report — polled
    # outside the lock since it's a couple of HTTP calls, same as elsewhere here.
    try:
        after_metrics = _watcher.poll()["metrics"]
    except requests.RequestException:
        after_metrics = None

    with _lock:
        if healthy:
            incident["status"] = "resolved"
            incident["timeline"].append({"step": "verified", "timestamp": time.time()})
        else:
            incident["status"] = "failed"
            incident["timeline"].append({"step": "recovery failed", "timestamp": time.time()})

        incident["_after_metrics"] = after_metrics
        _watcher.reset_baselines()  # re-warm against the post-fix healthy state, not the old one
        resolved_at = time.time()
        incident["_resolved_at"] = resolved_at
        history.record(
            scenario=incident["scenario"] or "unknown",
            cause=incident["diagnosis"]["evidence"] if incident["diagnosis"] else "diagnosis inconclusive",
            fix=FIXES.get(incident["scenario"], {}).get("label", "basic restart"),
            time_to_resolve=resolved_at - incident["_started_at"],
            resolved_at=resolved_at,
        )

    # Runs after the lock is released and the dashboard already sees "resolved" —
    # a slow or unreachable GitHub shouldn't delay that transition. Nothing else
    # mutates this incident once it's finished, so reading it here is safe.
    if healthy:
        pr_url = github_pr.open_incident_pr(incident)
        if pr_url:
            with _lock:
                incident["pr_url"] = pr_url
                incident["timeline"].append({"step": "PR opened", "timestamp": time.time()})


def _post_swap_health_check(urls: list[str], duration: int = 20, interval: int = 3) -> bool:
    deadline = time.time() + duration
    while time.time() < deadline:
        for url in urls:
            try:
                if requests.get(f"{url}/health", timeout=3).status_code != 200:
                    return False
            except requests.RequestException:
                return False
        time.sleep(interval)
    return True


def _post_reset_db_check(db_url: str, duration: int = 15, interval: int = 3) -> bool:
    """Shorter than the 60s container health check — a config reset is
    instant, not a container boot, so there's nothing to "warm up"."""
    deadline = time.time() + duration
    while time.time() < deadline:
        try:
            t0 = time.time()
            requests.get(f"{db_url}/query", timeout=5)
            if (time.time() - t0) * 1000 > 500:  # still slow
                return False
        except requests.RequestException:
            return False
        time.sleep(interval)
    return True


@app.route("/db-latency")
def db_latency():
    """Real (not simulated) DB round-trip time, for the dashboard's repo
    analyzer — brain.py already talks to shop-db directly for restart_db,
    so this just times that same call instead of guessing a number."""
    try:
        t0 = time.time()
        requests.get(f"{DB_URL}/query", timeout=5)
        return jsonify({"db_latency_ms": round((time.time() - t0) * 1000, 2)})
    except requests.RequestException as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/status")
def status():
    with _lock:
        snapshot = _last_snapshot
        incident_active = _incident is not None and _incident["status"] not in ("resolved", "failed")
    return jsonify(
        {
            "health": "incident" if incident_active else "ok",
            "metrics": snapshot["metrics"] if snapshot else {},
            "timestamp": time.time(),
        }
    )


@app.route("/incident")
def get_incident():
    with _lock:
        if _incident is None:
            return jsonify(None)
        return jsonify({k: v for k, v in _incident.items() if not k.startswith("_")})


@app.route("/recommendation")
def recommendation():
    """The one real fix for whatever incident is currently active, reshaped
    for the dashboard's Shadow Box card. Reads the same _incident the rest
    of this module already maintains — no separate state, so it can never
    drift from what /incident and /approve actually act on."""
    with _lock:
        incident = _incident
        scenario = incident["scenario"] if incident else None
        if incident is None or scenario is None:
            return jsonify(None)
        diagnosis = incident["diagnosis"]
        sandbox_result = incident["sandbox_result"]
        status = incident["status"]
        trust_score = incident.get("trust_score")
        pr_url = incident.get("pr_url")
        before_metrics = incident.get("_before_metrics")
        after_metrics = incident.get("_after_metrics")
        time_to_resolve = (
            incident["_resolved_at"] - incident["_started_at"] if incident.get("_resolved_at") else None
        )

    if status == "diagnosing" or sandbox_result is None:
        test = "testing"
    else:
        test = "passed" if sandbox_result["passed"] else "failed"

    return jsonify(
        {
            "id": f"live-{scenario}",
            "scenario": scenario,
            "title": FIXES.get(scenario, {}).get("label", "apply the detected fix").capitalize(),
            "impact": RECOMMENDATION_IMPACT.get(scenario, ""),
            "detail": diagnosis["evidence"] if diagnosis else None,
            "trust_score": trust_score,
            "status": status,
            "test": test,
            "sandbox_result": sandbox_result,
            "pr_url": pr_url,
            "before_metrics": before_metrics,
            "after_metrics": after_metrics,
            "time_to_resolve": time_to_resolve,
        }
    )


def _start_apply(incident: dict) -> None:
    incident["status"] = "applying"
    threading.Thread(target=_apply_fix, args=(incident,), daemon=True).start()


@app.route("/approve", methods=["POST"])
def approve():
    pin = (request.get_json(force=True) or {}).get("pin", "")
    if pin != config.PIN:
        return jsonify({"error": "invalid pin"}), 403

    with _lock:
        if _incident is None or _incident["status"] != "awaiting_approval":
            return jsonify({"error": "no incident awaiting approval"}), 409
        _start_apply(_incident)
        incident_ref = _incident

    return jsonify({k: v for k, v in incident_ref.items() if not k.startswith("_")})


def _ensure_blue_only() -> None:
    """Every scenario breaks Blue, but a previous incident's fix (restart_green/
    rollback_v1/scale_green) can leave routing on Green alone, or on both — so
    the watcher (which only ever polls through the router) would never see the
    new break. Forcing it back to Blue-only before each break makes every
    /break start from the same watched state instead of needing a manual
    router fix each time. Deliberately NOT resetting the baseline here: it's
    already frozen from real healthy samples, and blue/green run the same
    image, so it's still a valid "normal" to compare the break against -
    resetting it right before inducing the break would instead let the
    break's own abnormal readings get learned in as if they were healthy.
    """
    try:
        requests.post(f"{ROUTER_URL}/_router/config", json={"active_urls": [BLUE_URL]}, timeout=5)
    except requests.RequestException:
        pass  # the break call right after this will surface the real error if the router's down


@app.route("/break/<scenario>", methods=["POST"])
def break_scenario(scenario: str):
    with _lock:
        if _incident is not None and _incident["status"] not in ("resolved", "failed"):
            return jsonify({"error": "an incident is already in flight"}), 409

    _ensure_blue_only()

    if scenario == "bad_update":
        # Not a POST to the running container — this "break" IS deploying a
        # new, buggy version in place of Blue, per §4.
        run_container("shop-app-blue", "shop-app:v2-buggy", 5001)
        return jsonify({"status": "break triggered", "scenario": scenario})

    try:
        requests.post(f"{BLUE_URL}/break/{scenario.replace('_', '-')}", timeout=5)
    except requests.RequestException as exc:
        return jsonify({"error": str(exc)}), 502
    return jsonify({"status": "break triggered", "scenario": scenario})


@app.route("/reset", methods=["POST"])
def reset():
    """Clears a finished (resolved/failed) incident so the dashboard's live
    screen shows a clean "healthy" slate again instead of last run's result —
    for repeat demos. Refuses while one is genuinely in flight, so a real
    result can never be erased mid-incident."""
    global _incident
    with _lock:
        if _incident is not None and _incident["status"] not in ("resolved", "failed"):
            return jsonify({"error": "an incident is already in flight"}), 409
        _incident = None
    return jsonify({"status": "reset"})


@app.route("/history")
def get_history():
    return jsonify(history.all_records())


if __name__ == "__main__":
    threading.Thread(target=_watch_loop, daemon=True).start()
    app.run(host="0.0.0.0", port=9000)
