# MyElectricalData notes

Kelvin's Linky source is the **V2 gateway** since 2026-12 (section below). The V1 sections after it
are kept for history: V1 data routes have answered Enedis 404 pages since 2026-11-25 and MED will
not fix them; only V1's public Tempo/EcoWatt routes are still used.

## V2 gateway (from MED's source, 2026-12-06; checked on the real account the same day)

- Base `https://www.v2.myelectricaldata.fr/api` (`MED_BASE_URL`). Auth `Authorization: Bearer
  <API secret>` (the account's `client_secret`, no OAuth exchange); Kelvin also sends
  `X-MED-Format: 2026` (without it the gateway serves the deprecated v5 shape) and its User-Agent.
- Envelope `{success, data, error: {code, message, retry_at?, reason?}}`. Quota and Enedis errors
  arrive as **HTTP 200 with `success: false`**: `RATE_LIMIT_EXCEEDED` (account, daily) and
  `ENEDIS_RATE_LIMITED` (Enedis' hourly budget, `reason: "load_curve_budget"` on curves, with
  `retry_at`) → throttled; `ACCESS_DENIED` → auth; `ENEDIS_ERROR`, `ENEDIS_UNAVAILABLE`,
  `DATE_TOO_OLD` → error. `PARTIAL_DATA` comes with `success: true` and real data. Their proxy can
  answer 502/504 HTML (open issue #241).
- Quota: 1000 calls a day with `use_cache=true` (Kelvin always sends it), 50 without. Kelvin keeps
  its own 10-call day.
- `GET /pdl` lists the account's PDLs (Kelvin's « test »: the PDL must be there). No consent end
  date is exposed: Kelvin drops the V1 date it stored, so Réglages shows none and the consent
  alert stays quiet.
- Capture tool: `backend/scripts/med_capture.py` (4 read-only calls, V2).
- `GET /enedis/consumption/daily/{pdl}?start&end&use_cache=true` (end exclusive, 3 years back) and
  `.../consumption/detail/{pdl}` (7 days per call, 2 years back) answer Enedis' Data Connect 2026
  format: `grandeur[]` with `grandeurMetier` `CONS`, `unite` `Wh`/`W`, `points[] {v, d, p?}`, values
  as strings. **The gateway shifts curve points back by their step: `d` is the interval start**
  (V1 dated the end).
- `GET /enedis/contract/{pdl}`: `{situation_contrat: [...], synthese_contrat:
  {consumption_last_activation_date}, comptage: {relais: {plageHeuresCreuses}} | null}`; with
  self-consumption the consumption contract is the one that is not `GRD-A` / segment `P*`.
- **Real account, 2026-12-06** (read-only probe, 4 calls): `GET /pdl` 200 with the PDL, so the
  test passes; daily returned every day up to D-1, the V1 outage days included; the curve answered
  200 `success: false` `ENEDIS_RATE_LIMITED`, `reason: "load_curve_budget"`, `retry_at` the next
  full hour (Kelvin waits for it). The contract had `situation_contrat` (power `{value, unit}`,
  a long `distribution_tariff` label, not a code) and `synthese_contrat`, but **`comptage: null`**:
  no off-peak hours. `/pdl` still lists them (`offpeak_hours: ["14:20-16:20", "00:50-06:50"]`),
  so `MedSource.fetch_contract` falls back to that entry (the one `check` read, else one more
  budgeted call). Curve point dating (start vs end) is still to confirm once the curve answers.
- **Real account, 2026-12-07:** the 08:00 sync got no answer (timeout) and the 14:00 one an
  immediate error for both daily and curve, while the same requests made off the hour succeeded.
  From 0.4.3 Kelvin syncs at 08:17 and 14:17, retries a gateway error 30 min later (at most 4
  times a day; a throttle waits for its `retry_at`), logs MED's code (« HTTP 503 MED … », never
  the PDL or the secret) and spends at most 30 calls a day (`DAILY_BUDGET`, was 10).
