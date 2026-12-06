"""MyElectricalData V2 gateway (Enedis Data Connect) LinkySource.

MED V1 data routes answer 404 for every call since 2026-11-25: Kelvin reads Linky through the V2
gateway only. Shapes below come from the V2 gateway source (Dec 2026); docs/linky-notes.md holds
what has been verified on real data.
"""

from __future__ import annotations

import dataclasses
import json
import logging
import math
import re
import time
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from kelvin.grid.client import user_agent
from kelvin.linky.models import (
    AccessStatus,
    Contract,
    CurvePoint,
    DailyReading,
    LinkyAuthError,
    LinkyError,
    LinkyNetworkError,
    LinkyThrottled,
    check_curve_span,
    day_bounds,
)

MED_BASE_URL = "https://www.v2.myelectricaldata.fr/api"
# Without this header the gateway serves its deprecated v5 shape.
MED_FORMAT = "2026"
# From the gateway source (adapters/enedis.py, shift_points_to_interval_start): a load-curve
# point is dated at the START of its interval (Enedis itself dates the end). To verify on real
# data; flip it if a real day's first point turns out to be 00:30.
V2_CURVE_DATE_IS_START = True
# A year of daily readings or a week of load curve is some tens of kB: anything near this is
# not an answer, and is not read to its end (as grid/client.py and weather/client.py do).
MAX_BYTES = 2_000_000
THROTTLED_CODES = frozenset({"RATE_LIMIT_EXCEEDED", "ENEDIS_RATE_LIMITED"})
AUTH_CODES = frozenset({"ACCESS_DENIED"})

log = logging.getLogger(__name__)

# httpx logs request URLs at INFO, and MED URLs carry the PDL: keep those lines out of the logs.
logging.getLogger("httpx").setLevel(logging.WARNING)

_OFFPEAK = re.compile(r"(\d{1,2})\s*[Hh:]\s*(\d{2})\s*-\s*(\d{1,2})\s*[Hh:]\s*(\d{2})")
_KVA = re.compile(r"\s*(\d+)")
_STEP = re.compile(r"PT(\d+)([MH])")
_CODE = re.compile(r"[A-Z][A-Z0-9_]{0,63}")
_ENERGY = {"Wh": 1.0, "kWh": 1000.0}
_POWER = {"W": 1.0, "kW": 1000.0}


def parse_offpeak(text: Any) -> tuple[tuple[str, str], ...]:
    """'HC (22H00-6H00;12H30-14H30)', '22h00-06h00' or '22:00-06:00' → (('22:00', '06:00'), …).
    A dict (one entry per period) reads each of its texts. Repeated ranges count once."""
    if isinstance(text, dict):
        text = ";".join(str(v) for v in text.values() if v)
    if not text:
        return ()
    out: list[tuple[str, str]] = []
    for a, b, c, d in _OFFPEAK.findall(str(text)):
        rng = (f"{int(a):02d}:{b}", f"{int(c):02d}:{d}")
        if rng not in out:
            out.append(rng)
    return tuple(out)


def parse_kva(value: Any) -> int | None:
    """'12 kVA', 12, '12' or {'value': '12', 'unit': 'kVA'} → 12."""
    if isinstance(value, dict):
        value = value.get("value")
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(value) if math.isfinite(value) else None
    m = _KVA.match(str(value or ""))
    return int(m[1]) if m else None


def parse_iso_epoch(text: Any) -> float | None:
    """An ISO time ('2026-12-07T06:00:00Z', '…+01:00') → epoch seconds; naive reads as UTC."""
    if not isinstance(text, str) or not text.strip():
        return None
    try:
        dt = datetime.fromisoformat(text.strip())
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return dt.timestamp()


def _consumption(payload: Any) -> tuple[dict[str, Any] | None, str | None]:
    """The `CONS` grandeur of a 2026 measure (or of a list of them, points joined) and the
    measure's step. No CONS grandeur: (None, step)."""
    measures = payload if isinstance(payload, list) else [payload]
    found: dict[str, Any] | None = None
    step: str | None = None
    for m in measures:
        if not isinstance(m, dict) or not isinstance(m.get("grandeur"), list):
            raise LinkyError("unexpected payload")
        step = step or (m.get("pas") if isinstance(m.get("pas"), str) else None)
        for g in m["grandeur"]:
            if not isinstance(g, dict):
                raise LinkyError("unexpected payload")
            if g.get("grandeurMetier") != "CONS":
                continue
            points = g.get("points", [])
            if not isinstance(points, list):
                raise LinkyError("unexpected payload")
            if found is None:
                found = {"unite": g.get("unite"), "points": list(points)}
            else:
                found["points"].extend(points)
    return found, step


def _value(item: Any) -> float | None:
    raw = item["v"]
    if raw in (None, ""):
        return None
    value = float(raw)
    if not math.isfinite(value) or value < 0:  # consumption is never negative
        raise ValueError("not a reading")
    return value


