import asyncio
import json

import pytest

from kelvin.commands.overrides import (
    PROVISIONAL_WAIT_S,
    READBACK_TRIES,
    RESTORE_GIVE_UP_S,
    RESTORE_RETRY_FIRST_S,
    OverrideManager,
    restore_retry_delay,
)
from kelvin.commands.service import CommandService
from kelvin.commands.translate import CommandError, plan_mode
from kelvin.house.model import build_house
from kelvin.overkiz.errors import GatewayError, UnansweredError
from kelvin.overkiz.fake import FakeGateway
from kelvin.overkiz.models import StateChange
from kelvin.recorder.db import Database
from tests.conftest import ManualClock

SALON = ("10000001", "9500003")


@pytest.fixture
def env(tmp_path):
    clock = ManualClock(1_000_000.0)
    gw = FakeGateway(clock=clock)
    # Chambre 2 off at 16.5 (the sample runs it in programme): restores must bring "off" back.
    ch2 = next(d for d in gw.devices.values() if d.device_url.endswith("/9000022#1"))
    ch2.states["core:OperatingModeState"] = "standby"
    ch2.states["core:TargetTemperatureState"] = 16.5
    house = build_house(gw.root, list(gw.devices.values()))
    svc = CommandService(gw, house, clock=clock, wall=clock)
    db = Database(tmp_path / "k.db")
    mgr = OverrideManager(db, house, svc, wall=clock)
    return clock, gw, house, svc, db, mgr


async def settle(clock, gw, house, svc):
    clock.advance(2)
    for ev in await gw.fetch_events():
        if isinstance(ev, StateChange):
            house.apply(ev)
            svc.on_state(ev)
        else:
            svc.on_exec(ev)


async def test_boost_applies_then_restores(env):
    clock, gw, house, svc, _, mgr = env
    o, p = await mgr.start("boost", list(SALON), 21.0, clock() + 3600, label="b", room_id="p-salon")
    await settle(clock, gw, house, svc)
    assert p.status == "confirmed"
    assert all(
        house.radiators[i].mode == "manual" and house.radiators[i].target == 21.0 for i in SALON
    )
    assert mgr.active()[0]["kind"] == "boost"
    assert await mgr.tick() == []
    clock.advance(3600)
    restored = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert len(restored) == 1 and restored[0].status == "confirmed"
    assert all(house.radiators[i].mode == "program" for i in SALON)
    # Programme mode remembers the manual setpoint: the restore puts it back too (I5).
    assert all(house.radiators[i].target == 20.0 for i in SALON)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []


