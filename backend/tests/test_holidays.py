"""The school calendar and the holiday programme (schema v8)."""

import json
from datetime import date, datetime
from zoneinfo import ZoneInfo

import httpx
import pytest

from kelvin.commands.service import CommandService
from kelvin.commands.translate import PROGRAM_STATE, program_diff
from kelvin.errors import UserError
from kelvin.holidays.client import EducationCalendarClient, parse_records
from kelvin.holidays.fake import FakeHolidaySource
from kelvin.holidays.models import HolidayError, Period
from kelvin.holidays.service import REFRESH_DAYS, HolidayService
from kelvin.holidays.switcher import RETRY_FIRST_S, HolidaySwitcher
from kelvin.house.model import build_house
from kelvin.overkiz.fake import FakeGateway
from kelvin.overkiz.models import StateChange
from kelvin.recorder.db import Database
from tests.conftest import ManualClock, err
from tests.mcp_helpers import kelvin_app

PARIS = ZoneInfo("Europe/Paris")
SALON = "9500003"
WEEK = {
    d: [{"start": "08:00", "end": "21:00"}]
    for d in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
}


def at(y, m, d, h=12) -> float:
    return datetime(y, m, d, h, tzinfo=PARIS).timestamp()


def rec(zone, name, start, end, location="X", population="-"):
    return {
        "description": name,
        "population": population,
        "start_date": start,
        "end_date": end,
        "location": location,
        "zones": zone,
        "annee_scolaire": "2026-2027",
    }


NOEL = ("2026-12-18T23:00:00+00:00", "2027-01-03T23:00:00+00:00")


def test_records_become_one_period_per_zone_in_paris_days():
    periods = parse_records(
        [
            rec("Zone A", "Vacances de Noël", *NOEL, location="Lyon"),
            rec("Zone A", "Vacances de Noël", *NOEL, location="Grenoble"),
            # One académie a day off: the zone keeps the dates most share.
            rec("Zone A", "Vacances de Noël", NOEL[0], "2027-01-04T23:00:00+00:00", "Dijon"),
            rec("Zone B", "Vacances de Noël", *NOEL, population="Élèves"),
            # Summer: midnight in Paris is 22:00 UTC.
            rec(
                "Zone B", "Vacances d'Été", "2027-07-02T22:00:00+00:00", "2027-08-31T22:00:00+00:00"
            ),
            rec("Zone B", "Rentrée", "2026-08-31T22:00:00+00:00", "2026-08-31T22:00:00+00:00"),
            rec("Zone B", "Vacances de Noël", NOEL[0], NOEL[1], population="Enseignants"),
            rec("Zone C", "Année", "2026-09-01T22:00:00+00:00", "2027-07-03T22:00:00+00:00"),
            {"zones": "Zone C", "description": "x", "start_date": "nope", "end_date": None},
            "junk",
        ]
    )
    assert periods == [
        Period("Zone A", "Vacances de Noël", date(2026, 12, 19), date(2027, 1, 4)),
        Period("Zone B", "Vacances de Noël", date(2026, 12, 19), date(2027, 1, 4)),
        Period("Zone B", "Vacances d'Été", date(2027, 7, 3), date(2027, 9, 1)),
    ]


async def test_the_client_pages_and_sends_no_zone():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(dict(request.url.params))
        offset = int(request.url.params["offset"])
        rows = [
            rec(f"Zone {'ABC'[i % 3]}", f"V{i}", *NOEL)
            for i in range(offset, min(150, offset + 100))
        ]
        return httpx.Response(200, json={"total_count": 150, "results": rows})

    c = EducationCalendarClient(transport=httpx.MockTransport(handler))
    periods = await c.periods(date(2026, 10, 1))
    await c.aclose()
    assert len(periods) == 150 and [s["offset"] for s in seen] == ["0", "100"]
    assert all("Zone" not in json.dumps(s) for s in seen)  # every zone is asked, never the home's
    assert seen[0]["where"] == "end_date >= date'2026-10-01'"


@pytest.mark.parametrize(
    "response",
    [httpx.Response(503), httpx.Response(200, text="<html>"), httpx.Response(200, json=[])],
)
async def test_a_bad_answer_is_an_error_without_payload(response):
    c = EducationCalendarClient(transport=httpx.MockTransport(lambda r: response))
    with pytest.raises(HolidayError) as e:
        await c.periods(date(2026, 10, 1))
    await c.aclose()
    assert "html" not in str(e.value)


@pytest.fixture
def cal(tmp_path):
    clock = ManualClock(at(2026, 12, 18))
    db = Database(tmp_path / "k.db")
    src = FakeHolidaySource()
    return clock, db, src, HolidayService(db, src, wall=clock)


