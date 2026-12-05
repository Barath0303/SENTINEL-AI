"""Tiny reverse proxy: forwards every request to whichever backend URL(s)
are currently active, round-robining across the list. Swapping Blue->Green
is just replacing the list with a single new URL; "scaling" for the traffic
flood scenario is appending a second URL to it. See final_sentinal.md §8 point 4.
"""
import itertools
import threading

import requests
from flask import Flask, Response, jsonify, request

app = Flask(__name__)
_upstream_session = requests.Session()  # reused across forwards, not opened fresh per request

_lock = threading.Lock()
_active_urls = ["http://127.0.0.1:5001"]  # starts pointed at shop-app-blue
_round_robin = None


def _rebuild_round_robin():
    global _round_robin
    _round_robin = itertools.cycle(_active_urls)


_rebuild_round_robin()


@app.route("/_router/config", methods=["GET"])
def get_config():
    with _lock:
        return jsonify({"active_urls": list(_active_urls)})


@app.route("/_router/config", methods=["POST"])
def set_config():
    global _active_urls
    urls = request.get_json(force=True).get("active_urls")
    if not urls or not isinstance(urls, list):
        return jsonify({"error": "active_urls must be a non-empty list"}), 400
    with _lock:
        _active_urls = urls
        _rebuild_round_robin()
    return jsonify({"active_urls": list(_active_urls)})


@app.route("/", defaults={"path": ""}, methods=["GET", "POST", "PUT", "DELETE"])
@app.route("/<path:path>", methods=["GET", "POST", "PUT", "DELETE"])
def proxy(path):
    with _lock:
        target = next(_round_robin)
    try:
        upstream = _upstream_session.request(
            method=request.method,
            url=f"{target}/{path}",
            headers={k: v for k, v in request.headers if k.lower() != "host"},
            data=request.get_data(),
            params=request.args,
            timeout=5,
        )
    except requests.RequestException as exc:
        return jsonify({"error": "upstream unreachable", "detail": str(exc)}), 502
    return Response(upstream.content, status=upstream.status_code, headers=dict(upstream.headers))


if __name__ == "__main__":
    # threaded=True is load-bearing, not cosmetic: without it the router's dev
    # server handles one request at a time, serializing every concurrent
    # flood worker through it - which both defeats the traffic-flood
    # scenario's "real concurrency" and piles up waiting client connections.
    app.run(host="0.0.0.0", port=8080, threaded=True)
