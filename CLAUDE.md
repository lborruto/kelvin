# Kelvin — notes for coding agents

Kelvin is a self-hosted FastAPI + SvelteKit app that controls electric heating through the
Overkiz cloud (Sauter tested on real radiators; Atlantic and Thermor Cozytouch expected; other
Overkiz servers experimental) and shows Linky energy from MyElectricalData. `README.md` says what
it does, `CONTRIBUTING.md` how to work on it. This file is the short list of rules the code
depends on.

## Where truth lives

- `PRODUCT.md`: who it is for and the product principles.
- `DESIGN.md`: the design system as built (the « Tableau » tokens, shell, kit components, copy rules
  in French and English). It is the design reference; UI work follows it. Every kit component in its
  states: `/kit` under `npm run dev` (development only: a production build answers 404 and ships no gallery).
- `docs/glossary.md`: the French ↔ English terms every English string follows; a new term goes
  there first.
- `docs/overkiz-notes.md`: Overkiz behaviour verified on real radiators (its « UNVERIFIED » section
  lists what is only expected for other kinds). Read it before adding
  or changing any device command, and record every new verification there (no ids or serials).
- `docs/linky-notes.md`: MyElectricalData behaviour and quotas.
- `backend/README.md` (Docker configuration, device compatibility, API, MCP, environment) and
  `web/README.md` (web development, screens, CSV export); `SECURITY.md` holds the security model.

## The simulator, always

- `KELVIN_FAKE=1` runs the simulator (`backend/kelvin/overkiz/fake.py`, a synthetic Linky in
  `backend/kelvin/linky/fake.py`). Use it for development, demos and every automated test.
  Tests and e2e log in through the real flow with `demo@kelvin.local` / `kelvin`.
- `KELVIN_FAKE_HOUSE` (`sauter`, `atlantic`, `thermor`, `experimental`) picks an invented house;
  empty, the house follows the login server. Every capability set has a house and a test
  (`tests/test_fake_houses.py`). Simulator gateway ids are an allowlist in
  `tests/test_repo_hygiene.py`: use only the invented `io://…` ids already there. Device serials
  are an allowlist there too (`SIMULATOR_SERIALS`): a new simulator device takes an invented
  serial and adds it.
- Tests never contact Overkiz, MyElectricalData or Open-Meteo: use `FakeGateway`, `FakeLinkySource`,
  `FakeWeatherSource` (`backend/kelvin/weather/fake.py`), `httpx.MockTransport` or a stub client.
  The Sauter demo house seeds a demo weather place (« Lyon (simulateur) »); the other simulator
  houses start without one, like a real install. On that house the fake Linky and the seeded rooms
  follow the fake outdoor temperature, with a three-day absence (`KELVIN_SIM_WEATHER_COUPLING`,
  `KELVIN_SIM_HISTORY_DAYS` 45), so « Météo et coût » shows figures; backend tests turn both down
  (`conftest.py`: off, 7 days) and the weather-model tests turn them back on.
- `backend/scripts/` talk to a real installation. Run them only when the human asks and is
  watching, on their own installation. Read-only first; revert any write at once and confirm the
  original state. They write only under `backend/captures/` (gitignored).
- `backend/scripts/places_try.py --write --i-am-watching` is the only thing that writes to the
  Cozytouch setup (a temporary « Kelvin test » place, created, renamed and deleted). Only the
  controller runs it, with the owner watching and Kelvin stopped; the read-only form prints
  counts and types only. Never write to the real radiators from a test or a script.
- Never read `.env`, `account.json`, `backend/captures/` or a real `KELVIN_DATA`. Never put an
  email, password, token, PDL, gateway id, device serial, place id or real reading into code,
  tests, fixtures, docs, screenshots or commit messages.

## Rules the code depends on

- **Sauter commands are pinned byte for byte** by `tests/test_sauter_golden.py` and its fixture
  (`tests/fixtures/sauter_commands.json`, recorded by `scripts/sauter_golden.py` before the
  multi-brand command layer existed; each justified re-record so far was identical to `main` + the
  harness alone, or differed only by a substitution or an owner-decided removal its commit states).
  Never regenerate the fixture to make a change pass; a diff there is a regression. The script
  refuses to overwrite it without `--force`, and the test pins its SHA-256: a re-record needs its
  own justified commit that also edits `FIXTURE_SHA256`.
