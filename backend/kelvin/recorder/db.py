import json
import logging
import secrets
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

log = logging.getLogger(__name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS samples (
  ts INTEGER NOT NULL, radiator_id TEXT NOT NULL, temperature REAL, target REAL,
  effective_setpoint REAL, mode TEXT, heating_level TEXT, working_rate REAL,
  window_open INTEGER, occupied INTEGER, PRIMARY KEY (radiator_id, ts));
CREATE TABLE IF NOT EXISTS energy (
  ts INTEGER NOT NULL, radiator_id TEXT NOT NULL, total_wh REAL, t1_wh REAL, t2_wh REAL,
  PRIMARY KEY (radiator_id, ts));
CREATE TABLE IF NOT EXISTS overrides (
  id TEXT PRIMARY KEY, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS command_log (
  id TEXT PRIMARY KEY, ts REAL, label TEXT, radiator_ids TEXT, commands TEXT,
  status TEXT, error TEXT);
CREATE INDEX IF NOT EXISTS samples_ts ON samples(ts);
CREATE INDEX IF NOT EXISTS command_log_ts ON command_log(ts);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY, created REAL NOT NULL, last_seen REAL NOT NULL, user_agent TEXT);
CREATE TABLE IF NOT EXISTS linky_daily (day TEXT PRIMARY KEY, wh INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS linky_curve (
  ts INTEGER PRIMARY KEY, minutes INTEGER NOT NULL, wh REAL NOT NULL);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, key TEXT NOT NULL UNIQUE,
  severity TEXT NOT NULL, params TEXT NOT NULL, first_seen REAL NOT NULL,
  last_seen REAL NOT NULL, resolved_at REAL, dismissed_at REAL);
CREATE TABLE IF NOT EXISTS tempo_days (
  day TEXT PRIMARY KEY, colour TEXT NOT NULL, source TEXT NOT NULL, fetched_at REAL NOT NULL);
CREATE TABLE IF NOT EXISTS ecowatt_days (
  day TEXT PRIMARY KEY, level INTEGER NOT NULL, hours TEXT, source TEXT NOT NULL,
  fetched_at REAL NOT NULL);
"""

SCHEMA_VERSION_KEY = "schema_version"


MIGRATION_BATCH = 5000  # rows per transaction: the write lock is never held for long


def _in_transaction(conn: sqlite3.Connection, sql: str, params: tuple = ()) -> int:
    conn.execute("BEGIN IMMEDIATE")
    try:
        n = conn.execute(sql, params).rowcount
        conn.execute("COMMIT")
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    return n


def _v1_energy_counters(conn: sqlite3.Connection) -> None:
    """v1 (Plan 5): readings no longer store an absent T1/T2 register as 0.

    Before v1, `House` wrote 0.0 when a register state was absent, and the energy pipeline read
    that 0 as a counter reset (audit H1 case E). A legacy 0 becomes NULL (absent) when that
    radiator's register read above 0 earlier: the register is in use, so 0 is not a real
    reading of it, and a true reset is still counted from the next reading. Zeros before the
    register's first positive reading are real (the tariff was not used yet) and stay, as do the
    zeros of a register that was always 0; the total counter (never coerced) is untouched.

    Every step works in batches of MIGRATION_BATCH rows, one transaction each, and is
    idempotent, so a crash part-way is finished by the next start: first an untouched copy of
    the table in `energy_v0` (INSERT OR IGNORE), then the NULLs.
    """
    top = conn.execute("SELECT MAX(rowid) FROM energy").fetchone()[0]
    if top is None:
        return
    started = time.monotonic()
    total = conn.execute("SELECT COUNT(*) FROM energy").fetchone()[0]
    log.info("schema v1: %d energy rows; copying them to energy_v0, then nulling", total)
    nulled = 0
    conn.execute(
        "CREATE TABLE IF NOT EXISTS energy_v0 ("
        " ts INTEGER NOT NULL, radiator_id TEXT NOT NULL, total_wh REAL, t1_wh REAL, t2_wh REAL,"
        " PRIMARY KEY (radiator_id, ts))"
    )
    for lo in range(0, top, MIGRATION_BATCH):
        _in_transaction(
            conn,
            "INSERT OR IGNORE INTO energy_v0 SELECT ts, radiator_id, total_wh, t1_wh, t2_wh"
            " FROM energy WHERE rowid > ? AND rowid <= ?",
            (lo, lo + MIGRATION_BATCH),
        )
    for col in ("t1_wh", "t2_wh"):
        # A register reads 0 until its tariff is first used: only later zeros are coerced.
        first_use = conn.execute(
            f"SELECT radiator_id, MIN(ts) FROM energy WHERE {col} > 0 GROUP BY radiator_id"
        ).fetchall()
        for rid, first_ts in first_use:
            while True:
                n = _in_transaction(
                    conn,
                    f"UPDATE energy SET {col} = NULL WHERE rowid IN (SELECT rowid FROM energy"
                    f" WHERE radiator_id = ? AND ts > ? AND {col} = 0 LIMIT ?)",
                    (rid, first_ts, MIGRATION_BATCH),
                )
                nulled += n
                if n < MIGRATION_BATCH:
                    break
    log.info(
        "schema v1 done: %d register readings set to NULL in %.1f s",
        nulled,
        time.monotonic() - started,
    )


def _v2_session_ids(conn: sqlite3.Connection) -> None:
    """v2 (Plan 8): sessions get an opaque id the API can name (spec §2.5). Random, never
    derived from the token or its hash. Idempotent: an interrupted run is finished next start."""
    cols = {r[1] for r in conn.execute("PRAGMA table_info(sessions)")}
    if "id" not in cols:
        conn.execute("ALTER TABLE sessions ADD COLUMN id TEXT")
    for (h,) in conn.execute("SELECT hash FROM sessions WHERE id IS NULL").fetchall():
        _in_transaction(
            conn, "UPDATE sessions SET id = ? WHERE hash = ?", (secrets.token_hex(8), h)
        )
    conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS sessions_id ON sessions(id)")


def _v3_command_log_codes(conn: sqlite3.Connection) -> None:
    """v3 (Plan 8): the command log keeps the label and error codes and the reason code, so the
    `command_failed` alert can be worded in either language after a restart (ruling R10)."""
    cols = {r[1] for r in conn.execute("PRAGMA table_info(command_log)")}
    for col in ("label_code", "label_params", "error_code", "error_params", "reason_code"):
        if col not in cols:
            conn.execute(f"ALTER TABLE command_log ADD COLUMN {col} TEXT")


def _v4_mcp_tables(conn: sqlite3.Connection) -> None:
    """v4 (Plan 13): MCP tokens (only a SHA-256 of each secret) and the MCP audit log.
    Idempotent: CREATE … IF NOT EXISTS."""
    conn.execute(
        "CREATE TABLE IF NOT EXISTS mcp_tokens ("
        " id TEXT PRIMARY KEY, name TEXT NOT NULL, hash TEXT NOT NULL UNIQUE,"
        " hint TEXT NOT NULL, scope TEXT NOT NULL, created REAL NOT NULL,"
        " last_used REAL, revoked_at REAL)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS mcp_audit ("
        " id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL, token_id TEXT,"
        " kind TEXT NOT NULL, name TEXT NOT NULL, args TEXT NOT NULL, outcome TEXT NOT NULL,"
        " error_code TEXT, duration_ms INTEGER NOT NULL)"
    )
    conn.execute("CREATE INDEX IF NOT EXISTS mcp_audit_ts ON mcp_audit(ts)")


def _v5_weather_tables(conn: sqlite3.Connection) -> None:
    """v5 (Plan 14): outdoor weather, hourly (400 days) and daily (5 years). Idempotent."""
    conn.execute(
        "CREATE TABLE IF NOT EXISTS weather_hourly ("
        " ts INTEGER PRIMARY KEY, t REAL NOT NULL, apparent REAL, rh REAL, model TEXT NOT NULL,"
        " forecast INTEGER NOT NULL, fetched_at REAL NOT NULL)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS weather_daily ("
        " day TEXT PRIMARY KEY, tmin REAL, tmax REAL, tmean REAL, dju REAL,"
        " hours INTEGER NOT NULL, expected INTEGER NOT NULL, model TEXT NOT NULL,"
        " final INTEGER NOT NULL)"
    )


def _v6_outlook_and_away(conn: sqlite3.Connection) -> None:
    """v6 (Plan 15): the ECMWF outlook hours (future only, replaced at each fetch) and Kelvin's
    absence log (`away_log`, written by OverrideManager, seeded from command_log). Idempotent."""
    conn.execute(
        "CREATE TABLE IF NOT EXISTS weather_outlook ("
        " ts INTEGER PRIMARY KEY, t REAL NOT NULL, model TEXT NOT NULL, fetched_at REAL NOT NULL)"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS away_log ("
        " id TEXT PRIMARY KEY, start REAL NOT NULL, end REAL NOT NULL, ended INTEGER NOT NULL)"
    )
    # Seed from the command log (90 days): a confirmed « Partir… » to the next away_end.
    cols = {r[1] for r in conn.execute("PRAGMA table_info(command_log)")}
    if "label_code" in cols:
        rows = conn.execute(
            "SELECT id, ts, label_code, status FROM command_log"
            " WHERE label_code IN ('away', 'away_end') ORDER BY ts"
        ).fetchall()
        for i, (cid, t, code, status) in enumerate(rows):
            if code != "away" or status != "confirmed":
                continue
            end = next((r[1] for r in rows[i + 1 :] if r[2] == "away_end"), None)
            if end is not None:
                _in_transaction(
                    conn,
                    "INSERT OR IGNORE INTO away_log (id, start, end, ended) VALUES (?, ?, ?, 1)",
                    (f"log-{cid}", t, end),
                )


def _v7_radiator_halfhours(conn: sqlite3.Connection) -> None:
    """v7: the half-hours of complete radiator-days, written by `Recorder.prune` before the
    working-rate samples that weight them are deleted, so a final day keeps its figures. One row
    per radiator and local day: `start` is its local midnight (epoch), `wh` its 46, 48 or 50
    half-hours as little-endian doubles, `interpolated` and `apportioned` one bit per half-hour.
    Idempotent."""
    conn.execute(
        "CREATE TABLE IF NOT EXISTS radiator_halfhours ("
        " radiator_id TEXT NOT NULL, start INTEGER NOT NULL, day TEXT NOT NULL,"
        " wh BLOB NOT NULL, interpolated INTEGER NOT NULL, apportioned INTEGER NOT NULL,"
        " PRIMARY KEY (radiator_id, start))"
    )


def _v8_school_holidays(conn: sqlite3.Connection) -> None:
    """v8: the school calendar of every zone (`school_holidays`, days as ISO text, `end` the
    return day) and the programme Kelvin keeps for each radiator beside the one it runs
    (`holiday_programs`: `holiday` its holiday programme, `usual` set while it runs it; both the
    device's own payload as JSON). Idempotent."""
    conn.execute(
        "CREATE TABLE IF NOT EXISTS school_holidays ("
        " zone TEXT NOT NULL, name TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL,"
        " PRIMARY KEY (zone, start, name))"
    )
    conn.execute(
        "CREATE TABLE IF NOT EXISTS holiday_programs ("
        " radiator_id TEXT PRIMARY KEY, holiday TEXT, usual TEXT)"
    )


MIGRATIONS = {
    1: _v1_energy_counters,
    2: _v2_session_ids,
    3: _v3_command_log_codes,
    4: _v4_mcp_tables,
    5: _v5_weather_tables,
    6: _v6_outlook_and_away,
    7: _v7_radiator_halfhours,
    8: _v8_school_holidays,
}
SCHEMA_VERSION = max(MIGRATIONS)  # a new migration is the new version


class SchemaTooNew(RuntimeError):
    """kelvin.db was written by a newer Kelvin: this build does not know its schema, so it
    refuses to open it rather than read or write tables it may misunderstand."""

    def __init__(self, version: int) -> None:
        super().__init__(
            f"kelvin.db was written by a newer Kelvin (schema {version}; this version knows "
            f"schema {SCHEMA_VERSION}). Start the newer version again, or use another "
            "KELVIN_DATA folder."
        )
        self.version = version


def _refuse_newer(conn: sqlite3.Connection) -> None:
    """Raises SchemaTooNew when the stored version is above this build's (a downgrade)."""
    if not conn.execute("SELECT 1 FROM sqlite_master WHERE name = 'settings'").fetchone():
        return  # a new database
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (SCHEMA_VERSION_KEY,)).fetchone()
    version = json.loads(row[0]) if row else 0
    if isinstance(version, int) and version > SCHEMA_VERSION:
        raise SchemaTooNew(version)


def migrate(conn: sqlite3.Connection) -> int:
    """Run the pending migrations in order; returns the schema version.

    Each migration is idempotent and commits its own batches; the version is recorded only once
    it finished, so an interrupted migration runs again, whole, at the next start."""
    _refuse_newer(conn)
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (SCHEMA_VERSION_KEY,)).fetchone()
    version = json.loads(row[0]) if row else 0
    for target in sorted(v for v in MIGRATIONS if v > version):
        MIGRATIONS[target](conn)
        _in_transaction(
            conn,
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            (SCHEMA_VERSION_KEY, json.dumps(target)),
        )
        version = target
    return version