async def test_restore_sends_target_before_mode_for_each_radiator(env):
    clock, gw, house, svc, _, mgr = env
    ids = ["9500003", "9000022"]  # programme 20.0 and off 16.5
    # A boost may start a radiator that is off (an away leaves it alone): its end puts "off" back.
    await mgr.start("boost", ids, 12.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    assert len(await mgr.tick()) == 1
    sent = [(c.device_url, c.name, c.parameters) for c in gw.executed[-1]]
    h = {i: house.radiators[i].heater_url for i in ids}
    assert sent == [
        (h["9500003"], "setTargetTemperature", (20.0,)),
        (h["9500003"], "setOperatingMode", ("internal",)),
        (h["9500003"], "setComfortTemperature", (20.0,)),  # back in programme: Confort named
        (h["9000022"], "setTargetTemperature", (16.5,)),
        (h["9000022"], "setOperatingMode", ("standby",)),
    ]
    await settle(clock, gw, house, svc)
    assert house.radiators["9000022"].mode == "off" and house.radiators["9000022"].target == 16.5
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []


async def test_restore_skips_radiator_changed_by_hand(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", list(SALON), 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    gw.push_state(house.radiators["9500003"].heater_url, "core:TargetTemperatureState", 22.0)
    await settle(clock, gw, house, svc)
    clock.advance(60)
    restored = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert restored[0].radiator_ids == ("10000001",)
    assert house.radiators["9500003"].mode == "manual"


async def test_cancel_restores_now(env):
    clock, gw, house, svc, _, mgr = env
    o, _ = await mgr.start("boost", ["9500003"], 21.0, clock() + 3600, label="b")
    await settle(clock, gw, house, svc)
    p = await mgr.cancel(o.id)
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert p.status == "confirmed" and house.radiators["9500003"].mode == "program"
    with pytest.raises(KeyError):
        await mgr.cancel(o.id)


async def test_survives_restart(env):
    clock, gw, house, svc, db, mgr = env
    await mgr.start("away", list(house.radiators), 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    mgr2 = OverrideManager(db, house, svc, wall=clock)
    assert mgr2.active()[0]["kind"] == "away"
    clock.advance(600)
    restored = await mgr2.tick()
    await settle(clock, gw, house, svc)
    assert restored and house.radiators["9000022"].mode == "off"
    assert house.radiators["9500003"].mode == "program"


async def test_boost_during_away_returns_to_pre_away_state(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("away", list(house.radiators), 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    await mgr.start("boost", ["9500003"], 21.0, clock() + 3600, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(600)  # away expires first
    await mgr.tick()
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].target == 21.0  # boost untouched
    assert house.radiators["10000001"].mode == "program"  # others restored
    clock.advance(3000)  # boost expires
    await mgr.tick()
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].mode == "program"


async def test_validation(env):
    clock, _, _, _, _, mgr = env
    with pytest.raises(CommandError):
        await mgr.start("boost", ["9500003"], 21.0, clock() - 1, label="b")
    with pytest.raises(CommandError):
        await mgr.start("boost", ["9500003"], 40.0, clock() + 60, label="b")


async def test_boost_ending_inside_away_returns_to_away_then_program(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("away", list(house.radiators), 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    await mgr.tick()
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].mode == "manual"
    assert house.radiators["9500003"].target == 12.0
    await mgr.tick()  # the restored radiators are read back, then leave
    assert [a["kind"] for a in mgr.active()] == ["away"]
    assert "9500003" in mgr.active()[0]["radiator_ids"]
    clock.advance(600)
    await mgr.tick()
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].mode == "program"


async def test_cancel_away_under_boost_hands_state_to_boost(env):
    clock, gw, house, svc, _, mgr = env
    away, _ = await mgr.start("away", list(house.radiators), 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    await mgr.start("boost", ["9500003"], 21.0, clock() + 3600, label="b")
    await settle(clock, gw, house, svc)
    await mgr.cancel(away.id)
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].target == 21.0
    assert house.radiators["10000001"].mode == "program"
    clock.advance(3600)
    await mgr.tick()
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].mode == "program"


async def test_start_uses_in_flight_restore_as_previous(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    assert len(await mgr.tick()) == 1  # restore submitted, not yet drained
    o, _ = await mgr.start("boost", ["9500003"], 22.0, clock() + 600, label="b2")
    assert o.previous["9500003"]["mode"] == "program"


async def test_tick_defers_while_own_command_pending(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", ["9500003"], 21.0, clock() + 1, label="b")
    clock.advance(5)
    assert await mgr.tick() == []
    assert len(mgr.active()) == 1
    await settle(clock, gw, house, svc)
    restored = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert len(restored) == 1 and house.radiators["9500003"].mode == "program"


async def test_unknown_state_keeps_override(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    r = house.radiators["9500003"]
    r.states[r.heater_url].clear()
    clock.advance(60)
    assert await mgr.tick() == []
    assert len(mgr.active()) == 1


async def test_failed_send_is_not_persisted(env):
    clock, gw, house, svc, db, mgr = env
    gw.fail_next_execute = GatewayError("x")
    _, p = await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    assert p.status == "failed"
    assert mgr.active() == []
    assert db.query("SELECT id FROM overrides") == []


async def test_rejects_empty_and_unknown_radiators(env):
    clock, _, _, _, _, mgr = env
    with pytest.raises(CommandError):
        await mgr.start("boost", [], 21.0, clock() + 60, label="b")
    with pytest.raises(CommandError):
        await mgr.start("boost", ["nope"], 21.0, clock() + 60, label="b")


async def test_failed_restore_keeps_override_and_retries(env):
    clock, gw, house, svc, db, mgr = env
    o, _ = await mgr.start("away", list(house.radiators), 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    clock.advance(600)
    gw.fail_next_execute = GatewayError("QUOTA")
    [p] = await mgr.tick()
    assert p.status == "failed"
    [view] = mgr.active()
    assert view["id"] == o.id and view["restoring"] is True
    assert json.loads(db.query("SELECT payload FROM overrides")[0]["payload"])["restoring"] is True
    assert all(house.radiators[i].mode == "manual" for i in SALON)
    assert await mgr.tick() == []  # the failure is settled: back off before the next try
    clock.advance(RESTORE_RETRY_FIRST_S)
    [p2] = await mgr.tick()
    assert p2.status == "pending"
    assert len(mgr.active()) == 1  # kept until the device confirms
    await settle(clock, gw, house, svc)
    assert p2.status == "confirmed"
    assert all(house.radiators[i].mode == "program" for i in SALON)
    assert house.radiators["9000022"].mode == "off"
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []
    assert db.query("SELECT id FROM overrides") == []


async def test_unconfirmed_restore_is_retried_after_timeout(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    gw.silent = True
    [p] = await mgr.tick()
    assert await mgr.tick() == []  # in flight: no duplicate
    clock.advance(91)
    svc.tick()
    await svc.verify()  # the one targeted read finds the old state
    assert p.status == "failed" and mgr.active()[0]["restoring"] is True
    gw.silent = False
    assert await mgr.tick() == []
    clock.advance(RESTORE_RETRY_FIRST_S)
    [p2] = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert p2.status == "confirmed" and house.radiators["9500003"].mode == "program"
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []


async def test_no_restore_while_disconnected(env):
    clock, gw, house, svc, db, _ = env
    connected = False
    mgr = OverrideManager(db, house, svc, wall=clock, is_connected=lambda: connected)
    await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    sent = len(gw.executed)
    clock.advance(60)
    assert await mgr.tick() == []
    assert len(gw.executed) == sent and len(mgr.active()) == 1
    connected = True
    [p] = await mgr.tick()
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert p.status == "confirmed" and mgr.active() == []


async def test_cancel_while_restoring_returns_in_flight_or_resubmits(env):
    clock, gw, house, svc, _, mgr = env
    o, _ = await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    [p] = await mgr.tick()
    assert await mgr.cancel(o.id) is p
    gw2_fail = GatewayError("QUOTA")
    clock.advance(91)
    svc.tick()  # p times out
    await svc.verify()
    gw.fail_next_execute = gw2_fail
    p2 = await mgr.cancel(o.id)
    assert p2 is not p and p2.status == "failed"
    p3 = await mgr.cancel(o.id)
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert p3.status == "confirmed" and mgr.active() == []
    with pytest.raises(KeyError):
        await mgr.cancel(o.id)


class YieldingGateway(FakeGateway):
    async def execute(self, commands, label):
        await asyncio.sleep(0)
        await asyncio.sleep(0)
        return await super().execute(commands, label)


async def test_concurrent_boosts_restore_to_program(tmp_path):
    clock = ManualClock(1_000_000.0)
    gw = YieldingGateway(clock=clock)
    house = build_house(gw.root, list(gw.devices.values()))
    svc = CommandService(gw, house, clock=clock, wall=clock)
    mgr = OverrideManager(Database(tmp_path / "k.db"), house, svc, wall=clock)
    await asyncio.gather(
        mgr.start("boost", list(SALON), 21.0, clock() + 60, label="b1"),
        mgr.start("boost", list(SALON), 21.0, clock() + 60, label="b2"),
    )
    await settle(clock, gw, house, svc)
    [view] = mgr.active()
    clock.advance(60)
    await mgr.tick()
    await settle(clock, gw, house, svc)
    assert all(house.radiators[i].mode == "program" for i in SALON)
    assert all(house.radiators[i].target == 20.0 for i in SALON)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []


THREE = ["10000001", "9500003", "9000011"]


async def test_unmapped_mode_skips_only_that_radiator(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("away", THREE, 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    gw.push_state(
        house.radiators["9000011"].heater_url, "core:OperatingModeState", "frostprotection"
    )
    await settle(clock, gw, house, svc)
    clock.advance(600)
    [p] = await mgr.tick()
    assert p.radiator_ids == ("10000001", "9500003")
    await settle(clock, gw, house, svc)
    assert p.status == "confirmed"
    assert all(house.radiators[i].mode == "program" for i in SALON)
    assert house.radiators["9000011"].mode == "other"
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []


async def test_unloaded_radiator_waits_alone_then_is_dropped(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("away", THREE, 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    r = house.radiators["9000011"]
    del r.states[r.heater_url]["core:OperatingModeState"]
    clock.advance(600)
    [p] = await mgr.tick()
    assert p.radiator_ids == ("10000001", "9500003")
    await settle(clock, gw, house, svc)
    assert all(house.radiators[i].mode == "program" for i in SALON)
    await mgr.tick()  # the restored radiators are read back, then leave
    [view] = mgr.active()
    assert view["radiator_ids"] == ["9000011"] and view["restoring"] is True
    clock.advance(1800)
    assert await mgr.tick() == [] and len(mgr.active()) == 1
    clock.advance(1800)  # one hour past ends_at: give up on it
    assert await mgr.tick() == []
    assert mgr.active() == []


async def test_unloaded_radiator_restored_once_state_returns(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("away", THREE, 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    r = house.radiators["9000011"]
    del r.states[r.heater_url]["core:OperatingModeState"]
    clock.advance(600)
    await mgr.tick()
    await settle(clock, gw, house, svc)
    r.states[r.heater_url]["core:OperatingModeState"] = "basic"
    [p] = await mgr.tick()
    assert p.radiator_ids == ("9000011",)
    await settle(clock, gw, house, svc)
    assert r.mode == "program" and r.target == 19.0
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []


async def test_override_dropped_once_nothing_is_held(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", list(SALON), 21.0, clock() + 3600, label="b")
    await settle(clock, gw, house, svc)
    rads = list(house.radiators.values())
    off = plan_mode(rads[0], "off")
    for x in rads[1:]:
        off = off + plan_mode(x, "off")
    p = await svc.submit("Tout éteindre", tuple(x.id for x in rads), off)
    assert await mgr.tick() == [] and len(mgr.active()) == 1  # house off not applied yet
    await settle(clock, gw, house, svc)
    assert p.status == "confirmed"
    sent = len(gw.executed)
    assert await mgr.tick() == []
    assert mgr.active() == []
    assert len(gw.executed) == sent  # no restore
    assert all(x.mode == "off" for x in rads)


async def test_override_kept_while_start_not_applied(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", ["9500003"], 21.0, clock() + 3600, label="b")
    assert await mgr.tick() == [] and len(mgr.active()) == 1


async def test_away_under_newer_boost_is_kept(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("away", ["9500003"], 12.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    await mgr.tick()
    assert sorted(a["kind"] for a in mgr.active()) == ["away", "boost"]


async def test_corrupt_override_rows_are_skipped(tmp_path):
    clock = ManualClock(1_000_000.0)
    gw = FakeGateway(clock=clock)
    house = build_house(gw.root, list(gw.devices.values()))
    svc = CommandService(gw, house, clock=clock, wall=clock)
    db = Database(tmp_path / "k.db")
    good = {
        "id": "good",
        "kind": "boost",
        "radiator_ids": ["9500003"],
        "temperature": 21.0,
        "ends_at": clock() + 60,
        "previous": {"9500003": {"mode": "program", "target": 20.0}},
        "created_at": clock(),
        "future_field": 1,
    }
    rows = [
        ("good", json.dumps(good)),
        ("garbage", "{not json"),
        ("list", "[1, 2]"),
        ("missing", json.dumps({"id": "missing", "kind": "boost"})),
        ("badkind", json.dumps({**good, "id": "badkind", "kind": "party"})),
        ("badids", json.dumps({**good, "id": "badids", "radiator_ids": "9500003"})),
    ]
    for row in rows:
        db.execute("INSERT INTO overrides (id, payload) VALUES (?, ?)", row)
    mgr = OverrideManager(db, house, svc, wall=clock)
    assert [o["id"] for o in mgr.active()] == ["good"]
    assert mgr.active()[0]["created_at"] == clock()  # the room chart names the span from it


def test_restore_retry_delay_doubles_up_to_half_an_hour():
    assert [restore_retry_delay(n) for n in range(1, 9)] == [
        30.0,
        60.0,
        120.0,
        240.0,
        480.0,
        960.0,
        1800.0,
        1800.0,
    ]


async def test_a_failing_restore_waits_longer_each_time(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", list(SALON), 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    for delay in (30.0, 60.0, 120.0):
        gw.fail_next_execute = GatewayError("QUOTA")
        [p] = await mgr.tick()
        assert p.status == "failed"
        assert await mgr.tick() == []  # settled now: the next try is `delay` away
        clock.advance(delay - 1)
        assert await mgr.tick() == []
        clock.advance(1)
    [p] = await mgr.tick()
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert p.status == "confirmed" and mgr.active() == []


async def test_cancel_ignores_the_backoff(env):
    clock, gw, house, svc, _, mgr = env
    o, _ = await mgr.start("boost", list(SALON), 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    gw.fail_next_execute = GatewayError("QUOTA")
    [p] = await mgr.tick()
    assert p.status == "failed"
    assert await mgr.tick() == []
    p2 = await mgr.cancel(o.id)  # the user asked: no waiting
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert p2.status == "confirmed" and mgr.active() == []


async def test_a_backing_off_override_does_not_delay_another(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b1")
    await mgr.start("boost", ["10000001"], 21.0, clock() + 60, label="b2")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    gw.fail_next_execute = GatewayError("QUOTA")
    ps = await mgr.tick()
    assert sorted(p.status for p in ps) == ["failed", "pending"]
    await settle(clock, gw, house, svc)
    assert await mgr.tick() == []  # the failed one backs off, the other is done
    assert len(mgr.active()) == 1
    clock.advance(RESTORE_RETRY_FIRST_S)
    [p] = await mgr.tick()
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert p.status == "confirmed" and mgr.active() == []


async def test_confirmed_restore_clears_failure_and_retry_state(env):
    clock, gw, house, svc, _, mgr = env
    o, _ = await mgr.start("boost", ["9500003", "10000001"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    gw.fail_next_execute = GatewayError("QUOTA")
    await mgr.tick()
    await mgr.tick()
    assert mgr._failures[o.id] == 1 and o.id in mgr._retry_at
    clock.advance(RESTORE_RETRY_FIRST_S)
    await mgr.tick()
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    mgr.active()
    assert o.id not in mgr._failures and o.id not in mgr._retry_at
    assert mgr.active() == []


async def test_third_failure_warning_names_the_reason(env, caplog):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("boost", ["9500003"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    clock.advance(60)
    for delay in (30.0, 60.0, 120.0):
        gw.fail_next_execute = GatewayError("QUOTA")
        await mgr.tick()
        await mgr.tick()
        clock.advance(delay)
    assert any("QUOTA" in r.getMessage() for r in caplog.records if r.levelname == "WARNING")


async def test_an_away_is_logged_with_its_real_end(env):
    clock, gw, house, svc, db, mgr = env
    o, _ = await mgr.start("away", list(SALON), 12.0, clock() + 3 * 86400, label="a")
    await settle(clock, gw, house, svc)
    clock.advance(86400)
    await mgr.cancel(o.id)
    rows = db.rows("SELECT id, start, end, ended FROM away_log")
    assert rows == [(o.id, o.created_at, clock(), 1)]


async def test_a_boost_is_not_logged(env):
    clock, gw, house, svc, db, mgr = env
    await mgr.start("boost", ["9500003"], 21.0, clock() + 3600, label="b")
    assert db.rows("SELECT * FROM away_log") == []


def _unplug(gw, house, rid):
    """The radiator's heater is unreachable (powered off at the breaker): core:StatusState."""
    url = house.radiators[rid].heater_url
    gw.devices[url].states["core:StatusState"] = "unavailable"
    house.apply(StateChange(url, "core:StatusState", "unavailable"), event=False)


async def test_away_with_an_offline_radiator_is_confirmed_for_the_others(env):
    """2026-10-18 on a real house: the Salon took « Absence », two unreachable bedrooms did not,
    and the whole command read « failed ». Offline radiators never fail what the others took."""
    clock, gw, house, svc, _, mgr = env
    _unplug(gw, house, "9000011")
    ids = [*SALON, "9000011"]
    _, p = await mgr.start("away", ids, 18.0, clock() + 3600, label="a")
    await settle(clock, gw, house, svc)
    for _ in range(3):  # past the FAILED grace and the targeted read
        clock.advance(10)
        svc.tick()
        await svc.verify()
    assert all(house.radiators[i].target == 18.0 for i in SALON)
    assert p.status == "confirmed" and p.error_code is None
    assert p.offline == ("9000011",)
    assert p.view()["offline"] == ["9000011"]


async def test_restore_keeps_an_offline_radiator_for_a_later_try(env):
    """A radiator that took the away and went offline before its end is not dropped by a
    restore the others confirmed: it is retried, so it does not stay at the away setpoint."""
    clock, gw, house, svc, _, mgr = env
    ids = [*SALON, "9000011"]
    await mgr.start("away", ids, 18.0, clock() + 60, label="a")
    await settle(clock, gw, house, svc)
    _unplug(gw, house, "9000011")
    clock.advance(60)
    [r] = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert r.status == "confirmed" and r.offline == ("9000011",)
    await mgr.tick()  # the restored radiators are read back, then leave
    [o] = mgr.active()
    assert o["radiator_ids"] == ["9000011"]
    # Back online: the next try restores it and the override ends.
    url = house.radiators["9000011"].heater_url
    gw.devices[url].states["core:StatusState"] = "available"
    house.apply(StateChange(url, "core:StatusState", "available"), event=False)
    clock.advance(RESTORE_RETRY_FIRST_S)
    [again] = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert again.status == "confirmed" and again.offline == ()
    assert house.radiators["9000011"].mode == "program"
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []


async def test_an_offline_radiator_changed_by_hand_before_the_retry_is_left_alone(env):
    clock, gw, house, svc, _, mgr = env
    ids = [*SALON, "9000011"]
    await mgr.start("away", ids, 18.0, clock() + 60, label="a")
    await settle(clock, gw, house, svc)
    _unplug(gw, house, "9000011")
    clock.advance(60)
    await mgr.tick()
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active()[0]["radiator_ids"] == ["9000011"]
    # Back online, set to programme on the panel before Kelvin's retry.
    url = house.radiators["9000011"].heater_url
    for name, value in (("core:StatusState", "available"), ("core:OperatingModeState", "internal")):
        gw.devices[url].states[name] = value
        house.apply(StateChange(url, name, value), event=False)
    sent = len(gw.executed)
    clock.advance(RESTORE_RETRY_FIRST_S)
    assert await mgr.tick() == []
    assert len(gw.executed) == sent and house.radiators["9000011"].mode == "program"
    assert mgr.active() == []


# « Jusqu’à mon retour »: an open-ended away (ends_at None). Kelvin's away is manual mode at a
# setpoint, which the radiator holds with no end of its own (docs/overkiz-notes.md): nothing is
# re-sent while it runs, and « Terminer » restores exactly as a dated away does.


async def test_open_ended_away_runs_until_cancelled_and_restores(env):
    clock, gw, house, svc, db, mgr = env
    ids = ["9500003", "9000011"]  # programme 20.0 and programme 19.0
    o, p = await mgr.start("away", ids, 12.0, None, label="a")
    await settle(clock, gw, house, svc)
    assert p.status == "confirmed"
    [v] = mgr.active()
    assert v["ends_at"] is None and v["open_ended"] is True and v["kind"] == "away"
    sent = len(gw.executed)
    clock.advance(400 * 86400)  # far beyond any planned end: still running, nothing re-sent
    assert await mgr.tick() == []
    assert len(gw.executed) == sent
    assert all(house.radiators[i].target == 12.0 for i in ids)
    r = await mgr.cancel(o.id)
    ended_at = clock()
    sent_restore = [(c.device_url, c.name, c.parameters) for c in gw.executed[-1]]
    h = {i: house.radiators[i].heater_url for i in ids}
    assert sent_restore == [  # the restore order: target, then mode (CLAUDE.md)
        (h["9500003"], "setTargetTemperature", (20.0,)),
        (h["9500003"], "setOperatingMode", ("internal",)),
        (h["9500003"], "setComfortTemperature", (20.0,)),
        (h["9000011"], "setTargetTemperature", (19.0,)),
        (h["9000011"], "setOperatingMode", ("internal",)),
        (h["9000011"], "setComfortTemperature", (19.0,)),
    ]
    await settle(clock, gw, house, svc)
    assert r.status == "confirmed"
    assert house.radiators["9500003"].mode == "program"
    assert house.radiators["9000011"].mode == "program"
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []
    assert db.rows("SELECT id, start, end, ended FROM away_log") == [
        (o.id, o.created_at, ended_at, 1)
    ]


async def test_open_ended_away_sends_what_a_dated_away_sends(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("away", list(SALON), 12.0, clock() + 3600, label="a")
    dated = [(c.device_url, c.name, c.parameters) for c in gw.executed[-1]]
    await settle(clock, gw, house, svc)
    clock2 = ManualClock(1_000_000.0)
    gw2 = FakeGateway(clock=clock2)
    house2 = build_house(gw2.root, list(gw2.devices.values()))
    svc2 = CommandService(gw2, house2, clock=clock2, wall=clock2)
    mgr2 = OverrideManager(Database(":memory:"), house2, svc2, wall=clock2)
    await mgr2.start("away", list(SALON), 12.0, None, label="a")
    assert [(c.device_url, c.name, c.parameters) for c in gw2.executed[-1]] == dated


async def test_open_ended_away_survives_restart(env):
    clock, gw, house, svc, db, mgr = env
    o, _ = await mgr.start("away", list(house.radiators), 12.0, None, label="a")
    await settle(clock, gw, house, svc)
    mgr2 = OverrideManager(db, house, svc, wall=clock)
    [v] = mgr2.active()
    assert v["id"] == o.id and v["ends_at"] is None and v["open_ended"] is True
    clock.advance(30 * 86400)
    assert await mgr2.tick() == []
    await mgr2.cancel(o.id)
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].mode == "program"
    assert house.radiators["9000022"].mode == "off"
    await mgr2.tick()  # the restored radiators are read back, then leave
    assert mgr2.active() == []


async def test_open_ended_away_restore_retries_an_offline_radiator(env):
    clock, gw, house, svc, _, mgr = env
    ids = [*SALON, "9000011"]
    o, _ = await mgr.start("away", ids, 18.0, None, label="a")
    await settle(clock, gw, house, svc)
    _unplug(gw, house, "9000011")
    r = await mgr.cancel(o.id)
    await settle(clock, gw, house, svc)
    assert r.status == "confirmed" and r.offline == ("9000011",)
    await mgr.tick()  # the restored radiators are read back, then leave
    [left] = mgr.active()
    assert left["radiator_ids"] == ["9000011"] and left["restoring"] is True
    assert left["ends_at"] is not None  # ended: its end is the time « Terminer » was pressed
    url = house.radiators["9000011"].heater_url
    gw.devices[url].states["core:StatusState"] = "available"
    house.apply(StateChange(url, "core:StatusState", "available"), event=False)
    clock.advance(RESTORE_RETRY_FIRST_S)
    [again] = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert again.status == "confirmed"
    assert house.radiators["9000011"].mode == "program"
    await mgr.tick()  # the restored radiators are read back, then leave
    assert mgr.active() == []


async def test_open_ended_away_sorts_after_dated_overrides(env):
    clock, gw, house, svc, _, mgr = env
    await mgr.start("away", list(SALON), 12.0, None, label="a")
    await settle(clock, gw, house, svc)
    await mgr.start("boost", ["9000022"], 21.0, clock() + 3600, label="b")
    await settle(clock, gw, house, svc)
    assert [o["kind"] for o in mgr.active()] == ["boost", "away"]
    assert [o["kind"] for o in mgr.peek()] == ["boost", "away"]


async def test_a_dated_away_replaces_an_open_ended_one(env):
    """« Prolonger… » on an open-ended away sets a date: the radiators' saved state carries over."""
    clock, gw, house, svc, _, mgr = env
    first, _ = await mgr.start("away", ["9500003"], 12.0, None, label="a")
    await settle(clock, gw, house, svc)
    second, _ = await mgr.start("away", ["9500003"], 14.0, clock() + 600, label="a")
    await settle(clock, gw, house, svc)
    [v] = mgr.active()
    assert v["id"] == second.id and v["open_ended"] is False
    assert second.previous["9500003"] == {"mode": "program", "target": 20.0, "comfort": 20.0}
    clock.advance(600)
    await mgr.tick()
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].mode == "program"


async def test_only_an_away_may_be_open_ended(env):
    clock, *_, mgr = env
    with pytest.raises(ValueError):
        await mgr.start("boost", ["9500003"], 21.0, None, label="b")


async def test_a_stored_open_ended_boost_row_is_skipped(tmp_path):
    db = Database(tmp_path / "k.db")
    db.execute(
        "INSERT INTO overrides (id, payload) VALUES (?, ?)",
        (
            "x",
            json.dumps(
                {
                    "id": "x",
                    "kind": "boost",
                    "radiator_ids": ["9500003"],
                    "temperature": 21.0,
                    "ends_at": None,
                }
            ),
        ),
    )
    clock = ManualClock(1_000_000.0)
    gw = FakeGateway(clock=clock)
    house = build_house(gw.root, list(gw.devices.values()))
    svc = CommandService(gw, house, clock=clock, wall=clock)
    assert OverrideManager(db, house, svc, wall=clock).active() == []


async def test_away_leaves_a_radiator_that_is_off_alone(env):
    clock, gw, house, svc, _, mgr = env
    ids = ["9500003", "9000022"]  # programme 20.0 and off 16.5
    o, p = await mgr.start("away", ids, 17.0, None, label="a")
    sent = {c.device_url for c in gw.executed[-1]}
    assert house.radiators["9000022"].heater_url not in sent
    assert o.radiator_ids == ["9500003"] and p.radiator_ids == ("9500003",)
    await settle(clock, gw, house, svc)
    assert house.radiators["9000022"].mode == "off"
    assert house.radiators["9000022"].target == 16.5
    await mgr.cancel(o.id)
    assert {c.device_url for c in gw.executed[-1]} == {house.radiators["9500003"].heater_url}
    await settle(clock, gw, house, svc)
    await mgr.tick()  # the restored radiators are read back, then leave
    assert house.radiators["9000022"].mode == "off" and mgr.active() == []


async def test_away_with_every_radiator_off_is_refused(env):
    clock, gw, house, svc, _, mgr = env
    before = len(gw.executed)
    with pytest.raises(CommandError) as e:
        await mgr.start("away", ["9000022"], 17.0, None, label="a")
    assert e.value.code == "away_all_off"
    assert len(gw.executed) == before and mgr.active() == []


async def test_an_override_saves_the_radiator_state_read_fresh(env):
    """The end writes the saved target back, and on Sauter that target is the programme's
    Confort: it must come from the radiator, not from a copy Kelvin let go stale."""
    clock, gw, house, svc, _, mgr = env
    url = house.radiators["9500003"].heater_url
    # Confort and the manual setpoint moved on the radiator without an event.
    gw.devices[url].states["core:TargetTemperatureState"] = 21.5
    gw.devices[url].states["core:ComfortRoomTemperatureState"] = 21.5
    assert house.radiators["9500003"].target == 20.0
    o, _ = await mgr.start("away", ["9500003"], 17.0, None, label="a")
    assert o.previous["9500003"] == {"mode": "program", "target": 21.5, "comfort": 21.5}
    await settle(clock, gw, house, svc)
    await mgr.cancel(o.id)
    restore = [(c.name, c.parameters) for c in gw.executed[-1]]
    assert restore == [
        ("setTargetTemperature", (21.5,)),
        ("setOperatingMode", ("internal",)),
        ("setComfortTemperature", (21.5,)),
    ]


async def test_a_failed_fresh_read_keeps_kelvins_copy(env):
    clock, gw, house, svc, _, mgr = env
    gw.broken_devices.add(house.radiators["9500003"].heater_url)
    o, p = await mgr.start("away", ["9500003"], 17.0, None, label="a")
    assert o.previous["9500003"] == {"mode": "program", "target": 20.0, "comfort": 20.0}
    assert gw.failed_state_reads == 1


async def test_a_radiator_already_held_is_not_read_again(env):
    clock, gw, house, svc, _, mgr = env
    o, _ = await mgr.start("boost", list(SALON), 21.0, clock() + 3600, label="b")
    await settle(clock, gw, house, svc)
    reads = gw.state_reads
    a, _ = await mgr.start("away", list(SALON), 17.0, None, label="a")
    assert gw.state_reads == reads  # the boost's saved state is inherited, not re-read


async def test_a_restored_room_stays_restoring_until_its_confort_is_read_back(env):
    """2026-11-08 on a real house: a Sauter radiator's manual setpoint is also its Confort. The
    away's 17 °C showed up as Confort 17 in Kelvin's copy; « Terminer » put the radiator back at
    20.5 without reporting Confort, and a −/+ tap five seconds later sent « confort 17,5 °C ». The
    override now ends only once a targeted read shows the radiator's real states."""
    clock, gw, house, svc, _, mgr = env
    r = house.radiators["9500003"]
    url = r.heater_url
    comfort = r.comfort
    o, _ = await mgr.start("away", ["9500003"], 17.0, None, label="a")
    await settle(clock, gw, house, svc)
    # During the away the radiator's Confort is its manual setpoint, and a periodic read sees it.
    gw.devices[url].states["core:ComfortRoomTemperatureState"] = 17.0
    house.reload_device(url, await gw.device_states(url))
    assert r.comfort == 17.0
    await mgr.cancel(o.id)
    await settle(clock, gw, house, svc)
    # Since 2026-12-13 the restore names Confort, so Kelvin's copy is right at once; the read
    # back stays as the proof of the radiator's real states before the −/+ come back.
    assert r.mode == "program" and r.comfort == comfort
    [view] = mgr.active()
    assert view["restoring"] is True  # so the room shows no −/+ to send it from
    reads = gw.state_reads
    await mgr.tick()
    assert gw.state_reads == reads + 1 and r.comfort == comfort
    assert mgr.active() == []


async def test_an_away_puts_the_programmes_confort_back_itself(env):
    """2026-12-13 on a real house (and 11-14, 11-29, 12-12): after « Terminer » every room in
    programme still read « Confort 17 » (the away's setpoint), and the owner set Confort again by
    hand in each room. The restore's target and mode were confirmed, yet no Confort state followed
    and the read back brought the stale one. The restore now names Confort itself, so the radiator
    reports it and the programme's Confort is what it was before the away."""
    clock, gw, house, svc, _, mgr = env
    r = house.radiators["9500003"]
    url = r.heater_url
    comfort = r.comfort
    assert comfort is not None and r.mode == "program"
    o, _ = await mgr.start("away", ["9500003"], 17.0, None, label="a")
    assert o.previous["9500003"]["comfort"] == comfort
    await settle(clock, gw, house, svc)
    # During the away the manual setpoint is the Confort register, and a periodic read sees it.
    gw.devices[url].states["core:ComfortRoomTemperatureState"] = 17.0
    house.reload_device(url, await gw.device_states(url))
    assert r.comfort == 17.0
    await mgr.cancel(o.id)
    restore = [(c.name, c.parameters) for c in gw.executed[-1]]
    assert restore == [
        ("setTargetTemperature", (20.0,)),
        ("setOperatingMode", ("internal",)),
        ("setComfortTemperature", (comfort,)),
    ]
    await settle(clock, gw, house, svc)
    # No read back needed: the radiator itself said its Confort.
    assert r.mode == "program" and r.comfort == comfort
    await mgr.tick()
    assert mgr.active() == [] and r.comfort == comfort


async def test_a_restore_to_manual_or_off_sends_no_confort(env):
    clock, gw, house, svc, _, mgr = env
    await svc.submit("m", ("9500003",), plan_mode(house.radiators["9500003"], "manual"))
    await settle(clock, gw, house, svc)
    o, _ = await mgr.start("boost", ["9500003", "9000022"], 12.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    await mgr.cancel(o.id)
    assert "setComfortTemperature" not in [c.name for c in gw.executed[-1]]


async def test_an_override_stored_before_confort_was_saved_restores_its_target_as_confort(env):
    clock, gw, house, svc, db, mgr = env
    o, _ = await mgr.start("away", ["9500003"], 17.0, None, label="a")
    await settle(clock, gw, house, svc)
    del o.previous["9500003"]["comfort"]
    await mgr.cancel(o.id)
    assert [(c.name, c.parameters) for c in gw.executed[-1]][-1] == (
        "setComfortTemperature",
        (20.0,),
    )


async def _to_programme_by_hand(clock, gw, house, svc, ids):
    rads = [house.radiators[i] for i in ids]
    planned = plan_mode(rads[0], "program")
    for x in rads[1:]:
        planned = planned + plan_mode(x, "program")
    p = await svc.submit("Programme", tuple(ids), planned)
    await settle(clock, gw, house, svc)
    assert p.status == "confirmed"


async def test_an_abandoned_open_ended_away_closes_its_log_row(env):
    """An away every radiator left by hand is dropped without a restore: its `away_log` row must
    end then, or an open-ended one counts every later day as an absence."""
    clock, gw, house, svc, db, mgr = env
    o, _ = await mgr.start("away", list(SALON), 12.0, None, label="a")
    await settle(clock, gw, house, svc)
    clock.advance(3 * 86400)
    await _to_programme_by_hand(clock, gw, house, svc, SALON)
    dropped_at = clock()
    assert await mgr.tick() == []
    assert mgr.active() == []
    assert db.rows("SELECT id, start, end, ended FROM away_log") == [
        (o.id, o.created_at, dropped_at, 1)
    ]


def _plug(gw, house, rid):
    url = house.radiators[rid].heater_url
    gw.devices[url].states["core:StatusState"] = "available"
    house.apply(StateChange(url, "core:StatusState", "available"), event=False)


async def test_a_restore_waits_for_an_offline_radiator_without_sending(env):
    """A restore whose radiators are all unreachable was sent every 30 min for ever: each try a
    failed execution, a `command_log` row and an alert. It now waits until one is reachable."""
    clock, gw, house, svc, db, mgr = env
    o, _ = await mgr.start("away", ["9000011"], 18.0, clock() + 60, label="a")
    await settle(clock, gw, house, svc)
    _unplug(gw, house, "9000011")
    sent = len(gw.executed)
    clock.advance(60)
    for _ in range(12):  # six hours of ticks
        assert await mgr.tick() == []
        clock.advance(1800)
    assert len(gw.executed) == sent
    [view] = mgr.active()
    assert view["radiator_ids"] == ["9000011"] and view["restoring"] is True
    assert db.rows("SELECT ended FROM away_log") == [(1,)]  # the away itself did end
    _plug(gw, house, "9000011")
    [again] = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert again.status == "confirmed"
    assert house.radiators["9000011"].mode == "program"
    await mgr.tick()  # the restored radiator is read back, then leaves
    assert mgr.active() == []


async def test_a_restore_is_given_up_after_a_week_offline(env, caplog):
    clock, gw, house, svc, db, mgr = env
    await mgr.start("boost", ["9000011"], 21.0, clock() + 60, label="b")
    await settle(clock, gw, house, svc)
    _unplug(gw, house, "9000011")
    sent = len(gw.executed)
    clock.advance(60)
    assert await mgr.tick() == []
    clock.advance(RESTORE_GIVE_UP_S - 1)
    # The bound is stored: a restart in between does not start the week again.
    mgr2 = OverrideManager(db, house, svc, wall=clock)
    assert await mgr2.tick() == []
    assert len(mgr2.active()) == 1
    clock.advance(1)
    with caplog.at_level("WARNING"):
        assert await mgr2.tick() == []
    assert mgr2.active() == [] and db.rows("SELECT * FROM overrides") == []
    assert len(gw.executed) == sent
    assert "restore given up" in caplog.text
    assert "9000011" not in caplog.text  # no radiator id in a log


async def test_a_start_that_got_no_answer_is_kept_and_restored_when_it_did_run(env):
    """A timeout or a dropped connection after Overkiz took the command: the pending reads
    failed, yet the radiators switch. Without the override nothing would ever put them back
    (and an away would have no log row)."""
    clock, gw, house, svc, db, mgr = env
    gw.fail_next_execute = UnansweredError("TimeoutError")
    o, p = await mgr.start("away", ["9500003"], 12.0, clock() + 3600, label="a")
    assert p.status == "failed" and p.reason_code == "network"
    assert [v["id"] for v in mgr.active()] == [o.id]
    assert await mgr.tick() == [] and len(mgr.active()) == 1  # not judged before the states
    for e in p.planned.expectations:  # Overkiz did run it
        gw.push_state(e.device_url, e.name, e.value)
    await settle(clock, gw, house, svc)
    clock.advance(PROVISIONAL_WAIT_S)
    assert await mgr.tick() == [] and len(mgr.active()) == 1
    assert db.rows("SELECT id, ended FROM away_log") == [(o.id, 0)]
    clock.advance(3600)
    [r] = await mgr.tick()
    await settle(clock, gw, house, svc)
    assert r.status == "confirmed"
    assert house.radiators["9500003"].mode == "program"
    assert house.radiators["9500003"].target == 20.0
    await mgr.tick()
    assert mgr.active() == []


async def test_a_start_that_got_no_answer_and_never_ran_is_dropped(env):
    clock, gw, house, svc, db, mgr = env
    gw.fail_next_execute = UnansweredError("ServerDisconnectedError")
    o, p = await mgr.start("away", ["9500003"], 12.0, None, label="a")
    assert p.status == "failed"
    clock.advance(PROVISIONAL_WAIT_S - 1)
    assert await mgr.tick() == [] and len(mgr.active()) == 1
    clock.advance(1)
    sent = len(gw.executed)
    assert await mgr.tick() == []
    assert mgr.active() == [] and db.query("SELECT id FROM overrides") == []
    assert len(gw.executed) == sent  # nothing to restore
    assert db.rows("SELECT id, ended FROM away_log") == [(o.id, 1)]


async def test_an_unanswered_start_does_not_take_over_the_away_it_would_replace(env):
    clock, gw, house, svc, _, mgr = env
    first, _ = await mgr.start("away", ["9500003"], 12.0, None, label="a")
    await settle(clock, gw, house, svc)
    gw.fail_next_execute = UnansweredError("TimeoutError")
    await mgr.start("away", ["9500003"], 14.0, None, label="a")
    clock.advance(PROVISIONAL_WAIT_S)
    await mgr.tick()  # the second never ran: dropped, the first still holds its radiator
    [v] = mgr.active()
    assert v["id"] == first.id and v["radiator_ids"] == ["9500003"]
    await mgr.cancel(first.id)
    await settle(clock, gw, house, svc)
    assert house.radiators["9500003"].mode == "program"
    assert house.radiators["9500003"].target == 20.0


async def _restored_awaiting_read_back(env):
    """An away on one radiator, ended and confirmed; Kelvin's copy of its Confort is stale."""
    clock, gw, house, svc, _, mgr = env
    r = house.radiators["9500003"]
    comfort = r.comfort
    o, _ = await mgr.start("away", ["9500003"], 17.0, None, label="a")
    await settle(clock, gw, house, svc)
    gw.devices[r.heater_url].states["core:ComfortRoomTemperatureState"] = 17.0
    house.reload_device(r.heater_url, await gw.device_states(r.heater_url))
    await mgr.cancel(o.id)
    await settle(clock, gw, house, svc)
    assert r.comfort == comfort and mgr.active()[0]["restoring"] is True
    return o, r, comfort


async def test_a_failed_read_back_keeps_the_radiator_for_the_next_tick(env):
    """The read back is what makes the room's −/+ safe again: a read that failed proved nothing,
    so the radiator must not leave the override on it."""
    clock, gw, house, svc, _, mgr = env
    o, r, comfort = await _restored_awaiting_read_back(env)
    gw.fail_states = GatewayError("down")
    sent = len(gw.executed)
    assert await mgr.tick() == []
    [view] = mgr.active()
    assert view["restoring"] is True and view["radiator_ids"] == ["9500003"]
    assert len(gw.executed) == sent  # and no second restore is sent
    gw.fail_states = None
    await mgr.tick()
    assert r.comfort == comfort and mgr.active() == []


async def test_a_read_back_that_keeps_failing_is_given_up(env, caplog):
    clock, gw, house, svc, _, mgr = env
    await _restored_awaiting_read_back(env)
    gw.fail_states = GatewayError("down")
    for _ in range(READBACK_TRIES - 1):
        await mgr.tick()
    assert len(mgr.active()) == 1
    with caplog.at_level("WARNING"):
        await mgr.tick()
    assert mgr.active() == []
    assert "not read back" in caplog.text


async def test_cancel_reads_nothing_back_while_disconnected(tmp_path):
    clock = ManualClock(1_000_000.0)
    gw = FakeGateway(clock=clock)
    house = build_house(gw.root, list(gw.devices.values()))
    svc = CommandService(gw, house, clock=clock, wall=clock)
    connected = [True]
    mgr = OverrideManager(
        Database(tmp_path / "k.db"), house, svc, wall=clock, is_connected=lambda: connected[0]
    )
    o, _ = await mgr.start("away", ["9500003", "9000011"], 17.0, None, label="a")
    await settle(clock, gw, house, svc)
    _unplug(gw, house, "9000011")  # stays in the override, so the id is still there to cancel
    await mgr.cancel(o.id)
    await settle(clock, gw, house, svc)
    connected[0] = False
    reads = gw.state_reads
    assert await mgr.cancel(o.id) is None
    assert gw.state_reads == reads
    assert mgr.active()[0]["radiator_ids"] == ["9500003", "9000011"]
