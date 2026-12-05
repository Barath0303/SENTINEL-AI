"""The fixed, pre-written catalogue of fixes the AI picks from. It never
writes or runs new code — see final_sentinal.md §2/§2b #1. Keys are the
scenario labels the diagnosis prompt is told to choose between.
"""

FIXES = {
    "memory_leak": {
        "action": "restart_green",
        "label": "temporary mitigation: restart with a memory cap",  # §2a #7 — honest, not a real fix
    },
    "traffic_flood": {
        "action": "scale_green",
        "label": "add a second container to the pool",  # §2a #8
    },
    "slow_db": {
        "action": "restart_db",
        "label": "restart the database dependency",  # a real fix, not a shop-app swap — see sandbox.py
    },
    "bad_update": {
        "action": "rollback_v1",
        "label": "rollback to v1-good",  # §4
    },
}
