"""The simulator's school calendar: the same invented dates every year, for the four mainland
zones. Not the real calendar."""

from __future__ import annotations

from datetime import date

from kelvin.holidays.models import Period

# (name, start month, day, end month, day, end in the next civil year), per zone where it differs.
_COMMON = (
    ("Vacances de la Toussaint", (10, 17), (11, 2)),
    ("Vacances de Noël", (12, 19), (1, 4)),
    ("Vacances d'Été", (7, 4), (9, 1)),
)
_BY_ZONE = {
    "Zone A": (("Vacances d'Hiver", (2, 6), (2, 22)), ("Vacances de Printemps", (4, 3), (4, 19))),
    "Zone B": (("Vacances d'Hiver", (2, 13), (3, 1)), ("Vacances de Printemps", (4, 10), (4, 26))),
    "Zone C": (("Vacances d'Hiver", (2, 20), (3, 8)), ("Vacances de Printemps", (4, 17), (5, 3))),
    "Corse": (("Vacances d'Hiver", (2, 13), (3, 1)), ("Vacances de Printemps", (4, 10), (4, 26))),
}


class FakeHolidaySource:
    name = "simulateur"  # i18n-ignore: a source name, shown as data

    def __init__(self) -> None:
        self.calls = 0
        self.fail: Exception | None = None

    async def periods(self, since: date) -> list[Period]:
        self.calls += 1
        if self.fail is not None:
            raise self.fail
        out = []
        for year in range(since.year - 1, since.year + 3):
            for zone, own in _BY_ZONE.items():
                for name, (m1, d1), (m2, d2) in (*_COMMON, *own):
                    start = date(year, m1, d1)
                    end = date(year + (1 if (m2, d2) < (m1, d1) else 0), m2, d2)
                    if end > since:
                        out.append(Period(zone, name, start, end))
        return sorted(out, key=lambda p: (p.zone, p.start))

    async def aclose(self) -> None:
        return None
