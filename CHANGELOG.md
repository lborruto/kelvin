# Changelog

What changes from one release to the next, in plain words. Versions follow
[Semantic Versioning](https://semver.org/); the image for each one is tagged with its number.

## 0.9.0

- **A calmer look.** Surfaces are neutral grey on near-black, and orange appears only where there
  is heat: a room heating, Confort periods, a running « Chauffe temporaire ».
- **A finer dial.** The room's own temperature is marked on a thinner arc, and the orange part is
  what is left to gain. A light climbs it while the radiators work, and the room's card shows a
  lit flame.
- **A lighter Maison.** One card per room with its temperature, − and +, and « Chauffer… ». The
  small summary tiles are gone and everything they said has its place:
  - outside temperature: beside the date;
  - temperature range, rooms heating and offline: beside « Pièces »;
  - the month's cost: its own card under « Énergie et réseau » (« Énergie » on a phone);
  - the grid: « Maintenant » for today, « Demain » for tomorrow;
  - school holidays: in « Programme d’aujourd’hui ».
- **Nothing jumps.** A late « Vacances » line no longer moves the energy cards, and the mark of
  the current time no longer cuts the hours written in a day bar.
- **Énergie names the day.** On the 2nd of a month, the cost says which day it covers.
- Everything stays still if your device asks for reduced motion, and on the wall display.

## 0.8.1

- **The month's bill never shows under the wrong month.** At the turn of a month the old
  figure goes at once; if a refresh fails, the last figure stays with its age (« actualisé il y
  a 2 h »), and Kelvin tries again a little later by itself.
- **Moving a radiator to another room updates that room's history straight away.**
- **Lighter on a tablet left open for weeks.** Room charts ask far less often (a 7- or 30-day
  chart five times less) and Kelvin keeps only recent chart data in memory.
- **No more surprises after signing in or out.** A late answer from before can no longer sign
  you back in or out, or replace newer live data.
- **Faster room charts on the server.** Activity and heating time are read about 40 % faster.

## 0.8.0

- **Maison shows your rooms first.** Rooms and their − and + appear as soon as the house is
  known; the bill, the tariff and yesterday arrive on their own, each with its own « Réessayer »
  if it fails, instead of holding the whole page.
- **One alert line that stays put.** Maison keeps a single line for alerts (« Chambre 2 hors
  ligne · +1 ») that updates in place and opens the details on a tap; with no alert it says how
  recent the readings are.
- **What + will do, said plainly.** Each room shows its temperature « dans la pièce », says when
  a Confort change applies during Éco, and where the command stands: « Envoi dans un instant »,
  « En attente du radiateur », « Consigne confirmée ».
- **Écran maison.** An optional wall display for a tablet, turned on in Réglages › Cet appareil:
  large rooms in a fixed order, the same layout in both orientations, no account details, and
  an option to keep the screen on.
- **Programme says what an edit touches.** A period shows its days first (« Lun. à ven. ·
  5 jours », « Lundi seul »), delete says how many days it removes, edits stay a draft until
  « Envoyer », locked days explain why, and scrolling a tablet never moves a period.
- **Énergie leads with the cost.** The month's cost and the days it covers come first, the two
  comparisons are two short lines, the last measured day is marked, and switching period no
  longer shows two sets of figures.
- **Smaller fixes.** House commands confirm with the rooms they change, radiators with the same
  name are told apart, the tariff form keeps an unsaved entry, the sign-in page is clearer on a
  first setup and on a shared screen, and moving a period now keeps it on the radiator's step.

## 0.7.1

- **Maison: tomorrow's heating cost always arrives.** When the outdoor reading came after the
  rest of the page, the « Demain » tile could keep an empty line; it now asks for the forecast.
- 0.7.0 was never published: its image is this one.

## 0.7.0

- **Controls that answer your finger.** Buttons, tiles and rows react the moment you touch them,
  figures roll digit by digit, and the dial marks each half degree as you turn it.
- **Sheets you can throw.** Drag a sheet down from its handle, its title or the top of its
  content; a flick sends it away at the speed of your finger, a short drag springs back.
- **A room sheet that fills the phone.** The dial is larger on tall phones, and « Chauffer
  maintenant… » turns the dial itself into the temperature of the temporary heat.
- **Moving between pages.** Tabs cross-fade, Réglages pages slide in and back under a title bar
  that stays in reach, and the first screen is drawn in the shape of the page that follows.
- **Maison:** if Kelvin does not answer you get « Kelvin ne répond pas » and « Réessayer »
  instead of a page that never loads; on a computer the temporary heat is offered once per room.
- **Énergie and Programme:** a button returns to the latest day, week, month or year, the day's
  figures line up in a grid, and Programme's day strip shows each date.
- **Sign-in:** a refused password shakes the form, with the reason under the button.
- All of this stays still if your device asks for reduced motion.

## 0.6.1

- **A tidier room sheet.** − and + sit together under the dial instead of covering its ends, the
  arc is thinner, and the room's own temperature is a small dot inside the ring. On a tall phone
  the dial is larger and the sheet no longer leaves its lower half empty.

## 0.6.0

- **Every screen reworked, on the phone and on the computer.** Clearer layouts, with motion and
  depth: selections slide, figures roll, and nothing moves while you drag.
- **A dial for each room.** The room sheet shows the temperature you want on one dial, the room's
  own temperature beside it, one switch (Arrêt, Programme, Manuel) and one button,
  « Chauffer maintenant… ».
- **Programme on a phone is a day's agenda.** Pick a day in the strip, tap a Confort period to
  change its times with − / +, and choose the days it applies to.
- **Maison starts with your rooms.** On a phone, alerts fold to one line and « Partir… » is a
  labelled button; on a computer, tiles that repeated the same information are gone.
- **Énergie:** on a phone the chart follows the cost directly, and off-peak against peak is two
  bars you can compare instead of a ring.
- **Réglages:** tidier forms, « Enregistrer » always in reach on the Tarif page, older sessions
  folded, and each room's holiday programme at a glance.
- On a small window, the sidebar becomes a narrow rail; the tab bar hides while you type.

## 0.5.0

- **School holidays.** In Réglages › Vacances scolaires, choose your school zone (A, B, C, Corse…)
  and Kelvin shows the coming holidays, from the official school calendar. Your zone stays at
  home: Kelvin downloads the calendar of every zone.
- **A holiday programme for each room.** In Programme, each room now has « Habituel » and
  « Vacances ». « Créer à partir du programme habituel » starts the holiday one with Monday to
  Friday like Saturday, for when the children are at home. Kelvin puts it on the radiators the day
  a holiday begins and brings the usual programme back the day school resumes. What you change
  during the holidays is kept for the next ones.
- Maison shows when the holiday programme is running, and Réglages › Sources has a « Calendrier
  scolaire » row.

## 0.4.4

- **Ending an absence gives each room its Confort back.** After « Terminer », rooms in programme
  kept showing the absence temperature (17 °C) as their Confort, and it had to be set again by hand
  in every room. Kelvin now puts back the Confort each room had before the absence. The same goes
  for the end of a « chauffe temporaire ».

## 0.4.3

- **Linky gets through when MyElectricalData has a bad moment.** Its gateway often fails at the top
  of the hour, when every app syncs at once, and Kelvin then waited until the next sync, half a day
  later. Kelvin now syncs at 08:17 and 14:17, and after a failure tries again half an hour later (up
  to four times a day).
- **Up to 30 MyElectricalData calls a day instead of 10.** The new MyElectricalData allows far more;
  a long gap or a few failed tries no longer use up the day.
- The log now says what MyElectricalData answered (« HTTP 503 », its error code), never your PDL
  or secret.

## 0.4.2

- **Your off-peak hours come back from MyElectricalData.** The new MyElectricalData sends the
  contract without its off-peak hours, so the Tarif form no longer suggested them. Kelvin now takes
  them from your MyElectricalData account, which still lists them. Your tariff never changes by
  itself: these hours are only a suggestion, and the « heures creuses changées » notice compares
  against them again.
- **The Énergie warning names the API secret**: « MyElectricalData refuse le secret d’API » with
  « Coller le secret d’API », instead of the old token wording.

## 0.4.1

(0.4.0 was tagged but never published: its image failed the security scan.)

- **Linky works again, through MyElectricalData V2.** Since 25 November, Enedis has refused every
  request from the old MyElectricalData site, so Linky showed no new day; MyElectricalData will not
  fix the old site. Kelvin now uses the new one. **What to do:** create an account on
  [v2.myelectricaldata.fr](https://www.v2.myelectricaldata.fr), give the Enedis consent there, then
  paste its API secret in **Réglages › Linky** (the old token no longer works; until then Linky
  says « MyElectricalData refuse le secret d’API »). The days missed since 25 November come back at
  the next syncs.
- **An outage no longer loses days for good.** Kelvin read the old site's error as « not published
  yet » and, after three tries, stopped asking for those days. An error is now an error: nothing is
  given up while MyElectricalData is down, and the days given up during this outage are asked for
  again.
- **No more consent end date in Réglages.** The new MyElectricalData does not give it, so Kelvin no
  longer shows it nor warns before it ends.
- Tempo colours and EcoWatt still come from the old site's public pages, which still answer.
- **The image takes Debian's latest security fixes and no longer ships pip**, which Kelvin never
  used.

## 0.3.7

- **A password Cozytouch refuses by mistake no longer stops Kelvin for good.** Cozytouch can refuse a
  good password once. Kelvin then showed « Mot de passe Cozytouch modifié » and made no further
  attempt until a restart, although nothing had changed. It now tries the stored password again by
  itself, after an hour and then twice a day (rare enough not to lock an account whose password did
  change), and resumes as soon as Cozytouch accepts it. The banner now reads « Cozytouch refuse le
  mot de passe ».
- **« Se reconnecter » opens the login form.** The banner's link led to the login page, which sent a
  signed-in browser straight back: nothing seemed to happen. The form now stays, and logging in with
  the current password resumes Kelvin at once.

## 0.3.6

- **−/+ and the slider are one setpoint.** In a room, tapping + and then moving the slider (or the other
  way round) used to send two commands, and the radiator could end on a value the screen never showed.
  Both now continue from the figure on screen and send one command with the last value. A waiting value
  is also sent when you lock the phone or switch app, not only when you close the room.
- **An absence you end by hand is over.** Putting the radiators back yourself (on the radiator, in the
  Cozytouch app or with a mode in Kelvin) instead of « Terminer » left an absence « Jusqu’à mon retour »
  open in Kelvin’s records: every later day counted as an absence and was left out of « Météo et coût ».
  It is now closed at that moment.
- **A radiator that is unplugged when an absence ends** no longer gets a new attempt, a failed command
  and an alert every half hour. Kelvin waits until the radiator is reachable again, and gives up after
  7 days.
- **A wrong Cozytouch password is tried once.** After Cozytouch refuses the stored password, Kelvin makes
  no further attempt until you log in again (repeated attempts can lock the account). Logging in with a
  new password signs every other device out.
- **A command is sent once.** A dropped connection could make Kelvin send the same command to Cozytouch a
  second time; it no longer can. A radiator paired or removed in the Cozytouch app appears or leaves
  after « Synchroniser », without a restart.
- **Last year’s radiator figures stay as they were.** Kelvin keeps 400 days of detailed samples; past
  that, a radiator’s day could be split differently between heures creuses and heures pleines, and its €
  move by a few percent. Each complete day is now kept before its samples go. Énergie also no longer
  recomputes every radiator-day once a day on an install older than 400 days.
- **Tempo: tomorrow’s colour is fetched even when EcoWatt is down.** EcoWatt’s retries could use up the
  day’s calls and the « demain rouge » alert never came.
- **A new version without a surprise reload.** Kelvin looks for a new version while it stays open (a
  tablet on the wall, an installed app) and offers it: « Une nouvelle version de Kelvin est prête. »
  « Mettre à jour ». It updates by itself only while the page is hidden, and never over a value or a
  programme you have not sent.
- **A request that never answers ends** with a network error instead of leaving « Tout éteindre » or « Envoyer »
  unusable until a reload.
- **Hardening.** A request body above 256 KiB is refused before it is read (one large request could
  exhaust the container’s memory). A valid MCP token is no longer locked out by another client’s failed
  attempts from the same address. Kelvin refuses to start on data written by a newer version instead
  of opening it.
- **Docker: the published image by default.** `docker compose pull && docker compose up -d` now runs
  `ghcr.io/lborruto/kelvin` (`KELVIN_IMAGE_TAG` picks a version); `--build` still builds the checkout.
- **Upgrade note.** The first start migrates the data to a new format (schema 7). 0.3.5 and older do not
  check for it: back the data folder up before upgrading if you may want to go back.

## 0.3.5

- **« Partir… » leaves rooms in Arrêt alone.** An absence used to switch on a radiator you had turned
  off and heat that room all day at the absence temperature. Now it skips every radiator in Arrêt, and
  « Terminer » has nothing to put back for it. The sheet counts only the rooms that heat and says
  « Les pièces à l’arrêt restent à l’arrêt. »; when every room is off it says so and sends nothing.
- **Confort comes back right after an absence.** On Sauter radiators the Manuel setpoint and Confort are
  one value, and the radiator does not say when Confort comes back. After « Terminer » a room could show
  the absence temperature as its Confort, and one −/+ tap then wrote that wrong Confort to the radiator.
  Now an absence or a chauffe temporaire ends only once Kelvin has read each radiator back: until then the
  room says it is being restored and shows no −/+. Kelvin also reads each radiator just before an absence
  or a chauffe temporaire saves its state, and once more a minute after any setpoint or mode change.
- **−/+ change the setpoint only on a real tap.** They used to react to the touch itself, so a scroll that
  started on « + » or « − » changed the setpoint and sent it. Now a step counts when your finger lifts on the
  button; a touch that turns into a scroll, or slides off the button, changes nothing. Holding still repeats.
- **What each control says out loud starts with what it shows** (voice control, screen readers): Maison's
  tiles (« Fenêtre · Fermée · Chambre 1 »), Programme's day headers (« lun. (Lundi, …) »), Énergie's figure
  (« 55,67 € est. (estimation), détails ») and the summary chips.
- Dependency updates, among them security fixes in the web build tools (undici, fast-uri,
  serialize-javascript) and pyoverkiz 2.2.3.

## 0.3.4

- **−/+ now sets Confort in Programme**, whatever level runs now. During an Éco period the room says
  « Confort · 20,0 °C » under the control and « Pris en compte à la prochaine plage Confort (17:30) », with
  « Chauffer maintenant… » to start a Chauffe temporaire; the status sentence still says « Programme · Éco
  jusqu’à 17:30 ». Éco is changed in « Températures du programme ».
- **One command after you stop tapping.** Every −/+ tap (or arrow key) shows the new value at once, dashed
  (not sent yet); Kelvin sends one command with the final value 1,5 s after your last tap. Press and hold
  repeats. The slider sends 1,5 s after you let go. Closing the room or leaving the page sends a waiting
  value straight away instead of dropping it.
- **Sauter's Éco limit.** Sauter radiators refuse an Éco lowering of 1 °C (verified on real radiators):
  Éco can now go up to Confort − 2 °C, and at that limit the room says « Éco ne peut pas dépasser
  Confort − 2,0 °C » with « Modifier Confort ». Kelvin refuses such a value before sending it instead of
  letting the radiator refuse it (« Le radiateur a refusé la commande »). Atlantic and Thermor keep 1 °C
  until verified. The API and MCP capabilities say `eco: [2, 8]` on Sauter.
- **Programme › « Modifier les températures »** opens a small sheet over Programme with Confort and Éco
  (same limits, same one-send rule) instead of opening the whole room.
- **The room's slider says what you choose:** while you drag, a bubble on the handle shows the target
  (« 20,5 °C ») and the large figure follows it; the room's reading is a muted « Actuel 17,6° » line, no
  longer orange, and the scale has a label every 2 °C.

## 0.3.3

- A room in the sidebar's « Pièces » list opens over the page you are on (Énergie, Programme, Réglages…)
  instead of taking you back to Maison. Closing it (×, Échap, a tap beside it, Back) leaves the page exactly
  as it was: same view, same period, same scroll. The address says which room is open (`?sheet=p-salon`), so a
  reload or a shared link opens it again. On Maison the « Pièces » list is gone from the sidebar: the tiles
  are the rooms. « Modifier les températures » in Programme opens the room over Programme too.
- Older room links (`/rooms/<id>`) still work: they open the room over Maison.

## 0.3.2

- The Absence sheet no longer jumps when opened straight from `/home#away` during an absence: it waits for the house state, then shows « Absence en cours » once. « Dimanche 18:00 » is gone from the sheet (« Demain 18:00 », « Jusqu’à mon retour », « Date précise… »; « Demain 18:00 » is always the default).
- « Partir en absence » offers « Jusqu’à mon retour »: an absence with no end date, from now until you
  press « Terminer ». The sheet says « Les 2 pièces passeront à 12,0 °C jusqu’à votre retour, puis
  reprendront leur réglage. » (and which rooms are offline); Maison shows « Absence · 12,0 °C · jusqu’à
  votre retour ». Ending it restores every radiator as a dated absence does, an offline one once it is
  back. After 7 days a gentle reminder says « Absence en cours depuis 7 jours ».
- API: `POST /api/house/away` takes `"until": null` (the field stays required); overrides in the house
  view, the SSE and MCP's `get_overview` carry `ends_at: null` and `open_ended: true` for it. New alert
  kind `away_open_long`.

## 0.3.1

- Énergie draws the outdoor temperature over the consumption chart in every view (with a place set in
  Réglages › Météo): each day's mean over the day bars (Semaine, Mois, the 7 days of Jour), each month's
  mean in Année, and the published hours over the Courbe. It has its own °C scale on the right, in its
  colour; the kWh scale on the left now has its figures. Days to come that the 7-day forecast covers are
  drawn dashed and lighter (« prévision »); a missing day or hour is a gap, never filled in.
- « Température extérieure » in the chart's legend shows or hides the line, remembered on the device.
- The day's inspector, the Courbe's readout (« Dehors » for each half-hour), the hidden tables and the
  spoken bar names carry the outdoor temperature.


- « Météo et coût » in Énergie (with a place set in Réglages › Météo): how much your home uses whatever
  the weather, how much more each degree colder adds in kWh and euros, the share of the period due to
  the cold, a chart of every day of the last 12 months against the outdoor temperature, and the cost of
  the next 7 days. Every figure is an estimate with its range (an 8 in 10 chance) and says why when it
  cannot be given; it is never a saving.
- Each room's sensitivity to the cold, from its radiators' own meters (only days they measured whole),
  on the room sheet and in « Où part l’énergie ».
- Maison says what tomorrow should cost to heat (« Demain : 2 °C → ~2,40 € de chauffage »).
- The month-end projection follows the weather (measured days, the forecast, then seasonal normals)
  and gives its range; the Résumé shows the month's change « à météo égale ».
- A new export, `meteo_<from>_<to>.csv` (each day's outdoor mean, kWh, € and the model's expected kWh).
  The Énergie CSV is unchanged.
- AI assistants (MCP): a read-only `get_weather_model` tool; `get_room_energy` and `get_energy`'s month
  projection carry the new figures.
- Forecasts now reach 7 days (Météo-France for 4 days, then ECMWF), and once a place is set the weather
  history reaches 5 years back (one-time download) for the seasonal normals. Absences started with
  « Partir… » are remembered for a year so the model leaves those days out.
- A house or room command no longer reads « failed » because some radiators are offline: it is
  confirmed for the radiators that took it, says how many were offline (« Confirmé · 2 hors
  ligne »), and each offline room shows that the setting did not reach it. A command for offline
  radiators only says so (« Radiateur hors ligne »). An absence ending while a radiator is offline
  restores it once it is back.
- Maison no longer jumps when an alert arrives: the list keeps what it showed and « 1 nouvelle alerte · Afficher » updates it when you tap. The summary chips stay on one line, « Dehors » last.

## 0.2.0

- Outdoor temperature (optional, off until you pick a place in Réglages › Météo): a « Dehors » chip
  on Maison with its exact value, feels-like, humidity and today's range; the outdoor temperature
  under each room's chart; in Énergie, each bar's mean outdoor temperature and degree days, and
  how your use changed at equal weather next to the plain comparison. It uses Météo-France's AROME
  model through Open-Meteo; only your place's position (to about 1 km) and altitude leave Kelvin,
  and « Supprimer » removes the place and its history.
- The Énergie CSV gets three columns at the end: `dehors_moy_c`, `dju_base18`, `meteo_jours`
  (empty without a place).
- AI assistants (MCP): a read-only `get_weather` tool; `get_energy` gives the outdoor figures too.
  The place itself is never given.

## 0.1.1

- Room chart: hover, tap or use the arrow keys to read any moment (temperature per radiator, setpoint and level, heating, presence, window; min, mean and max over 7 and 30 days).
- Room chart: the scale fits the data instead of starting at 0°; presence is a thin strip at the bottom.
- README: plain wording.

## 0.1.0 — first public release

The first version anyone can install.

### Heating

- Control electric radiators on Cozytouch: Sauter (tested on real radiators), Atlantic and
  Thermor (expected to work), other Overkiz servers (experimental, read-mostly).
- Rooms first: Cozytouch rooms become Kelvin's rooms; a room with two radiators acts as one.
- Off, manual and schedule modes, the setpoint, a temporary boost, and « Partir… » (away) for the
  whole house, with everything put back the way it was afterwards.
- The weekly schedule, edited in Kelvin and written to the radiators themselves, so it keeps
  running when Kelvin or the internet is down. Days Kelvin cannot edit are shown and left alone.
- A change counts as done only when the radiator reports it: pending, confirmed and failed are
  shown as such.
- Rooms and devices managed from Kelvin: create, rename and delete rooms, move or rename a
  radiator; changes made in the Cozytouch app show up in Kelvin.

### Energy and bills

- The Linky meter through MyElectricalData: daily figures and the half-hour curve.
- Each radiator's own energy, split by room, with honest gaps: what is not known is shown as
  unknown, never as zero.
- An electricity-bill estimate for Base, off-peak/peak and Tempo prices, with past price
  changes kept, and a projection for the period.
- Tempo colours and EcoWatt grid signals, and calm alerts (a red Tempo day tomorrow, a radiator
  out of reach, a price change).
- A CSV export of the figures.

### The app

- One dark dashboard (« Maison ») for phone and desktop, then Programme, Énergie and Réglages.
- French and English throughout, errors included.
- Every exact figure, its source and its freshness one tap away; the screens stay calm.
- An installable web app with an offline screen.
- A simulator of a whole home and a synthetic Linky, for trying Kelvin without hardware.
- A read-only MCP endpoint so an AI assistant can read (never change) your heating and energy
  data, with tokens you create and revoke in Réglages.

### Running it

- One Docker image (amd64 and arm64), running as an unprivileged user, with an example Docker
  Compose file: published on this machine only (127.0.0.1) by default, with the address, port
  and data volume set in `.env`.
- Login with the home's own Cozytouch account; signed-in browsers listed and revocable.
- A Host allowlist (`KELVIN_ALLOWED_HOSTS`), and a warning when Kelvin can be reached from other
  machines without one.
