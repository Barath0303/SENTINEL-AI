"""SQLite log of resolved incidents — each row doubles as the "recovery
report" the brief asks for (§3.6, final_sentinal.md §6 history panel)."""
import os
import sqlite3

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "results", "history.db")


def _connect():
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        """CREATE TABLE IF NOT EXISTS incidents (
            id INTEGER PRIMARY KEY,
            scenario TEXT,
            cause TEXT,
            fix TEXT,
            time_to_resolve REAL,
            resolved_at REAL
        )"""
    )
    return conn


def record(scenario: str, cause: str, fix: str, time_to_resolve: float, resolved_at: float) -> None:
    # id is the SQLite row's own autoincrement key, not the in-memory incident
    # id — that counter resets to 1 on every brain.py restart (watchdog makes
    # this routine) and previously collided with old rows, silently dropping
    # the insert inside the daemon thread with no visible error.
    with _connect() as conn:
        conn.execute(
            "INSERT INTO incidents (scenario, cause, fix, time_to_resolve, resolved_at) VALUES (?, ?, ?, ?, ?)",
            (scenario, cause, fix, time_to_resolve, resolved_at),
        )


def all_records() -> list[dict]:
    with _connect() as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM incidents ORDER BY resolved_at DESC").fetchall()
        return [dict(row) for row in rows]
