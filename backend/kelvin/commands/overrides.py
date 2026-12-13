"""Kelvin-managed temporary overrides: boost (a room) and away (the house). Spec §4."""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, field, fields
from typing import Any, Literal
from uuid import uuid4

from kelvin.commands.service import CONFIRM_TIMEOUT, CommandService, Pending
from kelvin.commands.translate import CommandError, Planned, plan_mode, plan_setpoint
from kelvin.house.model import House, Radiator
from kelvin.labels import Label
from kelvin.overkiz.errors import GatewayError
from kelvin.recorder import away as away_log
from kelvin.recorder.db import Database

log = logging.getLogger(__name__)

Kind = Literal["boost", "away"]
RESTORABLE_MODES = ("off", "manual", "program")
# How long past ends_at a radiator whose state is not loaded may hold up its restore.
UNLOADED_WAIT = 3600.0
# A restore the device did not confirm is retried after 30 s, then 1, 2, 4… min, at most every
# 30 min: a dead radiator must not cost one Overkiz execution per tick forever.
RESTORE_RETRY_FIRST_S = 30.0
RESTORE_RETRY_MAX_S = 1800.0
# A restore waits for a radiator that is unreachable (core:StatusState) without sending anything.
# One still unreachable this long after the restore began is given up: the override is dropped and
# the radiator keeps whatever it holds when it comes back.
RESTORE_GIVE_UP_S = 7 * 86400.0
# An override whose start got no answer from Overkiz (it may have run all the same) is kept this
# long before its radiators' states say whether it holds them.
PROVISIONAL_WAIT_S = CONFIRM_TIMEOUT
# A restored radiator whose read back fails stays in its override for the next tick; after this
# many failed rounds it leaves unread (a device that never answers must not cost a read a tick).
READBACK_TRIES = 5


def restore_retry_delay(failures: int) -> float:
    return min(RESTORE_RETRY_FIRST_S * 2 ** (failures - 1), RESTORE_RETRY_MAX_S)


@dataclass
class Override:
    id: str
    kind: Kind
    radiator_ids: list[str]
    temperature: float
    # None: an open-ended away (« Jusqu’à mon retour »), ended only by the owner. Kelvin's away
    # is manual mode at a setpoint (docs/overkiz-notes.md), which the radiator holds with no end
    # of its own: nothing is re-sent while it runs.
    ends_at: float | None
    previous: dict[str, dict[str, Any]] = field(default_factory=dict)
    room_id: str | None = None
    created_at: float = 0.0
    # Ended (expired or cancelled); kept until the restore is confirmed by the device.
    restoring: bool = False
    # When the restore began (0: not yet), stored so the give-up bound holds across restarts.
    restore_since: float = 0.0

    def view(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "room_id": self.room_id,
            "radiator_ids": list(self.radiator_ids),
            "temperature": self.temperature,
            "ends_at": self.ends_at,
            "open_ended": self.ends_at is None,
            "restoring": self.restoring,
            # When it started (epoch s; None for a row stored before it was kept): the room chart
            # names that span « Chauffe temporaire » or « Absence ».
            "created_at": self.created_at or None,
        }

    @classmethod
    def from_payload(cls, payload: str) -> Override:
        """Parse a stored row; unknown keys are ignored, anything malformed raises."""
        data = json.loads(payload)
        if not isinstance(data, dict):
            raise ValueError("payload is not an object")
        names = {f.name for f in fields(cls)}
        o = cls(**{k: v for k, v in data.items() if k in names})
        if not isinstance(o.id, str) or o.kind not in ("boost", "away"):
            raise ValueError("bad id or kind")
        if not isinstance(o.radiator_ids, list) or not all(
            isinstance(i, str) for i in o.radiator_ids
        ):
            raise ValueError("bad radiator_ids")
        if not isinstance(o.previous, dict) or not all(
            isinstance(v, dict) for v in o.previous.values()
        ):
            raise ValueError("bad previous")
        if o.room_id is not None and not isinstance(o.room_id, str):
            raise ValueError("bad room_id")
        o.temperature = float(o.temperature)
        if o.ends_at is not None:
            o.ends_at = float(o.ends_at)
        elif o.kind != "away":
            raise ValueError("only an away may be open-ended")
        o.created_at = float(o.created_at)
        o.restoring = bool(o.restoring)
        o.restore_since = float(o.restore_since)
        return o


