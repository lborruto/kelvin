"""Daily MyElectricalData sync (spec §3.5): 08:17 with a 14:17 retry (and 30 min after a gateway
error), resumable backfill, a budget far below MED V2's 1000 calls/day, and throttles honoured.

After the 30-day curve window, spare budget extends the curve backwards to the contract start,
at most CURVE_EXTRA_CHUNKS_PER_DAY chunks per local day, queued last so they only use spare calls.

Every MyElectricalData call Kelvin makes — Linky, the monthly contract re-read and the grid's
public Tempo and EcoWatt endpoints — is counted here, in one ledger of at most `DAILY_BUDGET`
calls a Paris day (owner rule: never more than 10 of MED's 50). The grid takes at most
`GRID_DAILY_MAX`; Linky's `backfill` requests stop while the grid still has calls planned today
(`reserve`); `essential` requests — the newest Linky days and the monthly contract — go first.
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import logging
import re
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from datetime import date, datetime, timedelta
from datetime import time as dtime
from typing import Any, Literal
from zoneinfo import ZoneInfo

from kelvin.errors import french
from kelvin.linky.models import (
    Contract,
    LinkyAuthError,
    LinkyError,
    LinkyNetworkError,
    LinkySource,
    LinkyThrottled,
)
from kelvin.linky.store import LinkyStore
from kelvin.recorder.db import Database

log = logging.getLogger(__name__)

DAILY_BACKFILL_DAYS = 365
CURVE_BACKFILL_DAYS = 30
CURVE_CHUNK_DAYS = 7
CURVE_EXTRA_CHUNKS_PER_DAY = 2  # older curve chunks per local day, toward the contract start
CURVE_HISTORY_DAYS = 730  # Enedis keeps about two years of load curve
DAILY_CHUNK_DAYS = 365
GIVE_UP_AFTER = 3  # tries before an old missing day is left alone
ALWAYS_RETRY_DAYS = 3  # the newest days are retried whatever (Enedis publishes D-1 late)
TRIES_HORIZON_DAYS = DAILY_BACKFILL_DAYS + 30  # try counters kept at least this far back
DAILY_BUDGET = 30  # calls per local day, every call included (MED V2 allows 1000 with its cache)
GRID_DAILY_MAX = 4  # Tempo and EcoWatt calls a Paris day, inside DAILY_BUDGET
Kind = Literal["essential", "backfill", "grid"]
# Off the hour: MED's gateway answers 503/504 or nothing when every client syncs on the hour.
RUN_AT = (dtime(8, 17), dtime(14, 17))
THROTTLE_FALLBACK_S = 3600
ERROR_RETRY_S = 1800  # after a gateway error (not a throttle), the next try
ERROR_RETRIES_PER_DAY = 4  # then back to the fixed runs; the budget bounds them too
STATE_KEY = "linky_sync"

# The status message of each failed state: its error code (French text in kelvin/errors.py).
MESSAGE_CODES = {
    "auth": "linky_status_auth",
    "quota": "linky_status_quota",
    "error": "linky_status_error",
}


# MedSource's own messages: an HTTP status, MED's error code, a network error's type. Anything
# else (a message that could quote a URL, hence the PDL) is logged as its type only.
_SAFE_REASON = re.compile(
    r"(HTTP \d{3}( MED [A-Z][A-Z0-9_]{0,63})?|MED [A-Z][A-Z0-9_]{0,63}"
    r"|network error: [A-Za-z]{1,40}|unexpected payload|no contract|response too large)"
)


def _reason(e: Exception) -> str:
    """The error's type, with MedSource's message when it is one of the known safe shapes."""
    msg = str(e)
    return f"{type(e).__name__} ({msg})" if _SAFE_REASON.fullmatch(msg) else type(e).__name__


class BudgetExceeded(LinkyError):
    """Kelvin's own daily call budget is spent."""


@dataclass(frozen=True)
class Request:
    kind: Literal["daily", "curve", "contract"]
    start: date
    end: date  # exclusive


TRIES_VERSION = 2