- **Devices are classified by `kelvin/devices/registry.py`** (widget, then UI class) with
  pyoverkiz's own names only. A radiator's commands come from its `Profile`; what the UI shows and
  the API accepts comes from `capabilities(r)` (profile ∩ declared commands ∩ allowed values): commands are
  capability-driven. A control a device does not support is absent from the UI and refused by the
  API (`unsupported_command`); a read-only device is never commanded (`read_only_device`); room and
  house commands skip radiators that cannot (`unsupported_in_room` when none can). Unknown heating
  devices, water heaters, heat pumps and everything else are read-only and never hidden. Ranges are per profile and verified
  ones only (`Profile.eco_offset_tested`: Sauter's eco lowering [2, 8]; [1, 8] elsewhere); `plan_setpoint` refuses
  anything outside before sending. Only
  `setpoint_heater` on the Sauter server is `tested`; record anything verified on another kind in
  `docs/overkiz-notes.md` before changing its support level.
- **One server per home.** The account file stores the Overkiz server; the data folder stores it
  too (`overkiz_server`) and refuses another server's home, like simulator data. The data folder
  is bound to its server: switching server is a fresh install. On experimental servers Kelvin
  never writes the setup (`setup_experimental`) and never calls Atlantic's own APIs.
- **Device state is the source of truth.** A command is done when the expected state arrives.
  Overkiz often reports `FAILED OVERRIDEMODE_ERROR` for commands that did apply. A command is never
  failed without one targeted `device_states(url)` read of each unconfirmed device first
  (`CommandService.verify`, run by the poller); a programme matches by meaning (`program_days`),
  never byte for byte; a failure whose states arrive later turns confirmed (5 min window).
  The verdict is per radiator: radiators `unavailable` (`core:StatusState`) never fail a command
  the reachable ones took (`confirmed` with `offline`; `radiator_offline` only when all are), and a
  restore keeps its offline radiators in the override for a later try (nothing is sent while
  every radiator left is unreachable; given up after `RESTORE_GIVE_UP_S`, 7 days).
- **A command is sent once.** `exec/apply` goes through `_apply_once` (`overkiz/real.py`), never
  pyoverkiz's `_post`, which re-sends after a timeout or a dropped connection; a send that may
  have reached Overkiz fails as `network` and the states decide. A listener pyoverkiz replaced
  inside a fetch comes back as `ListenerReset` and the pump resyncs.
- **Overkiz quota:** never call `Gateway.snapshot()` (`GET /setup/places` + `/setup/devices`,
  documented as one call a day) on a timer. Full setup reads go through the one stored
  `SetupReadGuard` (`overkiz/budget.py`, at most 3 per 24 h, kept across restarts); reconcile
  with `device_states(url)` instead (one radiator every 10 minutes). The poller never takes the
  last read of the day; a start never waits for the budget (stored setup structure, else one
  overdraft read a day). Never send `states/refresh`. A confirmed setpoint or mode command reads
  its heater once more 60 s later (`CommandService` follow-up read): on Sauter the manual setpoint
  and Confort are one register and the device reports only the state a command names.
- **Cozytouch setup writes** go only through the allowlisted client `kelvin/setup/client.py`:
  five writes (create, rename and delete a place; relocate a device; set a device label) and two
  targeted reads. Never add a setup operation without adding it there and to its test; device
  delete, firmware, pairing, metadata and re-parenting stay unreachable. Requests go through the
  pyoverkiz session and are sent once (never `_post`/`_put`/`_delete`: they retry a POST). A write
  is done only when an event or a targeted read (`read_place`) shows it; a sent write not
  confirmed in 60 s is « unconfirmed », never failed, and keeps its label reserved.
- **Setup read budget:** full setup reads for rooms and devices go through `SetupRefresher`
  (`setup/refresh.py`) and the one `SetupReadGuard`: a daily read at 04:30, one after Kelvin's own
  changes, one after a change made in the Cozytouch app, and « Synchroniser » (`POST
  /api/setup/sync`). Every reason leaves the last read of the 24 h for a restart, never one read
  per write (several writes share one read), and a spent budget answers `setup_sync_spent` with
  the next possible time. The device tree is served from memory. A full read is also what
  says which radiators exist: one paired since joins the house, one removed leaves it
  (`House.sync_setup`); radiators already known keep their object and states.
- **Rooms are Cozytouch places:** a radiator's room is its heater's place and its name its
  heater's Cozytouch label (the device name when the label is Overkiz's generic one); Kelvin keeps
  no room mapping of its own.
- **Ids and labels:** device URLs and gateway ids never leave the backend (device ids in the
  API are `<radiator id>#<n>` and `bridge-<n>`). Room ids are Cozytouch place oids, as they
  always were (`rooms[].id`, `room_id`, a setup pending's `room_id`). `GET /api/setup/devices`
  returns device labels as Cozytouch holds them, generic « IO (…#n) » ones included; the web
  shows a generic label, or one holding a serial or a device URL, as the device's role
  (`deviceLabel`, `radiatorName` in `web/src/lib/setup.ts`). Logs and `command_log` carry labels,
  never ids.
- **Radiator energy:** a meter reading is a value at the time Kelvin learned it; rows are
  written only when a counter changes, so an equal value is no reading and proves nothing
  (Overkiz's value can lag the meter). Every radiator kWh comes from `recorder/energy.py`
  (`clean_spans` → `apportion`) through `Recorder` (`energy_buckets`, `radiator_energy`);
  never difference raw rows elsewhere. An absent counter is `NULL`, never 0. T1/T2 are the
  radiator's registers, not HC/HP: radiator HC/HP come from Kelvin's slots per half-hour
  (`billing/radiators.py`).
- **Never invent energy.** `clean_spans` would rather leave a span unknown than count a kWh it
  cannot prove: a jump above the radiator's power (+10 %, +1 min; `FALLBACK_POWER_W` = 5 kW
  when the power is unknown, for plausibility only, never for weights) is skipped, never
  adopted as consumption; a new level that persists is a rebase (never consumption); a large
  increase after a quiet stretch (above 3 h of full power) is held until the next reading
  confirms it, so the latest span may be `null`. The time after a counter's last change is
  `null` until it changes again; once it does, the working-rate samples put the span's energy
  in the heating hours, so idle days inside it read a measured 0.
- **Same bucket, same figure.** Readings are cleaned in fixed, epoch-aligned 28-day chunks
  (`CHUNK_S`), each replaying from 3 days before it (`LOOKBACK_S`), so a bucket's energy never
  depends on the window asked; the hypothesis window property in `tests/test_recorder.py`
  guards it. Keep any change to `clean_spans` or the chunking window-consistent. A complete
  radiator-day (every half-hour inside an emitted span) is final, so the report caches it
  (`linky/radiator_cache.py`); a write that can change a past day (a reading replacing or
  predating its radiator's last one, a sample not after the newest sample and reading, as after
  a wall clock stepped back) must bump `Recorder.energy_epoch`. A prune does not: before it
  deletes samples, `Recorder.prune` keeps the half-hours of every complete day they weight in
  `radiator_halfhours` (schema v7), and `Recorder._buckets` serves those, so a day older than
  the sample retention reads the same figure after the prune (a later tariff still re-prices it).
- **Report figures:** never pass a partial sum off as whole. In `/api/energy/day`, a
  half-hour's radiator sum (and a room's) is `null` unless every radiator that existed then is
  known (`radiators_known` / `radiators_total`). In the report, a radiator sum may be partial
  and says so with `coverage` (radiator-days fully measured / radiator-days that existed, up to
  yesterday); its kWh, HC/HP and € count exactly the days coverage counts (never today), it is
  `null` only when nothing is known, and « Reste » is the meter minus the radiators only at
  coverage 1 with every day of the bucket present. Coverage, room stats and comparisons count
  only elapsed days; comparisons pair days with Linky data on both sides and give no `change`
  above 20 % of pairs dropped (`comparison.basis` says whether a period is compared unit by
  unit or by its length). No Linky figure, subscription or comparison counts a day before the
  report's first day (the contract start, but not before the daily backfill window unless
  Kelvin stored older days), in the report and in `/api/energy/day` alike; from it on, every
  counted day pays its subscription, with or without data. Radiator figures come from the
  radiators' own meters, not the contract: the report's radiator sums and `by_radiator` count
  them on any day the radiator existed, while the day view shows no intervals before the first
  day.
