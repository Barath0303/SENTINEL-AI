"""Demo shop app with two induced failure scenarios, for Proof Sentinel to
detect and heal: a memory leak, and a traffic flood (real concurrency, not
a faked number — see shop-app/load_generator.py).

Endpoints:
  GET  /              - fake storefront
  GET  /health         - liveness check
  GET  /metrics         - latency/memory/cpu/error metrics for the watcher
  GET  /logs           - recent log lines for the watcher
  GET  /load           - cheap simulated "customer action", used by the flood generator
  POST /break/memory-leak - start leaking memory in a background thread
"""
import logging
import os
import threading
import time
from collections import deque

import psutil
from flask import Flask, jsonify

app = Flask(__name__)
process = psutil.Process(os.getpid())

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("shop-app")

log_buffer = deque(maxlen=200)


class _BufferHandler(logging.Handler):
    def emit(self, record):
        log_buffer.append(self.format(record))


logger.addHandler(_BufferHandler())

error_count = 0
leak_active = False
_leak_store = []  # ponytail: global leak buffer, fine for a single-process demo app
LEAK_CHUNK_BYTES = 5 * 1024 * 1024  # 5MB per tick
LEAK_INTERVAL_SECONDS = 6  # tuned per final_sentinal.md §2a #11: hits a 150MB mem_limit in ~2-3 min
# (measured live: 2s was reaching the cap in ~80s, too fast relative to detect+diagnose time; 6s lands ~140s)

_concurrency_lock = threading.Lock()
_active_requests = 0
LOAD_LATENCY_PENALTY_MS = 8  # added per in-flight request, simulates finite per-instance capacity
SIMULATED_WORK_SECONDS = 0.05  # fake "processing time" for a /load hit


def _leak_loop():
    logger.info("memory leak started")
    while leak_active:
        _leak_store.append(bytearray(LEAK_CHUNK_BYTES))
        time.sleep(LEAK_INTERVAL_SECONDS)


@app.before_request
def _track_request_start():
    global _active_requests
    with _concurrency_lock:
        _active_requests += 1


@app.teardown_request
def _track_request_end(exc=None):
    global _active_requests
    with _concurrency_lock:
        _active_requests -= 1


@app.route("/")
def storefront():
    return jsonify({"shop": "Proof Sentinel Demo Store", "items": 42})


@app.route("/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/metrics")
def metrics():
    mem_mb = process.memory_info().rss / (1024 * 1024)
    with _concurrency_lock:
        in_flight = _active_requests
    latency = 5 + (mem_mb / 20) + (in_flight * LOAD_LATENCY_PENALTY_MS)
    return jsonify(
        {
            "latency": round(latency, 2),
            "memory": round(mem_mb, 2),
            "cpu": process.cpu_percent(interval=0.1),
            "errors": error_count,
            "timestamp": time.time(),
        }
    )


@app.route("/logs")
def logs():
    return jsonify({"lines": list(log_buffer)})


@app.route("/load")
def load():
    time.sleep(SIMULATED_WORK_SECONDS)  # fake "processing", so real concurrency causes real queuing
    return jsonify({"status": "ok"})


@app.route("/break/memory-leak", methods=["POST"])
def break_memory_leak():
    global leak_active
    if leak_active:
        return jsonify({"status": "already leaking"}), 409
    leak_active = True
    threading.Thread(target=_leak_loop, daemon=True).start()
    return jsonify({"status": "leak started"})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, threaded=True)
