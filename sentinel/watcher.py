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
BASELINE_WINDOW = 10  # ~10s of warm-up at brain.py's 1s poll interval
MIN_SAMPLES_BEFORE_DETECTING = 5


class MetricBaseline:
    """Averages healthy samples, then FREEZES once the window fills.

    A baseline that keeps sliding would absorb a slow, gradual leak almost
    as fast as it climbs (the 2x threshold would then never trip) — tested
    live and confirmed this happens. Freezing after the initial warm-up
    window makes it a fixed "healthy" reference instead, and reset() gives
    the brain a way to re-warm it after an incident resolves.
    """

    def __init__(self, window: int = BASELINE_WINDOW):
        self.window = window
        self._samples = deque(maxlen=window)
        self.frozen = False

    def update(self, value: float) -> None:
        if self.frozen:
            return
        self._samples.append(value)
        if len(self._samples) >= self.window:
            self.frozen = True

    def reset(self) -> None:
        self._samples.clear()
        self.frozen = False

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

    def reset_baselines(self) -> None:
        for baseline in self.baselines.values():
            baseline.reset()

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

    w = Watcher("http://127.0.0.1:8080")
    while True:
        snapshot = w.poll()
        print(snapshot["metrics"], "ABNORMAL" if snapshot["abnormal"] else "")
        time.sleep(2)
