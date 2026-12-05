"""Tiny supervisor for the Sentinel brain: restarts brain.py if it crashes.

The brain runs as a plain process, not in Docker (see final_sentinal.md §8
point 5), so this loop IS the watchdog mechanism — there's no Docker restart
policy to lean on. Run this instead of `python brain.py` directly.
See final_sentinal.md §5 #1.
"""
import subprocess
import sys
import time

BRAIN_CMD = [sys.executable, "brain.py"]
RESTART_DELAY_SECONDS = 2


def main() -> None:
    try:
        while True:
            print("watchdog: starting brain.py", flush=True)
            proc = subprocess.run(BRAIN_CMD)
            print(f"watchdog: brain.py exited (code {proc.returncode}), "
                  f"restarting in {RESTART_DELAY_SECONDS}s", flush=True)
            time.sleep(RESTART_DELAY_SECONDS)
    except KeyboardInterrupt:
        print("watchdog: stopping (Ctrl+C)", flush=True)


if __name__ == "__main__":
    main()