def parse_daily(payload: Any) -> list[DailyReading]:
    """Daily consumption, 2026 measure format: Wh per local day."""
    cons, _ = _consumption(payload)
    if cons is None:
        return []
    factor = _ENERGY.get(cons["unite"] or "Wh")
    if factor is None:
        raise LinkyError("unexpected payload")
    out: list[DailyReading] = []
    try:
        for item in cons["points"]:
            value = _value(item)
            if value is not None:
                out.append(
                    DailyReading(date.fromisoformat(str(item["d"])[:10]), round(value * factor))
                )
    except (KeyError, ValueError, TypeError, AttributeError, OverflowError):
        raise LinkyError("unexpected payload") from None
    return out


def _minutes(text: Any, default: Any) -> int:
    m = _STEP.fullmatch(str(text or default or ""))
    if not m:
        return 30
    return int(m[1]) * (60 if m[2] == "H" else 1)


def _local_ts(text: str, tz: ZoneInfo, after: int | None) -> int:
    """Epoch seconds of an Enedis timestamp. Naive local times repeat in the autumn DST hour:
    the occurrence that comes after `after` (fold=1) is the right one."""
    dt = datetime.fromisoformat(text.strip().replace(" ", "T"))
    if dt.tzinfo is not None:
        return int(dt.timestamp())
    first = int(dt.replace(tzinfo=tz, fold=0).timestamp())
    if after is not None and first <= after:
        second = int(dt.replace(tzinfo=tz, fold=1).timestamp())
        if second > after:
            return second
    return first


def parse_curve(
    payload: Any, tz: ZoneInfo, *, date_is_start: bool = V2_CURVE_DATE_IS_START
) -> list[CurvePoint]:
    """Load curve, 2026 measure format: mean W per interval (`p`, PT30M by default)."""
    cons, step = _consumption(payload)
    if cons is None:
        return []
    unit = cons["unite"] or "W"
    if unit not in _POWER and unit not in _ENERGY:
        raise LinkyError("unexpected payload")
    points: list[CurvePoint] = []
    last: int | None = None
    try:
        for item in cons["points"]:
            value = _value(item)
            if value is None:
                continue
            minutes = _minutes(item.get("p"), step)
            stamp = _local_ts(str(item["d"]), tz, last)
            last = stamp
            if unit in _POWER:
                wh = value * _POWER[unit] * minutes / 60
            else:
                wh = value * _ENERGY[unit]
            start = stamp if date_is_start else stamp - minutes * 60
            points.append(CurvePoint(start, minutes, round(wh, 3)))
    except (KeyError, ValueError, TypeError, AttributeError, OverflowError):
        raise LinkyError("unexpected payload") from None
    return points


def _pick_contract(situations: list[Any]) -> dict[str, Any]:
    """With self-consumption there are two contracts: the consumption one (not GRD-A, segment
    not P…), else the first with a power, else the first."""
    rows = [s for s in situations if isinstance(s, dict)]
    if not rows:
        return {}
    for s in rows:
        kind = str(s.get("contract_type") or "")
        segment = str(s.get("segment") or "")
        if "GRD-A" not in kind.upper() and not segment.upper().startswith("P"):
            return s
    for s in rows:
        if parse_kva(s.get("subscribed_power")) is not None:
            return s
    return rows[0]


def parse_contract(payload: Any) -> Contract:
    """The gateway's aggregated contract (`/enedis/contract/{pdl}`)."""
    if not isinstance(payload, dict):
        raise LinkyError("unexpected contract payload")
    try:
        situations = payload.get("situation_contrat")
        if isinstance(situations, dict):
            situations = [situations]
        c = _pick_contract(situations if isinstance(situations, list) else [])
        synthese = payload.get("synthese_contrat") or {}
        act = synthese.get("consumption_last_activation_date")
        relais = ((payload.get("comptage") or {}).get("relais")) or {}
        tariff = c.get("distribution_tariff")
        return Contract(
            kva=parse_kva(c.get("subscribed_power")),
            offpeak=parse_offpeak(relais.get("plageHeuresCreuses")),
            activation_date=date.fromisoformat(str(act)[:10]) if act else None,
            tariff_code=str(tariff) if tariff else None,
        )
    except (ValueError, TypeError, AttributeError):
        raise LinkyError("unexpected contract payload") from None


def _safe_code(code: Any) -> str:
    """An error code from the gateway, only when it looks like one (never free text)."""
    return code if isinstance(code, str) and _CODE.fullmatch(code) else "unknown"