def _end_order(o: Override) -> tuple[bool, float]:
    """Soonest end first; an open-ended away after every dated one."""
    return (o.ends_at is None, o.ends_at or 0.0)


class OverrideManager:
    def __init__(
        self,
        db: Database,
        house: House,
        commands: CommandService,
        *,
        wall: Callable[[], float] = time.time,
        is_connected: Callable[[], bool] = lambda: True,
    ) -> None:
        self.db = db
        self.house = house
        self.commands = commands
        self.wall = wall
        self.is_connected = is_connected
        # start/cancel/tick read state, await a submit, then write state: serialise them.
        self._lock = asyncio.Lock()
        self._restore_pending: dict[str, tuple[Pending, list[str]]] = {}
        # Backoff state is in memory only: after a restart each override gets one immediate
        # retry, then backs off again. Accepted.
        self._failures: dict[str, int] = {}  # override id → consecutive failed restores
        self._retry_at: dict[str, float] = {}  # override id → no restore before this wall time
        # override id → radiators whose restore is confirmed but not read back yet. On Sauter the
        # manual setpoint is also the programme's Confort, and the radiator reports only the states
        # a command names: until one targeted read shows its Confort back, Kelvin's copy still holds
        # the override's setpoint, and a −/+ tap would send a Confort computed from it (2026-11-08,
        # « Salon : confort 17,5 °C » five seconds after « Terminer »). The override stays
        # « restoring » (no stepper) until that read; memory only, like the backoff.
        self._readback: dict[str, list[str]] = {}
        self._readback_failures: dict[str, int] = {}  # override id → failed read-back rounds
        # override id → until when a start that got no answer is not judged abandoned (memory
        # only: after a restart the states decide at once).
        self._provisional: dict[str, float] = {}
        self._items: dict[str, Override] = {}
        for row in db.query("SELECT id, payload FROM overrides"):
            try:
                o = Override.from_payload(row["payload"])
            except Exception as e:
                log.warning("skipping unreadable override row %r: %s", row.get("id"), e)
                continue
            self._items[o.id] = o

    def active(self) -> list[dict[str, Any]]:
        self._reap()
        return [o.view() for o in sorted(self._items.values(), key=_end_order)]

    def peek(self) -> list[dict[str, Any]]:
        """The overrides as `active()` lists them, without settling finished restores: for
        readers that must never write (the MCP tools, Plan 13)."""
        return [o.view() for o in sorted(self._items.values(), key=_end_order)]

    def _save(self, o: Override) -> None:
        self.db.execute(
            "INSERT OR REPLACE INTO overrides (id, payload) VALUES (?, ?)",
            (o.id, json.dumps(asdict(o))),
        )

    def _delete(self, o: Override) -> None:
        self._items.pop(o.id, None)
        self._restore_pending.pop(o.id, None)
        self._failures.pop(o.id, None)
        self._retry_at.pop(o.id, None)
        self._readback.pop(o.id, None)
        self._readback_failures.pop(o.id, None)
        self._provisional.pop(o.id, None)
        self.db.execute("DELETE FROM overrides WHERE id = ?", (o.id,))

    def _drop(self, o: Override, rid: str) -> None:
        if rid in o.radiator_ids:
            o.radiator_ids.remove(rid)
        o.previous.pop(rid, None)

    def _reap(self) -> None:
        """Settle finished restores: confirmed radiators leave the override; failed ones retry
        after a backoff."""
        for oid, (p, rids) in list(self._restore_pending.items()):
            if p.active:
                continue
            del self._restore_pending[oid]
            o = self._items.get(oid)
            if o is None:
                continue
            if p.status != "confirmed":
                if p.status == "failed":
                    n = self._failures.get(oid, 0) + 1
                    self._failures[oid] = n
                    delay = restore_retry_delay(n)
                    self._retry_at[oid] = self.wall() + delay
                    if n >= 3:
                        log.warning(
                            "override %s: restore failed %d times (%s); next try in %d s",
                            oid,
                            n,
                            p.error or "no reason given",
                            int(delay),
                        )
                continue
            back = self._readback.setdefault(oid, [])
            back.extend(r for r in rids if r not in p.offline and r not in back)
            if p.offline:
                # Confirmed for the reachable radiators; the offline ones keep the override and
                # are retried with the same backoff, so none stays at the override's setpoint.
                n = self._failures.get(oid, 0) + 1
                self._failures[oid] = n
                self._retry_at[oid] = self.wall() + restore_retry_delay(n)
            else:
                self._failures.pop(oid, None)
                self._retry_at.pop(oid, None)
            self._save(o)

    async def _read_back(self) -> None:
        """Read the restored radiators once (concurrently), then let them leave their override.
        One whose read failed stays for the next tick: nothing showed its real states."""
        for oid, rids in list(self._readback.items()):
            o = self._items.get(oid)
            if o is None:
                self._readback.pop(oid, None)
                self._readback_failures.pop(oid, None)
                continue
            known = [r for r in rids if r in self.house.radiators]
            read = await asyncio.gather(
                *(self._read(self.house.radiators[r].heater_url, "a restore") for r in known)
            )
            failed = [r for r, ok in zip(known, read, strict=True) if not ok]
            if failed:
                n = self._readback_failures.get(oid, 0) + 1
                self._readback_failures[oid] = n
                if n >= READBACK_TRIES:
                    log.warning(
                        "override %s: %d restored radiator(s) not read back after %d tries",
                        oid,
                        len(failed),
                        n,
                    )
                    failed = []
            if failed:
                self._readback[oid] = failed
            else:
                self._readback.pop(oid, None)
                self._readback_failures.pop(oid, None)
            for rid in rids:
                if rid not in failed:
                    self._drop(o, rid)
            if o.radiator_ids:
                self._save(o)
            else:
                self._delete(o)

    async def _read(self, url: str, why: str) -> bool:
        """One targeted state read; False when it failed (Kelvin's copy is unchanged)."""
        try:
            states = await self.commands.gateway.device_states(url)
        except GatewayError as e:
            log.warning("state read after %s failed (%s)", why, type(e).__name__)
            return False
        self.house.reload_device(url, states)
        return True

    def _holder(
        self, rid: str, *, kind: Kind | None = None, exclude: str | None = None
    ) -> Override | None:
        for o in self._items.values():
            if o.id != exclude and rid in o.radiator_ids and (kind is None or o.kind == kind):
                return o
        return None

    def _newer_holder(self, o: Override, rid: str) -> Override | None:
        """The next override stacked on top of o for this radiator, if any."""
        newer = [
            x
            for x in self._items.values()
            if x.id != o.id and rid in x.radiator_ids and x.created_at > o.created_at
        ]
        return min(newer, key=lambda x: x.created_at) if newer else None

    def _intended(self, r: Radiator) -> tuple[str, float | None]:
        """Mode and target the radiator is heading to (in-flight expectations, else house)."""
        mode, target = r.mode, r.target
        profile = r.profile  # Plan 12: the mode state and its values are the kind's
        for pend in self.commands.active():
            for e in pend.planned.expectations:
                if e.device_url != r.heater_url:
                    continue
                if e.name == profile.mode_state:
                    mode = profile.mode_of(e.value)
                elif e.name == "core:TargetTemperatureState":
                    target = float(e.value)
        return mode, target

    def _comfort(self, r: Radiator) -> float | None:
        """The programme's Confort the radiator is heading to (an in-flight send, else house)."""
        comfort = r.comfort
        for pend in self.commands.active():
            for e in pend.planned.expectations:
                if e.device_url == r.heater_url and e.name == "core:ComfortRoomTemperatureState":
                    comfort = float(e.value)
        return comfort

    def _ours(self, o: Override, r: Radiator) -> bool | None:
        """True: still on our setpoint. False: changed by hand. None: state not loaded."""
        mode, target = self._intended(r)
        if mode == "other":
            # A mode Kelvin does not map (e.g. frost set on the panel) is a hand change;
            # a missing mode state means we simply do not know yet.
            return None if r.get("heater", r.profile.mode_state or "") is None else False
        if mode == "manual" and target is None:
            return None
        return mode == "manual" and target is not None and abs(target - o.temperature) < 0.01

    def _half_restored(self, r: Radiator, prev: dict[str, Any]) -> bool:
        """A failed restore may have applied the target but not the mode: still ours."""
        mode, target = self._intended(r)
        t = prev.get("target")
        return (
            mode == "manual"
            and prev.get("mode") != "manual"
            and isinstance(t, int | float)
            and target is not None
            and abs(target - t) < 0.01
        )

    def _busy(self, o: Override) -> bool:
        return any(set(p.radiator_ids) & set(o.radiator_ids) for p in self.commands.active())

    def _abandoned(self, o: Override) -> bool:
        """Applied, yet no radiator holds our setpoint any more (all changed by hand).

        Judged only when no command touching it is in flight: that covers our own start
        (not applied yet) and a change that could still fail and leave our setpoint on.
        """
        if self._busy(o) or self.wall() < self._provisional.get(o.id, 0.0):
            return False
        for rid in o.radiator_ids:
            r = self.house.radiators.get(rid)
            if r is None:
                continue
            if self._newer_holder(o, rid) is not None or self._ours(o, r) is not False:
                return False
        return True

    async def start(
        self,
        kind: Kind,
        radiator_ids: list[str],
        temperature: float,
        ends_at: float | None,
        *,
        label: Label | str,
        room_id: str | None = None,
    ) -> tuple[Override, Pending]:
        async with self._lock:
            return await self._start(kind, radiator_ids, temperature, ends_at, label, room_id)

    async def _start(
        self,
        kind: Kind,
        radiator_ids: list[str],
        temperature: float,
        ends_at: float | None,
        label: Label | str,
        room_id: str | None,
    ) -> tuple[Override, Pending]:
        ids = list(dict.fromkeys(radiator_ids))
        if not ids:
            raise CommandError("no_radiator")
        for rid in ids:
            if rid not in self.house.radiators:
                raise CommandError("radiator_unknown_id")
        now = self.wall()
        if ends_at is None and kind != "away":
            raise ValueError("only an away may be open-ended")  # a boost has its duration
        if ends_at is not None and ends_at <= now:
            raise CommandError("end_in_past")
        self._reap()
        await self._read_fresh(ids)
        rads = [self.house.radiators[i] for i in ids]
        if kind == "away":
            # A radiator the owner switched off stays off: an away never turns one on (owner,
            # 2026-11-07), and its end has nothing to put back for it.
            rads = [r for r in rads if self._intended(r)[0] != "off"]
            if not rads:
                raise CommandError("away_all_off")
            ids = [r.id for r in rads]
        planned: Planned | None = None
        for r in rads:
            part = plan_mode(r, "manual") + plan_setpoint(r, "manual", temperature)
            planned = part if planned is None else planned + part
        assert planned is not None
        previous: dict[str, dict[str, Any]] = {}
        for r in rads:
            same = self._holder(r.id, kind=kind)
            if same is not None:
                previous[r.id] = dict(same.previous[r.id])
            else:
                mode, target = self._intended(r)
                previous[r.id] = {"mode": mode, "target": target, "comfort": self._comfort(r)}
        # Strictly increasing so ordering between overlapping overrides is never ambiguous.
        created_at = max([now, *(x.created_at + 1e-6 for x in self._items.values())])
        o = Override(
            id=uuid4().hex[:12],
            kind=kind,
            radiator_ids=ids,
            temperature=float(temperature),
            ends_at=ends_at,
            previous=previous,
            room_id=room_id,
            created_at=created_at,
        )
        pending = await self.commands.submit(label, tuple(ids), planned)
        # A send that got no answer may have run: radiators that did switch must be restored
        # at the end (and an away logged), so the override is kept and the states decide. If
        # they never arrive it is dropped as abandoned; until then an override it would have
        # replaced keeps its radiators too (the older one hands them over at its own end).
        provisional = pending.status == "failed" and pending.unanswered
        if pending.status == "failed" and not provisional:
            return o, pending
        if provisional:
            self._provisional[o.id] = now + PROVISIONAL_WAIT_S
        for r in rads:
            same = self._holder(r.id, kind=kind)
            if same is not None and not provisional:
                self._drop(same, r.id)
                if same.radiator_ids:
                    self._save(same)
                else:
                    if same.kind == "away":
                        away_log.record_end(self.db, same.id, now)
                    self._delete(same)
        self._items[o.id] = o
        self._save(o)
        if o.kind == "away":
            away_log.record_start(self.db, o.id, o.created_at, o.ends_at)
        return o, pending

    async def _read_fresh(self, ids: list[str]) -> None:
        """One targeted state read of each radiator whose state the override will save.

        The end restores the saved target, and on Sauter that target is also the programme's
        Confort (docs/overkiz-notes.md, 2026-11-07): a stale copy would be written back as the
        room's Confort. Radiators already held by an override (their saved state is inherited)
        or touched by a command in flight (its expectations say where they are heading) are
        not read; a failed read keeps the copy Kelvin has."""
        busy = {rid for p in self.commands.active() for rid in p.radiator_ids}
        urls = [
            self.house.radiators[rid].heater_url
            for rid in ids
            if rid not in busy and self._holder(rid) is None
        ]

        await asyncio.gather(*(self._read(u, "an override start") for u in urls))

    async def settle_restores(self) -> None:
        """Read back the radiators of restores confirmed since the last call (run as soon as a
        command settles, so a restored room shows its real Confort within seconds, not at the
        next tick)."""
        async with self._lock:
            self._reap()
            if self._readback and self.is_connected():
                await self._read_back()

    async def cancel(self, override_id: str) -> Pending | None:
        async with self._lock:
            self._reap()
            o = self._items[override_id]
            rp = self._restore_pending.get(o.id)
            if rp is not None and rp[0].active:
                return rp[0]
            if o.id in self._readback:
                if self.is_connected():
                    await self._read_back()  # restored already: only the read back is left
                return None
            now = self.wall()
            o.ends_at = (
                now if o.ends_at is None else min(o.ends_at, now)
            )  # due now, so a failed restore is retried
            return await self._restore(o, force=True)

    async def tick(self) -> list[Pending]:
        async with self._lock:
            self._reap()
            if self._readback and self.is_connected():
                await self._read_back()
            out: list[Pending] = []
            now = self.wall()
            for o in sorted(self._items.values(), key=lambda o: o.created_at):
                if o.id not in self._items:
                    continue  # removed while handling an earlier override
                if (o.ends_at is None or o.ends_at > now) and not o.restoring:
                    if self._abandoned(o):
                        log.info("override %s no longer holds any radiator; dropped", o.id)
                        if o.kind == "away":
                            # No restore will close its log row: an open-ended one would count
                            # every later day as an absence.
                            away_log.record_end(self.db, o.id, now)
                        self._delete(o)
                    continue
                if not self.is_connected():
                    continue
                rp = self._restore_pending.get(o.id)
                if (rp is not None and rp[0].active) or self._busy(o):
                    continue
                if now < self._retry_at.get(o.id, 0.0):
                    continue  # backing off after a failed restore
                p = await self._restore(o, force=False)
                if p is not None:
                    out.append(p)
            return out

    async def _restore(self, o: Override, *, force: bool) -> Pending | None:
        """Send one action putting every radiator still ours back to its previous state.

        The override stays (restoring) until that action is confirmed; radiators whose
        state is not loaded yet stay in it and are retried on later ticks.
        """
        now = self.wall()
        o.restoring = True
        if not o.restore_since:
            o.restore_since = now
        if o.kind == "away":
            away_log.record_end(self.db, o.id, now)
        planned: Planned | None = None
        rids: list[str] = []
        awaiting = self._readback.get(o.id, ())
        for rid in list(o.radiator_ids):
            if rid in awaiting:
                continue  # restored already; it leaves once it is read back
            prev = o.previous.get(rid)
            r = self.house.radiators.get(rid)
            if r is None or prev is None or prev.get("mode") not in RESTORABLE_MODES:
                self._drop(o, rid)
                continue
            newer = self._newer_holder(o, rid)
            if newer is not None:
                # A newer override owns the radiator now: it inherits our saved state.
                newer.previous[rid] = prev
                self._save(newer)
                self._drop(o, rid)
                continue
            if not force:
                ours = self._ours(o, r)
                if ours is None:
                    if o.ends_at is not None and now >= o.ends_at + UNLOADED_WAIT:
                        # no radiator id in a log (CLAUDE.md: log no ids)
                        log.warning(
                            "override %s: a radiator's state still unknown; not restored", o.id
                        )
                        self._drop(o, rid)
                    continue
                if not ours and not self._half_restored(r, prev):
                    self._drop(o, rid)  # changed by hand: leave it alone
                    continue
            try:
                part = plan_mode(r, prev["mode"])
            except CommandError:
                self._drop(o, rid)
                continue
            # The device keeps the manual setpoint in every mode: restore it first (I5).
            target = prev.get("target")
            if target is not None:
                try:
                    part = plan_setpoint(r, "manual", target) + part
                except (CommandError, TypeError, ValueError):
                    pass
            if prev["mode"] == "program":
                # Back in programme, name Confort too. The manual setpoint and Confort are one
                # register on Sauter, but the radiator reports only the states a command names:
                # without this, Kelvin (and the read back) kept the override's setpoint as the
                # room's Confort, and the owner set it again by hand (2026-12-13). Last, in
                # programme mode: the send verified on real radiators. A row stored before
                # Confort was saved falls back to its target (the same register).
                comfort = prev.get("comfort")
                try:
                    part = part + plan_setpoint(
                        r, "comfort", target if comfort is None else comfort
                    )
                except (CommandError, TypeError, ValueError):
                    pass  # no Confort on this kind, or none known: target and mode as before
            planned = part if planned is None else planned + part
            rids.append(rid)
        if not o.radiator_ids:
            self._delete(o)
            return None
        self._save(o)
        if planned is None:
            return None
        if not force and all(self.house.radiators[rid].reachable is False for rid in rids):
            # Nothing would reach a radiator: each try would be a failed execution, a
            # `command_log` row and an alert. Wait until one is seen reachable again.
            if now - o.restore_since >= RESTORE_GIVE_UP_S:
                log.warning(
                    "override %s: %d radiator(s) unreachable for %d days; restore given up",
                    o.id,
                    len(rids),
                    int(RESTORE_GIVE_UP_S // 86400),
                )
                self._delete(o)
            return None
        label = Label.of("boost_end" if o.kind == "boost" else "away_end")
        p = await self.commands.submit(label, tuple(rids), planned)
        self._restore_pending[o.id] = (p, rids)
        return p