@dataclass
class SyncState:
    last_ok_at: float | None = None
    error: str | None = None  # "auth" | "throttled" | "quota" | "error"
    retry_at: float | None = None
    error_retry_at: float | None = None  # a sooner try after a gateway error (not a throttle)
    error_retry_day: str | None = None
    error_retries: int = 0  # error retries scheduled on `error_retry_day`
    calls_day: str | None = None
    calls: int = 0
    extra_day: str | None = None  # local day of the `extra` counter
    extra: int = 0  # extra curve chunks (older than the 30-day window) fetched that day
    grid_calls: int = 0  # grid calls (Tempo, EcoWatt) on `calls_day`, inside `calls`
    contract_month: str | None = None  # "YYYY-MM" of the last contract read
    tries: dict[str, int] = field(default_factory=dict)  # "curve:2026-10-12" → failed tries
    not_before: str | None = None  # contract activation: Enedis has nothing earlier
    consent_expires: str | None = None
    token_fp: str | None = None  # SHA-256 of the token in use, never the token itself
    # 2: tries counted before an Enedis 404 page was an error (it read as "no data") are void.
    tries_v: int = TRIES_VERSION


def _runs(days: list[date]) -> list[list[date]]:
    runs: list[list[date]] = []
    for d in sorted(days):
        if runs and (d - runs[-1][-1]).days == 1:
            runs[-1].append(d)
        else:
            runs.append([d])
    return runs


def _chunks_newest_first(run: list[date], n: int) -> list[list[date]]:
    return [run[max(0, i - n) : i] for i in range(len(run), 0, -n)]


def _curve_requests(missing: list[date]) -> list[Request]:
    """Missing days as ≤ 7-day curve requests, newest first."""
    return [
        Request("curve", chunk[0], chunk[-1] + timedelta(days=1))
        for run in reversed(_runs(missing))
        for chunk in _chunks_newest_first(run, CURVE_CHUNK_DAYS)
    ]


def _days(first: date, last: date) -> list[date]:
    return [first + timedelta(days=i) for i in range((last - first).days + 1)]


