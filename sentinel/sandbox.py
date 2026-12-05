"""Spins up a Green sandbox container for a candidate fix, waits for it to
become healthy, and compares its metrics against Blue's broken-state
metrics. This before/after comparison is the project's core safeguard —
nothing gets approved without passing it. See final_sentinal.md §2, §2a #6.
"""
import time

import requests

from docker_control import run_container

HEALTH_TIMEOUT_SECONDS = 20
HEALTH_POLL_INTERVAL_SECONDS = 1
COMPARISON_SAMPLES = 3
COMPARISON_SAMPLE_INTERVAL_SECONDS = 1


def wait_for_health(url: str, timeout: int = HEALTH_TIMEOUT_SECONDS) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if requests.get(f"{url}/health", timeout=2).status_code == 200:
                return True
        except requests.RequestException:
            pass
        time.sleep(HEALTH_POLL_INTERVAL_SECONDS)
    return False


def _sample_metrics(url: str) -> list[dict]:
    samples = []
    for _ in range(COMPARISON_SAMPLES):
        try:
            samples.append(requests.get(f"{url}/metrics", timeout=3).json())
        except requests.RequestException:
            pass
        time.sleep(COMPARISON_SAMPLE_INTERVAL_SECONDS)
    return samples


def _average(samples: list[dict], key: str):
    values = [s[key] for s in samples if key in s]
    return round(sum(values) / len(values), 2) if values else None


def test_fix(before_metrics: dict, image: str, green_name: str = "shop-app-green", green_port: int = 5002) -> dict:
    run_container(green_name, image, green_port)
    green_url = f"http://127.0.0.1:{green_port}"  # "localhost" measured ~2s slower per call through the router

    if not wait_for_health(green_url):
        return {"before": before_metrics, "after": None, "passed": False, "reason": "green never became healthy"}

    samples = _sample_metrics(green_url)
    after = {
        "latency": _average(samples, "latency"),
        "memory": _average(samples, "memory"),
        "cpu": _average(samples, "cpu"),
        "errors": _average(samples, "errors"),
    }

    passed = bool(
        after["latency"] is not None
        and after["latency"] < before_metrics.get("latency", float("inf"))
        and after["memory"] < before_metrics.get("memory", float("inf"))
    )
    return {"before": before_metrics, "after": after, "passed": passed}
