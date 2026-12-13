"""The holiday programme: a second weekly programme a radiator follows during the school holidays.

A radiator holds one programme. Kelvin keeps the other one (`holiday_programs`, schema v8) and
swaps them at the edges of a holiday:

- the holiday begins: the radiator's programme is saved as its usual one, the holiday programme
  is sent;
- the holiday ends: what the radiator holds is kept as the holiday programme (a change made
  during the holidays is next holidays' programme), the usual one is sent back.

The radiator stays the source of truth for the programme in force; the stored one is edited in
Kelvin only. Programmes are stored and sent as the device's own payload, so a saved programme
goes back exactly as the radiator reported it, locked days included. A swap is an ordinary
command (`CommandService`): confirmed by the programme state, judged radiator by radiator, and
tried again later for a radiator that did not take it (offline, refused), never while another
command is in flight on it. Nothing is sent to a radiator whose programme is not loaded.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from kelvin.commands.service import CommandService, Pending
from kelvin.commands.translate import (
    PROGRAM_STATE,
    CommandError,
    Planned,
    check_program_step,
    normalize_program,
    plan_program_payload,
    program_days,
    program_diff,
)
from kelvin.errors import UserError
from kelvin.holidays.service import HolidayService
from kelvin.house.model import House, Radiator, parse_program
from kelvin.labels import Label
from kelvin.recorder.db import Database

log = logging.getLogger(__name__)

# A swap a radiator did not take is tried again after 5 min, then 10, 20… at most every hour.
RETRY_FIRST_S = 300.0
RETRY_MAX_S = 3600.0

Payload = list[dict[str, list[dict[str, str]]]]


@dataclass
class Row:
    radiator_id: str
    holiday: Payload | None  # None: no holiday programme (any more)
    usual: Payload | None  # set while the radiator runs its holiday programme

    @property
    def switched(self) -> bool:
        return self.usual is not None


def _week(payload: Payload | None) -> dict[str, list[dict[str, str]]] | None:
    """A stored payload as the API shows a programme (readable days only)."""
    return None if payload is None else parse_program(payload)[0]


class HolidaySwitcher:
    def __init__(
        self,
        db: Database,
        house: House,
        commands: CommandService,
        calendar: HolidayService,
        *,
        wall: Callable[[], float] = time.time,
        is_connected: Callable[[], bool] = lambda: True,
        on_change: Callable[[], None] | None = None,
    ) -> None:
        self.db = db
        self.house = house
        self.commands = commands
        self.calendar = calendar
        self.wall = wall
        self.is_connected = is_connected
        self.on_change = on_change
        self._lock = asyncio.Lock()
        # kind → (pending, its radiators). Memory only: what a swap replaces is stored before it
        # is sent, so a restart in the middle loses nothing and the states decide.
        self._pending: dict[str, tuple[Pending, list[str]]] = {}
        self._failures = 0
        self._retry_at = 0.0

    # -- store -----------------------------------------------------------------------------

    def rows(self) -> dict[str, Row]:
        out = {}
        for rid, holiday, usual in self.db.rows(
            "SELECT radiator_id, holiday, usual FROM holiday_programs"
        ):
            out[rid] = Row(
                rid, json.loads(holiday) if holiday else None, json.loads(usual) if usual else None
            )
        return out

    def _put(self, row: Row) -> None:
        if row.holiday is None and row.usual is None:
            self.db.execute(
                "DELETE FROM holiday_programs WHERE radiator_id = ?", (row.radiator_id,)
            )
            return
        self.db.execute(
            "INSERT OR REPLACE INTO holiday_programs (radiator_id, holiday, usual)"
            " VALUES (?, ?, ?)",
            (
                row.radiator_id,
                json.dumps(row.holiday) if row.holiday is not None else None,
                json.dumps(row.usual) if row.usual is not None else None,
            ),
        )

    # -- editing ---------------------------------------------------------------------------

    def stored(self, rads: list[Radiator]) -> dict[str, dict[str, Any]]:
        """Per radiator: which programme it runs and the one Kelvin keeps for it."""
        rows = self.rows()
        out = {}
        for r in rads:
            row = rows.get(r.id)
            out[r.id] = {
                "on": "holiday" if row and row.switched else "usual",
                "holiday": _week(row.holiday) if row else None,
                "usual": _week(row.usual) if row else None,
            }
        return out

    def set_stored(
        self, rads: list[Radiator], which: str, week: dict[str, list[dict[str, str]]]
    ) -> None:
        """Write the programme Kelvin keeps (the one the radiators do not run now). `which`
        names the programme the caller believes it is editing: a swap that happened meanwhile
        answers `holiday_program_in_force` rather than writing the wrong one."""
        rows = self.rows()
        payloads = {}
        for r in rads:
            row = rows.get(r.id) or Row(r.id, None, None)
            if (which == "usual") != row.switched:
                raise UserError("holiday_program_in_force", 409)
            payload = normalize_program(week)
            check_program_step(r, payload)
            payloads[r.id] = (row, payload)
        for row, payload in payloads.values():
            if which == "usual":
                row.usual = payload
            else:
                row.holiday = payload
            self._put(row)
        self._changed()

    def remove(self, rads: list[Radiator]) -> None:
        """Drop the rooms' holiday programme. A radiator running it gets its usual programme
        back at the next tick, then its row goes."""
        rows = self.rows()
        for r in rads:
            row = rows.get(r.id)
            if row is not None:
                row.holiday = None
                self._put(row)
        self._changed()

    # -- swapping --------------------------------------------------------------------------

    def _loaded(self, r: Radiator) -> Payload | None:
        raw = r.get("heater", PROGRAM_STATE)
        return raw if program_days(raw) is not None and len(raw) == 7 else None

    def _busy(self, rid: str) -> bool:
        return any(rid in p.radiator_ids for p in self.commands.active())

    def _settle(self) -> None:
        for kind, (p, store) in list(self._pending.items()):
            if p.active:
                continue
            del self._pending[kind]
            rows = self.rows()
            done = [] if p.status != "confirmed" else [r for r in store if r not in p.offline]
            if kind == "end":
                for rid in done:
                    row = rows.get(rid)
                    if row is not None:
                        row.usual = None
                        self._put(row)
            # A start that a radiator did not take leaves it marked with its usual programme
            # still on it: the next tick sees that and tries again.
            if len(done) < len(store):
                self._failures += 1
                delay = min(RETRY_FIRST_S * 2 ** (self._failures - 1), RETRY_MAX_S)
                self._retry_at = self.wall() + delay
                log.warning(
                    "holiday programme: %d radiator(s) did not take the swap (%s); retry in %d s",
                    len(store) - len(done),
                    p.error or "offline",
                    int(delay),
                )
            else:
                self._failures = 0
                self._retry_at = 0.0
            self._changed()

    async def tick(self) -> list[Pending]:
        async with self._lock:
            self._settle()
            if self._pending or not self.is_connected() or self.wall() < self._retry_at:
                return []
            holiday = self.calendar.current() is not None
            start: list[tuple[Radiator, Row, Payload]] = []
            end: list[tuple[Radiator, Row, Payload | None]] = []
            changed = False
            for rid, row in self.rows().items():
                r = self.house.radiators.get(rid)
                want = holiday and row.holiday is not None
                if r is None:
                    continue  # a radiator gone from the house keeps its row: it may come back
                current = self._loaded(r)
                if current is None or self._busy(rid) or r.reachable is False:
                    continue
                if want and row.switched:
                    # Marked as swapped, yet it runs its usual programme and not the holiday
                    # one: the swap never applied (refused, or Kelvin restarted meanwhile).
                    if (
                        program_diff(row.usual, current) == []
                        and program_diff(row.holiday, current) != []
                    ):
                        row.usual = None
                        self._put(row)
                        changed = True
                    else:
                        continue
                if want == row.switched:
                    continue
                if want:
                    assert row.holiday is not None
                    if program_diff(row.holiday, current) == []:
                        continue  # it already runs these slots: nothing to swap, nothing to save
                    start.append((r, row, current))
                else:
                    assert row.usual is not None
                    if program_diff(row.usual, current) == []:
                        row.usual = None  # put back by hand: the holiday programme stays as stored
                        self._put(row)
                        changed = True
                        continue
                    end.append((r, row, current))
            out = []
            if start:
                out += await self._send(
                    "start",
                    [(r, row.holiday, current) for r, row, current in start if row.holiday],
                    Label.of("holiday_start"),
                )
            if end:
                out += await self._send(
                    "end",
                    [(r, row.usual, current) for r, row, current in end if row.usual],
                    Label.of("holiday_end"),
                )
            if changed:
                self._changed()
            return out

    async def _send(
        self, kind: str, items: list[tuple[Radiator, Payload, Payload | None]], label: Label
    ) -> list[Pending]:
        planned: Planned | None = None
        rids: list[str] = []
        rows = self.rows()
        for r, payload, current in items:
            try:
                part = plan_program_payload(r, payload)
            except CommandError:
                continue  # read-only or no programme any more: left alone
            planned = part if planned is None else planned + part
            rids.append(r.id)
            # Before anything is sent, keep what the radiator holds: its usual programme when a
            # holiday begins, its holiday programme (with what was changed during the holidays)
            # when one ends. A send that fails changes nothing on the radiator, so this stays true.
            row = rows[r.id]
            if kind == "start":
                row.usual = current
            elif row.holiday is not None:
                row.holiday = current
            self._put(row)
        if planned is None:
            return []
        self._changed()
        p = await self.commands.submit(label, tuple(rids), planned)
        self._pending[kind] = (p, rids)
        return [p]

    def view(self) -> dict[str, Any]:
        rows = self.rows()
        return {
            # Radiators (Kelvin's ids, as in the house view) running their holiday programme.
            "switched": sorted(rid for rid, row in rows.items() if row.switched),
            "programmed": sorted(rid for rid, row in rows.items() if row.holiday is not None),
        }

    def _changed(self) -> None:
        if self.on_change is not None:
            self.on_change()
