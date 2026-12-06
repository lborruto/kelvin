"""MANUAL, against your own Linky: capture MyElectricalData V2 response shapes.

Reads MED_TOKEN (the V2 account's API secret) and MED_PRM from the environment (a repo-root .env,
never committed). Makes 4 calls (`use_cache=true`: the gateway's 1000/day quota). Writes
backend/captures/med/*.json (gitignored) with the PDL replaced, and refuses to write a file that
still contains the PDL or the secret. The values are still your household's consumption: copy
shapes into tests/fixtures/med by hand with synthetic values, never these files.

    cd backend && set -a && . ../.env && set +a && uv run python scripts/med_capture.py

What to read in the summary (docs/linky-notes.md, V2): the curve's first point of a day should be
dated 00:00:00 (the gateway dates the interval START; kelvin.linky.med.V2_CURVE_DATE_IS_START),
each point should carry `p` (PT30M), and the daily sum should match the curve's Wh.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import httpx

BASE = "https://www.v2.myelectricaldata.fr/api"
OUT = Path(__file__).resolve().parents[1] / "captures" / "med"
FAKE_PRM = "12345678901234"


def scrub(value: Any, real: str) -> Any:
    if isinstance(value, dict):
        return {k: scrub(v, real) for k, v in value.items()}
    if isinstance(value, list):
        return [scrub(v, real) for v in value]
    if isinstance(value, str):
        return value.replace(real, FAKE_PRM)
    return value


def summary(body: Any) -> str:
    if not isinstance(body, dict):
        return json.dumps(body, ensure_ascii=False)[:300]
    head = f"success={body.get('success')} error={body.get('error')}"
    data = body.get("data")
    measures = data if isinstance(data, list) else [data]
    for m in measures:
        if not isinstance(m, dict) or not isinstance(m.get("grandeur"), list):
            continue
        for g in m["grandeur"]:
            pts = g.get("points") or []
            if not pts:
                return f"{head} · {g.get('grandeurMetier')}: 0 points"
            return (
                f"{head} · {g.get('grandeurMetier')} unit={g.get('unite')} pas={m.get('pas')} "
                f"{len(pts)} points, first={pts[0]} last={pts[-1]}"
            )
    return f"{head} · {json.dumps(data, ensure_ascii=False)[:300]}"


async def main() -> int:
    token = os.environ.get("MED_TOKEN", "")
    prm = os.environ.get("MED_PRM", "")
    if not token or not prm:
        print("MED_TOKEN (V2 API secret) and MED_PRM must be set (repo-root .env)")
        return 2
    today = date.today()
    rng = lambda days: {  # noqa: E731
        "start": str(today - timedelta(days=days)),
        "end": str(today),
        "use_cache": "true",
    }
    calls = [
        ("pdl", "pdl", None),
        ("contract", f"enedis/contract/{prm}", None),
        ("daily", f"enedis/consumption/daily/{prm}", rng(8)),
        ("curve", f"enedis/consumption/detail/{prm}", rng(2)),
    ]
    OUT.mkdir(parents=True, exist_ok=True)
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json",
        "X-MED-Format": "2026",
        "User-Agent": "Kelvin-capture",
    }
    async with httpx.AsyncClient(base_url=BASE, timeout=60, headers=headers) as client:
        for name, path, params in calls:
            r = await client.get(f"/{path}", params=params)
            try:
                body = r.json()
            except ValueError:
                body = {"_text": r.text[:2000]}
            record = {
                "status": r.status_code,
                "request": path.replace(prm, FAKE_PRM),
                "params": params,
                "body": scrub(body, prm),
            }
            text = json.dumps(record, ensure_ascii=False, indent=2)
            if prm in text or token in text:
                print(f"{name}: a secret survived scrubbing; NOT written")
                return 1
            (OUT / f"v2_{name}.json").write_text(text + "\n")
            print(f"{name}: HTTP {r.status_code} · {summary(record['body'])}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