async def test_nothing_is_fetched_until_a_zone_is_set(cal):
    clock, db, src, svc = cal
    [job] = svc.jobs()
    assert job.name == "school_calendar" and job.enabled() is False
    assert svc.view() == {"enabled": False, "current": None, "next": None}
    svc.set_zone("Zone A")
    assert job.enabled() is True and await svc.refresh_job() is True and src.calls == 1
    assert svc.view()["next"] == {
        "name": "Vacances de Noël",
        "start": "2026-12-19",
        "end": "2027-01-04",
    }
    assert svc.current() is None


async def test_a_period_runs_from_its_first_day_to_the_eve_of_the_return(cal):
    clock, db, src, svc = cal
    svc.set_zone("Zone A")
    await svc.refresh()
    clock.t = at(2026, 12, 19, 0)
    assert svc.current().name == "Vacances de Noël"
    clock.t = at(2027, 1, 3, 23)
    assert svc.current() is not None
    clock.t = at(2027, 1, 4, 0)
    assert svc.current() is None and svc.upcoming().name == "Vacances d'Hiver"


async def test_the_calendar_is_read_again_only_when_stale(cal):
    clock, db, src, svc = cal
    svc.set_zone("Zone B")
    await svc.refresh_job()
    assert await svc.refresh_job() is False and src.calls == 1
    clock.advance(REFRESH_DAYS * 86400)
    assert await svc.refresh_job() is True and src.calls == 2
    # A zone change needs no call: every zone is stored.
    svc.set_zone("Zone C")
    assert svc.upcoming().start == date(2027, 2, 20) and src.calls == 2


async def test_a_failed_or_empty_read_keeps_the_stored_calendar(cal):
    clock, db, src, svc = cal
    svc.set_zone("Zone A")
    await svc.refresh()
    clock.advance(REFRESH_DAYS * 86400)
    src.fail = HolidayError("down")
    with pytest.raises(HolidayError):
        await svc.refresh_job()
    assert svc.periods() != []


async def test_a_corrected_date_replaces_the_old_period(cal):
    clock, db, src, svc = cal
    svc.set_zone("Zone A")
    await svc.refresh()

    class Moved(FakeHolidaySource):
        async def periods(self, since):
            return [
                Period(p.zone, p.name, p.start, date(2027, 1, 5))
                if p.start == date(2026, 12, 19)
                else p
                for p in await super().periods(since)
            ]

    svc.source = Moved()
    await svc.refresh()
    noel = [p for p in svc.periods() if p.name == "Vacances de Noël" and p.start.year == 2026]
    assert [p.end for p in noel] == [date(2027, 1, 5)]


def test_an_unknown_zone_is_refused(cal):
    clock, db, src, svc = cal
    with pytest.raises(UserError) as e:
        svc.set_zone("Zone Z")
    assert e.value.code == "holiday_zone_unknown"
    svc.set_zone(None)
    assert svc.zone() is None


# -- the swap ------------------------------------------------------------------------------


@pytest.fixture
def env(tmp_path):
    clock = ManualClock(at(2026, 12, 18))  # the Friday before the simulator's Christmas holidays
    gw = FakeGateway(clock=clock)
    house = build_house(gw.root, list(gw.devices.values()))
    svc = CommandService(gw, house, clock=clock, wall=clock)
    db = Database(tmp_path / "k.db")
    cal = HolidayService(db, FakeHolidaySource(), wall=clock)
    cal.set_zone("Zone A")
    sw = HolidaySwitcher(db, house, svc, cal, wall=clock)
    return clock, gw, house, svc, cal, sw


async def settle(clock, gw, house, svc):
    clock.advance(2)
    for ev in await gw.fetch_events():
        if isinstance(ev, StateChange):
            house.apply(ev)
            svc.on_state(ev)
        else:
            svc.on_exec(ev)


def raw(house, rid=SALON):
    return house.radiators[rid].get("heater", PROGRAM_STATE)


