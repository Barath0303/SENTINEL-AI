"""Trust score: a calculated (not AI-invented) sanity check on the AI's
diagnosis, per final_sentinal.md §5 #2. brain.py blocks auto-apply below
TRUST_THRESHOLD and leaves the incident for a human to approve manually.
"""

TRUST_THRESHOLD = 60

IN_FLIGHT_FLOOD_THRESHOLD = 3  # baseline in_flight sits near 0-1; a real flood runs far above this

_EXPECTED_PATTERN = {
    "memory_leak": lambda metrics, abnormal: "memory" in abnormal,
    "traffic_flood": lambda metrics, abnormal: (
        "latency" in abnormal and metrics.get("errors", 0) == 0
        and metrics.get("in_flight", 0) >= IN_FLIGHT_FLOOD_THRESHOLD
    ),
    "slow_db": lambda metrics, abnormal: (
        "latency" in abnormal and metrics.get("errors", 0) == 0
        and metrics.get("in_flight", 0) < IN_FLIGHT_FLOOD_THRESHOLD
    ),
    "bad_update": lambda metrics, abnormal: metrics.get("errors", 0) > 0,
}


def compute(guess, metrics: dict, abnormal_metrics: list, sandbox_passed: bool, seen_before: bool) -> int:
    score = 0
    abnormal_names = {m["metric"] for m in abnormal_metrics}
    check = _EXPECTED_PATTERN.get(guess)
    if check and check(metrics, abnormal_names):
        score += 40
    if sandbox_passed:
        score += 40
    if seen_before:
        score += 20
    return score


def demo():
    assert compute("memory_leak", {"errors": 0}, [{"metric": "memory"}], True, True) == 100
    assert compute("bad_update", {"errors": 0}, [{"metric": "latency"}], True, False) == 40
    assert compute("slow_db", {"errors": 0, "in_flight": 1}, [{"metric": "latency"}], False, False) == 40
    assert compute("traffic_flood", {"errors": 0, "in_flight": 12}, [{"metric": "latency"}], False, False) == 40
    assert compute("traffic_flood", {"errors": 0, "in_flight": 1}, [{"metric": "latency"}], False, False) == 0
    assert compute("bad_update", {"errors": 2}, [{"metric": "latency"}], True, True) == 100
    assert compute(None, {}, [], False, False) == 0
    print("trust.py self-check passed")


if __name__ == "__main__":
    demo()
