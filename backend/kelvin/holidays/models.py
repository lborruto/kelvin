"""French school holidays (« vacances scolaires ») by zone, and the programme a room follows
during them. A period runs from its first day to the day before school resumes: `end` is the
return day, exclusive."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Protocol

# Mainland zones first; the calendar also lists the overseas académies as zones of their own.
MAINLAND_ZONES = ("Zone A", "Zone B", "Zone C", "Corse")
# A period longer than this is not a holiday Kelvin would follow (a data error, or a school year).
MAX_PERIOD_DAYS = 120


@dataclass(frozen=True)
class Period:
    zone: str
    name: str
    start: date  # first day of the holiday
    end: date  # the day school resumes (exclusive)

    def view(self) -> dict[str, str]:
        return {"name": self.name, "start": self.start.isoformat(), "end": self.end.isoformat()}


class HolidayError(Exception):
    """The calendar source failed or answered something unexpected. Never carries a payload."""


class HolidaySource(Protocol):
    name: str

    async def periods(self, since: date) -> list[Period]:
        """Every zone's periods ending after `since`. Nothing about the home is sent."""
        ...

    async def aclose(self) -> None: ...
