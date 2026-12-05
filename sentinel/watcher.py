"""Polls the shop app (through the router) for metrics + logs, and flags an
incident when a metric deviates from its own rolling baseline — not a fixed
number. See final_sentinal.md §2a #2, #3.
"""
from collections import deque

import requests

# multiplier on the rolling baseline that counts as "abnormal" per metric
THRESHOLDS = {
    "latency": 3.0,
    "memory": 2.0,  # tuned against the mem_limit cap, §2a #11
    "cpu": 3.0,
    "errors": 3.0,
}
BASELINE_WINDOW = 30
MIN_SAMPLES_BEFORE_DETECTING = 5


class MetricBaseline:
    def __init__(self, window: int = BASELINE_WINDOW):
        self._samples = deque(maxlen=window)

    def update(self, value: float) -> None:
        self._samples.append(value)

    @property
    def mean(self):
        if not self._samples:
            return None
        return sum(self._samples) / len(self._samples)

    @property
    def ready(self) -> bool:
        return len(self._samples) >= MIN_SAMPLES_BEFORE_DETECTING


class Watcher:
    def __init__(self, target_url: str):
        self.target_url = target_url.rstrip("/")
        self.baselines = {name: MetricBaseline() for name in THRESHOLDS}

    def poll(self) -> dict:
        metrics = requests.get(f"{self.target_url}/metrics", timeout=5).json()
        logs = requests.get(f"{self.target_url}/logs", timeout=5).json().get("lines", [])

        abnormal_metrics = []
        for name, threshold in THRESHOLDS.items():
            value = metrics.get(name, 0)
            baseline = self.baselines[name]
            if baseline.ready and baseline.mean > 0 and value > baseline.mean * threshold:
                abnormal_metrics.append(
                    {"metric": name, "value": value, "baseline": round(baseline.mean, 2)}
                )
            else:
                # only learn from healthy samples so a live incident doesn't drag the baseline up
                baseline.update(value)

        return {
            "metrics": metrics,
            "logs": logs,
            "abnormal": bool(abnormal_metrics),
            "abnormal_metrics": abnormal_metrics,
        }


if __name__ == "__main__":
    import time

    w = Watcher("http://localhost:8080")
    while True:
        snapshot = w.poll()
        print(snapshot["metrics"], "ABNORMAL" if snapshot["abnormal"] else "")
        time.sleep(2)
