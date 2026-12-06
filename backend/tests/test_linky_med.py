"""MyElectricalData V2 gateway client. Synthetic values only; never contacts MED."""

import asyncio
import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
import pytest

from kelvin.linky import med
from kelvin.linky.fake import FakeLinkySource
from kelvin.linky.med import (
    MAX_BYTES,
    MedSource,
    parse_contract,
    parse_curve,
    parse_daily,
    parse_iso_epoch,
    parse_kva,
    parse_offpeak,
)
from kelvin.linky.models import (
    LinkyAuthError,
    LinkyError,
    LinkyNetworkError,
    LinkyThrottled,
    check_curve_span,
    day_bounds,
    local_day,
)

PARIS = ZoneInfo("Europe/Paris")
FIXTURES = Path(__file__).parent / "fixtures" / "med"
PRM = "12345678901234"
TOKEN = "tok-secret-0123456789"


def fixture(name):
    return json.loads((FIXTURES / f"{name}.json").read_text())


def ok(data, error=None):
    return {"success": True, "data": data, "error": error}


def fail(code, **extra):
    return {"success": False, "data": None, "error": {"code": code, "message": "x", **extra}}


def measure(points, *, unit="Wh", step="P1D", others=()):
    return {
        "idPrm": PRM,
        "etapeMetier": "BRUT",
        "periode": {"dateDebut": "2026-10-06", "dateFin": "2026-10-08"},
        "pas": step,
        "grandeur": [
            *others,
            {"grandeurMetier": "CONS", "grandeurPhysique": "EA", "unite": unit, "points": points},
        ],
    }


def curve_points(day: date, watts=lambda i: 1000.0) -> list[dict]:
    """One local day of load curve, each point dated at the START of its 30-min interval as a
    naive local time (the autumn DST hour repeats), as the V2 gateway serves it."""
    a, b = day_bounds(day, PARIS)
    return [
        {
            "v": f"{watts(i):.0f}",
            "d": datetime.fromtimestamp(s, PARIS).strftime("%Y-%m-%d %H:%M:%S"),
            "p": "PT30M",
            "n": "B",
        }
        for i, s in enumerate(range(a, b, 1800))
    ]


def curve(day: date, **kw) -> dict:
    return measure(curve_points(day, **kw), unit="W", step="PT30M")


def _source(handler, **kw):
    client = httpx.AsyncClient(
        transport=httpx.MockTransport(handler), base_url="https://med.test/api"
    )
    return MedSource(PRM, TOKEN, client=client, **kw)


def _const(body, status=200):
    return lambda req: httpx.Response(status, json=body)


# --- parsers -------------------------------------------------------------------------------


def test_daily_picks_the_consumption_grandeur():
    prod = {"grandeurMetier": "PROD", "unite": "Wh", "points": [{"v": "9", "d": "2026-10-06"}]}
    payload = measure(
        [{"v": "11250", "d": "2026-10-06"}, {"v": "9800", "d": "2026-10-07"}], others=[prod]
    )
    rows = parse_daily(payload)
    assert [(r.day, r.wh) for r in rows] == [(date(2026, 10, 6), 11250), (date(2026, 10, 7), 9800)]
    assert parse_daily(measure([{"v": "1.5", "d": "2026-10-06"}], unit="kWh"))[0].wh == 1500
    assert parse_daily(measure([])) == []
    assert parse_daily({**measure([]), "grandeur": []}) == []
    with pytest.raises(LinkyError):
        parse_daily({"detail": "x"})


def test_curve_points_are_start_dated():
    pts = parse_curve(curve(date(2026, 10, 6)), PARIS)
    a, b = day_bounds(date(2026, 10, 6), PARIS)
    assert len(pts) == 48 and pts[0].ts == a and pts[-1].ts == b - 1800  # 00:00 → local midnight
    assert all(p.minutes == 30 and p.wh == 500.0 for p in pts)  # 1000 W for 30 min
    assert med.V2_CURVE_DATE_IS_START is True
    # The flag flips the reading if the real-data check says otherwise.
    end_dated = parse_curve(curve(date(2026, 10, 6)), PARIS, date_is_start=False)
    assert end_dated[0].ts == a - 1800


