"""Opens a real PR on the analyzed demo repo, documenting the fix Sentinel
just verified. Most scenarios here are infrastructure actions (restart,
scale, rollback) with no shop-app source diff to commit, so what's pushed is
an honest incident report, not a fabricated code fix.

Needs GITHUB_TOKEN (a PAT with Contents + Pull-requests write access to
GITHUB_REPO) in sentinel/.env. Without one, open_incident_pr just returns
None — a demo with no token configured keeps working, with no PR link shown.
"""
import base64
import time

import requests

import config
from fixes import FIXES

API = "https://api.github.com"


def _headers() -> dict:
    return {"Authorization": f"Bearer {config.GITHUB_TOKEN}", "Accept": "application/vnd.github+json"}


def _report(incident: dict, scenario: str) -> str:
    diagnosis = incident.get("diagnosis") or {}
    sandbox = incident.get("sandbox_result") or {}
    fix = FIXES.get(scenario, {}).get("label", "automatic mitigation")
    before = incident.get("_before_metrics") or {}
    after = incident.get("_after_metrics") or {}
    ttr = incident.get("_resolved_at", 0) - incident.get("_started_at", 0)
    return (
        f"# Sentinel incident report: {scenario}\n\n"
        f"**Evidence:** {diagnosis.get('evidence', 'n/a')}\n\n"
        f"**Confidence:** {diagnosis.get('confidence', 'n/a')}% · **Trust score:** {incident.get('trust_score', 'n/a')}/100\n\n"
        f"**Fix applied:** {fix}\n\n"
        f"**Sandbox result:** before `{sandbox.get('before')}` → after `{sandbox.get('after')}`\n\n"
        f"**Live metrics:** before `{before}` → after `{after}`\n\n"
        f"**Time to resolve:** {ttr:.1f}s\n\n"
        "_Opened automatically by Shadow Sentinel after the swap was verified healthy._\n"
    )


def open_incident_pr(incident: dict) -> str | None:
    if not config.GITHUB_TOKEN or not config.GITHUB_REPO:
        return None
    scenario = incident.get("scenario") or "incident"
    headers = _headers()
    repo = f"{API}/repos/{config.GITHUB_REPO}"
    try:
        default_branch = requests.get(repo, headers=headers, timeout=10).json()["default_branch"]
        base_sha = requests.get(f"{repo}/git/ref/heads/{default_branch}", headers=headers, timeout=10).json()["object"]["sha"]

        stamp = int(time.time())
        branch = f"sentinel/{scenario}-{stamp}"
        requests.post(f"{repo}/git/refs", headers=headers, timeout=10,
                      json={"ref": f"refs/heads/{branch}", "sha": base_sha}).raise_for_status()

        body = _report(incident, scenario)
        requests.put(f"{repo}/contents/sentinel-reports/{scenario}-{stamp}.md", headers=headers, timeout=10,
                     json={"message": f"Sentinel: mitigated {scenario}",
                           "content": base64.b64encode(body.encode()).decode(), "branch": branch}).raise_for_status()

        pr = requests.post(f"{repo}/pulls", headers=headers, timeout=10,
                            json={"title": f"Sentinel: mitigated {scenario}", "head": branch, "base": default_branch, "body": body})
        pr.raise_for_status()
        return pr.json()["html_url"]
    except (requests.RequestException, KeyError):
        return None