- **Schema changes** go in `recorder/db.py` `MIGRATIONS`: idempotent, batched, recorded in the
  `schema_version` setting.
- **Bounded work:** API windows are bounded (`_check_span`, `_check_days`: 4 × 366 days at
  most, 62 for hourly radiator buckets, `422 Période invalide.` otherwise), readings stream in pages (`PAGE_ROWS`), and loops
  that delete or migrate work in fixed batches. Reads of many rows (`Recorder._bulk`,
  `Recorder.activity_samples`) use the tuple reader `Database.rows` and unpack columns by
  position: `Database.query` builds a dict per row inside the shared database lock, which every
  other reader (session checks, the energy snapshot) waits on. The global row factory stays
  `sqlite3.Row`.
- **Restore order:** a restore sets the previous target first, then the mode, then (a radiator going
  back to programme) its previous Confort, in one action: the device reports only the states a command
  names, so without it the override's setpoint stayed the room's Confort in Kelvin. In
  programme mode the target is the remembered manual setpoint. An override reads each radiator it saves (one
  targeted read, not one already held or in flight) before saving its state: on Sauter that target
  is also the programme's Confort, so a stale copy would be written back as the room's Confort. An override
  ends only after a targeted read of each radiator its restore reached (`settle_restores`, run as soon as the restore settles; else the next tick):
  until then it stays « restoring » and the room shows no −/+, which would otherwise send a Confort computed
  from the override's setpoint still in Kelvin's copy.
- **Away leaves « Arrêt » alone:** an away never includes a radiator that is off (`_start`,
  `away_all_off` when every one is); its end has nothing to restore for it.
- **Holiday programme** (`kelvin/holidays/`, opt-in): the school zone lives only in the
  `school_holidays` setting and is never sent anywhere: `client.py` asks the ministry's open data
  for every zone and Kelvin filters at home; the `school_calendar` job calls at most once every 30
  days (or when the stored calendar reaches less than 120 days ahead). A radiator holds the
  programme in force and stays its source of truth; Kelvin stores the other one
  (`holiday_programs`, schema v8) as the device's own payload and `HolidaySwitcher` swaps them
  with `plan_program_payload` (the whole saved week, exactly as the radiator reported it, locked
  days included; never merged like `plan_program`). At a holiday's start the radiator's programme
  is saved as `usual`; at its end what the radiator holds becomes the stored holiday programme.
  A swap is an ordinary command: never sent to a radiator that is offline, busy or whose programme
  is not loaded, judged per radiator, retried with a backoff. `PUT /rooms/{id}/holiday-program`
  writes only the programme that is not on the radiators (`which`, else `409
  holiday_program_in_force`); the one in force goes through `PUT /rooms/{id}/program` as always.
- **Open-ended away** (« Jusqu’à mon retour »): an away override may have `ends_at = None` (API
  `until: null`, views `ends_at: null` + `open_ended: true`); only a cancel ends it, then it restores
  like any other. Away is manual mode at a setpoint, which the radiator keeps with no end of its own,
  so nothing is re-sent while it runs. Only an away may be open-ended; `away_log` stores
  `OPEN_END` until the real end. Web code reading `ends_at` handles `null`.
- **Language:** user-facing strings (errors, labels, UI) exist in French and English and live
  only in `web/src/lib/i18n/fr.ts` and `en.ts` (`en` is typed from `fr`, so a missing key fails
  `npm run check`; `dictionaries.test.ts` checks both take the same parameters); never
  hard-code copy in a component or module. French is the default; English is en-GB and follows `docs/glossary.md`. Both follow
  DESIGN.md "Copy" (French: no-break space before units and `%`; English: `42%`, `€16.20`, never
  "HC"/"HP"; both: `−`, `—` for a missing value, typographic `’`). Messages are never read at
  module scope or in a plain `const`: arrays hold keys or getters and templates or `$derived`
  read `m.*`, so a language switch (no reload) reaches every label. Numbers and dates go through
  `#lib/format`, which follows the active language. The strict scan (`web/scripts/i18n-check.mjs
  --strict`, also run by `npx vitest run`) fails on hard-coded French, an unused key or a
  message read at module scope; a line that must keep a French literal (an upstream device
  default, a data value) is marked `// i18n-ignore: <why>`. Its blind spots are short forms
  that read as English or code (« Prog. », « Lun », « S42 », « 7 j »): `SCANNER_BLIND` in
  `dictionaries.test.ts` lists them, so review those by eye. `ARGS`, `SAME`, `SCANNER_BLIND` and the scan's
  `DYNAMIC` parents name only messages that exist (and a `DYNAMIC` parent one that is read): tests fail on a
  stale entry, so removing a message removes its bookkeeping too. The CSV export keeps French headers
  and file names in both languages. The PWA manifest is static and stays French. Code, logs and
  docs are English.