def test_curve_step_and_units():
    pts = parse_curve(
        measure([{"v": "600", "d": "2026-10-06 00:00:00", "p": "PT10M"}], unit="W", step="PT30M"),
        PARIS,
    )
    assert pts[0].minutes == 10 and pts[0].wh == 100.0
    pts = parse_curve(
        measure([{"v": "2", "d": "2026-10-06 00:00:00"}], unit="kW", step="PT1H"), PARIS
    )
    assert pts[0].minutes == 60 and pts[0].wh == 2000.0
    with pytest.raises(LinkyError):
        parse_curve(measure([{"v": "2", "d": "2026-10-06 00:00:00"}], unit="VAR"), PARIS)


@pytest.mark.parametrize(("day", "n"), [(date(2026, 10, 25), 50), (date(2026, 3, 29), 46)])
def test_curve_on_dst_days(day, n):
    pts = parse_curve(curve(day), PARIS)
    a, b = day_bounds(day, PARIS)
    assert len(pts) == n and b - a == n * 1800
    assert [p.ts for p in pts] == list(range(a, b, 1800))  # repeated naive times, in order
    assert {local_day(p.ts, PARIS) for p in pts} == {day}


@pytest.mark.parametrize(
    "bad",
    [
        {"v": "1"},
        {"v": "abc", "d": "2026-10-06"},
        {"v": "1", "d": "not-a-date"},
        {"v": "1e999", "d": "2026-10-06 00:00:00"},
        {"v": "-5", "d": "2026-10-06 00:00:00"},  # consumption is never negative
        "junk",
    ],
)
def test_malformed_points_raise_linky_error(bad):
    payload = measure([{"v": "5", "d": "2026-10-06"}, bad])
    with pytest.raises(LinkyError, match="unexpected payload"):
        parse_daily(payload)
    with pytest.raises(LinkyError, match="unexpected payload"):
        parse_curve({**payload, "grandeur": [{**payload["grandeur"][0], "unite": "W"}]}, PARIS)


def test_offpeak_forms():
    assert parse_offpeak("HC (1H30-7H30;12H30-14H30)") == (("01:30", "07:30"), ("12:30", "14:30"))
    assert parse_offpeak("22h00-06h00") == (("22:00", "06:00"),)
    assert parse_offpeak("22:00-06:00") == (("22:00", "06:00"),)
    assert parse_offpeak("HC (22H00-6H00;22H00-6H00)") == (("22:00", "06:00"),)
    assert parse_offpeak({"period": "HC (22H00-6H00)"}) == (("22:00", "06:00"),)
    assert parse_offpeak(None) == () and parse_offpeak({}) == ()


def test_kva_forms():
    assert parse_kva({"value": "12", "unit": "kVA"}) == 12
    assert parse_kva("12 kVA") == 12 and parse_kva(12) == 12 and parse_kva("6") == 6
    assert parse_kva(None) is None and parse_kva(True) is None and parse_kva("x") is None


def contract(situations, act="2025-01-15+01:00", relais=None):
    return {
        "situation_contrat": situations,
        "synthese_contrat": {"consumption_last_activation_date": act},
        "comptage": {"relais": relais} if relais is not None else None,
    }


CONS = {
    "contract_type": "CONTRAT UNIQUE",
    "segment": "C5",
    "distribution_tariff": "BTINFMU4",
    "contract_status": "SERVC",
    "subscribed_power": "9 kVA",
}
INJ = {
    "contract_type": "CARD-I GRD-A",
    "segment": "P4",
    "distribution_tariff": "BTINFINJ",
    "subscribed_power": {"value": "3", "unit": "kVA"},
}


def test_contract_from_the_fixture():
    c = parse_contract(fixture("contract")["data"])
    assert c.kva == 9 and c.offpeak == (("22:00", "06:00"),)
    assert c.activation_date == date(2025, 1, 15) and c.tariff_code == "BTINFMU4"


@pytest.mark.parametrize("situations", [[INJ, CONS], [CONS, INJ], CONS])
def test_contract_picks_the_consumption_one(situations):
    c = parse_contract(contract(situations, relais={"plageHeuresCreuses": "HC (22H00-6H00)"}))
    assert c.kva == 9 and c.tariff_code == "BTINFMU4" and c.offpeak == (("22:00", "06:00"),)


