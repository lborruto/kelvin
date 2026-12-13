"""The home's school zone and its calendar (opt-in: nothing is fetched until a zone is set).

The zone lives in the `school_holidays` setting; the calendar of every zone is stored in
`school_holidays` (schema v8) so a zone change needs no call. One job, `school_calendar`, reads
the source at most once every `REFRESH_DAYS` (the calendar is decreed years ahead and corrected
rarely) or when the stored periods no longer reach `HORIZON_DAYS` ahead.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from datetime import date, datetime, timedelta
from datetime import time as dtime
from typing import Any
from zoneinfo import ZoneInfo

from kelvin.errors import UserError
from kelvin.holidays.models import MAINLAND_ZONES, HolidayError, HolidaySource, Period
from kelvin.recorder.db import Database
from kelvin.scheduler import Job

SETTING = "school_holidays"
FETCHED_KEY = "school_holidays_fetched"
REFRESH_DAYS = 30
HORIZON_DAYS = 120
KEEP_PAST_DAYS = 400
JOB_TIMES = (dtime(5, 40),)
UPCOMING = 8


class HolidayService:
    def __init__(
        self,
        db: Database,
        source: HolidaySource,
        *,
        tz: str | ZoneInfo = "Europe/Paris",
        wall: Callable[[], float] = time.time,
        on_change: Callable[[], None] | None = None,
    ) -> None:
        self.db = db
        self.source = source
        self.tz = tz if isinstance(tz, ZoneInfo) else ZoneInfo(tz)
        self.wall = wall
        self.on_change = on_change

    # -- setting ---------------------------------------------------------------------------

    def zone(self) -> str | None:
        z = (self.db.get_setting(SETTING) or {}).get("zone")
        return z if isinstance(z, str) and z else None

    def enabled(self) -> bool:
        return self.zone() is not None

    def set_zone(self, zone: str | None) -> None:
        if zone is not None and zone not in self.zones():
            raise UserError("holiday_zone_unknown", 422)
        self.db.set_setting(SETTING, {"zone": zone})
        self._changed()

    def zones(self) -> list[str]:
        """The mainland zones, then every other zone the stored calendar names."""
        stored = [r[0] for r in self.db.rows("SELECT DISTINCT zone FROM school_holidays")]
        return [*MAINLAND_ZONES, *sorted(z for z in stored if z not in MAINLAND_ZONES)]

    # -- calendar --------------------------------------------------------------------------

    def today(self) -> date:
        return datetime.fromtimestamp(self.wall(), self.tz).date()

    def periods(self, since: date | None = None, limit: int = UPCOMING) -> list[Period]:
        """The zone's periods still running or to come, soonest first."""
        zone = self.zone()
        if zone is None:
            return []
        day = (since or self.today()).isoformat()
        rows = self.db.rows(
            "SELECT zone, name, start, end FROM school_holidays"
            " WHERE zone = ? AND end > ? ORDER BY start LIMIT ?",
            (zone, day, limit),
        )
        return [Period(z, n, date.fromisoformat(s), date.fromisoformat(e)) for z, n, s, e in rows]

    def current(self) -> Period | None:
        today = self.today()
        return next((p for p in self.periods(today) if p.start <= today < p.end), None)

    def upcoming(self) -> Period | None:
        today = self.today()
        return next((p for p in self.periods(today) if p.start > today), None)

    def fetched_at(self) -> float | None:
        v = self.db.get_setting(FETCHED_KEY)
        return float(v) if isinstance(v, int | float) else None

    def _stale(self) -> bool:
        fetched = self.fetched_at()
        now = self.wall()
        if fetched is None or now - fetched >= REFRESH_DAYS * 86400 or fetched > now:
            return True
        horizon = (self.today() + timedelta(days=HORIZON_DAYS)).isoformat()
        # Any zone will do: the source answers every zone at once.
        return not self.db.rows("SELECT 1 FROM school_holidays WHERE end > ? LIMIT 1", (horizon,))

    async def refresh_job(self) -> bool:
        """The `school_calendar` job: False (no call) while the stored calendar is fresh."""
        if not self._stale():
            return False
        await self.refresh()
        return True

    async def refresh(self) -> None:
        today = self.today()
        periods = await self.source.periods(today - timedelta(days=60))
        if not periods:
            # An empty answer replaces nothing: the stored calendar stays until a real one comes.
            raise HolidayError("empty calendar")
        cutoff = (today - timedelta(days=KEEP_PAST_DAYS)).isoformat()
        first = min(p.start for p in periods).isoformat()
        # What the source no longer lists from its first period on is dropped (a corrected
        # date must not leave the old period beside the new one); older periods age out.
        self.db.execute("DELETE FROM school_holidays WHERE start >= ? OR end < ?", (first, cutoff))
        self.db.executemany(
            "INSERT OR REPLACE INTO school_holidays (zone, name, start, end) VALUES (?, ?, ?, ?)",
            [(p.zone, p.name, p.start.isoformat(), p.end.isoformat()) for p in periods],
        )
        self.db.set_setting(FETCHED_KEY, self.wall())
        self._changed()

    def jobs(self) -> list[Job]:
        return [Job("school_calendar", JOB_TIMES, self.refresh_job, self.enabled)]

    # -- views -----------------------------------------------------------------------------

    def view(self) -> dict[str, Any]:
        """The snapshot's `holidays`: the zone is no secret inside the house, but only whether
        a holiday runs and which comes next are needed there."""
        cur, nxt = self.current(), self.upcoming()
        return {
            "enabled": self.enabled(),
            "current": cur.view() if cur else None,
            "next": nxt.view() if nxt else None,
        }

    def settings_view(self) -> dict[str, Any]:
        return {
            "zone": self.zone(),
            "zones": self.zones(),
            "periods": [p.view() for p in self.periods()],
            "fetched_at": self.fetched_at(),
            "source": self.source.name,
        }

    def _changed(self) -> None:
        if self.on_change is not None:
            self.on_change()

    async def aclose(self) -> None:
        await self.source.aclose()