async def test_the_holiday_programme_is_swapped_in_and_out(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    usual = json.loads(json.dumps(raw(house)))
    sw.set_stored([r], "holiday", WEEK)
    assert await sw.tick() == [] and len(gw.executed) == 0  # Friday: school is not out yet
    clock.t = at(2026, 12, 19, 0)
    [p] = await sw.tick()
    assert p.label_code == "holiday_start"
    [cmd] = gw.executed[-1]
    assert (
        cmd.name == "setTimeProgram"
        and program_diff(cmd.parameters[0], sw.rows()[SALON].holiday) == []
    )
    await settle(clock, gw, house, svc)
    assert await sw.tick() == []
    assert r.program["monday"] == WEEK["monday"]
    assert sw.rows()[SALON].usual == usual and sw.view()["switched"] == [SALON]
    assert sw.stored([r])[SALON]["on"] == "holiday"
    # The return day: the usual programme goes back exactly as the radiator had reported it.
    clock.t = at(2027, 1, 4, 0)
    [p] = await sw.tick()
    assert p.label_code == "holiday_end" and gw.executed[-1][0].parameters[0] == usual
    await settle(clock, gw, house, svc)
    assert await sw.tick() == []
    assert raw(house) == usual and sw.rows()[SALON].usual is None and sw.view()["switched"] == []


async def test_a_change_made_during_the_holidays_is_next_holidays_programme(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    await sw.tick()
    await settle(clock, gw, house, svc)
    await sw.tick()
    changed = json.loads(json.dumps(raw(house)))
    changed[0]["monday"][0] = {"start": "09:00", "end": "20:00"}
    gw.push_state(r.heater_url, PROGRAM_STATE, changed)
    await settle(clock, gw, house, svc)
    clock.t = at(2027, 1, 4, 0)
    await sw.tick()
    await settle(clock, gw, house, svc)
    await sw.tick()
    assert sw.stored([r])[SALON]["holiday"]["monday"] == [{"start": "09:00", "end": "20:00"}]


async def test_the_stored_programme_is_the_one_not_in_force(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    with pytest.raises(UserError) as e:
        sw.set_stored([r], "usual", WEEK)  # not on holiday: the usual one is on the radiator
    assert e.value.code == "holiday_program_in_force" and e.value.status == 409
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    await sw.tick()
    await settle(clock, gw, house, svc)
    await sw.tick()
    with pytest.raises(UserError):
        sw.set_stored([r], "holiday", WEEK)
    early = {**WEEK, "monday": [{"start": "06:00", "end": "08:00"}]}
    sw.set_stored([r], "usual", early)
    clock.t = at(2027, 1, 4, 0)
    await sw.tick()
    await settle(clock, gw, house, svc)
    assert r.program["monday"] == early["monday"]


async def test_a_time_off_the_radiators_step_is_refused(env):
    clock, gw, house, svc, cal, sw = env
    r = house.radiators[SALON]
    with pytest.raises(UserError) as e:
        sw.set_stored([r], "holiday", {**WEEK, "monday": [{"start": "08:10", "end": "21:00"}]})
    assert e.value.code == "program_step" and sw.rows() == {}


async def test_an_offline_radiator_is_swapped_when_it_is_back(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    sw.set_stored([r], "holiday", WEEK)
    gw.push_state(r.heater_url, "core:StatusState", "unavailable")
    await settle(clock, gw, house, svc)
    clock.t = at(2026, 12, 19, 0)
    assert await sw.tick() == [] and gw.executed == []  # nothing is sent to an offline radiator
    gw.push_state(r.heater_url, "core:StatusState", "available")
    await settle(clock, gw, house, svc)
    assert len(await sw.tick()) == 1


async def test_a_swap_the_radiator_refuses_is_tried_again_later(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    [p] = await sw.tick()
    svc._resolve(p, "failed", "radiator_refused")
    assert await sw.tick() == []  # backing off
    clock.advance(RETRY_FIRST_S + 1)
    assert len(await sw.tick()) == 1


async def test_a_restart_in_the_middle_of_a_swap_loses_no_programme(env):
    """What a swap replaces is stored before the send: a Kelvin stopped between the send and its
    confirmation still knows the usual programme, and puts it back when school resumes."""
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    usual = json.loads(json.dumps(raw(house)))
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    await sw.tick()
    await settle(clock, gw, house, svc)
    again = HolidaySwitcher(sw.db, house, svc, cal, wall=clock)  # the pending is gone
    assert again.rows()[SALON].usual == usual
    assert await again.tick() == []  # it runs the holiday programme: nothing to send
    clock.t = at(2027, 1, 4, 0)
    await again.tick()
    await settle(clock, gw, house, svc)
    assert raw(house) == usual


async def test_a_swap_that_never_applied_is_sent_again_after_a_restart(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    usual = json.loads(json.dumps(raw(house)))
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    [p] = await sw.tick()
    svc._resolve(p, "failed", "radiator_refused")
    again = HolidaySwitcher(sw.db, house, svc, cal, wall=clock)
    [p] = await again.tick()
    assert p.label_code == "holiday_start" and again.rows()[SALON].usual == usual


async def test_removing_the_holiday_programme_puts_the_usual_one_back(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    usual = json.loads(json.dumps(raw(house)))
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    await sw.tick()
    await settle(clock, gw, house, svc)
    await sw.tick()
    sw.remove([r])
    [p] = await sw.tick()
    assert p.label_code == "holiday_end"
    await settle(clock, gw, house, svc)
    await sw.tick()
    assert raw(house) == usual and sw.rows() == {}


async def test_turning_the_calendar_off_during_a_holiday_ends_the_swap(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    await sw.tick()
    await settle(clock, gw, house, svc)
    await sw.tick()
    cal.set_zone(None)
    [p] = await sw.tick()
    assert p.label_code == "holiday_end"
    await settle(clock, gw, house, svc)
    await sw.tick()
    assert sw.rows()[SALON].holiday is not None and sw.rows()[SALON].usual is None


async def test_a_usual_programme_put_back_by_hand_ends_the_swap_without_a_send(env):
    clock, gw, house, svc, cal, sw = env
    await cal.refresh()
    r = house.radiators[SALON]
    usual = json.loads(json.dumps(raw(house)))
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    await sw.tick()
    await settle(clock, gw, house, svc)
    await sw.tick()
    gw.push_state(r.heater_url, PROGRAM_STATE, usual)
    await settle(clock, gw, house, svc)
    clock.t = at(2027, 1, 4, 0)
    sent = len(gw.executed)
    assert await sw.tick() == [] and len(gw.executed) == sent
    row = sw.rows()[SALON]
    assert row.usual is None and sw.stored([r])[SALON]["holiday"]["monday"] == WEEK["monday"]


async def test_nothing_is_swapped_while_another_command_is_in_flight(env):
    clock, gw, house, svc, cal, sw = env
    from kelvin.commands.translate import plan_mode

    await cal.refresh()
    r = house.radiators[SALON]
    sw.set_stored([r], "holiday", WEEK)
    clock.t = at(2026, 12, 19, 0)
    await svc.submit("m", (SALON,), plan_mode(r, "manual"))
    assert await sw.tick() == []
    await settle(clock, gw, house, svc)
    assert len(await sw.tick()) == 1


# -- the API -------------------------------------------------------------------------------

FRIDAY = at(2026, 12, 18)


async def test_api_zone_programme_and_snapshot(tmp_path):
    async with kelvin_app(tmp_path, now=FRIDAY, sync=False) as (c, app):
        rt = app.state.ctx.rt
        s = (await c.get("/api/settings/holidays")).json()
        assert s["zone"] is None and s["zones"][:4] == ["Zone A", "Zone B", "Zone C", "Corse"]
        assert rt.snapshot()["holidays"]["enabled"] is False
        room = next(r.room_id for r in rt.house.radiators.values() if r.id == SALON)
        body = {"which": "holiday", **WEEK}
        r = await c.put(f"/api/rooms/{room}/holiday-program", json=body)
        assert r.status_code == 422 and r.json()["code"] == "holiday_off"
        r = await c.put("/api/settings/holidays", json={"zone": "Zone Z"})
        assert r.status_code == 422 and r.json() == err("holiday_zone_unknown")
        s = (await c.put("/api/settings/holidays", json={"zone": "Zone A"})).json()
        assert s["zone"] == "Zone A"
        await rt.holidays.refresh_job()
        s = (await c.get("/api/settings/holidays")).json()
        assert s["periods"][0]["name"] == "Vacances de Noël" and s["source"] == "simulateur"
        r = await c.put(f"/api/rooms/{room}/holiday-program", json=body)
        assert r.status_code == 200
        progs = (await c.get("/api/holidays/programs")).json()
        assert progs["next"]["start"] == "2026-12-19" and progs["current"] is None
        assert progs["rooms"][room][SALON] == {"on": "usual", "holiday": WEEK, "usual": None}
        assert SALON in rt.snapshot()["holidays"]["programmed"]
        r = await c.put(f"/api/rooms/{room}/holiday-program", json={**body, "which": "usual"})
        assert r.status_code == 409 and r.json()["code"] == "holiday_program_in_force"
        r = await c.delete(f"/api/rooms/{room}/holiday-program")
        assert r.status_code == 200 and rt.snapshot()["holidays"]["programmed"] == []
        sources = (await c.get("/api/status")).json()["sources"]
        assert sources["school_calendar"]["enabled"] is True


async def test_api_swap_runs_in_the_override_step(tmp_path):
    from kelvin.api.runtime import override_step

    async with kelvin_app(tmp_path, now=at(2026, 12, 20), sync=False) as (c, app):
        rt = app.state.ctx.rt
        await c.put("/api/settings/holidays", json={"zone": "Zone A"})
        await rt.holidays.refresh_job()
        room = next(r.room_id for r in rt.house.radiators.values() if r.id == SALON)
        await c.put(f"/api/rooms/{room}/holiday-program", json={"which": "holiday", **WEEK})
        sent = len(rt.gateway.executed)
        await override_step(rt)
        assert len(rt.gateway.executed) == sent + 1
        assert {c.name for c in rt.gateway.executed[-1]} == {"setTimeProgram"}