def test_contract_fallbacks():
    a = {**INJ, "subscribed_power": None}
    b = {**INJ, "distribution_tariff": "X"}
    assert parse_contract(contract([a, b])).tariff_code == "X"  # first with a power
    assert parse_contract(contract([a])).tariff_code == "BTINFINJ"  # else the first
    empty = parse_contract({"situation_contrat": []})
    assert empty == med.Contract(None, (), None, None)


@pytest.mark.parametrize(
    "act", ["2025-01-15+01:00", "2025-01-15T00:00:00+0100", "2025-01-15", "2025-01-15T00:00:00Z"]
)
def test_contract_activation_date_forms(act):
    assert parse_contract(contract([CONS], act=act)).activation_date == date(2025, 1, 15)


def test_contract_offpeak_as_a_dict_and_no_comptage():
    relais = {"plageHeuresCreuses": {"period": "HC (22H00-6H00;12H30-14H30)"}}
    c = parse_contract(contract([CONS], relais=relais))
    assert c.offpeak == (("22:00", "06:00"), ("12:30", "14:30"))
    assert parse_contract(contract([CONS])).offpeak == ()


def test_bad_contracts_raise_linky_error():
    with pytest.raises(LinkyError):
        parse_contract(contract([CONS], act="garbage"))
    with pytest.raises(LinkyError):
        parse_contract([1])
    with pytest.raises(LinkyError):
        parse_contract({"synthese_contrat": "x"})


def test_iso_retry_at():
    assert (
        parse_iso_epoch("2026-12-07T06:00:00Z") == datetime(2026, 12, 7, 6, tzinfo=UTC).timestamp()
    )
    assert (
        parse_iso_epoch("2026-12-07T07:00:00+01:00")
        == datetime(2026, 12, 7, 6, tzinfo=UTC).timestamp()
    )
    assert parse_iso_epoch("garbage") is None and parse_iso_epoch(None) is None


# --- client --------------------------------------------------------------------------------


async def test_requests_carry_bearer_format_cache_and_exclusive_end():
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        path = req.url.path
        if path.endswith("/pdl"):
            return httpx.Response(200, json=fixture("pdl"))
        if "/contract/" in path:
            return httpx.Response(200, json=fixture("contract"))
        if "/daily/" in path:
            return httpx.Response(200, json=fixture("daily"))
        return httpx.Response(200, json=fixture("curve"))

    src = _source(handler)
    assert (await src.check()).valid
    assert (await src.fetch_contract()).kva == 9
    daily = await src.fetch_daily(date(2026, 10, 6), date(2026, 10, 9))
    assert [r.day for r in daily] == [date(2026, 10, 6), date(2026, 10, 7), date(2026, 10, 8)]
    assert len(await src.fetch_curve(date(2026, 10, 6), date(2026, 10, 7))) == 48
    await src.aclose()
    assert [r.url.path for r in seen] == [
        "/api/pdl",
        f"/api/enedis/contract/{PRM}",
        f"/api/enedis/consumption/daily/{PRM}",
        f"/api/enedis/consumption/detail/{PRM}",
    ]
    for r in seen:
        assert r.headers["authorization"] == f"Bearer {TOKEN}"
        assert r.headers["x-med-format"] == "2026"
        assert r.headers["accept"] == "application/json"
        assert r.headers["user-agent"].startswith("Kelvin")
    assert dict(seen[2].url.params) == {
        "start": "2026-10-06",
        "end": "2026-10-09",
        "use_cache": "true",
    }
    assert dict(seen[3].url.params) == {
        "start": "2026-10-06",
        "end": "2026-10-07",
        "use_cache": "true",
    }
    assert TOKEN not in repr(src) and PRM not in repr(src)


async def test_curve_span_is_checked_before_any_call():
    calls = []
    src = _source(lambda req: calls.append(req) or httpx.Response(200, json=ok(None)))
    with pytest.raises(ValueError):
        await src.fetch_curve(date(2026, 10, 1), date(2026, 10, 9))
    assert await src.fetch_daily(date(2026, 10, 2), date(2026, 10, 2)) == []
    assert calls == []
    await src.aclose()


async def test_check_reads_the_account_pdls():
    other = {"success": True, "data": [{"usage_point_id": "99999999999999"}], "error": None}
    src = _source(_const(other))
    access = await src.check()
    assert not access.valid and access.consent_expires is None
    assert not access.quota_reached and not access.banned
    src = _source(_const(fixture("pdl")))
    assert (await src.check()).valid
    src = _source(_const(ok({"usage_point_id": PRM})))
    with pytest.raises(LinkyError):
        await src.check()


