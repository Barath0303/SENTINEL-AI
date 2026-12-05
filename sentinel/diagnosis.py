"""AI diagnosis: Adaption Inference Stack primary, Claude fallback, Gemini
further fallback. The model only ever picks a key from fixes.FIXES — it
never writes or runs new code. See final_sentinal.md §2, §2b, §2a #5.
"""
import json
import re

import config
from fixes import FIXES

SECRET_PATTERNS = [
    re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"),  # emails
    re.compile(r"\b[A-Za-z0-9_-]{20,}\b"),  # long token-like strings (API keys etc.)
    re.compile(r"(?i)password\S*"),
]

SYSTEM_PROMPT = (
    "You are the diagnosis brain for an ops incident-response system. "
    "You will be given metrics, logs, and which metrics look abnormal. "
    f"You must pick exactly one scenario key from this fixed list: {list(FIXES.keys())}. "
    "You never write or suggest new code — only pick one of these keys. "
    "IMPORTANT: a slow dependency (slow_db) and a bad code deploy (bad_update) can produce "
    "the identical metric signature — elevated latency with normal CPU/memory. Metrics alone "
    "cannot tell them apart. The recent_logs field is the decisive evidence: if any log line "
    "reports an application-level error (a failed request, a broken query, a regression in "
    "the running code), that is bad_update, not slow_db, even if latency looks the same. Only "
    "pick slow_db when there is no such application error evidence in the logs. "
    "IMPORTANT: a traffic flood (traffic_flood) and a slow dependency (slow_db) also look alike "
    "at first glance — elevated latency, normal CPU/memory, no errors — but metrics.in_flight is "
    "the decisive signal between them: in_flight counts requests the app is currently handling "
    "at once. A high in_flight count (several times a normal baseline near 0-1) means the latency "
    "is caused by too many simultaneous requests queuing up — that is traffic_flood. A latency "
    "spike with in_flight still low/normal means the delay is inside one request (waiting on a "
    "downstream call) — that is slow_db. "
    'Respond with ONLY a JSON object: {"guess": "<one of the keys above>", '
    '"evidence": "<one sentence citing the actual metric/log evidence>", '
    '"confidence": <integer 0-100>}'
)


def mask_secrets(text: str) -> str:
    for pattern in SECRET_PATTERNS:
        text = pattern.sub("[REDACTED]", text)
    return text


def _build_input(snapshot: dict) -> str:
    masked_logs = [mask_secrets(line) for line in snapshot.get("logs", [])]
    payload = {
        "metrics": snapshot.get("metrics", {}),
        "abnormal_metrics": snapshot.get("abnormal_metrics", []),
        "recent_logs": masked_logs[-20:],
    }
    return mask_secrets(json.dumps(payload))


def _parse_response(text: str) -> dict:
    text = text.strip()
    if text.startswith("```"):
        text = text.strip("`").removeprefix("json").strip()
    data = json.loads(text)
    if data.get("guess") not in FIXES:
        raise ValueError(f"model picked an unknown scenario: {data.get('guess')}")
    return {
        "guess": data["guess"],
        "evidence": data.get("evidence", ""),
        "confidence": int(data.get("confidence", 0)),
    }


def _call_adaption(prompt: str) -> dict:
    from adaption import Adaption

    client = Adaption(api_key=config.ADAPTION_API_KEY)
    response = client.responses.create(
        model="qwen3.5-397b",
        instructions=SYSTEM_PROMPT,
        input=prompt,
    )
    return _parse_response(response.output_text)


def _call_claude(prompt: str) -> dict:
    import anthropic

    client = anthropic.Anthropic(api_key=config.CLAUDE_API_KEY)
    response = client.messages.create(
        model="claude-sonnet-5-5",
        max_tokens=300,
        temperature=0,
        system=SYSTEM_PROMPT,
        messages=[{"role": "user", "content": prompt}],
    )
    return _parse_response(response.content[0].text)


def _call_gemini(prompt: str) -> dict:
    import google.generativeai as genai

    genai.configure(api_key=config.GEMINI_API_KEY)
    model = genai.GenerativeModel("gemini-2.0-flash", system_instruction=SYSTEM_PROMPT)
    response = model.generate_content(prompt, generation_config={"temperature": 0})
    return _parse_response(response.text)


def diagnose(snapshot: dict) -> dict:
    """Try Adaption, then Claude, then Gemini. If all fail, return an honest
    'inconclusive' result rather than guessing — see §2 step 4."""
    prompt = _build_input(snapshot)
    providers = [("adaption", _call_adaption), ("claude", _call_claude), ("gemini", _call_gemini)]
    last_error = None
    for name, call in providers:
        try:
            result = call(prompt)
            result["provider"] = name
            return result
        except Exception as exc:  # noqa: BLE001 - any provider failure falls through to the next
            last_error = f"{name}: {exc}"
            continue
    return {
        "guess": None,
        "evidence": f"diagnosis inconclusive, all providers failed ({last_error})",
        "confidence": 0,
        "provider": "none",
    }