class LinkySync:
    def __init__(
        self,
        store: LinkyStore,
        db: Database,
        source: LinkySource | None,
        *,
        tz: str = "Europe/Paris",
        wall: Callable[[], float] = time.time,
        budget: int = DAILY_BUDGET,
    ) -> None:
        self.store = store
        self.db = db
        self.source = source
        self.tz = ZoneInfo(tz)
        self.wall = wall
        self.budget = budget
        self.state = self._load()
        self._wake = asyncio.Event()
        # Grid calls still planned today: Linky's backfill leaves them room (set by the runtime).
        self.reserve: Callable[[], int] = lambda: 0
        # When set, the contract is re-read once a month (spec §2.2 `hc_changed`).
        self.on_contract: Callable[[Contract], None] | None = None

    def _load(self) -> SyncState:
        raw = self.db.get_setting(STATE_KEY) or {}
        known = SyncState.__dataclass_fields__
        state = SyncState(**{k: v for k, v in raw.items() if k in known})
        if raw and raw.get("tries_v", 1) < TRIES_VERSION:
            # An outage read as "no data" gave real days up: re-arm every hole, once.
            state.tries = {}
            state.tries_v = TRIES_VERSION
            self.db.set_setting(STATE_KEY, asdict(state))
        return state

    def _save(self) -> None:
        self.db.set_setting(STATE_KEY, asdict(self.state))

    def today(self) -> date:
        return datetime.fromtimestamp(self.wall(), self.tz).date()

    def _not_before(self) -> date | None:
        return date.fromisoformat(self.state.not_before) if self.state.not_before else None

    def set_source(
        self,
        source: LinkySource | None,
        *,
        not_before: date | None = None,
        consent_expires: str | None = None,
    ) -> None:
        self.source = source
        # An Enedis retry time still ahead is kept (a new PDL was forgotten first): saving
        # Réglages while throttled must not fire a request Enedis would refuse again.
        # Tries are kept too: a new token does not re-arm given-up holes.
        st = self.state
        throttled = st.retry_at is not None and self.wall() < st.retry_at
        st.error = "throttled" if throttled else None
        if not throttled:
            st.retry_at = None
        if not_before is not None:
            self.state.not_before = not_before.isoformat()
        # The access check that came with this source is the truth: MED V2 exposes no consent
        # date, so a date stored from V1 must not linger (nor drive the consent alert).
        self.state.consent_expires = consent_expires
        self._save()
        self.wake()

    def use_token(self, token: str) -> None:
        """Record the token in use. A stored "auth" error belongs to the token it was raised
        for: another token (MED_TOKEN changed, then a restart) clears it."""
        fp = hashlib.sha256(token.encode()).hexdigest()
        if self.state.token_fp == fp:
            return
        if self.state.error == "auth":
            self.state.error = None
        self.state.token_fp = fp
        self._save()

    def forget(self) -> None:
        """Drop what belongs to the previous PDL (tries, contract start, consent, last sync).
        The day's call counters stay: the budget is per Kelvin, not per PDL."""
        st = self.state
        self.state = SyncState(
            calls_day=st.calls_day,
            calls=st.calls,
            extra_day=st.extra_day,
            extra=st.extra,
            grid_calls=st.grid_calls,
        )
        self._save()

    def mark_contract_read(self, today: date) -> None:
        """A contract read made outside `run_once` (configure, prefill) is this month's read."""
        self.state.contract_month = today.strftime("%Y-%m")
        self._save()

    def set_not_before(self, day: date | None) -> None:
        self.state.not_before = day.isoformat() if day else None
        self._save()

    def calls_today(self) -> int:
        return self.state.calls if self.state.calls_day == self.today().isoformat() else 0

    def spend(self, today: date | None = None, *, kind: Kind = "essential", keep: int = 0) -> bool:
        """Count one MED call in today's ledger, or refuse it: the day's budget is spent, the
        grid has had its share, or a backfill would eat the grid calls still planned today.
        `keep`: grid calls this grid call leaves in the grid's share for others (EcoWatt keeps
        the calls Tempo still has planned today, so its retries never cost tomorrow's colour)."""
        day = (today or self.today()).isoformat()
        st = self.state
        if st.calls_day != day:
            st.calls_day, st.calls, st.grid_calls = day, 0, 0
        if st.calls >= self.budget:
            return False
        if kind == "grid" and st.grid_calls >= GRID_DAILY_MAX - max(0, keep):
            return False
        if kind == "backfill" and st.calls >= self.budget - max(0, self.reserve()):
            return False
        st.calls += 1
        if kind == "grid":
            st.grid_calls += 1
        self._save()
        return True

    def essential_ahead(self) -> int:
        """1 while a later sync run is still to come today (14:17 after the 08:17 one): the
        runtime adds it to `reserve`, so a morning backfill leaves the afternoon's retry of the
        newest days a call."""
        now = datetime.fromtimestamp(self.wall(), self.tz)
        return int(now.time() < RUN_AT[-1])

    def grid_calls_today(self) -> int:
        return self.state.grid_calls if self.state.calls_day == self.today().isoformat() else 0

    @staticmethod
    def priority(req: Request, today: date) -> Kind:
        """The newest days (and the contract) are essential; older curve chunks are backfill."""
        if req.kind == "curve" and req.end <= today - timedelta(days=ALWAYS_RETRY_DAYS):
            return "backfill"
        return "essential"

    def _with_contract(self, reqs: list[Request], today: date) -> list[Request]:
        month = today.strftime("%Y-%m")
        if self.on_contract is None or self.state.contract_month == month:
            return reqs
        essential = [r for r in reqs if self.priority(r, today) == "essential"]
        rest = [r for r in reqs if self.priority(r, today) != "essential"]
        return [*essential, Request("contract", today, today), *rest]

    def _extra_today(self, today: date) -> int:
        return self.state.extra if self.state.extra_day == today.isoformat() else 0

    def _charge_extra(self, today: date) -> None:
        self.state.extra = self._extra_today(today) + 1
        self.state.extra_day = today.isoformat()

    @staticmethod
    def _is_extra(req: Request, today: date) -> bool:
        """An extension chunk: entirely older than the 30-day curve window."""
        return req.kind == "curve" and req.end <= today - timedelta(days=CURVE_BACKFILL_DAYS)

    def _missing(self, kind: str, days: list[date], have: set[date], today: date) -> list[date]:
        out = []
        for d in days:
            if d in have:
                continue
            old = (today - d).days > ALWAYS_RETRY_DAYS
            if old and self.state.tries.get(f"{kind}:{d}", 0) >= GIVE_UP_AFTER:
                continue
            out.append(d)
        return out

    def _window(self, n: int, today: date) -> list[date]:
        last = today - timedelta(days=1)
        first = last - timedelta(days=n - 1)
        not_before = self._not_before()
        if not_before:
            first = max(first, not_before)
        return _days(first, last)

    def plan(self, today: date | None = None) -> list[Request]:
        today = today or self.today()
        reqs: list[Request] = []
        days = self._window(DAILY_BACKFILL_DAYS, today)
        if days:
            missing = self._missing("daily", days, set(self.store.daily(days[0], today)), today)
            start = missing[0] if missing else None
            while start is not None and start < today:
                end = min(start + timedelta(days=DAILY_CHUNK_DAYS), today)
                reqs.append(Request("daily", start, end))
                start = end
        days = self._window(CURVE_BACKFILL_DAYS, today)
        if days:
            have = self.store.complete_curve_days(days[0], today)
            reqs += _curve_requests(self._missing("curve", days, have, today))
        reqs += self._extra_requests(today)
        return reqs

    def _extra_requests(self, today: date) -> list[Request]:
        """Older curve chunks, from day −31 back to the contract start but never past the curve
        history Enedis keeps (or, start unknown, to the start of the daily window), newest first
        and at most the extra chunks left for today."""
        left = CURVE_EXTRA_CHUNKS_PER_DAY - self._extra_today(today)
        if left <= 0:
            return []
        newest = today - timedelta(days=CURVE_BACKFILL_DAYS + 1)
        not_before = self._not_before()
        if not_before:
            oldest = max(not_before, today - timedelta(days=CURVE_HISTORY_DAYS))
        else:
            oldest = today - timedelta(days=DAILY_BACKFILL_DAYS)
        if newest < oldest:
            return []
        have = self.store.complete_curve_days(oldest, newest + timedelta(days=1))
        return _curve_requests(self._missing("curve", _days(oldest, newest), have, today))[:left]

    def _have(self, req: Request) -> set[date]:
        if req.kind == "daily":
            return set(self.store.daily(req.start, req.end))
        return self.store.complete_curve_days(req.start, req.end)

    def _count_tries(self, req: Request, have: set[date], today: date) -> None:
        d = req.start
        while d < req.end:
            key = f"{req.kind}:{d}"
            if d in have:
                self.state.tries.pop(key, None)
            else:
                self.state.tries[key] = self.state.tries.get(key, 0) + 1
            d += timedelta(days=1)
        # Keep the counters back to the contract start, so a permanent hole near an old contract
        # start stays given up instead of being retried every day.
        horizon = today - timedelta(days=TRIES_HORIZON_DAYS)
        not_before = self._not_before()
        if not_before:
            horizon = min(horizon, not_before)
        cut = horizon.isoformat()
        self.state.tries = {k: v for k, v in self.state.tries.items() if k.split(":")[1] >= cut}

    async def run_once(self) -> int:
        if self.source is None or self.state.error == "auth":
            return 0
        now = self.wall()
        if self.state.retry_at is not None and now < self.state.retry_at:
            return 0
        if self.state.error_retry_at is not None and now < self.state.error_retry_at:
            return 0
        self.state.error_retry_at = None
        today = self.today()
        self.state.retry_at = None
        made = 0
        failed = False
        ok: set[str] = set()  # kinds with a request that succeeded in this run
        broken: list[Request] = []  # requests that failed with a plain LinkyError
        try:
            for req in self._with_contract(self.plan(today), today):
                extra = self._is_extra(req, today)
                if extra:
                    self._charge_extra(today)  # saved by spend(), with the call itself
                if not self.spend(today, kind=self.priority(req, today)):
                    if extra:
                        self.state.extra -= 1
                    self.state.error = "quota"
                    failed = True
                    break
                made += 1
                try:
                    if req.kind == "daily":
                        self.store.upsert_daily(await self.source.fetch_daily(req.start, req.end))
                    elif req.kind == "curve":
                        self.store.upsert_curve(await self.source.fetch_curve(req.start, req.end))
                    else:
                        kind = self.priority(req, today)
                        contract = await self.source.fetch_contract(
                            spend=lambda kind=kind: self.spend(today, kind=kind)
                        )
                        self.state.contract_month = today.strftime("%Y-%m")
                        if self.on_contract is not None:
                            self.on_contract(contract)
                except LinkyThrottled as e:
                    self.state.error = "throttled"
                    self.state.retry_at = (
                        e.retry_at if e.retry_at and e.retry_at > now else now + THROTTLE_FALLBACK_S
                    )
                    failed = True
                    break
                except LinkyAuthError:
                    self.state.error = "auth"
                    failed = True
                    break
                except LinkyNetworkError as e:
                    # MED cannot be reached: every other request would wait for its timeout and
                    # spend a call for nothing. The next run tries again; nothing is given up.
                    log.warning("linky %s sync failed: %s", req.kind, _reason(e))
                    self.state.error = "error"
                    failed = True
                    break
                except LinkyError as e:
                    # The type only: a message could quote a URL holding the PDL. The run goes on
                    # with the other requests.
                    log.warning("linky %s sync failed: %s", req.kind, _reason(e))
                    self.state.error = "error"
                    failed = True
                    broken.append(req)
                    continue
                ok.add(req.kind)
                if req.kind != "contract":
                    self._count_tries(req, self._have(req), today)
            # A failing request counts a try only when another request of the same kind
            # succeeded: then this request is the problem, and GIVE_UP_AFTER applies. In an
            # outage, or with one endpoint down, nothing is given up.
            for req in broken:
                if req.kind in ok and req.kind != "contract":
                    self._count_tries(req, self._have(req), today)
            if not failed:
                self.state.error = None
                self.state.last_ok_at = now
            elif self.state.error == "error":
                self._schedule_error_retry(now, today)
        finally:
            self._save()
        return made

    def _schedule_error_retry(self, now: float, today: date) -> None:
        """A gateway error (MED down, a 503, a timeout): try again in ERROR_RETRY_S rather than at
        the next fixed run, at most ERROR_RETRIES_PER_DAY times a day."""
        st = self.state
        day = today.isoformat()
        if st.error_retry_day != day:
            st.error_retry_day, st.error_retries = day, 0
        if st.error_retries >= ERROR_RETRIES_PER_DAY:
            return
        st.error_retries += 1
        st.error_retry_at = now + ERROR_RETRY_S

    def next_wake(self, now: float) -> float:
        today = datetime.fromtimestamp(now, self.tz).date()
        slots = [
            datetime.combine(today + timedelta(days=d), t, tzinfo=self.tz).timestamp()
            for d in (0, 1)
            for t in RUN_AT
        ]
        nxt = min(s for s in slots if s > now)
        if self.state.retry_at is not None and now < self.state.retry_at < nxt:
            nxt = self.state.retry_at
        if self.state.error_retry_at is not None and now < self.state.error_retry_at < nxt:
            nxt = self.state.error_retry_at
        return nxt

    def wake(self) -> None:
        self._wake.set()

    async def run(self) -> None:
        while True:
            self._wake.clear()
            try:
                await self.run_once()
            except Exception as e:  # never let one bad run kill the background task
                log.error("linky sync crashed: %s", type(e).__name__)
                self.state.error = "error"
                self._save()
            delay = max(1.0, self.next_wake(self.wall()) - self.wall())
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(self._wake.wait(), timeout=delay)

    def status(self) -> dict[str, Any]:
        st = self.state
        if self.source is None:
            state = "off"
        elif st.error:
            state = st.error
        elif st.last_ok_at is None:
            state = "never"
        else:
            state = "ok"
        if state == "throttled" and st.retry_at:
            when = datetime.fromtimestamp(st.retry_at, self.tz).strftime("%H:%M")
            message: str | None = french("linky_status_throttled", {"at": when})
        elif state in MESSAGE_CODES:
            message = french(MESSAGE_CODES[state], {})
        else:
            message = None
        last = self.store.last_day()
        return {
            "state": state,
            "message": message,
            "last_day": last.isoformat() if last else None,
            "last_ok_at": st.last_ok_at,
            "retry_at": st.retry_at,
            "calls_today": self.calls_today(),
            "grid_calls_today": self.grid_calls_today(),
            "budget": self.budget,
            "consent_expires": st.consent_expires,
        }