async def test_windows_keep_only_the_days_asked():
    """A shifted answer (a day before start, the end day itself) never reaches the store."""
    points = [{"v": str(v), "d": f"2026-10-0{d}"} for d, v in ((5, 1), (6, 2), (7, 3))]
    src = _source(_const(ok(measure(points))))
    rows = await src.fetch_daily(date(2026, 10, 6), date(2026, 10, 7))
    assert [(r.day, r.wh) for r in rows] == [(date(2026, 10, 6), 2)]
    two = measure(
        curve_points(date(2026, 10, 6)) + curve_points(date(2026, 10, 7)), unit="W", step="PT30M"
    )
    src = _source(_const(ok(two)))
    pts = await src.fetch_curve(date(2026, 10, 6), date(2026, 10, 7))
    assert len(pts) == 48
    assert max(p.ts for p in pts) < day_bounds(date(2026, 10, 7), PARIS)[0]
    assert await src.fetch_curve(date(2026, 10, 8), date(2026, 10, 9)) == []


async def test_empty_and_partial_answers():
    src = _source(_const(ok(measure([]))))
    assert await src.fetch_daily(date(2026, 10, 6), date(2026, 10, 7)) == []
    src = _source(_const(ok(None)))
    assert await src.fetch_curve(date(2026, 10, 6), date(2026, 10, 7)) == []
    partial = ok(measure([{"v": "7", "d": "2026-10-06"}]), {"code": "PARTIAL_DATA", "message": "x"})
    src = _source(_const(partial))
    rows = await src.fetch_daily(date(2026, 10, 6), date(2026, 10, 8))
    assert [(r.day, r.wh) for r in rows] == [(date(2026, 10, 6), 7)]


@pytest.mark.parametrize("status", [401, 403])
async def test_http_auth_errors(status):
    src = _source(_const(fail("UNAUTHORIZED"), status))
    with pytest.raises(LinkyAuthError):
        await src.check()


async def test_http_429_with_and_without_retry_after():
    src = _source(
        lambda req: httpx.Response(429, headers={"Retry-After": "120"}), wall=lambda: 1000.0
    )
    with pytest.raises(LinkyThrottled) as e:
        await src.fetch_daily(date(2026, 10, 1), date(2026, 10, 2))
    assert e.value.retry_at == 1120.0
    src = _source(lambda req: httpx.Response(429, text="slow down"))
    with pytest.raises(LinkyThrottled) as e:
        await src.fetch_daily(date(2026, 10, 1), date(2026, 10, 2))
    assert e.value.retry_at is None


@pytest.mark.parametrize("code", ["RATE_LIMIT_EXCEEDED", "ENEDIS_RATE_LIMITED"])
async def test_success_false_rate_limits_are_throttled(code):
    body = fail(code, retry_at="2026-12-07T06:00:00Z", reason="load_curve_budget")
    src = _source(_const(body))
    with pytest.raises(LinkyThrottled) as e:
        await src.fetch_curve(date(2026, 12, 1), date(2026, 12, 2))
    assert e.value.retry_at == datetime(2026, 12, 7, 6, tzinfo=UTC).timestamp()
    src = _source(_const(fail(code)))
    with pytest.raises(LinkyThrottled) as e:
        await src.fetch_curve(date(2026, 12, 1), date(2026, 12, 2))
    assert e.value.retry_at is None


async def test_success_false_access_denied_is_auth():
    src = _source(_const(fail("ACCESS_DENIED")))
    with pytest.raises(LinkyAuthError):
        await src.fetch_contract()


@pytest.mark.parametrize(
    "code", ["ENEDIS_ERROR", "ENEDIS_UNAVAILABLE", "DATE_TOO_OLD", "SOMETHING_NEW", None]
)
async def test_other_success_false_codes_are_linky_errors(code):
    src = _source(_const(fail(code)))
    with pytest.raises(LinkyError) as e:
        await src.fetch_daily(date(2026, 10, 1), date(2026, 10, 2))
    assert type(e.value) is LinkyError