- **API errors:** raise a `UserError` code (`backend/kelvin/errors.py`, labels in
  `kelvin/labels.py`); never a bare `HTTPException`. Every error body keeps its French `detail`
  as a fallback and adds `code` and `params`; the web translates by code
  (`web/src/lib/i18n/codes.ts`) and the API never reads `Accept-Language`. Backend French lives
  only in those two files; after adding or changing a code, run
  `cd backend && uv run python scripts/export_codes.py`.
  Params hold keys and figures only: never an id, email, PDL, token or other secret, and
  third-party text (a gateway's message) goes through `errors.scrub` before any API body, SSE
  or log.
- **Paths:** URL paths are English (`/schedule`, `/energy`, `/home`, `/home/devices`,
  `/home/tariff`, `/home/linky`, `/home/sources`, `/home/weather`, `/home/holidays`, `/home/account`; anchors `#away`, `#tariff`, `#linky`,
  `#quality`, `#curve`, `#alerts`, `#sessions`, `#mcp`; the room sheet's `?sheet=<id>` on any page, `roomSheetHref`;
  `/rooms/[id]` redirects to `/?sheet=[id]`) and come from `web/src/lib/paths.ts`. Maison's old
  section anchors land on their sub-page (`homeAnchor`: `/home#tariff` → `/home/tariff`, `#sessions` →
  `/home/account#sessions`, `#mcp` → `/home/account#mcp`, `#away` → `/` with the Absence sheet open over Maison). Old
  French paths are redirected only by its legacy table and the marked block in `app.html` (a test
  keeps them equal; `scripts/check-paths.mjs` fails on a French path anywhere else).
- **API header:** mutating API routes require the header `X-Kelvin: 1`.
- **Login:** every `/api` route except `/api/auth/*` and `/api/health` needs a session (cookie
  `kelvin_session`), `/api/stream` included. Login is the home's account on its Overkiz server, chosen at the first login
  (`GET /api/auth/servers`). A stored password Cozytouch refuses stops every Overkiz call
  (`auth_rejected`); the pump tries it again only through `Gateway.retry_credentials` (after
  `AUTH_RETRY_FIRST_S`, then every `AUTH_RETRY_EVERY_S`), never poll after poll: an account can lock.
  A session that ended on a screen that held it lands on `/login?expired=1` (`loginHref(…, expired)`); on a shared
  display (`#lib/stores/devicePrefs` `wallMode`) the login shows no server, account or simulator details until
  « Se reconnecter ». `auth.refresh()` belongs to a session generation (moved by `login` and `clearSession`):
  an answer that predates one resolves `undefined` and changes nothing, and callers that redirect on it (the root
  layout's stream check, the login page) act only on the current generation; concurrent checks share one
  `/auth/me`. The live stream (`#lib/stores/stream`) ignores every event and error of a source that is no longer
  current or after teardown. Per-device choices (language, détails techniques, the wall display's `wallMode`, `keepAwake`,
  `wallNight`, `wallRoomOrder`) live in localStorage only and sit in Réglages › « Cet appareil »; nothing keeps a session alive.
- **« Écran maison » (wall display, `dashboard/WallView`, DESIGN « Écran maison »):** opt-in per device, never
  chosen by width or user agent; it replaces Maison's tableau on `/` only and always shows « Quitter l’écran
  maison ». Its rooms keep this device's order (`#lib/wall` `wallOrder`), never re-sorted by state. Writes need
  current data: on the wall view −/+ are inert while `house.live` is false (reconnecting, waking from sleep until the
  fresh snapshot), never queued. No flame, light or other loop runs on it, so it draws nothing at rest (`e2e/wall.spec.ts`
  checks with rooms heating). It shows no energy, €, history, account, address or place name, and a session that
  ends there lands on the neutral `/login?expired=1`. The wake lock (`#lib/wakeLock.svelte`, `keepAwake`, off by
  default) is feature-detected, taken only while visible and wanted, taken again on return, released on exit and at
  night (`wallNight`), and its state is said as it is. A new version applies there only after `WALL_IDLE_MS` without
  a touch and with no sheet or dialog open (`#lib/appUpdate`).
- **Secrets:** the Cozytouch password and the MED API secret (V2 `client_secret`, stored as
  `token`) live only in env vars or `$KELVIN_DATA/account.json` (0600): never in logs, API
  responses, the DB or git. The secret is write-only; the PDL is never logged.
- **Missing data is `null`, never 0**, in the API, and « — » in the UI.
- **Programme days Kelvin cannot edit** (a slot ending at midnight, any shape it cannot parse or
  does not write: unsorted, not three entries) are locked: `plan_program` re-sends them exactly
  as the radiator reported them, whatever the payload says. Only the days a programme body names
  are written (`[]` clears one); a day it leaves out or lists in `keep` is re-sent as read on
  every radiator it reaches, so « Aussi pour… » (sending to other rooms) or a mixed room never empties a day.
  **Programme times are on the device's step** (`Profile.program_step`, `capabilities.program_step_minutes`:
  30 min on Sauter, verified; 30 for every kind until a finer step is verified; a room uses the
  coarsest of its radiators): `plan_program` refuses a time off the step (`program_step`) before
  anything is sent, unless the radiator already holds that time, and the editor makes only those times, its last end one step before midnight
  (23:30 at 30 min). Every editor send carries `base` (each radiator's
  programme when the editor loaded); the backend answers `409 program_changed_elsewhere`
  (`params.days` only) instead of overwriting a change made elsewhere, unless `force`; the editor
  stops a multi-room send at the first 409.
- **Alerts:** a rule is a pure `(context, now) -> list[Candidate]` in `kelvin/alerts/rules.py`;
  keys embed the occurrence (a dismissed alert returns only when its key changes, or when it was
  resolved and comes back); the backend stores kinds and params, never text: the web writes the
  words in both dictionaries (`alertText`).
  A new kind needs its rule, its `alertText` case and its two messages in the same PR. Alert
  params may name Kelvin's own room and radiator ids (already in the house view), never a device
  URL, serial or secret (error params stay id-free).
- **Injected clock everywhere:** the house, the outage demo, alerts, the command service and
  `alert_context(rt, now)` take `wall`; nothing in them reads `time.time()` or `datetime.now()`.
- **A room's € is the sum of its radiators' Par pièce cents** (`report.radiator_shares`, day by
  day), never re-priced or rounded on its own.
- **Device signal:** `House.last_event_ts` is memory only and counts listener events, not state
  reads (`House.apply(…, event=False)` for reads). Reachability comes from `core:StatusState`,
  whether an event or a read brings it (a status change seen by a read starts or ends a run too);
  its timing is memory only. `radiator_unreachable` needs 30 continuous minutes; an outage
  already alerted on keeps its key across restarts (one seen only from a start is keyed
  `startup`), so a dismissal holds until the radiator is seen reachable again.
- **Sessions:** a session's `id` is an opaque random value, never derived from the token or its
  hash; the API lists browser and system names only, never the user agent or the token. The
  current session cannot be signed out through the list.
- **Tariff and pricing:** every € comes from `kelvin/billing/pricing.py` (`Pricing.slice`/`rate`):
  each price row has its own option (`base` | `hchp` | `tempo`), HC/HP days use the dated and
  seasonal schedule of their date, Tempo days the Tempo hours and the colour of the **Tempo day**
  (wall clock: a half-hour starting before 06:00 belongs to the previous day, never `t − 6 h`).
  An unknown Tempo colour prices nothing: its kWh count, its € is null (`missing_colour_days`).
  A day without a complete curve splits by the fallback profile (`billing/split.py`), scaled to the
  daily reading. A v1 tariff setting is migrated on first read (`tariff_v1` keeps the original).
- **MyElectricalData budget:** every MED call (Linky, the monthly contract re-read, the public
  Tempo/EcoWatt endpoints, the Tempo price prefill) goes through `LinkySync.spend(kind=…)`:
  ≤ 30 a Paris day (`DAILY_BUDGET`; MED V2 allows 1000 with its cache), grid ≤ 4, `backfill` yields to
  the grid calls still planned. The simulator's budget is 34 (`SIMULATOR_EXTRA_CALLS`). Never add a MED
  call that bypasses it. Syncs run at 08:17 and 14:17 (off the hour, when MED's gateway is busy); a
  gateway error (not a throttle) is retried 30 min later, at most 4 times a day (`ERROR_RETRY_S`).
- **Grid signals:** a stored Tempo colour never changes (a different colour from MED is logged
  once and ignored: it prices the history). Tempo colours are shown and fetched only when the
  price row in force is Tempo (the API answers `tempo: null` otherwise); EcoWatt is for every
  household. A Tempo switch made after the day's MED budget is spent gets its colours the next
  day. Periodic external calls run as jobs in `kelvin/scheduler.py` (a job returning False made
  no call and keeps its last fetch time); EcoWatt hours are shown while `ECOWATT_HOURS_VERIFIED`.
  Tempo calls only for today's or tomorrow's colour (06:30; 11:15/13:15), the history riding in
  them: a history hole calls by itself only before the last range asked (`tempo_history_asked`),
  so a day MED never returns costs nothing (a test runs a scheduler day with one). The `ecowatt`, `tempo_red_tomorrow` and `hc_changed` rules are
  pure functions in `kelvin/alerts/rules.py`; the grid fetch and the monthly contract re-read ask
  the engine for an evaluation.
- **Weather (`kelvin/weather/`, opt-in):** the place lives only in the `weather_location` setting,
  rounded to 0.01°: never in a log line (the access log drops the query of `/api/weather*`; the
  search is a POST), an error's text or params, the snapshot/SSE/`GET /api/weather`, a CSV or any
  MCP output (only `location_set`); only `GET /api/settings/weather` returns it. Every Open-Meteo
  call is made by `weather/client.py` from `WeatherService` after `_spend(weight)` (Open-Meteo's
  weighting; ≤ 400 weighted calls a Paris day, backfill ≤ 300 a run, searches ≤ 30 an hour and
  200 a day; « Supprimer » keeps the day's ledger); jobs `weather_forecast` (hourly :17) and
  `weather_backfill` (04:50) in `scheduler.py`. Sources: Météo-France AROME HD first
  (`/v1/meteofrance`, `meteofrance_seamless` per hour where AROME HD has none; historical forecast
  from 2022-11-13), ERA5-Land before that and for gaps older than 6 days, `best_match` outside the
  France box; `docs/weather-notes.md` holds the verified API facts. Days are Paris civil days built
  from hourly epochs (never Open-Meteo's daily aggregates); DJU base 18 °C méthode météo,
  `(Tn + Tx) / 2`; a day is complete with at most two missing hours and never counts a forecast
  value; it is final 72 h after it ends (the backfill finalises days the forecast filled) and is
  never rebuilt after. A bucket's DJU is null unless every elapsed day has weather. The
  weather-normalised comparison is `weather/normalise.py` only. Every displayed weather figure says
  « publié » with its model and links to https://open-meteo.com/ (CC BY 4.0) next to it (Fiche,
  legend, SourceLine, Réglages). On the room chart the outdoor temperature has its own lane and
  scale under the plot, never the room's °C scale. **« Météo et coût » (Plan 15):** the heating model
  is `weather/fit.py` (change-point `kWh = a + b·max(0, Tb − T)`, Tb on a 0.5 °C grid, 80 % intervals,
  Student t without scipy) built by `weather/costmodel.py` (pure) from `LinkyService.weather_model`
  (memoised on the day, the hour and the data's signatures); house fits use measured Linky days only,
  rooms only days every radiator alive measured whole (`RadiatorDay.complete`), absences (`away_log`,
  schema v6, written by `OverrideManager`) and one 3-sigma outlier pass excluded; today never counts and a
  forecast never fills a past day; thresholds live in `fit.py`/`normals.py`. Every € of it is rounded in
  `billing/report.py` (`daily_points`, `model_euros`, `_projection`), never in `costmodel.py` or the web.
  Forecast: Météo-France 4 days, then the `weather_outlook` job (ECMWF IFS, 4 calls a day, France mode)
  stored apart in `weather_outlook`, never history; normals from the 5-year stored history (the backfill
  always reaches 5 years once a place is set). `backend/tests/fixtures/weather_model_sample.json` and
  `web/src/lib/fixtures/weatherModel.sample.json` are spec §8.1 byte for byte (`test_contract_files.py`).
- **Network:** `/api/health` is open and says only the status word. Forwarded headers are
  ignored unless `KELVIN_TRUSTED_PROXIES` names the reverse proxy; nothing shipped enables them
  (`backend/tests/test_packaging.py` checks). The example compose file publishes on `127.0.0.1` unless `KELVIN_BIND`
  says otherwise (`KELVIN_PORT`, `KELVIN_VOLUME` and `KELVIN_FAKE` come from `.env` too); with no
  `KELVIN_ALLOWED_HOSTS`, the launcher warns when it listens beyond loopback and the app warns
  once when reached by another Host (the first login claims the home). The simulator refuses a
  data folder holding real readings, as a real start refuses simulator data.
- **Content-Security-Policy:** the page's scripts are Kelvin's own files plus the inline scripts
  of the built `index.html`, allowed by SHA-256 computed at startup (`api/web.py`); `app.html`
  never holds an inline event handler (`onclick=`…), and a build with one is refused at start.
- **Web stack:** SvelteKit 3 with `@vite-pwa/sveltekit` 2: no `svelte.config.js`, the kit options
  (adapter-static) go to `withPwa(kitOptions, pwaOptions)` in `vite.config.ts`, which runs `sveltekit()`
  itself. `src/lib` is imported as `#lib/…` (`package.json` `imports`) with explicit extensions
  (`#lib/format.js`, `#lib/media.svelte.js`); `page.url` is read-only. Playwright uses `channel: 'chromium'`.
- **UI rules** (details in DESIGN.md): motion uses the tokens in `app.css` and `#lib/motion`
  (`dur()` returns 0 under reduced motion — pass it to every Svelte transition); what moves and why is DESIGN « Motion »:
  only a heating room loops (its card's flame sways, a light climbs the dial's orange part to the target; never a filled orange disc, halo, rings or waves), selection marks slide (`thumb`), figures roll (`Tick`), data marks arrive once and within
  520 ms (e2e waits for no finite animation), nothing eases while a pointer drags; an e2e reading the DOM right after
  a change polls, since a leaving node stays for its 150 ms fade (the old period label, Programme's old day header, a skeleton handing over; a `Tick` figure is
  one text node at rest, its rolling cells `aria-hidden`); Énergie's board describes one resolved report (a view
  switch replaces the old board in the same frame, never under a copy; a slow answer arrives without motion; the
  report still shown while the next loads is named by a pill, DESIGN « Énergie » States); Maison's arrival plays once per app session. A sheet's
  content stays mounted while it leaves, so a value waiting in it is flushed on close (`flushDrafts`), never on
  unmount. Press feedback is styling only: buttons, chips, tiles and segments scale to 0.97 (`--t-press` in,
  `--t-state` back), grouped-list rows tint instead; −/+ show it on touch down (`pressable`) but still step on the
  release; the root layout's passive `touchstart` listener is what makes iOS apply `:active`, keep it. The room
  sheet's boost preview edits the boost temperature through its own `SendDraft`: it never touches the setpoint's
  draft and sends nothing on close; a pending
  control shows the shared dashed→solid edge; controls that can hold focus are paused with
  `aria-disabled` and a guarded handler, never native `disabled`; every route shows skeletons
  before data, never placeholder values; no horizontal scroll from 320 px and CLS < 0.05
  (e2e checks both). What the server pushes after a screen's first frame never moves it: Maison's alert summary is
  one line that always exists, whose words follow the server in place (rows on demand in a card over the page), its
  energy parts hold their place with skeletons, and what may answer late (« Dehors », « Vacances ») ends a line or a
  card that is there anyway (DESIGN « Maison »). Maison draws its rooms as soon as the house is in: nothing else
  (alerts, tariff, bill) is waited for, and only a missing house shows the whole-page error. Buttons use the global `.btn-*` classes. Svelte 5 transitions on an element
  that a parent mounts inside its own `{#if}` (ChartInspector) need `|global`, or they never play.
  `--tempo-*` tokens are used only by `TempoDot` (DESIGN « Tempo day chip »); `--hc` / `--hp` (Tariff
  blues, HC always hatched) only through `SERIES` / `Swatch` / `seriesBackground` on Énergie, the tariff and the
  « Maintenant » card (`TariffBand`), never a round dot; under Tempo, Réglages' Tarif card shows the TempoDots and
  the Tempo hours, not the HC/HP band. Buttons are ink/s2 pills (`.btn` 40 px, `.btn-sm` 34, `.btn-lg` 52; the primary is ink, never
  orange); fields and segments are painted at `--ctl-h` (36 px); every control keeps a 44 px hit area (`.hit` /
  the `.btn` `::before`); short values are sized by the `--w-*` widths, never stretched.
  **Tableau (binding):** one dark theme (no light theme, no « Thème », no
  `prefers-color-scheme` path); « Maison » is the dashboard at `/` and « Réglages » is `/home` (URLs unchanged);
  orange (`--heat`) only for heating, comfort blocks and a running chauffe temporaire, at full strength (a faint or
  wide orange fade over black reads as brown: paused is `--idle`, nothing glows), on neutral graphite surfaces
  with no warm tint (cards are `--sheen` over s1 with `--card-edge`); Tempo colours only when
  the price row in force is Tempo; −/+ is the primary setpoint control and in Programme always changes Confort (during
  Éco: « Confort à 21,0 °C dès 17:30 »; `#lib/setpoint` `primarySetpoint`); a room's control says where its command
  stands in place (`#lib/send` `commandStage`: « Envoi dans un instant », « En attente du radiateur », « Consigne
  confirmée »), never a toast per tap; setpoint controls send once,
  1,5 s after the last tap or release, dashed until then, and flush on close (`#lib/send`); a −/+ step comes on the
  release, never on the touch (a scroll starting on −/+, `pointercancel`, changes nothing). Maison is `lib/components/dashboard/` (words in `#lib/dashboard`, energy
  answers in `#lib/stores/dashboardEnergy`: each part is keyed by its period, read through `get(part, todayIso)`, an
  answer for an older period dropped; a failed same-period refresh keeps the last good value with `okAt`/`stale`,
  never 0; failed parts back off 30 s → 30 min with jitter; fresh or in-flight parts are never asked again). The room sheet (`lib/components/room/`) is a shell overlay in the root
  layout driven by `?sheet=<id>` on any route: it opens over the page the user is on, which stays mounted (scroll and
  state kept); a reload reopens it, Back closes it, closing returns focus to its opener, and it loads its own data
  (never through Maison). A floating card (Fiche, Menu) opened inside an open modal is portalled into it.
  **Nav:** sidebar Maison · Programme · Énergie, the « Pièces » rows, « Partir… », Réglages; phone tab bar Maison ·
  Programme · Énergie · Réglages (`#lib/nav`, labels `m.nav.*`). The « Pièces » rows are a glanceable status
  whose click opens the room sheet over the current page (never a trip to Maison); they are not drawn on Maison
  (its tiles are the rooms). While a sheet is open its row is current (`aria-current="true"`) and the page's own
  nav item stays current underneath; the phone tab bar has no rooms list (tiles on Maison open the sheet). The house actions (Partir…, Tout éteindre, Tout remettre en
  programme) live on Maison (and « Partir… » in the sidebar on the other routes), never on Réglages; Maison has one
  absence entry (« Partir… », then the « En ce moment » card while one runs), and both house commands confirm with
  the rooms they change. **Kit:** screens are built from
  the kit in DESIGN « Kit components » (Stepper, RoomTile `card` | `wall`, Widget, Sheet, GroupedList /
  ListRow (every grouped list; rows richer than a ListRow stay the caller's `.li`), Notice, Segmented `track` | `chips`, DayBar, MiniBars / MiniSpark, TariffBand, Skeleton); a screen that
  needs more extends a kit component additively (optional props, defaults keep the old behaviour) and never forks
  a copy (one `DayBar`: read-only on Maison and the room sheet, editable in Programme's day editor). Réglages
  sub-pages start with `settings/SettingsHeader`. Énergie sections reached by a hash (`#energy-where`,
  `#offpeak`, `#projection`, `#curve`) open themselves, from an in-page link (`#lib/sections` `goToSection`) and
  on arrival from another screen.
  Every route stays free of serious and critical axe violations (`e2e/a11y.spec.ts`,
  `@axe-core/playwright`); a new route joins it, `e2e/cls.spec.ts` and `e2e/screens.spec.ts`.
- **Copy** (DESIGN « Copy (French and English) »): short and plain, household words before device words
  (Overkiz terms only in a Fiche or Détails), one term per concept from `docs/glossary.md` (glossary first),
  errors say what happened then what to do. Safety copy keeps its meaning (locked days, offline, absence
  consequence, estimated vs measured). A backend error text changes in `errors.py` and `fr.ts` together
  (`codes.test.ts`); `labels.py` text is the Overkiz execution label pinned by the Sauter golden fixture, so
  a pending label is reworded on the web only (`REWORDED` in `codes.test.ts`).
- **Client caches** (`#lib/stores/history`, `roomdata`, `weather`; a wall tablet goes weeks without a reload): every
  room-cache key comes from `#lib/cacheKeys` and reads `<series>#<variant>`. A history key holds the room, the logical
  window (`day`, `week`, `month`, `last`), its anchor (Paris midnight or the bucket of now), the step and the sorted
  unique radiator ids, so a radiator move is a new key (asked at once) and a rename or reorder is not; Maison, the
  room chart and the offline last reading build it there and share one request. Activity, room energy and duty keys
  carry the radiators too (duty also each radiator's `power_w`); weather follows the place only. A rolling 7 j / 30 j
  activity window ends at the 5-minute bucket of now and starts its fixed duration before it (today starts at Paris
  midnight): one request per 5 minutes, not per tick; duty is asked on the day range only. Each cache keeps the
  current and previous key per series, at most 64 series (weather 16), and every key a mounted reader holds
  (`hold(key)` from an `$effect`, its release the cleanup): at most 2 × 64 values per cache plus held keys, and
  never more timestamps, retry states or requests than keys (the 30-day acceptance run: `web/src/lib/stores/retention.test.ts`).
  A value leaves with its timestamp, request and retry state; an answer for a dropped key, a reset session (logout),
  an older place or a superseded request writes nothing. A failed background read waits `retryAt` (30 s doubling to
  10 min, jittered) before the next try; never use it for heating writes.
- **« Détails techniques »** (`#lib/stores/detail.svelte.ts`, `<html data-detail>` before first paint) only
  moves L1/L2 content up one depth (open `detail` disclosures, live power via `livePower`, inline radiator
  facts via `detailFacts`); it never changes a format, adds a panel or shifts the page.
- **Data on demand** (DESIGN « Data on demand: three depths »): L0 the rounded answer on screen, L1 the
  exact value in a Fiche one hover/tap/Enter away, L2 the analysis in a `Disclosure` (`hidden="until-found"`).
  Every exact figure goes through `Fig` (its Fiche) with a Provenance block from `#lib/provenance.ts`
  (Source, Relevé, Nature: mesuré / estimé / projection / calculé / publié); freshness is said with
  `Freshness` + `SourceLine` (`#lib/freshness.ts` cadences), never in ad-hoc words. Their props are
  listed in DESIGN.md « Foundation components: API ».
- **Énergie figures:** formatted through the precision functions in `#lib/format.ts`, and every inspector, readout, hidden table and announcement built from
  `#lib/inspector.ts`, so a value reads the same everywhere. Shown sums add up: a total shown
  with its parts goes through `matchParts` (largest remainder at the total's decimals). € are
  rounded once, in `billing/report.py`, from running sums anchored on 1 January (a span's cents
  are round(cum(to)) − round(cum(from))); never round a bucket's € on its own, in the backend or
  the web, so a day reads the same figure in Jour, Semaine, Mois, Année and the CSV. A room's
  figures (`billing/room_energy.py`, `GET /api/rooms/{id}/energy`) take each elapsed day's € as the
  sum of its radiators' `by_radiator` € for that day (`report.radiator_shares`), so a room's day
  reads what Par pièce shows; a test pins it. A « — »
  always carries its reason. The Courbe readout's fields stack every text they take over the day
  in one cell, so scrubbing never reflows them; keep that when adding a field. Énergie strings
  live in the `#lib/i18n` dictionaries like every other string (one group per component or
  module: `m.hero`, `m.inspector`, …); the CSV export is a machine contract documented in `web/README.md` (French headers in every locale; `;` and a
  decimal comma in French, `,` and a point in English; no ids, no PDL).
- **MCP is read-only** (`kelvin/mcp/`): no tool,
  resource or prompt may reach a command, override, setup, tariff, Linky-configuration, alert or
  session write, or an Overkiz or MyElectricalData call; the only writes are MCP's own audit rows
  and a token's `last_used`. `tests/test_mcp_guarantees.py` enforces it (an AST rule on
  `kelvin/mcp/` and a spy + database-diff run of everything on every simulator house): a new tool
  goes into its `TOOLS` and `calls_for` in the same PR. `get_weather_model` reads
  `LinkyService.weather_model`'s memo and the stores, never a fetch; `weather/costmodel.py`, `fit.py`
  and `normals.py` never import the weather service or client (an AST test). Every tool is annotated read-only, runs
  through `Runner` (audit, redaction, two at a time) and returns `shape.envelope` with units and a
  `basis` (`measured`, `computed`, `estimated`, `mixed`, `static`, `published`, `unknown`); keys are neutral
  (`offpeak`/`peak`, `shape.neutral`). Tools reuse the services and `api/bounds.py`/`api/views.py`;
  no figure is recomputed except proposal estimates, which say `estimated` and their assumptions,
  and none is given for a setpoint change (no thermal model). MCP text (tool errors, prompts, the
  guide, proposal titles) is English machine text, outside the web dictionaries.
- **MCP tokens:** `kmcp_…`, shown once, only their SHA-256 stored (`mcp_tokens`), accepted only as
  `Authorization: Bearer` on `/mcp` (never on `/api`; `/mcp` never takes the session cookie). The
  gate (`mcp/gate.py`) refuses any `Origin` header, locks a client out after 10 failures in 15 min,
  limits a token to 60 calls a minute and 1 000 an hour, and audits refusals without token
  material as counted rows (one per token-or-unknown × reason × minute, `count`/`sources` in `args`,
  flushed at window close, listing and shutdown: aggregated, never dropped);
  the audit's cap prunes the heaviest source first and keeps every source's newest 200 rows. The SDK (`mcp`, exact pin) runs stateless with JSON responses; `/mcp` takes POST only
  (a GET would open an idle SSE stream); its DNS-rebinding check is off on purpose (TrustedHost +
  Origin refusal replace it).
- **Time in tests:** tests that depend on the time of day, the weekday or the date use the injected
  clock (`create_app(wall=…)` / `start_runtime(wall=…)` in the backend, with the `wall` fixture's
  `"midweek"` when the simulator's weekend programmes matter; `EnergieData(now)` or
  `vi.setSystemTime` in the web; `page.clock` with `e2e/clock.ts` in the e2e, placed against the
  backend's own time), never the real hour, so they pass at 00:05, on a Sunday and at 23:55 on a
  month end alike. « Tomorrow » and « n days ago » are calendar days, never ± n × 24 h.

## Checks

- backend: `cd backend && uv run pytest -q -n auto && uv run ruff check . && uv run ruff format --check .`
  (`-n auto` is pytest-xdist, one worker per core; it is not in `addopts`, so a plain `uv run pytest -x`
  still runs in one process)
- property tests use `hypothesis` (dev dependency); keep their example counts as written.
- web: `cd web && npx vitest run && npm run check && npx playwright test` (CI shards the e2e
  suite: 4 shards on the dev server, 3 against the container image)
- i18n and paths: part of `npx vitest run` (`web/scripts/i18n-check.mjs --strict` and
  `web/scripts/check-paths.mjs` also run alone).
- image (Dockerfile, compose or launcher changes): `bash scripts/docker-smoke.sh`