- Known gateway issues (2026-12): curve hours often throttled by Enedis' budget (#249, #235), J-1
  sometimes late (#250), regenerating the secret can time out and invalidate the old one (#257,
  #241).

## V1 (history)

(Verified with the real token.)

Date: 2026-10-14. Tool: the V1 version of `backend/scripts/med_capture.py` (5 read-only calls).

- Base `https://www.myelectricaldata.fr`, header `Authorization: <token>`. Quota 50 calls/day,
  reset at 23:59:59 (`valid_access`). Kelvin's own budget is 10/day.
- Kelvin's 10-call day counts **every** MyElectricalData call, the public Tempo/EcoWatt endpoints
  included (they take no PDL and may not count against MED's quota; Kelvin counts them anyway).
  The grid takes at most 4 (EcoWatt 07:15 and 17:15; Tempo only with a Tempo price row: 06:30 if
  today's colour is missing, 11:15 and 13:15 while tomorrow's is; the Tempo history rides in those
  calls, and a history day MED never returns is asked by itself at most once). Linky's older curve chunks wait
  while grid calls are still planned. The contract is re-read on the first sync of each month
  (1 call) to detect new off-peak hours. The simulator's budget is 14.
- `valid_access/{pdl}`: `valid`, `information`, `consent_expiration_date`, `call_number`,
  `quota_limit`, `quota_reached`, `quota_reset_at`, `last_call`, `ban`.
- `contracts/{pdl}`: `subscribed_power` e.g. "9 kVA", `offpeak_hours` e.g. "HC (22H00-6H00)",
  `last_activation_date` e.g. "2025-01-15+01:00" (Enedis has no data before it), `distribution_tariff`
  "BTINFMU4", `segment` "C5", `contract_status` "SERVC". No name, address, email or phone field.
- `daily_consumption`: unit `Wh`, `measuring_period` P1D, `aggregate` sum, values as strings, one
  reading per day dated `YYYY-MM-DD`, `end` exclusive, `quality` `BRUT`.
- **A day Enedis has not published yet is NOT an error or an empty answer.** Requesting
  `start=2026-10-14/end=2026-10-15` on 2026-10-14 returned HTTP 200 with
  `meter_reading.start = 2026-10-13`, `end = 2026-10-14` and D-1's reading. MED shifts the window
  back. `MedSource` therefore keeps only readings inside the requested `[start, end)` (daily) and
  intervals starting inside it (curve); see `test_unpublished_day_returns_previous_day_and_is_dropped`.
- `consumption_load_curve`: `measurement_kind` power, unit `W`, `aggregate` average,
  `interval_length` `PT30M`, `measure_type` `B`, `quality` `BRUT`. Dates are
  `"YYYY-MM-DD HH:MM:SS"`, naive local time. The first point of a `start=2026-10-12` request is
  dated `2026-10-12 00:30:00` and the last `2026-10-14 00:00:00`, so `date` marks the **END** of
  the interval (`CURVE_DATE_IS_END = True`). 48 points per normal day.
- 429 (Enedis "Message throttled out", seen on the first probe on 2026-10-14 early morning):
  `{"detail": "<JSON string with code 900804 and nextAccessTime '2026-Oct-14 07:00:00+0000 UTC'>"}`.
  It cleared by 09:00 local the same day.
- DST days were not captured: the contract started after the last change. The parser handles
  them by order (see `kelvin/linky/med.py`), and the tests use synthetic DST payloads.
  Capture the 2026-10-25 curve after that date to confirm.

## First real sync (Kelvin, 2026-10-14)

- Login: setup mode → the first Cozytouch login started the runtime (3 rooms found); `account.json`
  mode 0600; a second login with the stored password was accepted without an Overkiz call.
- Linky configure = 2 calls (`valid_access`, `contracts`). The prefill matched the contract
  (subscribed power and both off-peak slots).
- First sync: the daily request returned every day since the contract start. The first
  curve request got an Enedis 429 with a `nextAccessTime` 2 minutes later; Kelvin waited and
  resumed on its own, then fetched the 30-day window plus one extension chunk before reaching its
  own budget (10/10 calls, state `quota`). The rest of the curve arrives on the following days.
- No token or password in the database, the log or API responses; no PDL in the log.

## Tempo and EcoWatt (public endpoints, captured 2026-10-15)

- `GET /rte/tempo/{start}/{end}` (no token): `{"YYYY-MM-DD": "BLUE" | "WHITE" | "RED"}`, upper-case,
  keyed by ISO date. An unpublished day is **absent** (not `"UNKNOWN"`, not null): a request for
  the 8th to the 17th returned the 8th to the 16th (tomorrow published, nothing after). Kelvin
  keeps an absent day unknown. The colours were not compared with RTE's calendar by eye in this
  capture.
- `GET /rte/ecowatt/{start}/{end}` (no token): `{date D: {value, message, detail}}`, where `detail`
  is `{"YYYY-MM-DD HH:MM:SS": 0..3}`: naive timestamps (Paris wall time), hourly. **Quirk: every
  timestamp under key D belongs to D+1**, so `value` cannot be attributed to a day with
  confidence. Hourly 0 occurs (decarbonised), 1 is green, 2 orange, 3 red.
  Kelvin's dating rule: hours are dated by their own timestamps (Paris wall time), and a day's
  level is `max(1, max(hourly values on that date))`; `value` is not used. A day with no hourly
  value has no level; a bare hour index is dropped. Kelvin shows hours: yes
  (`ECOWATT_HOURS_VERIFIED = True`). The comparison with monecowatt.fr was a ruling by the owner
  and controller, not an hour-by-hour check.
- `GET /edf/tempo/price` (documented): six keys `blue_hc`, `blue_hp`, `white_hc`, `white_hp`,
  `red_hc`, `red_hp`, string decimals, €/kWh TTC. Prefill only, never saved by Kelvin.
- Budget: Kelvin counts these calls in its 10-call MED day (grid ≤ 4: EcoWatt 07:15 and 17:15;
  Tempo only with a Tempo price row, normally once at 11:15).
- Contract re-read (first sync of the month): not yet confirmed on a real installation
  (expected: one call beyond the daily and curve requests).

## Enedis gateway outage (from 2026-11-25)

- `valid_access` still answers 200 (`valid: true`, consent valid), but `contracts`,
  `daily_consumption` (and the other data routes) answer **404 with Enedis' Tomcat error page**
  as `detail` (`<!doctype html>… HTTP Status 404 – Not Found`). Regenerating the MED token does
  not help: the failure is between MED and Enedis (MyElectricalData issues #229, #646).
- Kelvin used to read every 404 as "not published yet", so each run counted a try for every
  missing day and gave days older than `ALWAYS_RETRY_DAYS` up after `GIVE_UP_AFTER` runs. An
  HTML 404 is now a `LinkyError` (an outage: nothing is given up), and the tries counted before
  the fix are dropped once (`SyncState.tries_v` 2), so the missing days come back when MED does.