async def test_errors_never_quote_the_pdl_or_the_token():
    leaky = fail(f"{PRM} {TOKEN}")
    leaky["error"]["message"] = f"PDL {PRM} token {TOKEN}"
    answers = [
        httpx.Response(200, json=leaky),
        httpx.Response(404, json={"detail": f"{PRM} not found"}),
        httpx.Response(500, text=f"boom {PRM}"),
        httpx.Response(200, json=fail("ENEDIS_ERROR", message=f"{PRM} {TOKEN}")),
        httpx.Response(401, json={"detail": TOKEN}),
    ]
    it = iter(answers)
    src = _source(lambda req: next(it))
    for _ in answers:
        with pytest.raises(LinkyError) as e:
            await src.fetch_daily(date(2026, 10, 1), date(2026, 10, 2))
        text = f"{e.value} {e.value!r} {e.value.args}"
        assert PRM not in text and TOKEN not in text


async def test_a_404_is_an_error_not_an_empty_day():
    src = _source(_const({"detail": "Not Found"}, 404))
    with pytest.raises(LinkyError) as e:
        await src.fetch_daily(date(2026, 10, 1), date(2026, 10, 2))
    assert str(e.value) == "HTTP 404" and not isinstance(e.value, LinkyNetworkError)


async def test_an_html_proxy_page_is_a_linky_error():
    page = "<html><head><title>504 Gateway Time-out</title></head><body>nginx</body></html>"
    for status in (200, 502, 504):
        src = _source(lambda req, s=status: httpx.Response(s, text=page))
        with pytest.raises(LinkyError) as e:
            await src.fetch_curve(date(2026, 10, 1), date(2026, 10, 2))
        assert not isinstance(e.value, (LinkyNetworkError, LinkyThrottled, LinkyAuthError))


@pytest.mark.parametrize("body", [[1, 2], 5, "text", True, {"data": []}, {"success": "yes"}])
async def test_a_non_envelope_body_is_a_linky_error(body):
    src = _source(_const(body))
    for call in (
        src.check,
        src.fetch_contract,
        lambda: src.fetch_daily(date(2026, 10, 1), date(2026, 10, 2)),
        lambda: src.fetch_curve(date(2026, 10, 1), date(2026, 10, 2)),
    ):
        with pytest.raises(LinkyError):
            await call()
    await src.aclose()


async def test_network_error_leaves_no_cause_or_context():
    def boom(req):
        raise httpx.ConnectError(f"cannot reach {req.url}", request=req)

    src = _source(boom)
    with pytest.raises(LinkyNetworkError) as err:  # the sync stops its run on this one
        await src.check()
    assert err.value.__cause__ is None and err.value.__context__ is None
    assert PRM not in str(err.value)

    def slow(req):
        raise httpx.ReadTimeout("timeout", request=req)

    src = _source(slow)
    with pytest.raises(LinkyNetworkError) as err:
        await src.fetch_curve(date(2026, 10, 1), date(2026, 10, 2))
    assert err.value.__cause__ is None and err.value.__context__ is None


async def test_a_response_larger_than_the_cap_is_refused_not_read_whole():
    read = []

    async def endless():
        for _ in range(100):
            read.append(1)
            yield b" " * 100_000

    src = _source(lambda req: httpx.Response(200, content=endless()))
    with pytest.raises(LinkyError, match="response too large") as err:
        await src.fetch_daily(date(2026, 10, 1), date(2026, 10, 2))
    assert not isinstance(err.value, LinkyNetworkError)
    assert len(read) * 100_000 <= MAX_BYTES + 200_000  # it stopped reading at the cap
    await src.aclose()


def test_default_base_url_is_the_v2_gateway():
    assert med.MED_BASE_URL == "https://www.v2.myelectricaldata.fr/api"


# --- the simulator's Linky ------------------------------------------------------------------


def test_fake_source_is_consistent_and_records_calls():
    now = datetime(2026, 10, 14, 9, 0, tzinfo=PARIS).timestamp()
    fake = FakeLinkySource(wall=lambda: now)
    day = date(2026, 10, 12)
    fake.missing = {date(2026, 10, 13)}

    async def run():
        daily = await fake.fetch_daily(date(2026, 10, 10), date(2026, 10, 15))
        curve = await fake.fetch_curve(day, day + timedelta(days=1))
        return daily, curve

    daily, curve = asyncio.run(run())
    assert [r.day for r in daily] == [date(2026, 10, 10), date(2026, 10, 11), day]
    assert abs(sum(p.wh for p in curve) - fake.day_wh(day)) <= 48  # whole watts per point
    a, b = day_bounds(day, PARIS)
    assert [p.ts for p in curve] == list(range(a, b, 1800))
    assert fake.calls == ["daily:2026-10-10:2026-10-15", "curve:2026-10-12:2026-10-13"]