class DatabaseClosed(sqlite3.ProgrammingError):
    """A statement reached the database after close() (a background task during shutdown)."""


class Database:
    def __init__(self, path: str | Path) -> None:
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(str(path), check_same_thread=False, isolation_level=None)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA journal_mode=WAL")
        try:
            _refuse_newer(self.conn)  # before the schema script: nothing is written to it
            self.conn.executescript(SCHEMA)
            migrate(self.conn)
            # Every start, not only at v2: a session an older build wrote has no id (downgrade).
            _v2_session_ids(self.conn)
        except BaseException:
            self.conn.close()  # an interrupted migration is finished by the next start
            raise
        self._lock = threading.Lock()
        self.closed = False

    def _open_conn(self) -> sqlite3.Connection:
        """The connection, for a caller holding the lock."""
        if self.closed:
            raise DatabaseClosed("the database is closed")
        return self.conn

    def execute(self, sql: str, params: tuple | list = ()) -> int:
        with self._lock:
            return self._open_conn().execute(sql, params).rowcount

    def executemany(self, sql: str, rows: list[tuple]) -> None:
        """Every row or none, in one transaction: the connection is in autocommit mode, where
        each row would otherwise be its own commit (and a failure would leave half a batch)."""
        with self._lock:
            conn = self._open_conn()
            if not rows:
                return
            conn.execute("BEGIN IMMEDIATE")
            try:
                conn.executemany(sql, rows)
                conn.execute("COMMIT")
            except BaseException:
                conn.execute("ROLLBACK")
                raise

    def query(self, sql: str, params: tuple | list = ()) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(r) for r in self._open_conn().execute(sql, params).fetchall()]

    def rows(self, sql: str, params: tuple | list = ()) -> list[tuple]:
        """Like `query`, as plain tuples: for the hot paths that read many rows."""
        with self._lock:
            cur = self._open_conn().cursor()
            cur.row_factory = None
            return cur.execute(sql, params).fetchall()

    def get_setting(self, key: str, default: Any = None) -> Any:
        rows = self.query("SELECT value FROM settings WHERE key = ?", (key,))
        return json.loads(rows[0]["value"]) if rows else default

    def set_setting(self, key: str, value: Any) -> None:
        self.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            (key, json.dumps(value, ensure_ascii=False)),
        )

    def log_command(self, view: dict[str, Any], commands: list[dict[str, Any]]) -> None:
        self.execute(
            "INSERT OR REPLACE INTO command_log (id, ts, label, radiator_ids, commands, status,"
            " error, label_code, label_params, error_code, error_params, reason_code)"
            " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                view["id"],
                view["created_at"],
                view["label"],
                json.dumps(view["radiator_ids"]),
                json.dumps(commands, ensure_ascii=False, default=str),
                view["status"],
                view["error"],
                view.get("label_code"),
                json.dumps(view.get("label_params") or {}, ensure_ascii=False),
                view.get("error_code"),
                json.dumps(view.get("error_params") or {}, ensure_ascii=False),
                view.get("reason_code"),
            ),
        )

    def close(self) -> None:
        """Close once any statement in progress (a prune chunk in its thread) has finished."""
        with self._lock:
            if not self.closed:
                self.closed = True
                self.conn.close()
