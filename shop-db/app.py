"""Simulated DB dependency for the slow-DB scenario. Real root-cause story:
shop-app's latency rises because of THIS service, not because of anything
wrong with shop-app itself — see final_sentinal.md §3 scenario 3.
"""
import time

from flask import Flask, jsonify

app = Flask(__name__)

NORMAL_QUERY_SECONDS = 0.01
SLOW_QUERY_SECONDS = 1.5
slow_mode = False


@app.route("/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/query")
def query():
    time.sleep(SLOW_QUERY_SECONDS if slow_mode else NORMAL_QUERY_SECONDS)
    return jsonify({"result": "ok"})


@app.route("/baseline-latency")
def baseline_latency():
    """The DB's own declared healthy latency — used by the sandbox test to
    check "would resetting help?" without actually resetting the live DB
    before a human approves (§2's approval gate must stay meaningful)."""
    return jsonify({"normal_latency_ms": NORMAL_QUERY_SECONDS * 1000})


@app.route("/break/slow-query", methods=["POST"])
def break_slow_query():
    global slow_mode
    slow_mode = True
    return jsonify({"status": "slow query mode started"})


@app.route("/reset", methods=["POST"])
def reset():
    """The actual fix: only called after a human approves (or auto-reset)."""
    global slow_mode
    slow_mode = False
    return jsonify({"status": "reset"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, threaded=True)
