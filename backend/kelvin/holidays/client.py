"""The official school calendar, open data of the ministère de l'Éducation nationale
(data.education.gouv.fr, dataset `fr-en-calendrier-scolaire`, Licence Ouverte v2.0).

Checked on 2026-12-13: `GET …/records?limit=100&offset=n&where=…` answers
`{"total_count": n, "results": [{description, population, start_date, end_date, location, zones,
annee_scolaire}]}`; a page holds at most 100 records and a school year about 220, one per
académie. Dates are instants at Paris midnight written in UTC (`2026-12-18T23:00:00+00:00` is
Saturday 19 December; the end `2027-01-03T23:00:00+00:00` is Monday 4 January, the return day).
Kelvin asks for every zone and keeps the home's own: the zone never leaves the house.
"""

from __future__ import annotations

import unicodedata
from collections import Counter
from datetime import date, datetime
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from kelvin.holidays.models import MAX_PERIOD_DAYS, HolidayError, Period

BASE_URL = "https://data.education.gouv.fr"
PATH = "/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records"
PAGE = 100
MAX_PAGES = 12  # two school years of every académie, with room to spare
TIMEOUT_S = 15.0
PARIS = ZoneInfo("Europe/Paris")
PUPILS = "eleves"  # the source's value for every pupil, compared without accents or case


def _day(value: Any) -> date | None:
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value).astimezone(PARIS).date()
    except ValueError:
        return None


def _everyone(population: Any) -> bool:
    if population in (None, "", "-"):
        return True
    if not isinstance(population, str):
        return False
    plain = unicodedata.normalize("NFD", population).encode("ascii", "ignore").decode()
    return plain.strip().lower() == PUPILS


def parse_records(records: list[Any]) -> list[Period]:
    """One period per zone and holiday: the dates most of its académies share (a zone's
    académies agree, bar a rare local exception). Records for a named population other than
    every pupil (« Enseignants », a single island) are left out."""
    votes: dict[tuple[str, str, str], Counter[tuple[date, date]]] = {}
    for r in records:
        if not isinstance(r, dict):
            continue
        zone, name = r.get("zones"), r.get("description")
        start, end = _day(r.get("start_date")), _day(r.get("end_date"))
        if not isinstance(zone, str) or not isinstance(name, str) or start is None or end is None:
            continue
        if not _everyone(r.get("population")):
            continue
        if not 0 < (end - start).days <= MAX_PERIOD_DAYS:
            continue
        year = r.get("annee_scolaire") if isinstance(r.get("annee_scolaire"), str) else ""
        votes.setdefault((zone.strip(), name.strip(), year), Counter())[(start, end)] += 1
    out = []
    for (zone, name, _), counter in votes.items():
        # Most common first; ties go to the earliest dates so the result never depends on order.
        (start, end), _n = min(counter.items(), key=lambda kv: (-kv[1], kv[0]))
        out.append(Period(zone, name, start, end))
    return sorted(out, key=lambda p: (p.zone, p.start, p.name))


class EducationCalendarClient:
    name = "data.education.gouv.fr"

    def __init__(self, *, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._http = httpx.AsyncClient(
            base_url=BASE_URL,
            timeout=TIMEOUT_S,
            transport=transport,
            headers={"Accept": "application/json", "User-Agent": "kelvin"},
        )

    async def periods(self, since: date) -> list[Period]:
        records: list[Any] = []
        for page in range(MAX_PAGES):
            params = {
                "limit": str(PAGE),
                "offset": str(page * PAGE),
                "where": f"end_date >= date'{since.isoformat()}'",
                "order_by": "start_date",
            }
            try:
                resp = await self._http.get(PATH, params=params)
            except httpx.HTTPError as e:
                raise HolidayError(type(e).__name__) from None
            if resp.status_code != 200:
                raise HolidayError(f"http {resp.status_code}")
            try:
                body = resp.json()
            except ValueError:
                raise HolidayError("not json") from None
            results = body.get("results") if isinstance(body, dict) else None
            if not isinstance(results, list):
                raise HolidayError("unexpected shape")
            records += results
            total = body.get("total_count")
            if len(results) < PAGE or (isinstance(total, int) and len(records) >= total):
                break
        return parse_records(records)

    async def aclose(self) -> None:
        await self._http.aclose()