@pytest.mark.parametrize("day", [date(2026, 10, 25), date(2026, 3, 29)])
def test_fake_curve_on_dst_days(day):
    now = datetime(2026, 11, 14, 9, 0, tzinfo=PARIS).timestamp()
    fake = FakeLinkySource(wall=lambda: now)
    pts = asyncio.run(fake.fetch_curve(day, day + timedelta(days=1)))
    a, b = day_bounds(day, PARIS)
    assert [p.ts for p in pts] == list(range(a, b, 1800))


def test_fake_contract_and_access():
    fake = FakeLinkySource(activation=date(2021, 3, 4))
    c = asyncio.run(fake.fetch_contract())
    assert c.kva == 9 and c.offpeak == (("22:00", "06:00"),)
    assert c.activation_date == date(2021, 3, 4) and c.tariff_code == "BTINFCU4"
    access = asyncio.run(fake.check())
    assert access.valid and access.consent_expires is None


def test_curve_span_guard_is_shared():
    check_curve_span(date(2026, 10, 1), date(2026, 10, 8))
    with pytest.raises(ValueError):
        check_curve_span(date(2026, 10, 1), date(2026, 10, 9))
    with pytest.raises(ValueError):
        asyncio.run(FakeLinkySource().fetch_curve(date(2026, 10, 1), date(2026, 10, 9)))


# --- off-peak hours from /pdl when the contract has none -------------------------------------
# Seen on a real account (2026-12-06): the contract's `comptage` is null (the gateway has no
# access to Enedis' comptage API), while /pdl still lists the account's off-peak hours.

PDL_HOURS = (("14:20", "16:20"), ("00:50", "06:50"))


def _no_comptage():
    body = fixture("contract")
    body["data"]["comptage"] = None
    return body


def _counting(contract_body):
    seen: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req.url.path)
        if req.url.path.endswith("/pdl"):
            return httpx.Response(200, json=fixture("pdl"))
        return httpx.Response(200, json=contract_body)

    return seen, handler


async def test_contract_without_comptage_takes_the_hours_check_already_read():
    seen, handler = _counting(_no_comptage())
    src = _source(handler)
    await src.check()
    c = await src.fetch_contract(spend=lambda: pytest.fail("no extra call: /pdl is known"))
    assert c.offpeak == PDL_HOURS
    assert [p.rsplit("/", 2)[-2] if "/contract/" in p else p.rsplit("/", 1)[-1] for p in seen] == [
        "pdl",
        "contract",
    ]
    await src.aclose()


async def test_contract_without_comptage_asks_pdl_once_when_the_budget_allows():
    seen, handler = _counting(_no_comptage())
    src = _source(handler)
    spent: list[int] = []
    c = await src.fetch_contract(spend=lambda: spent.append(1) or True)
    assert c.offpeak == PDL_HOURS and spent == [1]
    assert sum(p.endswith("/pdl") for p in seen) == 1
    await src.aclose()


async def test_contract_without_comptage_and_no_budget_keeps_no_hours():
    seen, handler = _counting(_no_comptage())
    src = _source(handler)
    c = await src.fetch_contract(spend=lambda: False)
    assert c.offpeak == () and not any(p.endswith("/pdl") for p in seen)
    c = await src.fetch_contract()  # no spend given: never an unbudgeted call
    assert c.offpeak == () and not any(p.endswith("/pdl") for p in seen)
    await src.aclose()


async def test_contract_with_comptage_never_reads_pdl():
    seen, handler = _counting(fixture("contract"))
    src = _source(handler)
    c = await src.fetch_contract(spend=lambda: pytest.fail("comptage has the hours"))
    assert c.offpeak and not any(p.endswith("/pdl") for p in seen)
    await src.aclose()


async def test_a_failing_pdl_fallback_keeps_the_contract():
    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.path.endswith("/pdl"):
            return httpx.Response(504, text="<html>gateway timeout</html>")
        return httpx.Response(200, json=_no_comptage())

    src = _source(handler)
    c = await src.fetch_contract(spend=lambda: True)
    assert c.kva is not None and c.offpeak == ()
    await src.aclose()