class MedSource:
    """The V2 gateway: `Authorization: Bearer <client_secret>`, envelope answers
    `{success, data, error}`, PDL in the path, end-exclusive dates, the gateway's cache always."""

    def __init__(
        self,
        prm: str,
        token: str,
        *,
        base_url: str = MED_BASE_URL,
        tz: str = "Europe/Paris",
        client: httpx.AsyncClient | None = None,
        wall: Callable[[], float] = time.time,
    ) -> None:
        self._prm = prm
        self._wall = wall
        self._token = token
        self._tz = ZoneInfo(tz)
        self._client = client or httpx.AsyncClient(base_url=base_url, timeout=60.0)
        # This PDL's /pdl entry, as the last read gave it: its off-peak hours stand in for a
        # contract whose `comptage` is null (the gateway has no access to Enedis' comptage).
        self._pdl_entry: dict[str, Any] | None = None

    def __repr__(self) -> str:
        return "MedSource(<hidden>)"

    async def _get(self, path: str, params: dict[str, str] | None = None) -> Any:
        """The envelope's `data`, or the mapped exception. No message carries the PDL or token."""
        failure: str | None = None
        status = 0
        raw = b""
        retry_header: str | None = None
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/json",
            "X-MED-Format": MED_FORMAT,
            "User-Agent": user_agent(),
        }
        try:
            async with self._client.stream("GET", f"/{path}", params=params, headers=headers) as r:
                status = r.status_code
                retry_header = r.headers.get("retry-after")
                async for chunk in r.aiter_bytes():
                    raw += chunk
                    if len(raw) > MAX_BYTES:
                        failure = "too large"
                        break
        except httpx.HTTPError as e:
            failure = type(e).__name__
        if failure == "too large":
            raise LinkyError("response too large")
        if failure is not None:
            # Raised outside the except block: neither __cause__ nor __context__ may hold the
            # httpx error, whose repr carries the URL, hence the PDL.
            raise LinkyNetworkError(f"network error: {failure}")
        try:
            # Infinity/NaN read as None; deep nesting is an unexpected payload too.
            body = json.loads(raw, parse_constant=lambda _: None) if raw else None
        except (ValueError, RecursionError):
            body = None  # a proxy's HTML 502/504 page, or junk
        error = body.get("error") if isinstance(body, dict) else None
        error = error if isinstance(error, dict) else {}
        if status in (401, 403):
            raise LinkyAuthError(f"HTTP {status}")
        if status == 429:
            retry_at = None
            if retry_header and retry_header.strip().isdigit():
                retry_at = self._wall() + int(retry_header.strip())
            raise LinkyThrottled(retry_at or parse_iso_epoch(error.get("retry_at")))
        if isinstance(body, dict) and body.get("success") is False:
            code = _safe_code(error.get("code"))
            if code in THROTTLED_CODES:
                raise LinkyThrottled(parse_iso_epoch(error.get("retry_at")))
            if code in AUTH_CODES:
                raise LinkyAuthError(f"MED {code}")
            raise LinkyError(f"MED {code}" if status < 400 else f"HTTP {status} MED {code}")
        if status >= 400:
            raise LinkyError(f"HTTP {status}")
        if not isinstance(body, dict) or body.get("success") is not True:
            raise LinkyError("unexpected payload")
        # success with error.code PARTIAL_DATA: `data` is real data, used as is.
        return body.get("data")

    def _range(self, start: date, end: date) -> dict[str, str]:
        return {"start": start.isoformat(), "end": end.isoformat(), "use_cache": "true"}

    async def check(self) -> AccessStatus:
        """The PDL must be one of the account's. V2 exposes no consent date."""
        data = await self._get("pdl")
        if not isinstance(data, list):
            raise LinkyError("unexpected payload")
        self._pdl_entry = next(
            (p for p in data if isinstance(p, dict) and p.get("usage_point_id") == self._prm), None
        )
        valid = self._pdl_entry is not None
        return AccessStatus(valid=valid, consent_expires=None, quota_reached=False, banned=False)

    async def fetch_contract(self, spend: Callable[[], bool] | None = None) -> Contract:
        """The contract; with no off-peak hours in it, those of the account's /pdl entry: the
        one `check` read, else one more call, made only when `spend` (the MED budget) allows."""
        data = await self._get(f"enedis/contract/{self._prm}")
        if data is None:
            raise LinkyError("no contract")
        contract = parse_contract(data)
        if contract.offpeak:
            return contract
        if self._pdl_entry is None and spend is not None and spend():
            try:
                await self.check()
            except LinkyError as e:  # the contract stands without the hours
                log.warning("linky /pdl read failed: %s", type(e).__name__)
        hours = parse_offpeak((self._pdl_entry or {}).get("offpeak_hours"))
        return dataclasses.replace(contract, offpeak=hours) if hours else contract

    async def fetch_daily(self, start: date, end: date) -> list[DailyReading]:
        if end <= start:
            return []
        data = await self._get(f"enedis/consumption/daily/{self._prm}", self._range(start, end))
        if data is None:
            return []
        # MED has answered a not-yet-published day with the previous day's reading (V1,
        # docs/linky-notes.md): keep only the days that were asked for.
        return [r for r in parse_daily(data) if start <= r.day < end]

    async def fetch_curve(self, start: date, end: date) -> list[CurvePoint]:
        check_curve_span(start, end)
        if end <= start:
            return []
        data = await self._get(f"enedis/consumption/detail/{self._prm}", self._range(start, end))
        if data is None:
            return []
        lo, hi = day_bounds(start, self._tz)[0], day_bounds(end, self._tz)[0]
        # Same shifted-window defence as daily: keep intervals starting in [start, end).
        return [p for p in parse_curve(data, self._tz) if lo <= p.ts < hi]

    async def aclose(self) -> None:
        await self._client.aclose()
