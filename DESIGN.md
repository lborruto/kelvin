---
name: Kelvin
description: Tableau — a dark, Apple-Home-like dashboard of the house: rooms as tiles with their −/+, the energy and the tariff of the moment beside them.
colors:
  ground: "#050506"
  bg: "#0b0b0d"
  s1: "#1b1b1f"
  s2: "#2a2a2f"
  s3: "#35353b"
  in: "#08080a"
  line: "#26262b"
  field: "#76767e"
  side: "#111113"
  sheet: "#1c1c1f"
  modal: "#151518"
  pop: "#232328"
  tx: "#f5f5f7"
  mu: "#a1a1a8"
  fa: "#8a8a92"
  fa-mark: "#6c6c74"
  heat: "#ff9346"
  heat-ink: "#231200"
  cool: "#7ab8ff"
  hc: "#a9d3ff"
  hp: "#3f6fd4"
  bad: "#ff6961"
  ok: "#4cd28a"
  s3c: "#c9c9d1"
  tempo-bleu: "#4f7dff"
  tempo-blanc: "#f5f5f7"
  tempo-rouge: "#ff5a5a"
typography:
  display: { fontFamily: "'Geist Variable', system-ui, sans-serif", fontSize: "56px / 64px desktop", fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1 }
  hero: { fontFamily: "'Geist Variable'", fontSize: "32px / 40px desktop", fontWeight: 600, letterSpacing: "-0.03em" }
  page-title: { fontFamily: "'Geist Variable'", fontSize: "32px / 30px desktop", fontWeight: 700, letterSpacing: "-0.025em" }
  reading: { fontFamily: "'Geist Variable'", fontSize: "26px / 32px desktop", fontWeight: 600, letterSpacing: "-0.03em" }
  area: { fontFamily: "'Geist Variable'", fontSize: "18px", fontWeight: 600 }
  body: { fontFamily: "'Geist Variable'", fontSize: "15px", fontWeight: 400, lineHeight: 1.45 }
  secondary: { fontFamily: "'Geist Variable'", fontSize: "13px" }
  widget-label: { fontFamily: "'Geist Variable'", fontSize: "12.5px", fontWeight: 600 }
  group-label: { fontFamily: "'Geist Variable'", fontSize: "13px", textTransform: uppercase, letterSpacing: "0.04em" }
  axis: { fontFamily: "'Geist Variable'", fontSize: "11px" }
  mono: { fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: "13px" }
rounded:
  pill: "99px"
  sheet: "28px"
  widget: "22px"
  tile: "20px"
  pop: "18px"
  group: "16px"
  menu: "14px"
  input: "12px"
  seg: "10px"
  chip: "6px"
spacing:
  base: "4px"
  gutter: "16px"
  page: "28px 32px"
  widget-gap: "10px phone / 16px desktop"
  widget-pad: "14–18px"
---

# Design System: Kelvin « Tableau »

The design reference for the web app: one design system, « Tableau », as built (Maison and the room sheet,
Programme, Énergie, Réglages with Absence and Login). Tokens, shell and kit come first, then each screen, then the
rules carried over from before Tableau.
Tokens live in `web/src/app.css` (pinned by `tokens.test.ts`); components in `web/src/lib/components/`; their
props below, examples in the component headers and in `src/routes/kit/Gallery.svelte`. Every component in its states is
on the development-only gallery `/kit` (`npm run dev`, then `/kit`; a production build answers 404).

## Overview

**North Star: the house at a glance, Apple Home–like.** Maison (`/`) is a fixed tableau: summary chips on top,
one tile per room with its reading, its status and its −/+, then the energy and the tariff of the moment. A tap
opens the room sheet; −/+ act in place. Rounded, flat surfaces step up in tone on a near-black ground; ink is the
only accent for actions; colour carries meaning only (heat, away, tariff, errors).

**Binding rules:**
1. **Nav:** « Maison » is the dashboard at `/`; « Réglages » is `/home` and its sub-pages. URLs, `paths.ts`, the
   legacy table and `homeAnchor` are unchanged.
2. **Orange only for heating:** a heating radiator, the comfort blocks of a programme, a running chauffe
   temporaire. Action buttons are ink, never orange.
3. **Tempo colours only when the price row in force is Tempo.**
4. **−/+ in Programme always changes Confort** (owner, 2026-10-29; it changed the level running now before): during an
   Éco period the line under it says the value and when it applies (« Confort à 21,0 °C dès 17:30 » in the room sheet,
   « Confort à 21,0° dès 17:30 » on a tile; « dès demain 06:15 » when it is tomorrow); Éco is set in « Températures du
   programme ».
5. **Dark only.** No light theme, no « Thème » preference, no `prefers-color-scheme` path. « Détails techniques »
   stays.

**Key characteristics:** one dark theme; surfaces `bg → s1 → s2 → s3`; radius by role (pills 99, sheets 28,
widgets 22, tiles 20); flat except what floats (`--pop` + one shadow); Geist with tabular figures everywhere;
pending is dashed, confirmed is solid; 44 px hit areas; everything in French and English.

## Tokens

### Colour (dark only)

| Token | Value | Use |
|---|---|---|
| `--ground` | `#050506` | page behind the app (`html` from 1024 px, `--bg` below; browser chrome `theme-color`, the manifest) |
| `--bg` | `#0b0b0d` | app background (`body`) |
| `--s1` | `#1b1b1f` | widgets, tiles, grouped lists, chips |
| `--s2` | `#2a2a2f` | buttons, fields, steppers, segmented track, glyph discs |
| `--s3` | `#35353b` | stepper discs inside s2, the checked segment, hover on s2 |
| `--in` | `#08080a` | programme well (empty day bar) |
| `--line` | `#26262b` | hairlines, list separators |
| `--field` | `#76767e` | field and well edges, grab bar, Éco swatch edge; ≥ 3:1 on every surface (WCAG 1.4.11; owner ruling over the spec's `#4a4a52`) |
| `--side` | `#111113` | sidebar, tab bar |
| `--sheet` | `#1c1c1f` | phone bottom sheet |
| `--modal` | `#151518` | desktop room sheet (Sheet `tone="modal"`) |
| `--pop` | `#232328` | popovers, menus, the Fiche, dialogs, the desktop Sheet |
| `--tx` | `#f5f5f7` | ink; the primary button fill |
| `--mu` | `#a1a1a8` | secondary text |
| `--fa` | `#8a8a92` | faint **text** (notes, axes, offline names) |
| `--fa-mark` | `#6c6c74` | faint **marks** (dashed rings, ghost outlines, unknown Tempo dot): the spec's faint, which reads 3.3:1 as text |
| `--heat` / `--heat-ink` | `#ff9346` / `#231200` | **only** heating, comfort blocks, a running chauffe temporaire; ink on a heat fill |
| `--cool` | `#7ab8ff` | Absence |
| `--outdoor` | `#8ec5b8` | the outdoor temperature (the room chart's outdoor lane and its legend swatch, Plan 14; Énergie's outdoor line over the consumption charts, its °C labels and legend key); never heat, cool or a tariff blue; ≥ 3:1 on `--modal`, `--sheet`, `--s1`, `--bg` |
| `--hc` | `#a9d3ff`, always hatched (`--hc-hatch`, 45°, 1 px every 4 px) | heures creuses |
| `--hp` | `#3f6fd4` | heures pleines |
| `--bad` / `--bad-tint` / `--bad-edge` | `#ff6961` / 12 % / 35 % | errors and must-fix alerts only |
| `--ok` | `#4cd28a` | confirmations (« Tarif enregistré. », « Confirmé ») |
| `--s3c` | `#c9c9d1` | radiator-only series (Où part, no-Linky bars); `--series-3` is it |
| `--tempo-bleu/blanc/rouge` | `#4f7dff` / `#f5f5f7` / `#ff5a5a` | `TempoDot` only (`tokens.test.ts`) |
| `--neutral`, `--series-1/2/4` | | the strip's heat-ramp middle stop; Énergie's other series by meaning (`SERIES`) |

Legacy aliases kept for components not restyled for Tableau yet: `--warm` = `--heat`, `--field-line` =
`--field`, `--radius` = 16 px. New code uses the names above.

**Named rules.**
- **Heat means heating.** Text and controls are never orange; a temperature figure is ink.
- **Tariff, not heat:** HC/HP swatches are 9–10 px squares with a 2–3 px radius, never round dots (round dots are
  Tempo days). HC is always hatched.
- **An offline room is never red.** Hors ligne is faint/muted everywhere.
- **Contrast:** ink, muted and faint text pass 4.5:1 on every surface they sit on (faint never sits on s2/s3:
  placeholders use muted); heat, cool, bad, ok pass as text on bg, s1 and s2. Control boundaries (`--field`) reach
  3:1 on every surface (WCAG 1.4.11, `tokens.test.ts`). HC vs HP is 3:1 and HC is always hatched.

### Type

Geist Variable (Fontsource, latin subset preloaded), weights 400–700, **tabular figures on `body`**
(`font-feature-settings: 'tnum'`); JetBrains Mono 400 only for dense numeric columns and the version string.
Until Geist arrives the text is set in a metric-matched local fallback (`app.css`: « Geist Fallback », Arial or
Liberation Sans, then « Geist Fallback DejaVu », each with `size-adjust` and ascent/descent overrides computed from
Geist's metrics), so the swap reflows nothing; a header whose two parts could wrap answers to its container's
width, never to its text (Énergie's bars header).

| Role | Size / weight | Class / token |
|---|---|---|
| Display (room sheet figure) | 56 phone / 64 desktop · 600 · −0.03em · lh 1 | `.t-display`, `--fs-display` (a read-only room's reading); the Dial's figure scales with the dial, `clamp(40px, 22cqi, 64px)` |
| Hero (Énergie €) | 32 / 40 · 600 · −0.03em | `.t-hero` |
| Page title | 32 phone / 30 desktop · 700 · −0.025em | `.t-page` (the h1) |
| Tile reading | 26 phone / 32 desktop · 600 | `.t-reading`; RoomTile |
| Section header | 18 · 600 (aside 14 muted) | `.areah` |
| Body | 15 · 400–500 | |
| Secondary | 13–13.5 · muted | |
| Widget label | 12.5 · 600 · muted | Widget title |
| Group label | 13 · uppercase · 0.04em · muted | `.grph` |
| Note / axis | 12.5 / 11 · faint | `.note` |

### Spacing, radii, elevation

- **Spacing:** 4 px base (written in px); widget gap `--gap-w` 10 phone / 16 desktop; widget padding 14–18; page padding 28 × 32 desktop (`--page-pad-y/x`); phone gutter 16 (`--gutter`, at least the side safe-area insets);
  sidebar 220 (`--side-w`; an 88 px rail from 1024 to 1279 px, `--rail-w`); tab bar 64 + safe area (`--tabbar-h`).
- **Radii:** `--r-pill` 99 (buttons, pills, steppers, chips), `--r-sheet` 28 (sheets, desktop room modal),
  `--r-widget` 22, `--r-tile` 20, `--r-pop` 18 (dialogs), `--r-group` 16 (grouped lists, notices, the Fiche),
  `--r-menu` 14, `--r-input` 12 (fields, day chips), `--r-seg` 10 (segmented, sidebar rows), `--r-chip` 6.
- **Elevation:** flat; surfaces step up in tone. Only floating things (popover, menu, Fiche, dialog, desktop
  Sheet) take `--pop` and `--shadow-pop` (`0 18px 40px rgba(0,0,0,.6)`). Behind a sheet or dialog: `--scrim`
  (black 60 %).
  **Raised (2026-12):** what is raised and touchable carries `--shadow-raised` (a 1 px top light, an offset soft
  shadow) and, for a thumb or a knob, `--face-raised`: the Segmented thumb, the Toggle knob, the tab bar's current
  pill, the Stepper's − / +, the Dial's knob and − / +, the room modes' thumb, toasts and the phone sheet's top edge. A
  press flattens it. The only zero-offset coloured glow is the heat aura below: there the glow is the meaning.

### Motion

Tokens in `app.css`, the same numbers in `#lib/motion` (`T`, `dur()` returns 0 under reduced motion; pass it to
every Svelte transition, `|global` inside a parent's `{#if}`).

| Token | Value | Use |
|---|---|---|
| `--t-press` | 100 ms | a press going in (scale 0.97, a −/+ sinking); the cross-fade between nav sections |
| `--t-touch-delay` | 60 ms | a grouped-list row's or Réglages card's press tint waits this long on touch (a scroll starting there never flashes it) |
| `--t-state` | 160 ms | colour/state changes; a press coming back (ease-out) |
| `--t-shake` | 300 ms | a refused sign-in shakes the form once (translateX 0 / −6 / 6 / −3 / 0) |
| `--t-modal` | 180 ms | desktop modal fades + scales from 0.98 |
| `--t-sheet-in` / `--t-sheet-out` | 280 / 200 ms, `--ease-sheet` `cubic-bezier(.2,.8,.2,1)` | phone sheet and its scrim rise / fall (a flick sets its own time) |
| `--t-enter` / `--t-exit` | 220 / 150 ms | arrivals, banners (grid row), disclosures; a leaving board, label or skeleton |
| `--t-morph` | 250 ms | the dashed → solid signature |
| `--t-data` | 360 ms | bars and meters |
| `--t-snap` | 60 ms | the slider snaps to 0,5 °C on release |
| `--t-move` | 200 ms | a sliding selection mark, a figure rolling (`Tick`), a block travelling to its new time |
| `--t-focal` | 520 ms | the heat aura fading in and out; the ceiling of any data entrance, stagger included |

Skeleton shimmer 1.4 s × 7, then stops. Reduced motion: nothing travels or scales; meaning stays as opacity.

**What moves, and why (2026-12).** Motion says state, continuity or acknowledgement; nothing decorates.

- **Heat is the only thing that lives.** A room heating now has an aura: on a RoomTile and IconTile a radial
  `--heat` glow behind the disc breathing with `kv-ember` (3.6 s) plus one ring; in the room sheet a glow behind the
  Dial's figure with three rings that expand and fade (4.8 s). It fades in and out over `--t-focal`; idle shows none,
  Absence a still cool tint. Opacity and scale only, on an isolated layer; under reduced motion the glow and rings
  stand still. Nothing else in the app loops. On « Écran maison » even the aura stays off: a tile says heating with
  its flame and words, and a wall display at rest draws nothing (no animation running, no frame requested).
- **A selection mark slides** (`thumb` in `#lib/motion`): the Segmented thumb, the sidebar's and tab bar's current
  mark, the CommandSwitch mark, the room modes' thumb (`RoomModes`), Programme's selected day (`DayStrip`). Right at first paint with no travel; never the only sign
  of selection.
- **A figure that changes in place rolls** (`Tick`): up when it rose, down when it fell; only the digits that
  changed roll (« 19,5° » → « 20,0° »: the comma and ° stay), the whole text when its length or a non-digit changes;
  never on first render. At rest the figure is one text node (what assistive tech and tests read); the rolling cells
  are an `aria-hidden` copy over it. A value changing again before its roll would end (`--t-move` + 20 ms: a slider drag, a held −/+ stepping
  every 150 ms, quick taps) is written plain, so no roll queues behind another, then settles on the exact final value. A label
  that names a place in a sequence (Énergie's period, Programme's phone day header, a PeriodSheet time) rolls the
  same way in the travel direction.
- **Data marks arrive once**, when their data first arrives, never on a re-render: bars sweep left to right over
  160 ms and grow 360 ms (`kv-grow`), lines draw (`kv-draw`), meters and the tariff band fill (`kv-fill`), marks fade
  in last; 520 ms in all. Lists that arrive as lists use `stagger` (capped). A period or room change crosses the old
  marks out (150 ms) under the new ones; after ‹ › the new set arrives by its slide from that side alone, never also
  growing. Maison's arrival (« Home arrival ») plays once per app session and reveals the rooms first, the energy
  column after; a live update (a room back online, a new alert, a late energy part) never replays it: a later visit
  finds the screen in place.
- **A skeleton hands over by a cross-fade** where it stood (out of the flow, 150 ms; nothing moves): Énergie's board,
  Programme, Maison; the first-paint shell fades out over the app's own skeletons.
- **Floating cards** (Menu, Fiche) grow from the corner nearest their trigger (`pop`) and leave by a fade; rows
  added or removed rise in, fade out and `flip`; disclosures and the banner close in `--t-exit`. What the owner's tap
  adds to or removes from Maison's notices (an alert row, a notice, a running override's card) fades, then closes its
  row (`dashboard/collapse.ts`), and arrives the other way round.
- **A press acknowledges at once.** Buttons, chips, tiles and segments scale to 0.97 (`--t-press` in, `--t-state`
  ease-out back; the colour alone under reduced motion); a grouped-list row tints `--s2` edge to edge instead, after
  `--t-touch-delay` on touch. −/+ (Stepper, Dial) sink on touch down (`pressable` in `#lib/motion`, `data-pressed`),
  their step still coming on the release. The root layout holds one passive no-op `touchstart` listener on
  `document`, without which iOS never applies `:active`.
- **Page changes say where they go** (`html[data-nav="tab|push|pop"]`, set by the root layout for the transition):
  between nav sections a short cross-fade (`--t-press`); one level deeper on a phone a push (the new page from 24 px
  right, the old one to −12 px), back its mirror; desktop keeps the fade and 6 px rise; reduced motion fades only.
  Focus lands on the new page's h1 once the old page has gone.
- **Direct manipulation has no easing while the pointer is down**: a DayBar block follows the finger exactly
  (the model and the bubble stay on the step) and settles with `--t-snap`; a held block is lifted; the held Dial knob
  pulses once per 0,5 °C crossed (`DETENT_MS` 90 ms, scale only). The phone sheet and a toast follow a drag (see
  Sheet, Toasts), leave past a distance or on a flick, and spring back otherwise and on any cancelled touch.

## Shell

- **Desktop (≥ 1024 px):** `Sidebar` (220 px from 1280 px, a rail below; on `--side`, sticky): the mark (ink disc « K » + « Kelvin »),
  **Maison**, **Programme**, **Énergie**; the « PIÈCES » section (`sidebarRooms` in `#lib/nav`: one row per room in
  Cozytouch order, a heat flame while heating, the reading `fmtTempShort` on the right; offline rooms last, faint,
  plug glyph, no temperature): a glanceable status whose rows open the room's sheet **over the page the user is on**
  (`roomSheetHref(page.url, id)` → `/energy?sheet=p-salon`, `data-sveltekit-noscroll` and `-keepfocus`), never a
  trip to Maison; while it is open its row is current (`aria-current="true"`) and the page's own link stays current
  (`"page"`) underneath. On Maison (`/`) the section is not drawn: the tiles are the rooms. Then
  **Partir…** (opens the Absence sheet; « Absence · dim. 18:00 » in cool while one runs), **Réglages**, and the
  Cozytouch `SourceLine` footer (dashed ring while reconnecting). Rows 40 px painted, 44 px hit, current = s2.
  The sidebar is chrome: `user-select: none`.
- **Rail (1024–1279 px):** the same `Sidebar`, same DOM and order, as an 88 px rail: the mark's word visually
  hidden, each item a glyph over an 11 px label, a room row its glyph and reading (12.5/600 ink) over its name
  (10.5 px muted, faint offline), the status footer wrapped under its ring. The sliding mark measures the current
  box, so it follows.
- **Phone:** `TabBar` — Maison · Programme · Énergie · Réglages (24 px glyphs over 11 px labels, current ink
  600), on `--side`, fixed, safe-area padded. While a text field has focus (not a checkbox, range, date, time or
  select) the bar slides down out of view (fixed: nothing reflows; a fade under reduced motion) and returns when the
  keyboard goes. In landscape at a height ≤ 500 px it is compact: the label (12 px) beside the glyph.
- **Alert dot:** a 7 px bad dot on Maison (sidebar and tab) **only** for a must-fix alert (`navAlerts`); the count
  is in the link's accessible name whenever alerts are active.
- **Nav model:** `NAV` (paths.ts, unchanged) + `NAV_ICON`, `NAV_TOP`, `NAV_BOTTOM`, `ALERT_KEY`, `sidebarRooms`
  (`#lib/nav.ts`); labels `m.nav.*` (`rooms` = « Maison », `home` = « Réglages »).
- **Banner** (`Banner.svelte`, logic unchanged): a 44 px strip atop main. Neutral (s2, muted glyph): browser
  offline at once, « Reconnexion à Kelvin… » after 60 s; bad (dark red ground, light-red text, bad hairline) after
  3 min with « Réessayer », Cozytouch unreachable, password changed. While reconnecting, command controls and house
  actions are inert (`aria-disabled`). Under the message a muted 12.5 px line says whom it concerns, so stale readings
  never read like one unreachable room (whose own tile says « Hors ligne »): « Toutes les pièces : derniers relevés
  connus · commandes en pause » while Kelvin is out of reach with a cache, « Toutes les pièces : derniers relevés
  connus » when Cozytouch is, « Aucune donnée enregistrée sur cet appareil pour l’instant » on a cold start; while the
  house is stale `<html data-stale="house">` is set for what draws readings. It publishes its height as `--banner-h`
  on `<html>` (0 while closed): what sticks under it (the Réglages bar) and the scroll padding read it.
- **404 / error** (`+error.svelte`): centred ≤ 420 px; a 56 px s1 disc with the help (or alert) glyph; h1 26/700;
  one muted line; the large primary « Aller au tableau Maison », then « Énergie » and « Réglages » (a load error, in
  Notice's order: what failed, why, what still works « Vos radiateurs gardent leur dernier réglage. » in 13 px muted,
  then « Réessayer » first, « Aller au tableau Maison », and the « Détails » Disclosure).
- **First paint** (`#kv-shell` in `app.html`): the ground and ghosts shaped by the route (`data-shape`: Maison's
  title bar, chips and two-column tiles; any other page a title and blocks; the login the ground alone), the tab bar
  ghost on a phone or the sidebar ghost on desktop (a rail between 1024 and 1279 px); never a word or a value. The
  root layout fades it out over 150 ms over its own skeletons (at once under reduced motion); after 8 s it says
  Kelvin is unreachable (both languages). Installed on a phone:
  `apple-mobile-web-app-status-bar-style` `black` (content never slides under the clock, so no top inset), the
  home-screen title « Kelvin », `mobile-web-app-capable`, and `format-detection` `telephone=no` (no phone links in
  figures). On a phone (< 1024 px) `html` takes `--bg` rather than `--ground`, so an overscroll shows one colour.

## Kit components

Each component's props are typed and commented in its file. All strings come from the dictionaries
(`m.*`); a component writes only its own words (`m.kit`, `m.now`, `m.common`, `m.stepper`).

### Buttons (`.btn` in app.css)
Pills on s2: `.btn` 40 px (500, 14 px), `.btn-sm` 34, `.btn-lg` 52 (600, 16 px), `.btn-block` full width;
`.btn-primary` ink fill with bg text (decision 2: never orange), `.btn-ghost` transparent with a field ring,
`.btn-danger` bad text, `.btn-icon` a 36 px round s2 button (`.btn-icon-lg` 40) named by `aria-label`. Hit areas
reach 44 px (`::before`). Hover lifts to s3, press scales 0.97. **Inert** = `aria-disabled="true"` (a guarded
handler, focus kept) and dims to 40 %; never native `disabled` on a focusable control.

### Stepper (primary setpoint control, amendment 2)
`Stepper.svelte` (`#lib/send`): every tap or arrow key shows the value at once, dashed (« pas encore envoyé »);
nothing is sent while the owner keeps going; one send 1,5 s after the last interaction (a held press: after its
release; press and hold steps at 500 ms, then every 150 ms). A step comes when the finger lifts on the button, never
on the touch: a touch the browser cancels (a scroll starting on −/+) or a finger sliding off changes nothing; a sheet closing (`flushDrafts`, before its content unmounts), unmounting, `pagehide` or a page turning hidden (a locked phone) sends a
waiting value at once. The unsent value and its one timer are a `SendDraft` (`#lib/sendDraft.svelte.ts`): a control owns one by default, and the Dial shares one between its arc and its −/+ (`draft`), so both continue from the value shown and one command leaves. 10 s release, one announcement per settled value, `Settle` dashed → solid. `bind:shown`
reads the value on screen (a note that follows the draft, the room sheet's caption). Look: an s2 pill (4 px inset) with two s3 discs (36 px; `size="sm"` 32 px;
`size="lg"` 56 px s2 discs flanking a display figure, now used only on `/kit`: the room sheet's setpoint is the Dial) around the value, an optional `caption` above it
(« Confort », « Manuel »). Pending: the value's underline dashed until the radiator reports it. At a bound the
disc is `aria-disabled` (35 %). `disabled` = inert: the pill dims to 40 %. `block` stretches it (tiles; a `sm`
block lets its value column shrink so a 320 px phone tile never overflows). `lg` takes two snippets, `below` (a
caption under the figure, outside the live `output`) and `between` (the figure and its caption on top, a slider
between the two discs); no screen uses them since the Dial. `size="xl"` (« Écran maison »): 54 px discs, 21 px
value, `block`, for a tablet read from across the room.

### What −/+ changes (`#lib/setpoint`)
`primarySetpoint(status, rads, override, expected, inFlight?)` → `{ kind, value, min, max, pending, endsAt?, waiting? } | null`:
Manuel → `manual`; Programme → `comfort` always (`waiting` during an Éco period: it applies at `nextComfortAt`,
and the caption reads « Confort · 20,0 °C », never Éco); Chauffe temporaire → `boost` (sent again with the minutes left); Arrêt, window open, away, offline,
read-only, restoring, other modes → `null` (no stepper: a command that cannot work is absent).
`primaryLabel(kind)` gives the caption; `sendPrimary(roomId, p, v, now)` sends one result, clamped to the
bounds; a boost resend in flight is dashed. Éco's range comes from the radiators' capabilities (the lowering:
Sauter [2, 8]): its stepper stops at Confort − 2 °C with « Éco ne peut pas dépasser Confort − 2,0 °C · Modifier
Confort » (`room/ProgramTemps`, shared by the room sheet and Programme's « Modifier les températures » sheet).

### RoomTile
`RoomTile.svelte`, `layout="tile"` (phone, 2 columns: 36 px glyph disc + 26 px reading, the name, one status line,
the compact stepper) or `layout="widget"` (desktop column: 40 px disc, name, 32 px reading, status, stepper,
`MiniSpark`). The body is one link to the room sheet (stretched); the control and tags sit above it and act in
place. The disc is heat only while heating. Variants (a control renders only for `normal`): `off` (no stepper; a note), `absence` (cool glyph, no
stepper), `readonly` (a chip, no control), `offline` (transparent, hairline, plug, faint, « Hors ligne depuis … ·
hint », full width, never red, no temperature). `readingCaption` names the big figure under it (« dans la pièce »,
11 px muted), so the measured value never reads as the setting; with a control the status line holds two lines, so a
cue that comes or goes never moves the −/+. `pending` dashes the status line; the reading rolls with `Tick` when it changes and new state words cross-fade over the old (`--t-state`); `heating` gives the disc its aura (« Motion »), which fades out over `--t-focal` when the room stops. Pressing the tile's own link scales the tile to 0.97 (never a press on −/+ or a tag).
`layout="wall"` (« Écran maison »): 22 px name over two lines beside a 44 px glyph disc (no aura), a 48 px reading
with « dans la pièce », a two-line state (a flame and words while heating), a fixed 64 px control row and a foot
(`foot`: Éco now, the next Confort under the control); the rows are fixed, so every tile of a row keeps its reading
and its −/+ at the same height. Offline: the last reading in faint 24 px and the hint, no control, same place.

### IconTile, SummaryChip, Widget
- **IconTile** (`.tl`): s1, radius 20, ≥ 68 px, a 40 px disc (heat with `tone="heat"`), a 15/600 title over a
  13 px muted line; `layout="stack"` (the two small tiles) or `row`; `off` = outlined faint; link, button or
  plain; `inert`.
- **SummaryChip** (`.cat`): a 46 px s1 pill, a 30 px s2 disc, label 14/600 over value 12.5 muted (label and value
  are separate strings); `tone="cool"` for a running absence; `skeleton` keeps its size; `fiche` (Plan 14) makes the
  pill a `Fig` that opens a Fiche (« Dehors 4,2 °C, détails »). Values and actions look apart: a plain chip (a
  read-only summary) is quiet, a hairline with a bare muted glyph and no surface; a link (`href`) keeps the s1 pill and
  ends in a 13 px faint chevron; a button or Fiche keeps the s1 pill. A row of them: `.chip-row`
  (wraps on desktop, scrolls inside the page on a phone, edge to edge); Maison's row is one line at every width
  (« Maison » › Summary chips).
- **Widget** (`.w`): s1, radius 22, 16 × 18; a heading label (12.5/600 muted; `strong` for list widgets) with an
  aside, a « … › » link or a `meta` snippet; `tone="heat"` (heat hairline) or `"bad"` (bad tint); `span={2}`.

### MaintenantCard and TariffBand (decision 3)
`#lib/maintenant` derives the period in force from the price row in force and Paris time: `none` · `base` (one
price) · `hchp` / `tempo` (`period`, `price`, `next` {period, at, price}, `blocks` of the civil day, Tempo colour
of the Tempo day in force — before 06:00 that is yesterday's, unknown to `/api/grid`, so its price is `null` with
its reason — and tomorrow's colour with its two prices). `MaintenantCard` renders it: header « Maintenant » with
« heures creuses / pleines · 9 kVA » or « ● Jour Tempo Bleu »; the period with its swatch; « jusqu’à 22:00, puis
creuses à 0,2000 € »; the price as a Fig (« par kWh », Provenance « Votre tarif »); the `TariffBand` (HC hatched
light blue, HP solid dark blue, a 3 px ink now marker with the time above, 00–24 ticks; an image named
« Heures creuses 22:00–06:00 »); Tempo: « Demain ● Blanc · pleines … · creuses … ». Base: « Prix unique … »
with no band. No tariff: one line and « Renseigner le tarif ».

### DayBar (`DayBar.svelte`, the one day bar)
A day of programme on one line, the same component everywhere: the `--in` well with its field edge (radius 10 at
40 px, less on a shorter bar), gridlines every 3 h, comfort periods as heat blocks at 80 % (decision 2; Éco is the
empty well), the 2 px ink now marker. **Read-only** (Maison's « Programme d’aujourd’hui » 18–22 px, the room sheet
14–26 px): one `role="img"` named by `label` (« Salon : confort 17:00–23:00 »); `ghost` dims the blocks to 38 %
(programme paused, offline « dernier connu »), `times` writes a wide block's hours inside it in heat ink, `ticks`
adds 00 · 06 · 12 · 18 · 24. Programme's phone draws it read-only too (DayAgenda's locked day 26 px, the
PeriodSheet preview 22 px). **Editable** (`day` +
`onchange`, Programme's desktop DayEditor, 40 px): see « Programme ».

### Charts in tiles
- **MiniBars:** one bar per value; HC hatched base + HP above with `parts`, else one series (`home`, or
  `radiators` grey); a missing value is a 3 px stub, never a zero bar; `estimate` dashes the last bar's expected
  height; `highlight` dims the others; Tempo dots only with `tempo`; a visually hidden table from `rows`.
- **MiniSpark:** today's temperature as a 2 px ink line up to now with an end dot, the setpoint dashed muted, the
  comfort periods as 9 % heat bands, a now line; decorative (`aria-hidden`) beside the tile's reading.

### VSlider (unused)
`VSlider.svelte` is no longer imported by any screen (the room sheet's setpoint is the Dial); it stays on `/kit` and
in `kit.test.ts` only. An s2 track (120–140 × 200–320, radius 28 % of its width), ink fill from 10 °C,
ticks every 0,5 with a label every 2 °C on the right, the measured temperature as a muted dashed line tagged
« Actuel 17,6° » on the left (never heat: it must not read as the target). `role="slider"` (vertical,
`aria-valuetext` the snapped target « 20,5 °C », live during the drag); the drag follows the finger with no easing;
while it moves or waits to send, a high-contrast bubble on the handle says the target (beside the finger on touch).
It snaps to 0,5 on release (60 ms) and sends once 1,5 s after the last release (pointer or key), like the stepper.
`dim` = faded and inert. `pending` dashes the fill's top edge. `snapTo`, `valueAtY` are exported.

### Sheet (dialogs, bottom sheets)
`Sheet.svelte`: a native modal `<dialog>` (focus trapped, page inert, Esc closes, focus returns to `trigger` or
whatever had it). Phone (`variant="auto"` below 1024, or `"sheet"`): bottom sheet on `--sheet`, top radius 28,
grab bar; rises 280 ms, falls 200 ms, the scrim fading in step (280 in / 200 out, or the flick's time); `tall` = full
height from 56 px. Opened by a finger (`pointer: coarse`), focus rests on the dialog itself, so no ring is drawn on its first button; with a keyboard it starts on the first control as before. A drag starts on the grab bar, the title row, a custom `header` (its
wrapper is `display: contents`, so the header lays out as given), a caller's `dragZone` (the room sheet's head; the
caller gives it `touch-action: pan-x`), or a finger pulling the content down while it is scrolled to its top
(decided on the first move); never on a scroll or a control: buttons, links, fields, labels, sliders (the Dial),
radios, tabs, switches and anything marked `data-no-drag`. The drag follows the finger; pulled up it gives a few px
(a rubber band capped at 20 px). Released past 30 % of its height or flicked down, it leaves at its release speed
(the rest of the way ÷ the speed, 120–260 ms, on a decelerating curve); otherwise it springs back, and always on a
cancelled touch. The content stays drawn until the sheet has left (never an empty slab), so a value waiting in it
is sent at once on close (`flushDrafts` in `#lib/sendDraft.svelte.ts`). Reduced motion: the phone sheet fades where
it stands; a drag still follows the finger and its release fades it out without travel. The body's side padding is
at least the safe-area insets (a landscape notch), its bottom clears the home indicator. Desktop: centred modal (`width`, default 460) on `--pop` (or `--modal`
with `tone="modal"`), radius 28, fade + scale from 0.98 in 180 ms. `header`, `footer` snippets; `noClose` for an
action sheet. `ChoiceSheet` (same API as before) wraps it; the phone `Menu` is an action sheet with « Annuler ».
The « Tout éteindre » dialog and the setup dialogs (`devices/SetupDialog`: MoveDialog, DeleteRoomDialog) use `--pop`, radius 18, the pop shadow and the scrim; they stay centred on a phone too (the kit `Sheet` is the bottom sheet).
A floating card portalled out of its place (`#lib/portal`: a Fiche, a Menu popover) goes to the end of the open
modal dialog it was opened from (the room sheet, over whichever page), never behind it on `<body>`.

### Lists, notices, small pieces
- **GroupedList / ListRow** (`.grph` + `.grp` + `.li`): s1, radius 16, rows ≥ 52 px (64 with a second line)
  split by hairlines; a row is a link (chevron), a button (`expanded` for a disclosure), or facts (`value`);
  `disc` puts its glyph in a 34 px s2 disc; `danger` writes the label in bad. Every grouped list on a screen is a
  `GroupedList` (its label a real heading, or `level="p"`; `id` when the page points at it; `tag="ul"` / `"dl"` keeps
  list or facts semantics). Its rows are `ListRow` where a row is a link, a button or one label with one value
  (`tag="li"` inside a `ul`), and the caller's own `.li` where the row is richer (a `dt`/`dd` facts row, a slot
  editor row, a BridgeRow, a panel), styled by the caller. A pressed ListRow tints `--s2` edge to edge (the
  group's corners on its first and last row), after `--t-touch-delay` on touch; nothing scales. `.grp` alone is also the plain s1 group surface for
  content that is not a list (the room sheet's chart box and boost form, Cet appareil, Today's programme on a phone).
- **Notice** (`.notice`): neutral (s2 60 %, hairline, muted glyph) or bad (tint and edge); 14/600 title, 13 px
  muted body; `role="status"` by default.
- **Segmented:** s2 track radius 10, 32 px segments radius 8, the checked one s3 + shadow + 600 (arrows select:
  the Command Keyboard Rule); `variant="chips"` with `wrap` lets the pills take further lines (the school zones). **Toggle:** 46 × 28, off s3 with a muted knob, on ink. **Fiche:** `--pop` card,
  radius 16, 300 px, the pop shadow (sheet on a phone). **Menu:** `--pop` popover radius 14, 6 px padding, 44 px
  rows; phone action sheet; opened by a finger, focus rests on the menu (or its sheet), not its first item. **`.chip`**, **`.pill`**, **`.areah`**, **`.note`**, **`.faint`**, **`.heat`**,
  **`.cool`** utilities.
- **Skeleton:** `Skeleton.svelte` / `.skeleton` with a shape (`widget` 22, `tile` 20, `pill`, `line` 6, `block`
  16) at the final size; `inset` inside a surface. Never a value or « Chargement… »; content that arrives in parts
  is rendered together, and replaces the skeleton by a cross-fade where it stood (« Motion »).

## Screens

One section per screen, in nav order (Maison, its room sheet, Programme, Énergie, Réglages), then the Absence
sheet and Login. Each uses only the tokens, shell and kit above; where a screen needed more, the kit component
was extended (optional props) rather than copied.

### Maison (`/`, `lib/components/dashboard/`)
The fixed tableau. `Tableau.svelte` draws it; a tile opens the room sheet over it (`/?sheet=<id>`), so the
tableau stays mounted (links keep scroll and focus: `data-sveltekit-noscroll`, `-keepfocus`).
- **Header:** h1 « Maison » (`.t-page`) and « vendredi 16 octobre · 18:42 » (`fmtWeekdayDate`, Paris). Desktop:
  `HouseActions maison`: « Partir… » (40 px pill), then « Actions maison », a labelled ghost Menu (house glyph) holding
  the rarer house commands, Tout éteindre (absent while everything is off) and Tout remettre en programme. Phone: one
  row, the title then `HouseActions menu` (« Partir… » as a labelled s2 pill with the away glyph, then ⋯ « Actions
  maison », an action sheet with the two house commands), the date under them; a command's PendingTag takes a row of
  its own under the date only while one is on its way. **One absence entry on Maison** (FRONTEND §1.3): « Partir… »
  in the header while none runs; while one runs the header and the sidebar have none, and the « En ce moment » card
  is the entry (« Prolonger… » opens the sheet, « Terminer l’absence » is the explicit return). The sidebar keeps
  « Partir… » on every other route. **Both house commands confirm** in the one dialog, naming the rooms they change
  (`houseScope`: the rooms whose radiators answer, take the command and are not already there; the offline ones on
  their own line): « Tout éteindre ? » (danger button) and « Tout remettre en programme ? » (« Salon et Chambre 1
  reprennent leur programme. », primary « Remettre en programme »; « Toutes les pièces suivent déjà leur programme. »
  when none would change). « Tout est éteint »'s own « Tout remettre en programme » (the obvious way back) sends at once.
- **Summary chips** (`.chip-row`, a group « Résumés »): Climat (range of the rooms that answer · « n en chauffe »
  or « tout éteint »; the range only on the phone; a read-only value, so the quiet `plain` chip: a hairline, no
  surface), the month's € (kWh without a tariff; absent without Linky; a skeleton pill holds its place until the
  report answers), Réseau (the next signal: EcoWatt orange/red today or tomorrow, else tomorrow's Tempo colour when
  Tempo is in force, else « Rien à signaler »). Links end in a small faint chevron. No Absence chip (one absence
  entry, see Header). Where the row hides more past an edge (`data-more-end` / `-start`, kept by a scroll and
  resize observer), that edge fades over 44 px with a 24 px s2 chevron disc at the screen's edge: a cut chip reads
  as « more this way », the row still scrolls and nothing else moves. **Vacances** (school holidays) comes after Dehors, last of all, only while a holiday runs and at least
  one radiator follows its holiday programme: « Vacances · programme vacances jusqu’au 3 janv. », a link to Programme,
  glyph `school`, never orange (a programme is not heating); it comes and goes with the SSE `holidays` event, and
  from the end of the one-line row it moves no other chip. **Dehors** (Plan 14) **last of the standing chips**, only with a weather place: the current hour's outdoor °C,
  « — » with its reason before the first reading (« premier relevé en cours », « Open-Meteo injoignable, nouvel
  essai à 15:22 »); its Fiche « Température extérieure »: Maintenant, Ressenti, Humidité, Minimum, Maximum (« prévu
  vers 17:00 » when later than now), then Provenance (the model, the fetch time, « publié ») and the Open-Meteo
  link. The skeleton row has a fifth pill only when weather is on (known from the snapshot). Its first reading and
  a place saved elsewhere arrive over the SSE after the first frame, so it goes last: « — » becoming « 4,2 °C »
  moves no other chip (`e2e/cls.spec.ts` « the weather reading arrives after the first frame »).
  The row is **one line of 46 px chips at every width** (scrolling inside the page when they overflow;
  4 px above and below hold the focus ring), so a chip's value or presence can never change the page's height.
  **A new chip** either holds its place with a skeleton pill until its answer (the month), or, when its source may
  answer after the first frame, goes **last** in the row, so its arrival moves no other chip (at 320 px it lands off
  screen).
- **Alert summary** (`AlertSummary`, FRONTEND §1.2 / TABLET §4): first in the notice stack, **one line that always
  exists** (s1, radius 16, ≥ 44 px, 14 px text on one line; it grows only with the text size), so what the server
  raises or resolves changes its words in place and never moves a room. With alerts: the glyph, the most urgent alert
  in a few words (`alertShort`: « Chambre 2 hors ligne », « EcoWatt orange demain », « Tempo rouge demain »), « · +n »
  for the others, a chevron; bad only for what must be fixed (`mustFix`), never for an offline radiator. Order
  (`byPriority`): must fix, offline radiator, warning, the rest; newest first. Its name says it all (« 2 alertes :
  Chambre 2 hors ligne, et 1 autre »). A tap (`aria-expanded`) opens the rows (`AlertsWidget`: « Alertes · n »,
  « Masquer tout », full words, links, ×) in a `--pop` card **over** the page under the line (fade `--t-state` /
  `--t-exit`, scrolling past 60 vh), so opening it moves nothing either; Escape (focus back to the line), a tap
  outside or the last alert leaving closes it. While the list loads: « 2 alertes » and a skeleton line; a failed
  load: « Alertes indisponibles » + « Réessayer ». With none: how current the house is, calm (hairline, muted):
  « Aucune alerte · relevé à 18:53 » (Cozytouch's last answer, `house.readingAt`), « Actualisation… · relevé de
  18:08 » while a stream back from sleep waits for its snapshot (`house.verifying`), « Hors connexion · relevé de
  18:08 », « Cozytouch injoignable · relevé de … ». A new alert is said once to screen readers through the announcer
  (« Nouvelle alerte : Chambre 2 hors ligne »), never again, never for a resolution; the first frame's list is the
  baseline. No toast. A wall view reuses the line as it is.
- **Notices** (stacked, 14 px apart, under the summary): `AllOffBanner` (« Tout est éteint », the offline rooms named
  calmly, primary « Tout remettre en programme »; no time: Kelvin does not know when the house went off). A notice
  the owner's tap adds or removes fades, then closes its row (`collapse`), and arrives the other way round.
  `NowWidget` (« En ce moment », moved here from
  Réglages): each running override is its own s1 card (radius 22), rising in and fading out: the absence
  (« Absence · 12,0 °C jusqu’à dim. 18:00 », the rooms, a hairline « Prolonger… » and « Terminer l’absence ») cool-tinted with a cool edge and a cool-tinted
  disc; each chauffe temporaire with its rooms and end, a heat glyph, « Arrêter ». On a narrow phone the button
  wraps to the next line, at its end.
- **Desktop board:** room columns (2 × 254, rows of two; Cozytouch order), « Énergie et réseau » (the rest, ≥ 320:
  BillWidget and MaintenantCard span 2, then Demain and Hier), « Programme d’aujourd’hui » under the rooms. Below
  1100 px of content the energy column goes under the rooms. One « Pièces » head (`.areah`, with « 1 en chauffe · 1
  hors ligne ») spans the room columns, level with « Énergie et réseau ». Offline rooms are not a column: one calm
  full-width row each under the room columns (the RoomTile `offline` tile: transparent, hairline), as on the phone
  (a link to the room sheet, never red; their
  heading for screen readers only); nothing is reserved when every room answers. A room column (`MaisonColumn`, a
  section named by the room): `MaisonRoom` (RoomTile `widget` with its name, −/+ and today's MiniSpark), then one
  IconTile row « Chauffe temporaire » (« Lancer… » opens the sheet with the form unfolded, `?boost=1`; its end in heat
  while one runs; the room's only « Chauffer maintenant… » on the board) and, only for a room of two or more
  radiators, « Radiateurs » (« 2 en chauffe · baie 19,7° · entrée 19,5° », heat disc while one heats). A column is a
  three-row subgrid of the room grid: the two rooms of a row share rows, so their widgets (names, readings, −/+) and
  their « Chauffe temporaire » tiles sit level, every tile at its natural height, any surplus under the shorter
  column (never stretching a shortcut). No Programme or Fenêtre tile (the state
  line and « Programme d’aujourd’hui » say the next change; an open window is the room's state). A tile a room cannot
  use is absent.
- **Phone:** chips scrolling edge to edge, the notices, « Pièces » + « 1 en chauffe · 1 hors ligne », RoomTiles in
  two columns (offline full width, last), « Énergie » (MaintenantCard, then the month and Demain side by side),
  « Programme d’aujourd’hui » as a grouped list.
- **Tiles' words** (`#lib/dashboard` `tileLine`): desktop « En chauffe · Confort jusqu’à 23:00 » / « Confort
  jusqu’à 23:30 »; phone « En chauffe · → 23:00 » / « Confort → 23:30 »; absence cool with its temperature and
  « jusqu’à … » as the note; Arrêt « La pièce ne chauffe pas. » (phone « Ne chauffe pas »); a boost warm with its
  end. The −/+ is `primarySetpoint` (decision 4), « 20,0° » on the phone tile, « 20,0 °C » in the widget; during Éco
  the phone tile says it in its state line, « Éco · Confort à 21,0° dès 06:15 » (« En chauffe · Confort à … »), with no
  line under the control; the widget keeps a muted line under it, « Confort à 21,0 °C dès 17:30 » (no link: « Chauffe
  temporaire » is the tile for that). **Command cue** (audit 2026-12-18): while the owner edits, the state line (the
  widget's too) becomes where the command stands, from `#lib/send` `commandStage`: « Envoi dans un instant » during
  the 1,5 s wait, « En attente du radiateur » (« des radiateurs ») until the answer, « Consigne confirmée » (never
  « il fait chaud »), then the tile's own words again. A failure, a partial answer or offline stays the PendingTag
  with its Réessayer/dismiss. No toast or announcement per tap: the app announcer says each stage once. A
  phone tile clamps its name and its state line to two lines each (never an ellipsis on one), and its control sits
  at the tile's foot, so the −/+ of a row stay level.
- **BillWidget:** « Octobre, jusqu’au 15 » (the last Linky day), « abonnement inclus », the € (a Fig: energy,
  subscription, total, kWh), « ≈ 194,80 € fin du mois est. » (the report's projection, a link to Énergie `#projection`), a 10 px ink bar for the days
  Linky has measured this month (the title's last day, never today's date: the figure and the bar cover one period),
  « Linky : 15 / 31 jours » and last month. **Demain:** tomorrow's EcoWatt (« EcoWatt orange », « 18:00–20:00 ·
  réseau tendu »; « pas encore publié ») and, only under Tempo, « Tempo Blanc ».  With a weather place (Plan 15) a first line « ⛅ 2,0 °C → ~6,28 € de
  chauffage » (the `weather` glyph; a Fig whose Fiche gives min · max, the forecast model and its assumed error, kWh
  and € with their 8-in-10 ranges, the « projection » Provenance and the Open-Meteo link); « 22,0 °C, pas de chauffage
  prévu » under 0,05 kWh; « ~31,2 kWh de chauffage · couleur Tempo inconnue » without €; « — » with the reason in the
  Fiche while the model is hidden. Its height is held (two lines, on desktop too, so the € is never ellipsised; a
  skeleton line while `/api/energy/weather/forecast` loads), so nothing shifts; nothing without a place. The
  forecast is asked again when the SSE `weather` payload's `fetched_at` moves, at most every 10 minutes. The bill's
  Fiche adds « Méthode · selon la météo » when the month end is the weather path. **Hier:** kWh (a Fig), the 48
  half-hour MiniBars (off-peak hatched under peak), « ≈ 10,22 € »; « Pas encore de relevé Linky pour hier. ».
  Data: `#lib/stores/dashboardEnergy` (`/api/settings`, `/api/energy` month and day, `/api/energy/day`).
- **Programme d’aujourd’hui:** one `DayBar` per room with a programme (the `--in` well, comfort blocks in heat,
  the hours inside a wide block on desktop, the ink now marker; dimmed « en pause » outside Programme or during an
  absence; an offline room's last known day, faint, « dernier connu »), « → Éco 23:00 » beside it.
- **Loading** (FRONTEND §1.1): the skeleton of this layout (chips, columns, energy column, programme) until the
  **house** is in; then the chips, the alert summary and the rooms with their −/+, the skeleton fading out under them.
  Each energy part keeps its own skeleton at its final shape until it answers (`dashboardEnergy`: tariff → Maintenant,
  month → the bill, its chip and Hier), then fades in over it (`--t-state`); a part that failed with nothing to show
  says so in its place (a Notice « Facture du mois indisponible » / « Tarif indisponible », « Les pièces restent
  pilotables. », « Réessayer » asking that part alone); a failed refresh of the same period keeps the figures, and
  the bill then says their age in its aside (« actualisé il y a 2 h »; the phone's half card on a muted line under
  the figure), never 0. Every part is bound to its period (the month, the day): at a month's turn the old bill goes
  at once to the skeleton (December's € never under « Janvier »), and the bill draws its amount only when its report
  is the title's month, else « — ». Only a missing house
  gives the whole-page Notice « Kelvin ne répond pas » (« Impossible de charger la maison. Réessayez dans un
  instant. », « Réessayer » reloads), at the skeleton's height, when the stream failed or after 10 s
  (`maison.loadFailed`, `loadFailedHint`). While Maison is open the energy parts refresh on their own, in place, never
  reloading the house (`dashboardEnergy.watch`: one timer for the next part due, and on return to the tab): the month
  and the tariff once 30 min old (the month at once on a new day), yesterday's report and curve until they answer
  complete, a failed part after a backoff (30 s doubling to 30 min, ±25 %). Maison's
  arrival plays once per app session (rooms first, the energy column 112 ms later); once it has played (`settled`,
  after `--t-focal`) nothing that mounts later rises again (a room back online, a notice, a late energy part, which
  only fades in); a later visit finds the screen in place.

### Écran maison (wall display, `dashboard/WallView`, TABLET.md)
An optional per-device view of Maison for a tablet on a wall: Réglages › Cet appareil › « Écran maison »
(`devicePrefs.wallMode`, off by default, never chosen by width). It replaces Maison's tableau on `/` only, and the
shell steps aside there (no sidebar, no tab bar; safe-area padding); every other page keeps its shell.
- **Header:** « Maison », the time (15 s tick), the freshness line (`wallFresh`: « À jour », « Dernier relevé à
  HH:MM » once older than the Cozytouch cadence, « Relevé de HH:MM · vérification… » while a reconnect checks,
  « Hors connexion · relevé de HH:MM »; with « Commandes en attente de données à jour » while writes wait), the
  outside temperature, « Actions maison ». The AlertSummary under it.
- **Rooms:** `RoomTile layout="wall"` in a grid that never shrinks a tile under 280 px: 2 columns, 1 under 576 px,
  3 in landscape from 872 px with more than four rooms; the page scrolls rather than shrinking. The order is this
  device's (`devicePrefs.wallRoomOrder`, seeded with Cozytouch's, new rooms appended), so a room never moves when
  it goes offline or starts heating. Touching a name or reading opens the room sheet; on a tablet
  (`WALL_PANEL_QUERY`, ≥ 700 × 600) it is a bounded centred panel (`variant="modal"`, ≤ 820 px tall) whose two
  columns stack under 760 px, in both orientations, so a rotation keeps the same panel and the same draft.
- **Writes only on current data:** −/+ are inert (`aria-disabled`) while the stream is not open (`house.live`), on
  a wake from sleep until the fresh snapshot lands, and offline; nothing is queued behind the owner's back.
- **Footer:** Programme · Énergie, the keep-screen-on state, « Quitter l’écran maison ». No energy, cost, history,
  account, address or place name is drawn on this view.
- **Garder l’écran allumé** (`keepAwake`, `#lib/wakeLock.svelte`): the Screen Wake Lock, taken while the view is
  visible, taken again on return, released on exit; the footer says the honest state (« Écran maintenu allumé »,
  « Veille possible… », not on HTTP, not supported, refused). **Atténuer la nuit** (`wallNight`, 22:00 – 07:00):
  after a minute without a touch the view dims to 35 % and the wake lock is let go; the first touch only wakes it.
- **Updates:** a new version applies by itself after 60 s without a touch and with no sheet or dialog open.

### Room sheet (`?sheet=<id>` over any page, `lib/components/room/`)
`RoomSheet` is a `Sheet` (`tone="modal"`, 920 px, ≤ 820 px tall; phone: full height from 56 px), a **shell overlay**
mounted once in the root layout and driven by the URL: `?sheet=<id>` (`ROOM_SHEET` in `paths.ts`; `&boost=1` opens
the Chauffe temporaire form) opens it over whatever page is under it (Maison's tiles, the sidebar's « Pièces »
rows, Programme's « Modifier les températures »), and that page stays mounted, scrolled and in its state (Énergie's
view and period). A reload or a shared link opens it again; Back closes it; the URL holds one room, so one sheet
at a time. Closing it (×, Esc, backdrop, drag) steps back to the entry it came from (else replaces the URL
without the parameter), leaves the page exactly as it was and gives focus back to the row or tile that opened it.
Opening and closing it is not a page change: no cross-fade, no focus jump to the h1. Its data (history, energy,
the outdoor lane, the radiators) is its own, whether Maison is mounted or not. `/rooms/[id]` (older links)
redirects to `/?sheet=[id]`. `RoomPanel` is its content:
- **Head** (both layouts): the name (22/700) with the room's reading beside it, « Salon · 20,8 °C dans la pièce »
  (a Fig; wraps under a long name; absent at Arrêt, offline, read-only), over one status sentence (« Programme · Éco jusqu’à 06:15 », « puis Éco
  17,0 °C » after a comfort period; dashed until the radiators confirm), then a muted sub-line when there is one (the
  live power with « Détails techniques », presence, radiators offline, mixed modes) and the PendingTag; × on the
  right. No ⋯ menu: its links close the details. The status tag also carries the setpoint's own draft (`local`):
  « Envoi dans un instant » while the value waits, « En attente des radiateurs », « Consigne confirmée », or
  « 1 radiateur sur 2 a répondu » from the server's exact offline list. The setpoint dial does not announce its own
  value (`announce={false}`): the command's stages are said once by the app announcer.
- **Dial** (`Dial.svelte`, the one focal object, 300 px desktop; on a phone up to 380 px: the width less 50 px, at
  least 340, and capped by the height left so the head, the dial, the sentence, the modes and the primary button
  stand above the fold): a 270° arc open at the
  bottom on a 10–26 °C scale, the s2 track, the target filled from the start in ink and a raised knob at it. The
  **target is the big figure** (« Consigne Confort » above it; « Consigne », « Chauffe temporaire »); the room's
  reading is a small dot just inside the arc (never heat, never on the fill; it fades out when it would sit under the
  knob); under the figure only « En chauffe » while it heats (the reading is in the head). While the room heats a heat glow lives inside the dial (the aura, « Motion »);
  during a running boost and while the boost form is open the arc is heat (handed over in `--t-move`); an absence is a still cool tint. A drag starts only near the knob (within
  30 px along the arc) and follows the finger, its knob pulsing once per 0,5 °C crossed, snapping on release; a tap elsewhere on the ring steps 0,5 °C towards
  it on release (never a jump), the bottom gap does nothing, a cancelled touch restores what was shown
  (`touch-action: none` on the ring only). −/+ sit side by side in the arc's open gap (raised discs, 44 to 56 px with the dial), sink on touch down and step 0,5 °C on the release, hold to repeat. The
  arc is a `role="slider"`: arrows 0,5 °C, PageUp/PageDown 1 °C, Home/End, `aria-valuetext` in words (« 20,5 °C,
  19,6 °C dans la pièce »). Arc and −/+ share one `SendDraft` (one send 1,5 s after the last touch, dashed until
  reported, flushed on close).
- **One sentence** under the dial (two lines held, so a sentence that comes or goes never moves the modes): during
  Éco « Confort à 21,0 °C dès 06:15 » (the value on the dial and the real next Confort start), at Arrêt « Pas de consigne à l’arrêt », offline the
  last known mode, a room only partly in Manuel « S’applique à 1 radiateur sur 2 », while the boost form is open or a
  boost runs « Puis retour… » (what follows it); else nothing.
- **Modes** (`RoomModes`): one segmented switch Arrêt | Programme | Manuel (a mode the room cannot take is absent)
  with one raised thumb that slides to the selection (`thumb`), its edge dashed while the requested mode is not
  reported; manual-activation radio model (arrows move focus, Enter/Space sends); none selected while a boost runs;
  `dim` pauses it. A pilot-wire room has a single « Arrêt » button instead.
- **One primary button** « Chauffer maintenant… » (`.btn-lg` primary, flame glyph, named « Chauffe temporaire ·
  Chauffer maintenant… »): it opens the boost form in place. While the form is open **the dial is the boost
  control**: « Chauffer à » above the figure, the arc in heat, the knob and −/+ edit the boost temperature through a
  separate `SendDraft` (never the setpoint's draft; nothing is sent on close, Lancer sends what the dial shows). The
  form itself is « pendant » with the duration Segmented (1 h · 2 h · 4 h · 8 h), Annuler and Lancer, in the space of the button and the
  details row; Annuler folds it back to the button. Above Annuler and Lancer the plan keeps the room in view:
  « Salon · 2 h, jusqu’à 21:45 » (Lancer is described by it). A running boost puts « Chauffe jusqu’à 21:45 » above the
  dial's figure, the arc in heat. A running boost is its card instead, one line: « Chauffe encore
  1 h 20 » (`roomSheet.boostLeftShort`) and Arrêter. Button, form and card cross-fade in one grid cell (the leaving
  one fades out over 150 ms under the next, which rises 6 px); no height animates.
  **Known limit:** during a running boost « Puis retour… » can say « au mode manuel » for a room that was in
  Programme: the web reads the mode reported during the boost, and the backend keeps `Override.previous` but
  `Override.view()` does not serialise it (a backend field is needed).
- **Details** (in order): « Aujourd’hui » with the 24 h · 7 j · 30 j segments (the ThermalStrip chart, the day bar,
  the legend, then RoomFigures); « Températures du programme » (Confort and Éco rows with their −/+, « Modifier les
  horaires › »); « Radiateurs · n » (RadiatorPanel rows; with two or more radiators each row keeps its own
  ModeSwitch); « Ce mois-ci, jusqu’au 15 · 141,2 kWh · ≈ 34,81 € » (`/api/rooms/{id}/energy?days=` the day of the
  month); a grouped list of links: Énergie de la pièce, Pièces et appareils (and « Modifier les horaires » when the
  temperatures group is not drawn, as at Arrêt).
- **Desktop:** the head across the top, then two columns (`330px | 1fr`, 40 px gap): left, sticky, the notices
  (offline, read-only, window), the dial, the sentence, the modes and the primary button; right, open, the details.
- **« Froid »** (Plan 15, RoomFigures, only with a weather place): a full-width row after the figures, « +0,8 kWh par
  °C plus froid » (a Fig: per degree with its range, its € at today's prices, « mesuré sur 41 jours sur 60 », R², the
  balance point and its source, the « calculé » Provenance; a muted « estimation » when thin) or « — » with its reason
  (« pas encore assez de jours mesurés avec la météo : 12 sur 28 »). The figures' skeleton is 136 px instead of 88 px
  while a place is set, so the row never pushes the sheet. The model is the room's 365-day one (`weather` on
  `/api/rooms/{id}/energy`), whatever the range shown.
- **Phone:** the folded view fills the sheet: the head and the notices on top, the dial and its sentence centred in
  the space left, then the modes, the primary button and « Programme, températures, radiateurs » (`aria-expanded`)
  at the bottom, in the thumb zone. What changes above them (a sentence, « Envoi… ») is absorbed around the dial, so
  they never move; the primary zone grows downwards. The dial's size is measured from what is drawn above it (`--chrome-h`:
  the head and the notices) and a reserve below (`--rest-h`); under 640 px of height the gaps shrink first (`--g` 14 →
  8 px) and the dial may go down to 168 px (`--fit-min`), so at 320 × 568 « Chauffer maintenant… » is whole at rest.
  The details unfold after the fold (unfolded at once with `?boost=1`) and close with a 150 ms fade; opening them
  scrolls just enough to show their first heading and chart with the row still in view (smooth, immediate under
  reduced motion), closing them brings the folded view back. The sheet's head is its `dragZone`.
- **States:** Arrêt (no target: the room's reading is the one figure, muted, « Dans la pièce » above it, no knob,
  no −/+; « Pas de consigne à l’arrêt »; leaving Arrêt is the mode switch); window open (the bad notice; the kept
  setpoint muted with « Confort · en pause » above it, no −/+; never a heat colour); an absence or a restore (the
  target, dim, no −/+); offline (calm notice with the last reading and its time, a plug glyph and « Pas de
  température : le radiateur ne répond plus depuis 04:07. » in place of the dial, the last known mode as the
  sentence, dim modes, the ghost « Programme, dernier connu » day, the radiators and the chart stopped when they went
  offline, unfolded); read-only (the reading measured by the device, « Expérimental » on an experimental server and
  « Lecture seule » chips, the notice, « Appareils de la pièce » facts, today's chart; no control at all).

### Programme (`/schedule`)
Desktop: the week as an agenda beside the day as a form. Phone: the week as a strip of days over the selected day read
top to bottom, a period edited in a sheet. Nothing is sent before « Envoyer ».
- **Header:** the h1 and, on desktop, the one-line rule « Hors des plages Confort, la pièce est en Éco. »; « Comment modifier ? »
  (help glyph + dotted underline on desktop, a 36 px round s2 « ? » on a phone, `aria-expanded`) opens the gestures and keys
  in an s1 panel (on a phone it also holds the rule and says « Choisissez un jour, puis touchez une plage Confort pour
  changer ses heures et ses jours. … »).
- **Room chips:** `Segmented variant="chips"` (32 px pills on s2, the checked one ink on bg, radio-group keys); an offline room
  reads « Chambre 2 · hors ligne » in faint on s1 (the phone keeps the hint for assistive tech only, `hideHints`). Desktop: a
  hairline, then the temperatures (`[■] Confort 19,0 °C [□] Éco 16,5 °C`, heat swatch / empty well) and « Modifier les
  températures › » (desktop only); the phone puts the temperatures under the chips as one row button (the swatches,
  Confort and Éco, a chevron; below 360 px the swatches and values only, the words kept in its name) that opens
  « Modifier les températures » (plain text when offline). Then, with a school
  zone, the Habituel | Vacances tabs (below), and the plan line (13 px faint, `fmtNow`, or « La pièce est en mode … »
  outside Programme mode). `?room=` picks a room; `?day=` selects a day on arrival.
- **WeekCalendar** (s1 widget, 22 px): days are columns (« lun. » 12/600; letters on a phone), hours run down (600 px desktop
  body, 300 px phone; labels every 3 h / 6 h, solid gridlines every 6 h, dashed at 3 h). Comfort blocks are heat at 78 % on
  s1 (8 px; 5 px compact) with « Confort » and the times in heat ink when tall enough; the selected block is full heat with a 2 px
  ink edge and two 28 × 5 ink handles. Today: ink header and a dot (or « ● modifié » for an unsent edited day), the 2 px ink now
  line with its dot. Locked days: a faint 45° hatch, a lock and « non reconnu » / « fin à minuit » (a midnight day keeps its
  periods at heat 45 %); no drag ever reaches them. Pending: dashed muted outlines. Each day's header is a button named as a
  sentence (periods, comfort total, today, edited, lock reason); beside the editor it is `aria-pressed`, a roving tab stop, and
  arrows/Home/End move and select. Desktop drag (a mouse only; the header and the editor are the keyboard path): a block moves,
  its top or bottom edge resizes, in the room's programme step through `#lib/program` (30 min on Sauter; one step before
  midnight at the latest, 23:30, never over a neighbour), with
  an ink time bubble (« fin 23:30 »); a drag on an empty area of a day under 3 periods draws out a 1 h period; any drag selects
  the day in the editor. On a touch screen or with a pen nothing drags (a tablet at 1024 px and wider): blocks, edges and
  empty areas are `touch-action: pan-y`, a press that travels more than 10 px or that the browser takes for a scroll changes
  nothing, and a tap selects the day (and the block) on release; the day editor beside it edits without dragging. Selecting
  a locked day puts its plain explanation in the editor (below). A block not in the week as last sent (or saved, `base`)
  wears the dashed signature. On a phone
  the WeekCalendar (compact) is drawn only for an offline room: read-only (no buttons, sentences as hidden text) beside a
  neutral Notice (plug-off); an offline room on desktop is the same, with no editor.
- **Phone week** (`DayStrip` + `DayAgenda`, a room that answers): `DayStrip` is seven day buttons in a row, each its letter
  and its date this week (« L 14 ») over an 8 px picture of its day (comfort periods as heat on the `--in` well; a locked day hatched; an unsent day's
  picture dashed; today dotted), the selected day on one raised mark that slides to it (`thumb`); each button is named as
  a sentence (`dayName.ts`: periods, comfort total, today, edited, lock), `aria-pressed`, one tab stop, arrows/Home/End
  move and select; while a send is on its way the pictures are dashed. `DayAgenda` reads the selected day top to bottom
  (the day as h2 with « verrouillé », « aujourd’hui », « ● modifié »; it slides in from the side it came from and the
  day's name rolls in the travel direction; a horizontal swipe on the agenda, never starting on a control, goes to the
  day before or after, stopping at Monday and Sunday): each
  stretch on a row under its start time, Éco quiet (« Éco · 16,5 °C » on the `--in` well), Confort a heat card
  « Confort · 19,0 °C » over « jusqu’à 08:00 · 1 h 45 » with a chevron, the stretch running now tagged « maintenant »;
  a period not yet sent is dashed; a send on its way dashes every card and makes them inert. Then « Ajouter une plage »
  (« 3 plages au maximum » when full), « **Confort 8 h 30** · éco le reste du temps » and « Copier vers… ». A locked day
  is its hatched DayBar with ticks, its times (a midnight day), its reason (`data-lock`) and the neutral Notice « Ce jour
  reste tel que le radiateur l’a. » whose body says what the lock means, that its current times are sent back unchanged,
  and the next step (`lockedKeepBody[lock]`: end the period before midnight, or keep 3 periods at most, in the Cozytouch
  app); no period to open, no add, no copy.
- **PeriodSheet** (a Confort card tapped; a Sheet « Plage Confort », 420 px dialog / bottom sheet): the scope first, above
  the times: « S’applique à » (13 px muted) over « Lun. à ven. · 5 jours » (16/600; three days or more in a row as a range,
  other days listed: « Lun., mer. et ven. · 3 jours »; one day « Lundi seulement »), with one .btn-sm that narrows it to the
  day opened (« Lundi seul ») and then widens it back (« Les 5 jours »), then the day chips (at first every unlocked day
  holding the same times ticked; ticking a day gives it the period, unticking one the sheet gave it takes it back,
  unticking a day that had it puts it back to the times it held when the sheet opened, so « Lundi seul » after an
  adjustment changes Monday alone; locked days absent with their sentence). Then « Début » and « Fin », each − [time
  field] + moving by the room's step (a time off the step moves onto it; the time rolls), the step note, a preview DayBar
  of the day with ticks, and a status line saying why a change was refused (`periodEdit.ts`: no room on a day, overlap,
  off the step). Footer: « Supprimer sur 5 jours » (danger, its reach in its words; « Supprimer » for one day; it wraps to
  its own line at 320 px; then a toast « Plage supprimée sur 5 jours. » with « Rétablir » while nothing else changed,
  focus on « Ajouter une plage ») and the primary « OK », over « Gardé en brouillon : rien n’est envoyé avant « Envoyer ».
  ». Every change goes into the draft at once (closing loses nothing and announces « Brouillon · 5 jours modifiés. Rien
  n’est envoyé avant « Envoyer ». »); « Annuler » in the send bar undoes them all.
- **DayEditor** (desktop only: s1 widget beside the agenda, `1fr | clamp(340px, 32 %, 410px)`, sticky): round s2 « ‹ › » around the
  day (h2 20/700), then a reserved 13 px line « Chambre 1 · aujourd’hui · ● modifié ». The editable DayBar (40 px;
  --in well, field edge, 10 px; heat 80 % blocks with times in heat ink; the block being adjusted keeps two 5 × 18 ink handles
  and an ink edge; a drag shows the time bubble above, leaning inwards near the ends; labels 00 · 06 · 12 · 18 · 24, gridlines
  every 3 h). « PLAGES CONFORT · N SUR 3 » over a grouped list of rows « ■ Plage 1 [06:00] › [07:30] (×) » (36 px s2 time pills,
  600 text, no clock glyph); a row added rises 6 px and fades in, one removed fades out of the flow, and the rows and
  what follows them FLIP to their new places (`--t-move`); a block added takes the selection. « + Ajouter une plage » and « Copier vers… » (.btn-sm), « 3 plages au maximum · pas de
  30 min » (the room's step). Then « **Confort 8 h 30** · éco le reste du temps ». A locked day: the hatched bar, the lock
  line with its reason, and a neutral Notice « Ce jour reste tel que le radiateur l’a. » saying in plain words what the
  lock means, that its current times are sent back unchanged (no copy lands on it) and how to make it editable. Its `compact` mode (a phone day page) is no longer used by any screen.
- **CopySheet** (« Copier mardi vers… », ChoiceSheet: 400 px dialog / bottom sheet): shortcut chips, then the days as 40 px
  chips in 4 columns (picked: ink with ✓; the source day dashed, not a choice; locked days absent with « Dimanche est
  verrouillé : il n’est pas proposé. »), the large primary « Copier sur N jours » and « Rien n’est envoyé avant « Envoyer ». ».
- **SendBar:** an s2 card (16 px, hairline): « Brouillon · 1 jour modifié » (14/600; the edits are a draft until Envoyer; « Envoi arrêté » after a 409, « Envoi en cours… »
  while sending) over « Aussi pour… », then Annuler (s3) and Envoyer (ink), both .btn-sm. Desktop adds « Rien n’est envoyé
  avant « Envoyer ». Voir les modifications ». The conflict Notice (bad, `role="alert"`, Recharger / Remplacer quand même
  in danger) sits above the bar; on a phone both ride a dock sticky above the tab bar. « Aussi pour… » picks rooms as ink
  pills in a sheet. The send logic (base + 409, stop at the first 409 and resend only the rooms not written, locked days
  kept, offline rooms read-only) is unchanged.
- **Habituel | Vacances** (only with a school zone, Réglages › Vacances scolaires; without one the page is exactly
  as above): under the temperatures, a `Segmented` track « Habituel | Vacances » for the selected room, the
  programme its radiators hold tagged « en cours » (a muted hint, part of the radio's name), and beside it (under
  it on a phone) one 13 px muted line from the calendar: « Prochaines vacances : Noël, du 19 déc. au 3 janv. Le
  programme vacances s’appliquera tout seul. » | « Vacances de Noël jusqu’au dim. 3 janv. Le programme habituel
  reviendra tout seul le lun. 4 janv. » (and its variants: no holiday programme for this room, the swap on its way,
  no calendar yet; `stateLine` in `#lib/holidays.ts`). Both come from the snapshot's `holidays`, so they are in the
  first frame. The tab **in force** is the page above, untouched (radiators, locked days, base and 409, « Aussi
  pour… », « Envoyer »). The **other** tab edits the programme Kelvin keeps (`GET /api/holidays/programs`, a
  calendar-sized skeleton until it answers): the same WeekCalendar and DayEditor (phone: DayStrip, DayAgenda and
  PeriodSheet), DayBar and CopyDays, with no locked
  day, no base, no « Aussi pour… », editable even when the room is offline; the plan line reads « Kelvin garde ce
  programme et le mettra sur les radiateurs aux prochaines vacances. » (« … le remettra … à la reprise. » for the
  usual one during a holiday), the editor's room line « Salon · Vacances », and the same bar says « 2 jours
  modifiés » with « Annuler » and a primary **« Enregistrer »** (never « Envoyer »: nothing goes to a radiator; the
  note and the copy sheet say « Rien n’est enregistré avant « Enregistrer ». »). No holiday programme yet: an
  invitation card (Énergie's Linky invitation: s1, 52 px s2 glyph disc `school`, h2 17/600, 14 px muted text) with
  the primary « Créer à partir du programme habituel », which fills the editor (Monday to Friday take Saturday's
  periods; `holidayFromUsual`) and saves nothing until « Enregistrer » (« Programme vacances pas encore
  enregistré »). With a holiday programme and no unsaved edit, a quiet dotted « Supprimer le programme vacances »
  under the editor opens a confirmation Sheet (Annuler focused, the action `btn-danger`). Leaving a tab or a room
  with unsent or unsaved edits asks first. A 409 `holiday_program_in_force` (a holiday began or ended meanwhile)
  toasts its sentence, drops the draft, returns to the programme in force and reads the server again. A room whose
  radiators differ follows its first radiator.

### Énergie (`/energy`)
- **Tableau board:** header « Énergie » (`--fs-title`), the views Segmented (340 px), PeriodNav and « Exporter » on one row from 1280 px, two rows from 1024 px (title and « Exporter », then the views and PeriodNav; « Exporter »'s place held so nothing moves when it arrives) (phone: title + « ⋯ », Segmented full width, PeriodNav), then the context row (Linky SourceLine, Tempo chips only under Tempo, EcoWatt). The board is one grid answering to its own width (container `board`): one column below 640 px of board; two columns from 640 to 899 px (a 1 024 px desktop, a tablet), where the leading chart, the Résumé and the long sections span both and the small widgets (`half`: Jour/Semaine bars, Jours Tempo, Puissance, Heures creuses / pleines, the Courbe's mini, Où part outside Mois) pair up; then `1fr 1fr 330px` (16 px gaps); every cell is a widget (`--s1`, radius 22, 18 × 20 padding; main titles 15/600 ink, small widget labels 12.5/600 muted). **Mois:** Consommation (span 2, 300 px bars, the period kWh beside the title, legend right) · Résumé; then Heures creuses / pleines (two bars + matched HC/HP kWh) or, Tempo in force, « Jours Tempo » (the six rows, « Un jour Tempo va de 06:00 à 06:00. », dots under the day bars, unknown colours dashed) · « Courbe du … » (`CurveMini`: the Courbe's day as mini bars, its `readDay` kWh and €, « par demi-heure › » opens the full Courbe) · « Où part l’énergie » (`WhereTop`: heating share and the top three rooms from `roomEnergy`, « Tout voir › » to `#energy-where`). **Jour / Semaine:** the Courbe (span 2 × 2 rows, 320 px chart) · Résumé · the bars (« Les 7 jours jusqu’au 12/10 » in Jour); then Puissance · Heures creuses / pleines (or Tempo) · Où part. **Année:** month bars (span 2; the running month dashed to its full-month projection, « Octobre 2026 en pointillés : le mois complet estimé (≈ 193,93 €). ») · Résumé; « Mois par mois » (`EnergyMonths`, span 2: each bar's own inspection kWh and €, « au 15/10 » on the running month, a row opens the month) · Heures creuses / pleines. Année also carries the Où part widget beside the months. Jour and Semaine add « Température et chauffe » as its own full-width widget under the board. Then, full width: Analyse (Comparaisons, Projection; plus Heures creuses / pleines under Tempo) and Qualité des données. **Nothing twice:** in Mois the full Courbe (scrubber, readout, notes) opens in a `Sheet` (desktop modal 920, phone bottom sheet) from « par demi-heure › » or a day bar's drill, and Année has no Courbe; the full « Où part l’énergie » (`#energy-where`: every room, its radiators and lifetime counters, the footnotes) is collapsed `hidden="until-found"` until « Tout voir › », the Chauffage key figure or find-in-page reveals it (in-page links go through `#lib/sections` `goToSection`: the section opens, then the page scrolls to it; never SvelteKit's same-hash jump), with « Replier la liste » to fold it again; arriving with `#energy-where`, `#offpeak`, `#projection` or `#curve` in the URL (the room sheet's « Énergie de la pièce », Maison's month-end estimate) opens that section once the first report is drawn, then scrolls to it; without Linky it is shown open (the rooms are the evidence). One export: the header menu (« Exporter » / « ⋯ »), no closing ghost button. On a one-column board (< 640 px) the Résumé splits into two board cells (its box `display: contents`; DOM and names unchanged): the answer first (an s1 widget, `order: -1`), then the leading chart, then the key figures (below), then the same widgets in one column; a period on its way dims the two parts. The Résumé adds « énergie 92,39 € · abonnement 7,26 € » (matched to the total at its own decimals: whole euros from 1 000 €) under its range; without Linky « ≈ 30,42 € est. · énergie seule » for the radiators. Mois on a 1 440 px desktop is under 1 800 px with every disclosure closed. No figure is computed by the board: every number is the report's, through `#lib/format` and `#lib/inspector`.
- **Order (answer, then evidence), pre-board notes still true for the parts:** Résumé, Consommation, Courbe du … (Jour, Semaine; a sheet in Mois), **Où part l’énergie** (collapsed until « Tout voir › »), Température et chauffe (Jour, Semaine), **Analyse**, Qualité des données (collapsed). No « Compteurs des radiateurs » or « Exporter » panel (critique 2 §7). Without Linky: an invitation card (52 px glyph disc, « Reliez votre compteur Linky », what it brings, primary « Relier le Linky » at the right from 640 px) above the radiator bars (`--s3c`) beside a radiator-only Résumé, and Où part l’énergie (rooms only); no Analyse.
- **Context row:** PeriodNav, then on the same line from 1024 px (wrapping under it on a phone) the Linky **SourceLine** (« ○ Linky · données jusqu’au 14/10 »; dashed while waiting: « première synchronisation en attente », « historique en cours, la suite demain », « Enedis limite les requêtes, nouvel essai à 14:30 »; its Fiche: last daily day, last sync, MyElectricalData calls « 2 sur 30 aujourd’hui », next try, history since) and the **GridChips** (« Aujourd’hui ● Bleu », « Demain ● Rouge » under Tempo; « ⚠ EcoWatt orange demain, 18:00–20:00 », bad text at level 3; every chip a Fig whose Fiche lists the signals with RTE's fetch time and the « publié » nature). Only Linky problems the user must fix (API secret refused, sync error, status unavailable) are a red callout above the Résumé, with « Coller le secret d’API » / « Ouvrir Linky ».
- **Condensed period bar** (`PeriodBar`): once PeriodNav has scrolled above the screen (IntersectionObserver), a fixed 44 px bar fades in (160 ms, opacity only) at the top of the content column: « ‹ Octobre 2026 · Mois › », s1 at 92 % with a 12 px blur and a hairline. Fixed and never in flow, so it moves nothing; `aria-hidden` always (PeriodNav stays the one control for assistive technology), its buttons out of the tab order, `inert` while hidden; its buttons run PeriodNav's handlers. Sections linked from the Résumé keep a 60 px `scroll-margin-top` clear of it.
- **Export menu:** a `Menu` (« Exporter » ghost with the download glyph on desktop, the « ⋯ » icon on a phone; the only export entry): « Exporter la période (CSV) », « Exporter la courbe du 12/10 (CSV) » (when the Courbe's day has points), « Exporter par pièce (CSV) » (`aria-disabled` with « Disponible une fois les pièces chargées » until the house is known), and the format as the menu's muted footer (« CSV : « ; » entre les colonnes, virgule décimale, dates ISO. »). The actions are `#lib/export.ts` (`exportActions`); the files are `#lib/csv` (contract in `web/README.md`).
- **States:** the first load shows the header, the navigator row and the board's skeletons (bars 330 px spanning two columns, the Résumé 330 px, then a row of three at 236 px), then the report, the source line and the chips at once, the skeleton handing over by a 150 ms cross-fade where it stood (CLS < 0.05, `e2e/layout.spec.ts` « Énergie layout matrix », four views × 320–1440 px × fonts normal / blocked / late). The navigator and the views answer at once; everything on the board (figures, dates, coverage, chart, « Fin de mois ») describes one resolved report, never the period being asked for. A period or view switch keeps the previous report on screen at 55 % with `aria-busy` and, after 180 ms, a pill on the board's top edge (out of the flow) naming it: « Affiché : Décembre 2026 · chargement… ». Only the last choice lands (each request numbered; Mois → Semaine → Jour answered in reverse order shows Jour). A failed one leaves the report there under Maison's notice structure (`Notice`, `role="alert"`): « Septembre 2026 : chargement impossible », « Toujours à l’écran : Octobre 2026. » (with nothing on screen yet: the error, then « Les radiateurs, Maison et le Programme ne sont pas concernés. »), « Réessayer ». A panel that fails on its own (the Courbe, « Météo et coût ») says so in the same notice inside its widget (« Les autres chiffres de la période restent affichés. », « Réessayer »); the rest of the board stays. A **view** switch redraws the widgets for the new view (`{#key}`) in the same frame: the old board is gone at once, never laid over the new one, so old and new words never cross; the new widgets rise 6 px (220 ms) and the Résumé's figures roll (`Tick`) only between two periods of one view. A newer arrival cancels an entrance still running, and a report that took longer than 300 ms (the dimmed board already said « wait ») arrives without motion and without a roll. The Courbe of another day is replaced at once by a skeleton at the chart's height; Température et chauffe keeps the previous room on screen, dimmed, until the new answer. Only Où part l’énergie's rooms, Température et chauffe's room picker and the room export wait for the live house. Linky first sync: the dashed source line and « Première synchronisation : l’historique Linky arrive dans quelques minutes. » in the Résumé. A period before the history: « Pas de données pour septembre 2025 : l’historique commence le 1 novembre 2025. » with a ghost « Aller au 1/11 ». No tariff: the Résumé's figure is the kWh, « Ajoutez votre tarif pour voir les coûts. » with « Renseigner le tarif », and no € anywhere in it.
- **Navigator:** see PeriodNav. Jour draws the 7 days ending on the day and the day's Courbe; Semaine the ISO week's days; Mois the month's days; Année its months. The Résumé, the panels, the tables and the CSV always describe the selected period; a running period is described up to its last day with data (« du 1/10 au 12/10 »), and its radiators and room figures up to yesterday. Midnight with the page open asks the period again.
- **Résumé** (`EnergyHero`): the figure in the **Hero** type (40/600, −0.02em, tabular; 32 px below 420 px of panel) is a `Fig` (« 91,00 €, estimation, détails ») whose Fiche is the period's inspection (`inspectBucket`: Maison, HC/HP, radiators, Coût estimé with « dont énergie » / « dont abonnement », prices, per day), every method note, and the Provenance (Linky + « estimé · kWh Linky × votre tarif »; « mesuré » for kWh; the radiators' meters without Linky). € when a tariff priced the period (12 px « est. » after it), else Linky kWh, else radiator kWh. Then the range with the kWh (« du 1/10 au 14/10 · 330,0 kWh »), the **SplitBar** (8 px, `--hc` hatched then `--hp`, 1 px knockout, radius 3, growing over `--t-data`; each part's words under its end with an 8 px swatch, « Heures creuses 55,6 kWh » / « Heures pleines 274,4 kWh », matched to the kWh by `fmtKwhParts`; `role="img"` named by the same words; one series-1 bar without a split), the comparison on comparable days only (« +63 % de consommation par rapport à septembre 2026, sur 14 jours comparables », muted, never coloured). Only notes that change the figure's meaning stay on screen, one muted line each with the ⓘ glyph: missing days and their uncounted energy, prices applied to earlier days, days without a Tempo colour, a partial or absent radiator sum without Linky. The estimated HC/HP split and radiator interpolation live in the Fiche.
- **Key figures** (beside the answer from 640 px of panel; on a one-column board their own s1 cell after the leading chart, as three tiles abreast (82 px, radius 20: the label, the figure and its words, a chevron top right, press scales 0.97) from 340 px of board, else a hairline-separated list): three fixed slots (52 px as rows), each a link with a chevron (nudges 2 px on hover) to its section, named « Chauffage, 63 % de la maison »: « Mois complet ≈ 190,34 € » (`#projection`, only when the period holds the last day with data), « Chauffage 64 % de la maison » (`#energy-where`), « Heures creuses 17 % · 33 % du temps » (`#offpeak`, not under Base or without a tariff). A figure the period lacks leaves its slot empty, so stepping periods never moves the rows (`ENERGY_ANCHORS` in `#lib/paths`).
- **Consommation de la maison:** EnergyBars of HC + HP (or the home series) with the radiator overlay, the inspector and the legend (« Non réparti » in series-1 for a day without a split beside split days, « Consommation » when nothing is split; a series is listed only when a bar draws it, never for days still to come); leading buckets before Linky history are trimmed, with « Historique Linky depuis le … ». Without Linky, « Consommation des radiateurs » in series-3.
- **Courbe du …:** the day's CurveChart with the Scrubber. **At rest the readout is the whole day**: its lead cell reads « Journée » and its fields the day bar's own figures (`readDay` in `#lib/inspector.ts`: Énergie and Coût and Radiateurs and Reste from the bar's inspection, so the day reads the same in the readout, the bar and the CSV; Puissance, labelled « Pointe », « pointe 5,53 kW à 06:30 »; Température « moy. 17,2 °C »); Tarif and Prix, with no whole-day value, take the last cells and keep their box unseen. Scrubbing puts the half-hour in the same stacked cells (no reflow; Puissance's label reads « Puissance moyenne »), and a muted 12 px line under the axis says « Survolez, touchez ou utilisez ← → pour lire chaque demi-heure ». In **Mois** it opens in a `Sheet` (see « Nothing twice »); Année has no Courbe; a bar's Enter or « Voir la courbe du … » opens it on that day. Outside Jour, two icon buttons step through the period's complete-curve days (`aria-disabled` at the ends); it opens on the newest complete day of the period. Under it: « Courbe 21,60 kWh · relevé journalier 22,03 kWh (écart 2,0 %) », « HC 8,98 kWh · HP 13,05 kWh, d’après le relevé journalier » (est. when the split is not from the curve), « Courbe incomplète (41/48 demi-heures) », « ≈ » explained when an HC slot edge falls inside a half-hour, and an empty day's reason (« antérieure à l’historique de courbe (depuis le …) », « antérieure au premier jour compté (depuis le …) », « pas encore récupérée (quota) »).
- **Où part l’énergie** (`EnergyWhere`, `#energy-where`, full width; the section label with the period as right-aligned meta): the heating share (« 64 % de la consommation de la maison vient des radiateurs (6 jours sur 15). », 20/600 figure, a 6 px series-3 meter), then one 12 px muted line « Coût du chauffage ≈ 32,53 € est. · énergie seule · partiel³ » whose amount is a Fig (radiators, rest, cost, days measured; Provenance « Compteurs des radiateurs », estimated when spread between readings). Above 102 %: « — » and « Les radiateurs dépassent le compteur : données incohérentes. » Then the **rooms ranked by kWh** (an unknown sum last, « Sans pièce » always last): from 640 px of panel a row « [›] Salon¹ · share bar (4 px series-3 over the well) · 78,49 kWh est. · 20,82 € · 64,0 % » with right-aligned tabular columns; below, name and % on line 1, the bar, then kWh and €. The kWh is a Fig (HC/HP, € energy only, how it was measured, the partial sentence). Each row's chevron button opens a findable region (`hidden="until-found"`, `beforematch` opens it): HC/HP, Moy. °C, Consigne moy., Heures de chauffe (« — » with its reason), then the room's radiators (name, model, kWh Fig, partial and stats reasons, and « depuis l’installation 2 400 kWh » as a Fig whose Fiche gives the radiator's « Compteur interne 1 / 2 » — the radiator's own registers, never HC/HP; « — » for an absent one), and the heating-hours note. A partial row carries a superscript mark (¹ ², one per distinct sentence, the heating line's coverage after them); the sentences are written once under the list (« ¹ partiel : 2 radiateurs sur 2 enregistrés à partir du 9/10 »), then « est. : énergie répartie entre deux relevés des radiateurs. » and « Pièces selon la répartition actuelle des radiateurs. ». Shares by largest remainder (`fmtShares`), a room's HC/HP and its radiators' rows matched to it (`matchParts`), the rooms' € adding up to the heating cost: `roomEnergy` unchanged. Share bars are `role="img"` named « Salon : 64,0 % de l’énergie des radiateurs ». Rooms carry no colour of their own. With a weather place (Plan 15) one muted line above the list « Par °C plus froid : Salon +0,8 kWh · Chambre 1 +0,5 kWh » (rooms with a valid model, ranked; its 18 px held while « Météo et coût » loads) and, in a room's region, « Par °C plus froid +0,8 kWh/jour (≈ +0,17 €) · 41 jours sur 60 ».
- **Température et chauffe** (Jour, Semaine; its own full-width widget under the board): one room (Segmented on desktop, a select on phone; the first room with a radiator by default, never following the period; **opening a room row selects it**) on the Courbe's day: its radiators' Wh as light series-3 bars, the temperature as a heat-ramp line, the setpoint as a 1 px muted step line, Wh on the left axis and °C on the right, sharing the Courbe's scrubbed half-hour. A half-hour whose room sum is unknown reads « — (radiateur sans relevé) ».
- **Weather (Plan 14, with a place only):** the inspector (and so the hidden table) adds « Dehors moy. 6,3 °C » and « DJU (base 18 °C) 11,7 » (« — » with « météo incomplète : 12 jours sur 14 »); the Résumé one muted line « Dehors : moy. 7,9 °C · 312 DJU » with its details (its height held while weather is on, inside « Détails » on a phone); the context row a « Météo · Open-Meteo » SourceLine (its Fiche: model, coverage, the link); Comparaisons « −8 % à météo égale » under the raw change (muted, never coloured) with the model or the reason and the method in Détails; the CSV appends `dehors_moy_c;dju_base18;meteo_jours` (empty without a place); the consumption charts carry the **outdoor line** (EnergyBars, CurveChart below) with « Température extérieure » in their legend. Without a place none of it shows.
- **Météo et coût** (Plan 15, `WeatherCostPanel`, `#weather-cost`, full width after « Où part l’énergie » and before
  Analyse in every view, only with Linky and a weather place; `/api/energy/weather` for the selected period). Header
  « Météo et coût » with « sur les 12 derniers mois »; a thin model adds a 12 px muted « estimation » tag and one ⓘ
  line (« ajusté sur 41 jours seulement : l’estimation s’affinera »). **7 prochains jours** (`ForecastStrip`, a list):
  seven 64 px cells (« lun. 19 », « 2,0 °C », « ~6,28 € » of heating; « ~31,2 kWh » without a price; « — » with
  « prévision indisponible »), 7 abreast, 4 + 3 under 480 px, never a scroll; each value a Fig (min · max, model and
  « erreur supposée ± 1,0 °C », kWh and € with ranges « entre … et … (8 chances sur 10) », HC/HP, « projection »);
  then « ≈ 57,60 € sur 7 jours, dont 44,01 € de chauffage » (matched). **Three figures** (L0, 12.5/600 label, 20/600
  value, muted sub; Fig with the « calculé » Provenance; up to 640 px three list rows, the label and its words left, the
  figure 17 px right, hairlines between; from 1200 px a 240 px column beside the scatter, stacked over it below): « Consommation de fond ≈ 9,6 kWh/jour » (« hors chauffage ·
  ≈ 1,94 € »), « Par °C plus froid +2,3 kWh/jour » (« ≈ +0,47 € aux prix d’aujourd’hui »), « Part due au froid 52 % »
  (« Octobre 2026, 17 jours »; « presque pas de chauffage sur la période »; « période hors des 12 derniers mois »).
  **Scatter** (`WeatherScatter`, 260 px desktop / 200 px phone; chips « kWh · € », € only with a tariff, the choice kept
  for the session): x « Dehors (moyenne du jour, °C) », y the unit; used days `--mu` r 3, the period's days `--tx` r 4,
  left-out days hollow dashed `--mu`; the model `--tx` 1.5 px over its 80 % band (`--tx` at 10 %); a dashed `--mu`
  rule « équilibre 15,5 °C » (its label left of the rule near the right edge). A transparent focus layer reads the
  dots in temperature order (←/→, Home/End, Esc) or under the pointer (nearest dot, a click pins); a 2 px ring marks
  the day; the `ChartInspector` (card on desktop, docked sheet on a phone) gives date, Dehors, Consommation, Coût
  (énergie), HC/HP (matched), Attendu par le modèle, Écarté; a polite live region says it; a hidden table lists
  every day. In € the dots are each day's own € and the line is at today's prices (one muted sentence says so). A
  legend names the three dot kinds and the band (no colour alone). **Comment c’est calculé** (`detail`): the model
  sentence, the balance point and its source, « 301 jours retenus · 9 d’absence · 4 atypiques · 15 sans relevé ou
  sans météo », R² and a day's spread, what the ranges leave out, the price rule, the forecast assumptions, the
  normals rule, v0.2's separate comparison, the Open-Meteo link. **Hidden:** the title, the reason with its counts
  (« pas encore assez de jours mesurés avec la météo : 12 sur 28 », 72 px like the figures), the strip's temperatures
  without €, the measured dots without a line. **Loading:** skeletons at the final heights (strip 64, figures 72, the
  chart + 40, the Détails row). Never orange, never green/red: it is a model, not « heating on », never a saving.
- **Résumé comparisons:** two short lines, label left and change right, « Consommation observée +10 % » and (Mois
  only, Plan 15, when the previous month's comparison has a weather change) « À météo comparable −13 % », never
  coloured, then one muted baseline « par rapport à novembre 2026, sur 17 jours comparables ». The outdoor mean and
  its DJU (« Dehors : moy. 5,4 °C · 215,0 DJU ») sit with the details, never on a comparison line.
- **Résumé on a phone** (viewport < 640 px): cost and coverage first: the figure (« 170,86 € est. »), the range with
  its kWh, « Fin de mois prévue ≈ 313,65 € est. » (Mois on the latest month; wider boards show it as the « Mois
  complet » key figure; its line is held blank in the other views and months, so a view switch never pulls the board
  up), the two comparison lines; the cost's parts, the off-peak split bar and the outdoor line fold
  under a « Détails » `Disclosure` (`detail`), so the first chart shows on the first screen at 390 × 844. The notes
  that change the figure's meaning stay on screen.
- **Incomplete period** (day bars, Linky): a dashed rule after the last measured day, « jusqu’au 17/12 » left of it and,
  right of it, « prévision météo » in the outdoor colour when the dashed outdoor line forecasts those days, else « à
  venir » (`EnergyBars` `measuredTo`; a label that does not fit its side is left out). The days after it stay blank:
  no bar, no gap tick, never a zero; the chart's `<desc>` says « Mesuré jusqu’au 17/12, les jours suivants sont à
  venir ».
- **Analyse:** a section label (`h2`) over summary cards (`h3` widget labels): Comparaisons and Projection two abreast from 640 px of content (Puissance and Heures creuses / pleines sit on the board's second row; under Tempo Heures creuses / pleines joins Analyse, three abreast from 900 px). Each card keeps its headline figure, one sentence and its meter in L0; the rest sits in one `Disclosure` « Détails » (`detail`: open with « Détails techniques »; a muted meta says what is inside).
- **Puissance** (Jour, Semaine): « Pointe moyenne sur 30 min » 20 px with its half-hour (and day in Semaine), « abonnement 12 kVA », a 6 px meter of the peak against the subscribed power and « 61 % de la puissance souscrite ». Détails (« consommation de fond, minimum de nuit »): « la pointe instantanée peut être plus élevée », « Hypothèse : 1 kVA ≈ 1 kW. », « Consommation de fond » with the night minimum and « 10 % des demi-heures sont sous … », « consommation de fond ≈ … » (with € in Jour, per day in Semaine over N complete days). Complete curve days only; else « — » and why. While the day loads, a skeleton of the L0 lines and the Détails row.
- **Heures creuses / pleines** (`#offpeak`): « 16,3 % de l’énergie, pour 33,3 % des heures », then two 10 px bars on one 100 % scale (« Énergie » and « Heures », each the off-peak part hatched `--hc` from the left then `--hp`, its share right; the second fills 80 ms after the first; decorative, the sentence and a hidden line say it), then the period's HC and HP kWh with their swatches, matched to the total. Détails (« prix moyen, simulation »): the mean price paid, « Chaque kWh passé d’HP en HC », the 0–50 % slider (step 5) with its result « à consommation identique », its formula and « Calcul sur vos prix et votre consommation, pas une économie garantie. » (under Tempo the six colour rows are the board’s « Jours Tempo » widget instead). Without a tariff: « Renseignez le tarif pour voir la répartition. »
- **Comparaisons:** three rows (période précédente, même période l’an dernier, moyenne des 4 derniers …), each « +12 % » with « −14,20 kWh · −3,61 € » and « sur N jours comparables », or « — » with its reason. Never red or green. They are the answer, so they stay; Détails holds the rule (only days measured on both sides count; the cost compares energy only).
- **Projection** (`#projection`): « Mois en cours et 365 prochains jours » (it follows the latest Linky day, not the period on screen), « Octobre 2026, mois complet ≈ … » with what is measured and the estimated missing days, « 365 prochains jours ≈ … » with its dates, a 32 px dashed series-1 sparkline of the 12 projected months from zero with the current month as a dot. « Comment c’est calculé » (Disclosure, « méthode et prix ») holds « Estimation, au rythme récent et aux prix d’aujourd’hui. » and the backend's formula. Linky late: « — » and why. Month end from the weather (Plan 15, `month.method = 'weather'`): « ≈ 93,10 € selon la météo », and in Détails « entre 90,21 € et 95,99 € (8 chances sur 10) : 2 jours estimés sur la météo observée, 7 jours de prévision, 9 jours de normales de saison. » (plus « sans la variabilité de la météo (moins de 3 ans d’historique) » when so) instead of the month line; a weather reason with v0.2's method adds one muted line (« normales de saison pas encore disponibles »). The 365-day line keeps v0.2's method and sentence.
- **Qualité des données:** a collapsed **Disclosure** (`#quality`: an `h2` holding its toggle button, with the meta « 7 estimations » (days whose HC/HP split is estimated plus buckets whose radiator energy was spread between readings) or « tout est mesuré », never a heading inside `<summary>`, whose button role hides it from heading navigation in some readers; the closed body is `hidden="until-found"`, so find-in-page reaches it and opens the panel; `detail`: open by default with « Détails techniques ») that every « est. » links to: a coverage strip per bucket of the selected period for Linky journalier · Courbe · Radiateurs (ink full, faint partial, dashed missing, blank when nothing was expected yet; in Jour the day's one cell, not the seven bars), then the history dates, the estimated days with their fallback share and method, the mean curve / daily gap and the retroactive prices, all over the selected period (`period.quality`).

#### Énergie precision
Every figure goes through `#lib/format.ts`:

| Quantity | Hero / sentence | Inspector, table, readout | CSV | Missing |
|---|---|---|---|---|
| kWh | 1 decimal below 1 000, else 0; parts at the total's decimals, adding up (`fmtKwhHero`, `fmtKwhParts`) | 2 decimals (`fmtKwhExact`) | 3 decimals | « — » (CSV: empty) |
| Wh (half-hour) | — | integer (`fmtWh`) | integer | « — » |
| Power | — | integer W below 1 kW, else kW with 2 decimals (`fmtW`) | integer W | « — » |
| € | 2 decimals below 1 000 €, else 0 (`fmtEurHero`) | 2 decimals (`fmtEurExact`); half-hour 3 (`fmtEurHalfHour`) | 2 (half-hour 4) | « — » |
| €/kWh | — | 4 decimals (`fmtPrice`) | 4 | « — » |
| % | integer (`fmtPct`); sets of shares by largest remainder (`fmtShares`) | 1 decimal (`fmtPct1`) | 4-decimal fraction | « — » |
| Change | « +12 % » / « −8 % » (`fmtChangeShare`), muted | with « −14,20 kWh · −3,61 € » (`fmtSigned`) | — | omitted |
| Per °C colder, baseload (Plan 15) | 1 decimal in sentences (`fmtKwh`: « +2,3 kWh/jour ») | 2 decimals in Fiches (`fmtKwhExact`), ranges « entre … et … (8 chances sur 10) » | — | « — » with its reason |
| Forecast € (Plan 15) | « ~6,28 € » (2 decimals); the week and its heating part matched (`matchParts`) | 2 decimals with the range | — | « — » with « couleur Tempo inconnue » / « sans tarif » |

The CSV follows the UI language for its numbers: in French a decimal comma with `;` between cells, in English a decimal point with `,`; never grouping. Its headers and file names stay French in both (a machine contract, `web/README.md`).

**Shown parts add up.** Wherever a total and its parts are shown together (hero kWh and HC/HP, an inspector's « dont » rows, a room's HC/HP), the parts go through `matchParts`: rounded to the total's decimals by largest remainder, so the shown parts add up to the shown total. Parts that are not a decomposition (one is missing) are rounded on their own.

**A day reads the same € everywhere.** The backend rounds € once, from running sums anchored on 1 January (`billing/report.py`): a bucket's cents are round(sum to its end) − round(sum to its start), for energy, subscription and the radiators alike. So a day, a week or a month reads the same € in Jour, Semaine, Mois, Année and the CSV, the bars add up to the hero to the cent, and the rooms' € (shared by largest remainder) add up to Chauffage's cost. The web never rounds € by bucket on its own.

An estimate (a fallback HC/HP split, radiator energy spread between readings, a projection, a prorated slot edge) carries a 12 px muted « est. » (or « ≈ » / « estimation ») and leads to Qualité des données.

**« — » always says why.** A figure the API leaves `null` reads « — » with its reason, never 0 and never a partial sum passed off as whole: « jour en cours, compté une fois terminé » (radiators count up to yesterday), « 2 sur 3 radiateurs mesurés » (a half-hour whose radiator sum is unknown), « radiateur sans relevé » (a room's half-hour), « aucun relevé sur la période » (a radiator or room), « antérieure au premier jour compté » (a day before the counted range), « Radiateurs au-dessus du compteur : écart de mesure » (a negative rest); a partial radiator sum says its coverage.

- **Under Tempo** the HC/HP panel lists the six colour rows (dot, name, kWh, €, tabular) and « Jours rouges : N »; the inspector gains « Jours Tempo »; the Courbe readout says « Heures pleines · Rouge ». **Under Base** the panel is one sentence, « Option base : pas d’heures creuses. », the bars draw the whole consumption as one series (legend « Consommation »), and the by-room table drops its HC/HP columns (the € column stays); a bucket mixing Base and split days draws its Base days whole. Days without a Tempo colour keep their kWh and say « énergie de N jours sans couleur Tempo non comptée »; never 0 €.

### Réglages (`/home` and its sub-pages, `lib/components/settings/`)

URLs unchanged (`/home/*`); the nav says « Réglages ». Widths: a single-column page is at most 720 px (Linky,
Sources, Météo, Vacances scolaires, Pièces et appareils, the Tarif form on its own); a two-pane page at most 1100 px
(the overview, Tarif, Compte).

#### Météo (`/home/weather`, `settings/WeatherPanel`, Plan 14)
The overview card « Météo » (glyph `weather`, after Sources): the place « Lyon · Rhône · 173 m » or « Désactivée »,
with a Freshness line when on. The page: off — a lead, the privacy Notice (« Ce que Kelvin envoie »), the search
(`PlaceSearch`, an APG combobox: 2 characters, 350 ms debounce, arrows, Enter, Esc clears, a polite count « 3
lieux »), « Utiliser des coordonnées » (a Disclosure: Latitude, Longitude, Altitude, « Enregistrer »); on — a
GroupedList (Lieu, Coordonnées, Altitude « 173 m · commune | saisie | non fournie », Modèle, Historique, Appels
aujourd’hui « 31 sur 400 », Dernier relevé), the ghost « Changer de lieu », then apart, in its own grouped list, a
danger row « Supprimer le lieu » (a Sheet « Supprimer le lieu et l’historique météo ? » with Annuler focused). The
longitude field has no decimal keypad (`inputmode` unset: iOS' decimal pad has no −, and west of Greenwich a
longitude is negative). The attribution block (Open-Meteo, Météo-France, Copernicus,
GeoNames, with links) is always there. Sources gets an « Open-Meteo » row (« Désactivée » when off).

#### Vacances scolaires (`/home/holidays`, `settings/HolidaysPanel`)
The overview card « Vacances scolaires » (glyph `school`, after Météo): the zone or « Désactivées », and one muted
line « Vacances de Noël, du 19 déc. au 3 janv. » (« … jusqu’au dim. 3 janv. » while it runs). The page: the header's
state (« Zone A · prochaines vacances le sam. 19 déc. » | « Zone A · Vacances de Noël en cours » | « Désactivées »),
one sentence on what it does, then « Zone scolaire »: an s1 card with `Segmented variant="chips" wrap` (« Aucune »
first, then the zones the backend lists, their names as data) over three 13 px muted lines naming the académies of
zones A, B and C. Choosing saves at once (an info toast; « Aucune » turns it off). With a zone, « Prochaines
vacances »: a grouped list of the next three holidays, the rest folded under a « Plus tard » Disclosure (« 4 autres
périodes »); 64 px rows, the name 15/600 (the calendar's own, French in both languages) over « du
sam. 19 déc. au dim. 3 janv. » (first to LAST holiday day, the day before school resumes; the year only on a
holiday that begins in a later year), an ink « en cours » chip on the one running. While the first calendar is on
its way the list holds five skeleton rows (the SSE `holidays` event, or a short retry, brings it). Under it the
source line: Freshness, « Calendrier scolaire officiel · data.education.gouv.fr · Licence Ouverte · relevé 05:40 »
and the link « Voir le jeu de données »; a calendar from elsewhere (the simulator) is named as it is, with no
« officiel », licence or link. Last, « Programme vacances par pièce »: one muted line (it is created in Programme,
tab « Vacances »; a room without one keeps its usual programme), then one 64 px row per room with radiators, its
name over its state (« Programme vacances en cours » | « Programme vacances prêt » | « Pas de programme vacances »,
the calendar glyph muted or faint), linking to Programme with `?room=`. Sources gets a
« Calendrier scolaire » row (« Désactivé » without a zone; late after a day and a half, the calendar being read once a day).

#### Réglages header (`settings/SettingsHeader`)
A sub-page starts with « ‹ Réglages » (15 px muted, 44 px hit) in a sticky 44 px bar: at rest the bar is only the
link, where it always was; once the page scrolls it takes the page ground and a hairline, and when the h1 has gone
under it the page's small title (15/600, `aria-hidden`) fades in beside the link. It sticks under the Banner
(`--banner-h`), and the scroll padding keeps focus clear of both. The link goes back in history when the sub-page was
entered from the overview (its scroll comes back; `settingsNav`, fed by the root layout); otherwise, or with a
modifier key, it is a plain link to `/home`. Then the h1 (`.t-page`) and one 15 px muted line
(13.5 on a phone) that holds its height from the first paint (an `sk-line` skeleton, then the state or a
Freshness + words line). Actions (« Nouvelle pièce ») sit right of the h1 on desktop. The h1 carries
`view-transition-name: home-<section>`, the overview card's title travels into it.

#### Overview (`/home`)
h1 « Réglages » and its state line (« Tout va bien » | « 2 alertes · Absence jusqu’à dim. 18:00 »). The alerts
(`#alerts`) only while there are some, and never Maison's list again: the ones to fix (bad, or with a link to a fix:
prices to add, a consent to renew) in Maison's `AlertsWidget`, unfolded; the routine ones (an offline radiator, a
grid signal) as one ListRow « 2 alertes sur Maison · Rien à régler ici › » to Maison. Then the **cards** (`HomeCard`):
3 columns from 960 px of container, 2 from 720, a grouped list below. A card is a 22 px-radius s1 surface,
min-height 150, padding 18 × 20: a 36 px s2 glyph disc (grid · tag · meter · sync · user), the title 16/600 and a
chevron; the summary in 14 px ink, detail lines 13 muted, the SourceLine or the tariff band (`TariffBand`, 8 px, no
ticks) at the bottom. Pièces et appareils (« 3 pièces · 4 radiateurs », « 1 hors ligne », « lecture seule sur ce
serveur »), Tarif (« HC/HP · 9 kVA · 23,48 €/mois », the prices with 10 px swatches; under Tempo the three TempoDots with their colour names and « Heures creuses Tempo : 22:00–06:00 · le jour va de 06:00 à 06:00 » in place of the band, never the HC/HP blues), Linky (state, « synchro il y a
12 min », Linky SourceLine), Sources de données (« Tout est à jour », the source names), Compte (email, « Sauter
Cozytouch · 3 appareils connectés · 1 jeton MCP »: active tokens counted, never a secret; on a shared display,
`devicePrefs.wallMode`, the server instead of the email). The whole card is the
title's link, named « Tarif, HC/HP · 9 kVA · 15,00 €/mois ». **Cet appareil** is a labelled grouped list spanning two columns under the cards (one below 960 px; not a link, not a card): Langue
(Segmented) and « Afficher les détails techniques » (Toggle), the note « Ces réglages ne valent que pour cet écran. … Kelvin est en thème sombre. »; no Thème.
Every row there is kept on this device only (localStorage); the wall display's switches (« Écran maison », « Garder
l’écran allumé ») belong here, stored by `#lib/stores/devicePrefs` (`wallMode`, `keepAwake`, `wallRoomOrder`).
List form (phone): one s1 grouped list of 64 px rows (34 px disc, title 15/600 over one ellipsised summary line,
chevron), then Cet appareil as `.grph` + `.grp`. « Kelvin 0.2.0 » (mono 12 muted) closes the page. What happens now
(absence, chauffe temporaire) and the house actions live on Maison, not here. Old anchors: `homeAnchor` unchanged;
`/home#away` goes to `/` and opens the Absence sheet over the Maison tableau. Skeleton: five card shapes and Cet appareil at their heights.

#### Tarif (`/home/tariff`)
State line « Option Heures creuses / pleines depuis le 1 février 2025 ». Enedis notices above. Desktop: a 400 px
column (**Tarif en vigueur** widget: TariffSummary rows of 40 px with hairlines, 14 px muted labels and 600 values,
10 px swatches, « Heures creuses 22:00–06:00 » over a 14 px TariffBand with ticks, one per season; then primary
« Nouveau prix… » and « Corriger le tarif en vigueur »; **Historique des prix** widget: « 2 lignes » aside, one 48 px
row per dated price, newest first, « Depuis le 1 février 2025 » over « HC/HP · 15,00 €/mois » (faint), the rates in
mono 12/600 right, then « Heures creuses successives ») and, while editing, the form widget beside it (« Nouveau
prix » / « Corriger… », « brouillon » aside, edged by `--field`; it spans both rows). Phone: stacked in DOM order,
the summary, then the editor right under it (scrolled to its top on opening), then the history; the form's buttons
are pinned (sticky inside the form, s1 with a hairline) above the tab bar while it is on screen; the page's scroll
padding counts that bar, so a focused field, a refusal (scrolled into view) and « Ajouter une plage » land clear of
it, and while a finger types in a field the bar stops pinning (it sits at the form's end) so the soft keyboard leaves
room. What is typed is a per-tab draft (`#lib/tariffDraft`, sessionStorage, bound to the tariff it started from):
leaving, a rotation or a reload brings the editor back with « Votre saisie non enregistrée est reprise. », and an
update reload waits for it; saving or « Annuler » drops it. Saving closes the form,
pulses the changed rows and says « Tarif enregistré. » (ok) for 6 s. **Inline check**: a price field that cannot be
right (`priceProblem`: not a number, more than 4 decimals, 0, above 5 €/kWh) is flagged when it is left
(aria-invalid, bad edge, « Indiquez le prix en €/kWh, avec 4 décimales au plus, ex. 0,2780. » under the fields,
linked by aria-describedby) and the save refuses it. Form captions are 13 px muted, legends 13/600 ink. « Heures
creuses différentes selon la saison » is a kit Toggle. On touch the editor opens with focus on its heading, not the
date field, and time fields hide the native clock glyph on coarse pointers (the field opens the wheel).

#### Linky (`/home/linky`)
State line: Freshness + « Relié · données jusqu’au 15/10 · synchro il y a 12 min ». A token problem is a bad
Notice. « CONNEXION » grouped list: PDL masked (« Afficher » dotted text button, named « Afficher le PDL »; the full
PDL never in the page before it), Secret d’API MyElectricalData (« Enregistré », never shown), Appels MyElectricalData (a Fig),
Consentement Enedis (only when the source gives a date: MyElectricalData V2 does not). « Modifier la connexion » is its own grouped row (Disclosure; the form only while open). The
J+1 note closes the page. No « Historique » row: the API gives no history start (never invented).

#### Sources (`/home/sources`)
State line « Tout est à jour » | « 1 source en retard ». One s1 grouped list (`SourcesList`): 64 px rows, ring, name
15/600 over its sentence, time right (14 muted), chevron; a row opens its exact rows (`hidden="until-found"`). Two
notes: the day's MyElectricalData calls, and where Tempo/EcoWatt come from.

#### Compte (`/home/account`)
No state line. Desktop: two columns (Compte Cozytouch, Appareils connectés, « Se déconnecter » left; Accès MCP
right); phone: one column in that order with « Se déconnecter » last. **Compte Cozytouch** (`.grph` + `.grp`): Email,
Serveur (support chip when experimental), Connexion (Cozytouch SourceLine, last error in words), note « Fixé à la
première connexion. ». **Appareils connectés** (`#sessions`, SessionsPanel): this device first, then the most
recently active; past six, the four first stay in view and the rest fold under an « Appareils plus anciens »
Disclosure (« 3 appareils »). 56 px rows, name 600, « cet appareil » / « dernière activité … » (13 muted), « connecté
le … » (12 faint), `.btn-sm` « Déconnecter » except on this device; the last row « Déconnecter les autres appareils » in bad asks first in a Sheet (Annuler focused). **Accès MCP** (`#mcp`,
McpPanel): the lead, token rows (34 px key disc, name 600 + last four in mono faint, « créé le … · dernier appel … »;
revoked rows faint, no actions), « ⋯ » → Révoquer (danger) asks in a Sheet; under a hairline, the visible caption
« Nom du jeton » over its field (placeholder « Claude »), the primary « Créer un jeton » on the field's line; « Derniers appels » Disclosure (refusals are counted rows, « 300 fois »). The secret is shown once
in a Sheet (560 px dialog / phone bottom sheet) titled « Jeton « Claude » créé »: the token and the Claude Code /
Claude Desktop snippets in s2 blocks (mono 12, wrapping) with « Copier » (copy glyph; « Copié » with check), closed by
primary « J’ai copié le jeton »; any close drops the secret from the page. MCP appears once the devices are known
and « Se déconnecter » once the tokens are (CLS).

#### Pièces et appareils (`/home/devices`)
The lead (13.5 muted), « Nouvelle pièce » (header on desktop; on a phone a full-width `.btn` after the rooms, its form
opening in place), the SyncLine with ghost « Synchroniser », then one s1 grouped list per room (radius 16): a 52 px header (name 15/600 + « 2 radiateurs »
faint) with its « ⋯ » (a ghost glyph that fills on hover, focus, press or while its menu is open, as on each radiator row: Renommer la pièce, Supprimer la pièce with its reason), radiator rows of 56 px (rad glyph, or
plug-off faint when offline; name 14/600 over « Sauter · 1 500 W · En ligne » 12.5 muted; « ⋯ »: Renommer, Déplacer
vers…, Faire clignoter when capable, Voir les appareils (n)). A radiator is named where it is acted on with its facts
(`devices/qualify`): its « ⋯ » « Actions pour Radiateur (HEKLA P · 1 500 W) » (also the phone sheet's title), its
rename caption « Nouveau nom pour Radiateur (HEKLA P · 1 500 W) », its move dialog; radiators of one room sharing
name and facts get a stable muted « n° 2 » after the name (counted in id order). « BOX ET PONT COZYTOUCH » and « AUTRES APPAREILS » are
grouped lists of BridgeRows (glyph box / sync, name 15, state right 14 muted, the row opening the raw device). Menus
are popovers on desktop and action sheets with « Annuler » on a phone. A name form (`devices/LabelForm`: a new room, a
rename) puts the caption above the global field and its problem under the field in 13 px bad (`role="alert"`,
checked as you type), the buttons on the field's line. Experimental server: no action, « lecture
seule sur ce serveur ». The page renders once the setup and `/auth/me` are known (skeleton), error + « Réessayer ».

### Absence sheet (`AwaySheet`)
One Sheet (460 px `--pop` dialog with « Partir en absence » and ×; phone bottom sheet), mounted in the layout and
opened from the sidebar « Partir… », Maison, the phone and `/home#away`; focus starts on the chosen chip. Lead 13.5
muted; « Jusqu’à (heure de Paris) » (13 faint) over day chips (40 px, radius 12, s2; the chosen one ink,
`aria-pressed`): « Demain 18:00 » (always the default), « Jusqu’à mon retour » (no end date: the outcome reads
« … jusqu’à votre retour, sans date de fin, … »), « Date précise… » (a `datetime-local`); the chips fill their rows (a lone chip on a second row stretches); « Température » over a
block Stepper captioned « pendant l’absence » (7–19, 12,0 °C) and « hors-gel à partir de 7 °C »; the consequence in an
s1 group (`aria-live`): first its scope, muted 13.5 px, « Consigne demandée pour 2 pièces · Chambre 2 hors ligne »
(the plug-off glyph before the offline rooms; « Salon : 1 radiateur sur 2 hors ligne » for a room only partly
reachable; « Chambre 1 reste à l’arrêt » for a room already off), then the outcome in 14.5 px, « À 12,0 °C jusqu’à
sam. 19 déc., 18:00, puis chaque pièce reprend son réglage. » (« jusqu’à votre retour, sans date de fin, … »). Footer: « Partir » (`.btn-lg` primary, away glyph, full width;
paused with its reason while Kelvin is not connected or another house command is on its way); × and, on a phone, the
grab bar close the sheet, and « Annuler » appears only while extending (it steps back out of « Prolonger »). Running: « Absence en cours », the state in cool glyph, « Prolonger… » and « Terminer maintenant ». An open-ended
absence reads « Absence jusqu’à votre retour · 12,0 °C » here, « Absence · 12,0 °C · jusqu’à votre retour » with
« Terminer » in Maison's « En ce moment », « jusqu’à votre retour » in the chip and « Absence en cours » on the sidebar
button.

### Login
Outside the shell, one 360 px column (full width with 16 px gutters on a phone): `Wordmark size="lg"` (ink K disc),
« Connexion » 30/700, the 14 px lead, the server line « Serveur : Sauter Cozytouch · Changer » (13.5; skeleton until
the list is read; « Changer » only before a home is claimed), Email and Mot de passe as 44 px fields under 13 px
captions, the eye as a 34 px s3 disc inside the field (`aria-pressed`, constant name, reset to hidden on every
submit; only `type` changes, for password managers), « Se connecter » (`.btn-lg` primary), then the error in 13.5 px
bad with the alert glyph under it, never above, so the button stays where the thumb is between rest, busy and
refused (a `wrong_account` refusal adds where the home's account is written, never which it is); on a first setup an s1
block edged by `--field` under the button, « Première installation » over « Ce compte et le serveur Sauter Cozytouch
deviennent ceux de la maison… » (it follows the choice; it arrives with the list, so only the fine print and the
language switch are below it); the 12 px fine
print (the forgotten-password route; « Simulateur : … » only when `/auth/me` says simulator; on a claimed home a
closed « Aide » with the wrong-account answer and changing server = a fresh install), then FR | EN. A session that
ended reads « Votre session a pris fin… » (`?expired=1`, set by the layout when a held session gets a 401); on a shared
display (`devicePrefs.wallMode`) an ended session or a refused password shows « Écran déconnecté » and « Se
reconnecter » first, with no server, account or simulator line until that tap. A refused sign-in shakes the form once (`--t-shake`, transform only;
none under reduced motion); an invalid field's focus ring is `--bad` (`app.css`). Behaviour and CLS rules unchanged (`login.spec.ts`,
`brands.spec.ts`).

## Rules that still hold (carried over)

These behaviours are unchanged by Tableau; where a sentence below names an old look (s2 cards, 10 px radii, a light theme), the tokens and kit above win.

### Data on demand: three depths
Every screen answers at a glance and keeps the exact data one step away:
- **L0 · Glance:** the answer, rounded (« Hero / sentence » precision), estimates marked « ≈ » / « est. ». Always on screen.
- **L1 · Exact:** the exact value(s), unit, period, **source**, **freshness**, **measured or estimated** and how: a **Fiche** opened from a **Fig** (hover, focus + Enter, tap).
- **L2 · Analysis:** tables, breakdowns, method text, raw states: a **Disclosure** (closed by default, `hidden="until-found"`) or a sub-page.
A value is never L1-only if a reader needs it to decide, never L0 if only an auditor needs it; L0 never shows a method sentence (a footnote stays only when it changes the meaning, as one muted ⓘ line). Every exact figure goes through `Fig` and `#lib/provenance.ts`. The props of every piece below are listed in « Foundation components: API ».

### Fig (exact-value trigger)
A figure with more precision or provenance than it shows is a `<button class="fig">` (`Fig.svelte`): no box, the text's own style, a 1 px dotted underline in faint with a 3 px offset (the only cue, visible on touch too), firmed to muted on hover and to ink while its Fiche is open; its `::before` makes the hit area 44 px tall without changing the line. Accessible name: the L0 value plus « détails » (« 19,5 °C, détails »). Mouse: the Fiche opens after 120 ms of hover and closes 200 ms after the pointer leaves both figure and card. Click, tap or Enter **pins** it. Not every number is a Fig: only those with more to say.

### Fiche
`Fiche.svelte`, generalising ChartInspector. Desktop (≥ 1024 px): a 300 px card (`--pop`, radius 16, the pop shadow, 13 px) placed beside its trigger (right of it; else below, right-aligned to it; else above; else left; else clamped in the viewport; placed again when its content changes; `fichePlace`), portalled to `<body>` and fixed, a non-modal `role="dialog"` named by its title; pinned, it shows a 36 px close button (44 px hit) and closes on Esc (focus back on the figure), on a press elsewhere, or when focus leaves it (to another control or to nowhere); opened from the keyboard, focus moves to the card itself (`tabindex=-1`). Phone: the same content in the ChoiceSheet bottom sheet (its title as the sheet's heading). Content (`FicheBody.svelte`, shared with ChartInspector): a 13 px 600 title; label/value rows (muted label left, tabular value right, « dont » rows indented 10 px, a 12 px « est. » after an estimate, the reason under a « — »); notes; then the **Provenance block** under a hairline in 12 px: `Source`, `Relevé`, `Nature` (`#lib/provenance.ts`), its notes, and one optional `.btn-sm` action. Fades in over `dur(T.state)` (`|global`).
- **Provenance vocabulary:** `mesuré` (no L0 mark), `estimé · <méthode>` (« est. »), `projection · <méthode>` (« ≈ »), `calculé · <formule>` (« ≈ »), `publié` (a grid signal as RTE/EDF gave it, or a weather model's output). Weather sources: « Météo-France AROME HD via Open-Meteo », « Météo-France ARPEGE via Open-Meteo », « ERA5-Land (réanalyse Copernicus) via Open-Meteo », « Open-Meteo (meilleur modèle disponible) »; every weather Fiche ends with the Open-Meteo link (CC BY 4.0). Sources: « Linky · Enedis via MyElectricalData », « Compteur du radiateur (Salon 1) » / « Compteurs des radiateurs », « Votre tarif », « RTE EcoWatt via MyElectricalData », « Tempo (EDF) via MyElectricalData », « Cozytouch », « Calcul Kelvin ». Relevé: « jusqu’au 14/10 », « courbe jusqu’au 14/10 », « il y a 3 min » within the hour, « 21:11 » today, else date and time; « synchro … ».
- **Room panel:** the header reading (each radiator that answers, their mean, the target; Cozytouch, measured, « moyenne des radiateurs en ligne ») and the Énergie figures (Consommation with its HC/HP parts and coverage, from the radiators' meters, estimated when spread between readings; Coût, calculated from your tariff; Heures de chauffe and Part du temps en chauffe, calculated) are Figs.

### Freshness and SourceLine
**Freshness** (`Freshness.svelte`, states from `#lib/freshness.ts`): an 8 px circle, 1.25 px stroke, beside a source's name, `aria-hidden` and always paired with words. Solid muted ring = fresh (within the source's cadence); **dashed** muted ring = waiting or late (first sync, quota, next read pending, stale: the pending signature); solid bad dot = failed (only what is already red: token refused, sync error, Cozytouch down); nothing when there is nothing to say. Cadences: Cozytouch 15 min; Linky (daily and curve) the day before, due by 12:00 the next day; RTE EcoWatt 6 h; Tempo 24 h, and tomorrow's colour due after 11:00.
**SourceLine** (`SourceLine.svelte`): one 12 px muted line `[mark] Source · state`, ellipsised (never reflows), in bad text only when failed; with a Fiche its words are a Fig opening the source's times, quotas and next read. The sidebar's status footer is the Cozytouch SourceLine (`CozytouchStatus`), dashed while Kelvin's own stream is not open. Later: Énergie context row, Réglages cards, Sources, radiator rows. Login is exempt.

### Disclosure
`Disclosure.svelte`: a 44 px button row (13 px 600 ink, a chevron turning 90° over 220 ms, an optional right-aligned 12 px muted meta « 3 lignes ») toggling a region that is `hidden="until-found"` when closed (find-in-page reaches it; `beforematch` opens it), sliding by its grid row 0fr → 1fr over `dur(T.enter)`; reduced motion: instant. Under a heading (`heading="h2"`) the heading holds the button and the button takes the heading's type (Qualité des données keeps its section label). `detail` opens it at first render when « Afficher les détails techniques » is on. The `inline` variant is a dotted 13 px muted text button with the help glyph inside a sentence line; its region takes the next line (Programme « Comment modifier ? »). Replaces every ad-hoc toggle (QualityPanel, Programme help, the error page's « Détails »).

### Menu
`Menu.svelte`: a 36 px « ⋯ » icon button (edged, 44 px hit) or a labelled ghost trigger (« Exporter ») opening a popover (s1, hairline, 10 px, 8 px padding, min 220 px, portalled and fixed, under the trigger and right-aligned to it, flipped above near the bottom) on desktop, or the same items in the bottom sheet on phone. Items are 44 px rows (16 px muted icon + 14 px label), a hairline between groups, destructive items in bad text, a 12 px muted non-interactive footer line. `role="menu"` / `menuitem`: from the keyboard focus lands on the first item (a finger leaves it on the menu itself, so no item looks pressed), arrows/Home/End move, Enter or Space activates and closes, Esc closes and returns focus, Tab closes with focus back on the trigger and moves on from there (menu-button pattern). A disabled item stays focusable (`aria-disabled`) with its reason as a 12 px muted second line (`aria-describedby`).

### PageHeader
`PageHeader.svelte`: the h1 (the page-title scale, `--fs-title`: 32 phone / 30 desktop, 700, −0.025em) and right-aligned actions on one 44 px row, then one 13 px muted **state line**, ellipsised (never reflows); a sub-page puts its back link (« ‹ Maison », 44 px) above the h1, first in the DOM. Pièces and Programme keep their own equivalents; Énergie, Maison and its sub-pages adopt it with their redesigns.

### Preference « Détails techniques »
Per device, off by default: `localStorage` `kelvin-detail`, applied before first paint as `<html data-detail="on">` by the app.html boot script, read through `#lib/stores/detail.svelte.ts`. When on: every `detail` Disclosure starts open (Énergie's Détails, Qualité des données, the Tarif price history, a device's raw states); the room panel shows the live power « ≈ 1,70 kW » after « En chauffe » as a `Fig` (Fiche « Puissance de chauffe »: each heating radiator « 80 % de 1 500 W », the total, Nature « calculé · taux de chauffe Cozytouch × puissance du radiateur »; `livePower` in `#lib/roomfacts.ts`, none when a heating radiator's power is unknown: never a partial sum), the room card the same words as plain text (the card is a link), and each radiator row its raw signal and last event inline (`detailFacts`). It moves L1/L2 content up one depth: it never changes a format, adds a panel or shifts the page (`e2e/cls.spec.ts` « details on »). The toggle « Afficher les détails techniques » sits in Réglages › Cet appareil.

### Error and 404 pages
`routes/+error.svelte`, centred in main at most 420 px: a 40 px s1 circle with the help glyph (404) or the alert glyph, the h1, one 13 px muted sentence, then the ways out. 404: « Cette page n’existe pas », « L’adresse est peut-être ancienne ou incomplète. », primary « Aller aux pièces », secondary « Énergie », « Maison ». Load error: « Kelvin n’a pas pu afficher cette page », the cause in words (server error, Kelvin unreachable, unexpected), « Vos radiateurs gardent leur dernier réglage. », primary « Réessayer » (a full reload), « Aller aux pièces », and a « Détails » Disclosure (code, time, address; never a stack trace or an id). A legacy French path is still sent to its English page first.

### Foundation components: API
Stable props (`web/src/lib/components/` unless noted); every string comes from the dictionaries.
- **Weather (Plan 14):** `Fig`, `Fiche`, `FicheBody` and `SourceLine` take `link?: { label; href } | null` (the attribution link at the end of the Fiche); `SummaryChip` `fiche?: { title; rows; notes?; provenance?; link? } | null`; `#lib/provenance.ts` kind `weather` (nature `publié`, `ProvData.model`); `#lib/freshness.ts` source `weather` (cadence 2 h).
- **Météo et coût (Plan 15):** `#lib/provenance.ts` kinds `weather-model` (« Modèle Kelvin (Linky et météo) », nature `calculé`) and `weather-forecast` (« Prévision Kelvin (modèle et météo prévue) », `projection`); `Widget` `id?`; `WeatherScatter` `{ points; line; tb; mode: 'kwh' | 'eur'; height; selected? }` (geometry in `#lib/scatter.ts`); `ForecastStrip` `{ forecast }`; `WeatherCostPanel` `{ model; periodName; tariff; onretry? }`; `TomorrowWidget` `forecast?`, `weatherOn?`; `EnergyWhere` `sensitivity?`, `sensitivityOn?`; every word in `#lib/weatherCost.ts`, the answers in `#lib/stores/weatherModel.svelte.ts` (Énergie) and `dashboardEnergy.forecast` (Maison); fixtures `#lib/weatherModel.fixture.ts` from the contract sample.
- **`Fig`** `{ value: string; label?: string; title: string; rows?: FicheRow[]; empty?: string | null; notes?: string[]; provenance?: Provenance | null; action?: { label; run } | null; class?: string; children?: Snippet; openDelay?: 120; closeDelay?: 200 }`. `value` is the L0 text (and the name's lead, « value, détails »; `label` overrides the lead); `children` draws the figure when it is more than text.
- **`Fiche`** `{ open; pinned?; anchor?: HTMLElement; id; title; rows?; empty?; notes?; provenance?; action?; focusOnOpen?; onclose; onenter?; onleave? }`: the placement (card ≥ 1024 px, sheet below); hosts other than Fig drive it. `fichePlace(anchorRect, cardSize, viewport)` is exported.
- **`FicheBody`** `{ title?; titleId?; rows?: FicheRow[]; empty?; notes?; provenance?; estLink?; action? }`, `FicheRow = { key?; label; value; est?; note?; sub? }`: the one row renderer (ChartInspector uses it; it also takes `provenance`).
- **`#lib/provenance.ts`** `provenance(kind, data?, now?) → { kind, nature, rows: {label, value}[], notes }`, kinds `linky-day | linky-curve | radiator-meter | tariff | rte-ecowatt | tempo | cozytouch | kelvin-calc`, data `{ day?; at?; syncAt?; name?; nature?; method?; notes? }`; `sourceName`, `natureText`, `when`, `stamp`.
- **`#lib/freshness.ts`** `freshness(source, { at?; day?; failed?; waiting?; tomorrowKnown? }, now) → 'fresh' | 'late' | 'bad' | 'none'`, sources `cozytouch | linky-day | linky-curve | rte-ecowatt | tempo`; `CADENCE_MS`.
- **`Freshness`** `{ state: Fresh }`. **`SourceLine`** `{ source; text; state; title?; rows?; notes?; provenance?; action?; class? }` (a Fiche when `title` is set).
- **`Disclosure`** `{ title; meta?; heading?: 'h2' | 'h3' | 'h4'; detail?; open? (bindable); variant?: 'row' | 'inline'; id?; buttonId?; class?; ontoggle?; children }`.
- **`Menu`** `{ label?; items: (MenuAction | 'separator')[]; text?; icon?; footer?; class? }`, `MenuAction = { label; icon?; onselect; disabled?: string | null; danger? }`.
- **`PageHeader`** `{ title; state?; back?: { href; label }; actions?: Snippet; stateLine?: Snippet }`.
- **`Swatch`** `{ series: 'hc' | 'hp' | 'home' | 'radiators'; size?: 8 | 10; line? }`; **`ChartDefs`** (mounted once: `url(#hc-hatch)`); `SERIES`, `SERIES_HATCH`, `seriesBackground(key)` in `#lib/energy.ts`.
- **`#lib/stores/detail.svelte.ts`** `detail.on`, `detail.set(on)`; **`#lib/navAlerts.ts`** `navAlerts(summary, list)`; **`#lib/portal.ts`** `use:portal`.
- **CSS:** `.fig`, `.hit` (`--hit-y`, `--hit-x`), `.btn-lg`, `.w-time` `.w-price` `.w-date` `.w-kva` `.w-text`; tokens `--ctl-*`, `--w-*`, `--hc`, `--hp`, `--hc-hatch`.
- **e2e:** `e2e/cls.ts` `measureCls(page, route, { fonts: 'normal' | 'blocked' | 'late', slow?, routes? })` (`routes` adds a test's own server behaviour, e.g. an alert that answers late), `CLS_WIDTHS`, `FONT_MODES`, `settled(page)`; `e2e/cls.spec.ts` holds the matrix.

### Scrubber
An ARIA slider laid over a half-hour chart (`role="slider"`, `aria-valuetext` « 18:30–19:00, 1,47 kW, 734 Wh »), 12 px past the plot's top and bottom. The whole plot is the target and the nearest interval wins (only x counts); a mouse scrubs on hover, a finger by pressing and dragging (`touch-action: pan-y`, so vertical scroll stays with the page). `←`/`→` move 30 min, `PageUp`/`PageDown` 3 h, `Home`/`End` the ends, `Esc` clears. The Courbe and Température et chauffe share one index, so the same half-hour is marked and read in both. The crosshair and the readout follow it without animation.

### PeriodNav
A 44 px row under Énergie's Segmented: the edged icon buttons « Période précédente » and « Période suivante » (the previous chevron mirrored) around the period label (`#period-label`, 15 px 600, centred, balanced wrap), and a ghost return pill when the latest period is not shown, named for the view: « Dernier jour », « Dernière semaine », « Dernier mois », « Dernière année » (`m.periodNav.latest`). The label rolls in the travel direction (8 px and opacity; a fade for another view). Below 480 px it takes its short form (`narrowTitle` in `routes/energy/title.ts`: « Sem. 49 · 30/11–6/12 », « Dim. 13 déc. 2026 »; the PeriodBar always shows it), the heading keeping the long one as its accessible name; below 560 px the return pill sits under the label inside the 44 px row, so ‹ › never move the board. `←`/`→` step and `Home` returns to the latest from any of its buttons (focus stays in the row when the return pill leaves); a horizontal swipe on the bars steps too. The ends are `aria-disabled` and stay visible. Every way of changing the period (views, ‹ ›, « Dernier jour », a drill, a swipe) announces the new period once.

### Toasts
Stacked bottom-centre: s2, hairline (red-tinted for errors), 10 px, 13 px, a close icon button (36 px, 44 px hit).
The stack is a manual popover, raised to the top of the top layer whenever a toast arrives, so it shows over an open
modal sheet or dialog; while a modal is open it sits at the top edge (over the scrim, never over a sheet's footer)
and its × is hidden (the toast still leaves on its timer). Without the popover API it stays a fixed stack. On desktop the stack is centred on the content column (right of the sidebar or rail), over a modal on the viewport. They rise 12 px into place (220 ms), fade out (150 ms) and the rest reflow (200 ms). On touch a toast follows a swipe sideways or down (up resists) and leaves the way it was thrown past a third of its width (half its height down) or on a flick, otherwise it springs back (`--t-move`); under reduced motion it only fades with the distance. Errors stay 10 s, information 6 s, and the timer pauses while the toast is hovered or holds focus. Errors sit in an always-present assertive region, information in a polite one.

### Dialog
« Tout éteindre » asks first: `--pop`, radius 18, the pop shadow, 22 px padding, at most 340 px; an h2 (16/600) « Tout éteindre ? », a 13 px muted line « Les radiateurs passent à l’arrêt. Vous pourrez les remettre en programme depuis Maison. », then « Annuler » (focused) and the danger button. It fades and settles from 8 px below (200 ms, `@starting-style`) and leaves faster (150 ms); the scrim is `--scrim` (black 60 %).

### Focus and announcements
- The focus ring is a 2 px ink outline at 2 px offset on every control; a chip whose native box is hidden shows it via `:has(:focus-visible)`.
- Focus is never dropped to `<body>`: any button that can become inert while it may hold focus (paused commands, a running command, bounds, busy forms) uses `aria-disabled` with a guarded handler instead of `disabled`, a room opens as a sheet over the tableau (the tableau stays mounted, focus returns to the tile on close), and after any other navigation the new page's h1 takes focus once the old page has left (focus already in the new page or a dialog stays). A skip link « Aller au contenu » comes first.
- Phones keep focused elements clear of the tab bar with `scroll-padding-bottom`.
- One app-level pair of live regions (`#lib/stores/announcer.svelte.ts`) carries announcements: command progress for commands sent from this browser (« … — envoi… », « … — confirmé », the failure assertively) and committed stepper values. Regions inserted with their text are not relied on.

### Raster provenance
`web/static/icon.svg` is hand-authored: the Tableau mark, an ink disc with a stroked « K » on a `--bg` tile (the Wordmark's glyph). `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (56 px safe padding) and `apple-touch-icon.png` (180 px) are rendered from it on the `--ground` colour by `web/scripts/icons.mjs` (`npm run icons`). Edit the SVG, then re-render; never edit the PNGs.

### Copy (French and English)
Rules for every string (the UX copy pass, both languages):
1. **Short and plain.** One idea per sentence; a hint ≤ 12 words, a label ≤ 6, a button ≤ 3. Verbs first on actions (« Partir », « Nouveau prix… », « Synchroniser »); buttons and links are infinitives in French (« Renseigner le tarif », « Ouvrir Linky »).
2. **Household words before device words.** No Overkiz internals in the glance (« Repos », « IOStack », « RSSI », « forçage », « dérogation »); they may appear in a Fiche or a Détails disclosure next to their plain name (« Signal (RSSI) »).
3. **Say what happens.** « Toutes les pièces passent à l’arrêt » over « Commande envoyée »; consequences after actions (« puis reprendront leur réglage »). An error says what happened, then what to do (« Cozytouch injoignable. Réessayez dans un instant. », « Connexion perdue : résultat inconnu. Vérifiez la pièce. »).
4. **One term per concept**, from `docs/glossary.md` (« Chauffe temporaire », « Hors ligne » / « En ligne », « Consommation de fond », Confort / Éco, heures creuses / pleines); a term never changes between a button, its sheet and its toast.
5. **Numbers through `#lib/format`**, units in captions and headers, « — » always with its reason.
6. **No instruction paragraphs** on screen: a gesture or keyboard hint is one muted line or a « Comment… ? » disclosure.
7. **English is not a translation of the French sentence shape**: en-GB, sentence case, contractions in sentences, “Off-peak” / “Peak”, never HC/HP.
Safety copy keeps its meaning through any rewrite: locked programme days, offline rooms, the Absence consequence, estimated vs measured. Backend error texts (`errors.py`) and the web French are kept equal (`codes.test.ts`); pending labels (`labels.py`) are also the Overkiz execution label pinned by the Sauter golden fixture, so the web rewords four of them from `label_code` instead.

French is the default; English is en-GB and follows `docs/glossary.md`. Every string lives in
`web/src/lib/i18n/{fr,en}.ts`; numbers, dates and units go through `#lib/format`, which follows
the active language. This file quotes the French copy; the English is the same key in `en.ts`.
French dates write the first of the month « 1er » (« le 1er janvier 2026 », « dim. 1er nov., 18:00 »: `premier()` in `#lib/format`); English stays “1 January 2026”.

| | French | English |
|---|---|---|
| Units | no-break space before every unit and `%`: « 20,5 °C », « 2 400 kWh », « 42 % », « 16,20 € » | no-break space before °C, kWh, Wh, W, kVA; none before `%`: “20.5 °C”, “2,400 kWh”, “42%” |
| Money | « 16,20 € », « 0,2068 €/kWh » | “€16.20”, “€0.2068/kWh”, “−€0.1000/kWh” |
| Decimals | comma; inputs accept a comma or a point | point; inputs accept a comma or a point |
| Dates and times | « 13 octobre 2026 », « mar. 13 oct., 18:05 », 24 h | “13 October 2026”, “Tue 13 Oct, 18:05”, 24 h |
| Relative time | « à l’instant », « il y a 5 min » | “just now”, “5 min ago” |
| Punctuation | no-break space before `: ; ? !`, « » with no-break spaces | “ ”, no space before `: ; ? !` |
| Tone | « vous » and imperatives (« Collez le secret d’API ») | plain imperatives (“Paste your API secret”), contractions in sentences, sentence case, “Sign in” |
| Tariff terms | « Option tarifaire », « Applicable à partir du », « Heures creuses différentes selon la saison », « Jours Tempo », « Signaux du réseau électrique » | “Tariff option”, “Valid from”, “Off-peak hours differ by season”, “Tempo days”, “Power grid signals” (the full list: `docs/glossary.md`) |
| Both | the true minus `−`, « — » for a missing value, typographic `’`, Paris time | |

The UI pairs include Infos / Details, En ligne / Online and Hors ligne / Offline (a radiator or a box device; « Injoignable » stays for Cozytouch itself), Dernier signal / Last signal, Intensité / Brightness, Appareils connectés / Signed-in devices, Déconnecter / Sign out, Alertes / Alerts, Masquer / Dismiss, Programme modifié ailleurs / Schedule changed elsewhere, Recharger / Reload, Remplacer quand même / Replace anyway (also in `docs/glossary.md`). An alert's text is composed in the web from its kind and params (`alert-text`), never by the backend.

Comparison bases are named in both (« sur 12 jours comparables » / “over 12 comparable days”). English never says “HC” or
“HP”: “Off-peak”, “Peak”. A label that would not fit in English is fixed in the layout, never by
shortening the French; the layout guards (no sideways scroll from 320 px) run in both languages.
The language is chosen per device: in Réglages › Cet appareil › Langue or on Login, a stored choice
wins, else the browser's languages; `<html lang>` follows it from the first paint, and a switch
never reloads. URL paths are English in both languages (`/rooms`, `/schedule`, `/energy`,
`/home`). The PWA manifest is static and stays French.


## Do's and Don'ts

### Do
- **Do** use the tokens (`--s1`, `--r-widget`, `--t-state`…) and the kit; a new token joins `tokens.test.ts`.
- **Do** keep orange for heating only (decision 2); ink for actions; cool for Absence; bad for what must be fixed.
- **Do** show Tempo colours only when the price row in force is Tempo (decision 3), and only through `TempoDot`.
- **Do** make −/+ the primary setpoint control, from `primarySetpoint` (decision 4: Confort in Programme); in the room
  sheet it is the Dial's −/+ and arc, one value and one send.
- **Do** show every sent command dashed until the radiator reports it, then solid (`Settle`, `PendingEdge`); a
  failure plainly with « Réessayer ».
- **Do** keep 44 px hit areas, `aria-disabled` (never native `disabled` on a focusable control), skeletons at final
  heights, no sideways scroll from 320 px, CLS < 0.05, axe clean (`a11y.spec.ts`, `cls.spec.ts`, `layout.spec.ts`).
- **Do** start a control's `aria-label` with the words it shows, in order (WCAG 2.5.3 « label in name », axe
  `label-content-name-mismatch`): context comes after (« Fenêtre · Fermée · Chambre 1 », « lun. modifié (Lundi, …) »,
  « 55,67 € est. (estimation), détails »), and a kit title and its line under it are separate words in the DOM.
- **Do** put every exact figure behind a `Fig` with Provenance; « — » always with its reason; numbers through
  `#lib/format` (`fmtTempShort` for tile readings, `fmtKwhPrice` for the price per kWh).
- **Do** take every word from `fr.ts` and `en.ts` (glossary first); a chip's label and value are separate keys.

### Don't
- **Don't** add a light theme, a theme choice or a `prefers-color-scheme` rule.
- **Don't** colour text, a control or a chart series orange; don't draw HC/HP as round dots.
- **Don't** make an offline room red, or show a command as done because the API said so.
- **Don't** draw a missing value as zero; don't show « Chargement… » or an invented value before data.
- **Don't** use native `disabled` on a button that may hold focus; don't restyle `.btn` inside a component.
- **Don't** put `--fa` text on s2/s3 (it reads under 4.5:1 there); use `--mu`.

## Appendix: pre-Tableau screen components

Every screen is now built in the Tableau look (« Screens » above). The components below were written before Tableau
and are still used inside those screens with the behaviour described here; their look follows the tokens and kit
above, and where a sentence names an older place or look, the « Screens » section wins.

#### Thermal Strip (signature)
The room's day on one line: an SVG sparkline of the measured temperature (2 px, round caps, stroked with the heat-ramp gradient so its colour at any height is the heat at that temperature) drawn only up to now, over the planned setpoint (1 px muted 3/3 dashed step, the legend's « Consigne »; at 70 % on cards). In programme mode the comfort periods appear as warm bands at 16 %. A 1 px ink **now-marker** (70 %) crosses the full height. On cards the y-domain includes 15–23 °C plus every known value, padded by 0.5 °C. In the room sheet (`yAxis`) the scale **fits the data** (`yRange` in `#lib/roomchart`): the temperatures read so far (the room's and each radiator's) and the setpoints drawn (never the recorded ones: a radiator off may report 0 °C), padded by 1 °C, widened to ticks every 1 or 2 °C (5 only past five intervals), never forced to 0 or to a fixed band; every tick is labelled in the 28 px gutter over a hairline grid line, and the scale moves only with the data, never with the inspected moment. A visually hidden sentence (range, latest reading, plan, pending request) describes it for screen readers. 96 px in the room sheet's « Aujourd’hui » chart, with window runs (a full-height hatch) and presence runs as a **4 px muted lane along the bottom** (55 %; its legend swatch the same thin bar), so presence never washes over the Confort band (`events`), and its legend. Maison's tiles use the kit MiniSpark instead. (Programme no longer shows it: its « Aujourd’hui » preview read as a flat line and was removed.)
- **Axis** (`axis`, on the room panel's day view): 00 · 06 · 12 · 18 · 24 in micro faint, with the current Paris time at the now-marker in ink 600. A fixed tick within 9 % of the marker is dropped so labels never collide.
- **Inspector** (`inspect`, the room sheet; not on read-only rooms nor Maison's tiles, which stay links): the chart reads any moment of the range, one `/api/history` bucket each (15 min on 24 h, 1 h on 7 j, 6 h on 30 j). The Scrubber covers the plot: a mouse hovers (leaving clears), a finger taps or drags inside the chart only (`touch-action: pan-y`; the sheet's drag-to-dismiss stays on its grab zone; a second tap on the same moment closes), and the slider takes focus with `←`/`→` (starting at now), `PageUp`/`PageDown`, `Home`/`End`, `Esc` (clears the moment without closing the sheet). A 1 px ink guide and an 8 px ink dot on the line mark it. Desktop: the ChartInspector card right of the guide, else left of it, else under the plot and its time row, clamped (`guideCard`): it never covers the point read and stays in the sheet. Phone: the docked sheet under the chart. Rows (`inspectMoment` in `#lib/roomchart`, the same for the card, the slider's `aria-valuetext`, the announcement on a tap and the hidden table): the time (« 14:00–14:15 »; « 14 oct., 13:00–14:00 » on 7 j and 30 j), Température (the mean of the radiators that read one; « Température moyenne », Minimum and Maximum over a 7 j / 30 j bucket), each radiator by name (indented) when the room has several, Consigne and Niveau (Confort, Éco, Manuel, Arrêt, Hors-gel from the recorded modes and levels; « Chauffe temporaire » / « Absence » over the running override's span), Chauffe (the working rate: « oui, 64 % de la puissance », « non », or its mean over a bucket), Présence and Fenêtre where a radiator detects them (« détectée », « par moments », « non détectée »). Later today reads « Consigne prévue » and the planned level (« — (à venir) » for the rest, nature « projection · d’après le programme »). A gap reads « — (pas de relevé à ce moment) », a radiator off « — (radiateur à l’arrêt) », never 0. Provenance: Cozytouch, the bucket's end, « mesuré · moyenne des radiateurs en ligne sur 15 min ». The guide and the card follow without animation (the card fades in, as every ChartInspector).
- **Outdoor lane** (`outdoor`, the room sheet with a weather place, Plan 14): the published hourly outdoor temperature (`GET /api/weather/hourly` for the chart's window, cached per window for 10 min and per place) in **its own 56 px lane under the room's plot**, 8 px below it under a hairline, on the same x axis, never on the room's °C scale (owner ruling, review of Plan 14: a winter 0 °C on the room's scale either flattens its 19–21 °C or, clamped, vanishes). The lane's own scale is whole degrees around the values, at least 2 °C tall (`laneRange` in `#lib/roomchart`), its top and bottom labelled in the 28 px gutter in `--outdoor`; the line is 1.25 px `--outdoor` (#8ec5b8) 4/3 dashed, drawn up to now only (never a forecast), broken over a gap above 2 h. The lane holds its height while the hours load and says « pas de météo pour cette période » when none came. The inspector's guide line crosses the plot and the lane (a dot on each line); the card adds « Dehors x,x °C » (« Dehors moy. » on 30 j, the bucket's mean; « — (pas de météo pour ce moment) », « — (à venir) ») after the room's temperatures, with a note that it is published by a weather model. The hidden sentence ends with « Dehors de −5,0 °C à 5,0 °C ». The legend adds « Dehors » (a dashed swatch) and « · Open-Meteo » linking to https://open-meteo.com/ only when the lane draws a line; without a place there is no lane and nothing is asked.
- **Pending path:** a requested manual target draws a dashed ink line (1.25 px, 4/3 dash) from now to the end of the day; a pending comfort setpoint redraws the rest of today's programme dashed, clipped to after now, with eco shifted by the same amount.
- **Confirmation:** when the pending value disappears and the radiator now reports exactly that value, the path is held 250 ms and its dash closes to solid. If the reported value differs, it simply disappears. The same rule (`#lib/settle.svelte.ts`) drives every control below.
- Énergie's Température et chauffe draws a room's day with the same heat-ramp line and muted setpoint, at its own scale.

#### ModeSwitch
A three-way radiogroup (Arrêt / Manuel / Programme, "Prog." when compact) in a 40 px well (8 px radius, 1 px inset, 2 px gap). Segments are 36 px tall (6 px radius, concentric) with a 44 px hit area (`.hit`), 13 px 600 muted (ink on hover); the current segment is s2 with ink text and a muted edge (3:1 against the well). That edge is the signature mark (PendingEdge, an SVG rect): dashed while the mode is requested, closing solid when the radiator reports it. While pending the group is `aria-busy` and the segment is named « Manuel (en attente) ». Keyboard is **manual activation**, because a mode is a device command: roving tabindex (the current mode is the tab stop), arrows only move focus (wrapping), and Enter/Space sends. Choosing the current mode again sends nothing. Transitions 160 ms ease.

#### CommandSwitch
The mode switch's look and behaviour for any device command with a few values: a pilot-wire heater's « Allure » (Confort, Confort −1, Confort −2, Éco, Hors-gel, Arrêt; 2 or 3 per row, six as 3 + 3, four as 2 + 2) and a towel dryer's « Normal | Boost | Séchage ». Same well, 36 px segments (44 px hit) and 13 px 600 labels; rows of segments sit 8 px apart so the hit areas never overlap. Manual activation (arrows move focus, Enter/Space sends), the dashed → solid edge (PendingEdge) while the device has not reported the value, nothing checked when the reported value is unknown (the fact reads « — »). Only the values the device allows are offered.

#### Support chip
How far Kelvin vouches for a device: 11 px / 600, `--mu` text, 1 px `--line` border, radius 6 px, beside the radiator's or device's name. « Devrait fonctionner », « Expérimental », « Lecture seule » (on `--s2`); none for tested hardware. A read-only radiator shows the chip and one muted line saying Kelvin does not drive it, then its facts; no control. A control a radiator cannot take is absent, never shown disabled.

#### PendingTag
Inline 12 px status after a command: "Envoi…" (muted, with an 8 px dashed spinning dot), "Confirmé" (ok, its check drawing itself in 250 ms), or the error in bad with a ghost "Réessayer" and a 44 px dismiss button. States cross-fade in one cell (160 ms in, 150–200 ms out). A command confirmed while some of its radiators were offline reads "Confirmé · 2 hors ligne" (muted, still dot, dismiss; for the house or a programme send) and, on an offline room (`radiators` prop), "Hors ligne : consigne non reçue" ("Consigne non reçue (hors ligne à l’envoi)" once the room is back online) until dismissed or re-sent (a newer command takes the rooms it reaches out of it); the sender also gets an info toast « Absence à 18 °C — confirmé pour 2 radiateurs, 2 hors ligne (consigne non reçue). ». For one room's control (`radiators` and `local`, the draft's phase from `#lib/send` `commandStage`) it says the room's
words: « Envoi dans un instant » (still dashed dot) while a value waits for the idle send, « En attente du radiateur »
/ « des radiateurs » until the answer, « Consigne confirmée » for a setpoint, and « 1 radiateur sur 2 a répondu »
(muted, dismiss, no Réessayer) when some of the room's radiators were offline, counted from the server's exact list.
The tag is visual: screen readers hear the progress from the app announcer (below).

#### RadiatorPanel
One per radiator in the room sheet's « Radiateurs · n » group, separated by hairlines, as a disclosure: the row (an h4 holding a 52 px button, `aria-expanded`) shows a radiator glyph (heat while it draws power, plug-off when offline), the name (14/600; the model and power when it has no name of its own), a 12 px muted line (power when named, « En ligne » or « Hors ligne depuis 14:32 », never red; with « Détails techniques » also the raw « RSSI n » and « dernier signal il y a 3 min » inline), the reading in ink (« — » muted when offline) and a turning chevron. Open (slide 220 ms): the facts list, the **Infos** section (modèle, puissance, niveau de signal as the raw « RSSI n » with its scale marked unverified, connexion, dernier signal, each « — » when unknown), the level or dryer switch, the mode switch and setpoint when the room has several radiators, the toggles (fenêtre ouverte, présence, veilleuse and its slider), and ghost « Renommer » (pencil) and « Faire clignoter » buttons. An offline radiator's commands are `aria-disabled` (its slider hidden) under « Les commandes reprendront quand il sera rallumé. ».

#### Alert callout
A calm notice on the screen it concerns (`AlertCallout`), in the Notice's shape: radius 16, s2 at 60 % with an inset hairline, 13 px text, an alert glyph; bad alerts take `--bad-tint` with a `--bad-edge` inset edge and are an `alert` region, others a `status`. `radiator_unreachable` is always drawn neutral (a `status`), whatever its backend severity: an offline radiator is not a fault here; it shows in Home only (the room panel's offline notice says it there). A 44 px « Masquer » icon button ends the row. Never stacked more than the screen's own kinds (Énergie, Tarif); Maison and Réglages list them all in `AlertsWidget` (`#alerts`). The callouts and the list hold their space while loading, so they never shift the layout (CLS ≤ 0.0003 measured).

#### Night-light slider
Under « Veilleuse » while it is on: « Intensité » and the value on one line, a native range (44 px), 1 % then steps of 5 %, keyboard ±5, PageUp/PageDown ±25, Home/End to 1 % and 100 %; sent 600 ms after the last move; the thumb is dashed until the radiator reports the value. Paused with `aria-disabled` (no pointer events), never `disabled`.

#### Strip bands
Window open: a neutral 45° hatch; presence: a 10 % neutral fill; both under the comfort wash, with their exact times in a title and their counts in the text equivalent. They are what the radiators reported, edges ±5 min: reports, not heat, so never a heat hue.


#### EnergyBars
Stacked SVG bars, drawn at the measured width and a fixed 160 px height (so a phone keeps tall bars and true corners); bars grow from the baseline (360 ms, 12 ms stagger capped at 180 ms) on first draw and on a new set that does not slide in (after ‹ › the new set arrives by its slide alone, never also growing), one series colour per part (2 px corners; HC hatched over its blue, a 1 px knockout between stacked parts), hairline grid at four ticks, micro faint axis labels thinned so each keeps 44 px. The radiators are an **overlay mark**: a 2.5 px round-capped line across the bar at its value, in series-3, over a 4 px s1 knockout so it reads on any bar; the y-scale includes it. Missing parts are never drawn as zero: an interior bucket with no data (data on both sides) gets a faint 2 px dashed (3/3) baseline tick; leading and trailing empties stay blank. With `details` the bars are inspectable: the whole plot is the hit area and the nearest bar wins; a mouse hover shows its ChartInspector, a click or tap pins it, a second tap unpins; while a bar is pinned, hovering another only gives it a muted outline and the card stays. A horizontal touch swipe of 48 px (at least twice its vertical travel) steps the period instead. Each bar has an invisible full-height button in a roving-tabindex group (« Barres du graphique : … ») whose name carries its values: `←`/`→`/`Home`/`End` move and pin, `Enter` drills down (a month opens Mois, a day its Courbe, another day of Jour its own Jour) or, with nothing to drill, pins the bar, and `Esc` clears; Esc inside the card closes it and puts focus back on its bar. The inspected bar takes a 1 px ink outline, never animated. No SVG `<title>`. Empty: « Pas encore de données. » The legend below uses `Swatch`: 10 px squares (3 px radius, HC hatched) for stacked series and a 14 × 2 px line for the radiator mark.
- **Axes:** the kWh ticks are labelled in a 34 px left gutter (11 px tabular, **ink**, « kWh » 10 px muted above them); the day labels under the plot keep the same gutters, so each sits under its bar. Four ticks, three below 420 px of chart (`maxTicks` in `#lib/outdoorLine`).
- **Outdoor line** (`line`, with a weather place; Énergie's « Consommation de la maison » in every view, owner request after v0.3.0): one point per bar centre (a day's mean in Semaine, Mois and Jour's 7 days, a month's elapsed-day mean in Année: `bucketTemps`) on **its own °C axis** at the right (a 30 px gutter, labels « 10° » and « °C » in `--outdoor`, no grid of its own), never on the kWh scale: whole ticks of 1, 2, 5 or 10 °C around the values padded by 1 °C (`tempScale`, the room chart's `yRange`). A 2 px `--outdoor` line over a 5 px `--s1` halo at 85 %, drawn above the bars and **under the radiator marks** (their knockout cuts it, so the two never merge); dots on every point up to 12 bars, else only on a lone point. A missing day breaks the line, never bridged. Today and the days to come take the 7-day forecast's mean when « Météo et coût » brought it, **dashed (4/3) at 60 %** and joined to the last measured day; otherwise nothing. The inspected bar's point is ringed in ink. The legend's last key is a button « Température extérieure » (`OutdoorToggle`, `aria-pressed`, a 44 px hit area; struck through when off) that hides the line and its axis, remembered per device (`kelvin-outdoor-line`, `#lib/stores/outdoorLine`); « prévision » (a dashed key) follows it, its place held unseen while a running period waits for the forecast, so the legend never moves. The gutter comes with the report (its `outdoor` blocks), never later. The inspector reads « Dehors moy. » and « DJU » for a day over and « Dehors moy. 2,0 °C (prévision) » for a day to come (`inspectBucket`'s `forecast`); the bar's spoken name ends « dehors 6,3 °C »; the chart's aria-label adds « Température extérieure de 3,1 °C à 14,8 °C » (« prévision comprise »).

#### CurveChart
One day of half-hours (46, 48 or 50) at the measured width and a fixed 140 px height, 1 px-rounded bars with 15 % inner padding, split HC (`--hc` hatched, at the base) under HP (`--hp`) by their off-peak fraction, a 1 px knockout between them, or the single home series without a tariff. The radiators are a 2 px series-3 step line over a 4 px s1 knockout, broken where a half-hour is unknown; the subscribed power (kVA × 1000 × 0.5 Wh) is a faint 1 px dashed line when it is within 2× the data, else a muted sentence states it. Axis 00 · 06 · 12 · 18 on the matching half-hours (so DST days stay true), then 24 at the right edge, micro faint. A 1 px ink crosshair marks the scrubbed half-hour (see Scrubber).
- **Axes and outdoor line:** Wh ticks labelled in a 40 px left gutter in ink over hairline grid lines (« Wh » muted above); with a weather place the day's published hours (`GET /api/weather/hourly`, past hours only) are a 2 px `--outdoor` line on its own °C axis at the right, as EnergyBars': one point per hour on the half-hour that starts it (`hourlyLine`), so the crosshair on « 18:00–18:30 » sits on the 18:00 point the readout reads; a missing hour breaks it; no forecast hours. The legend's « Température extérieure » button is the same switch as the bars'.
- **Readout:** a fixed grid above the chart, so nothing covers the bars (2 columns, 4 from 560 px of chart, the moment spanning 2; the day's fields first, Tarif and Prix last): « 18:30–19:00 » (the repeated autumn hour says « (heure d’été) » / « (heure d’hiver) »), then Puissance moyenne (« Pointe » at rest), Énergie, Coût, Radiateurs, Reste, Température, Dehors (the hour holding the half-hour; « — (pas de météo pour cette heure) »; at rest the day bar's « moy. »; its widest texts held from the first frame, since the hours arrive after the day), then Tarif and Prix, as the day has them. Its fields are fixed for the day and read « — » with their reason where a half-hour lacks a value. It **never reflows**: every text a field takes over the day (idle included) is stacked in one grid cell and only the current one is visible, so the browser sizes each field to its widest and tallest text in the real font, at any zoom, and scrubbing moves nothing.
- Empty: « Pas de courbe pour ce jour. »

#### Chart data tables
Every chart is a `role="img"` SVG with an aria-label, followed by a table inside `<div class="visually-hidden">` with the same caption, one row per bucket or interval and one column per inspector or readout row (in the inspector's order), « est. » kept after an estimate and « — » (with its reason) in any missing cell. The wrapper matters: a table cannot be narrower or shorter than its rows, so a table that is itself visually hidden widened the page at 320 px and left an empty tail under Énergie.

#### ChartInspector
The exact values behind a mark: the chart placement of the **Fiche** (below), drawn through the same row renderer (`FicheBody`), with an optional Provenance block. `#lib/inspector.ts` builds the rows, and the card, the sheet, the hidden table and the announcement all read the same rows, so they cannot disagree. Desktop: a 260 px **card**, s2 with a hairline and the 10 px radius, flat (no shadow), placed beside the bar and flipped to its left near the right edge (centred and clamped when neither side fits), never outside the chart; it takes the pointer only when pinned, so its action can be clicked. Phone: a **sheet** docked under its chart (the hero's at the hero's end), so nothing above it moves. A 13 px 600 title, then label / value rows (muted label left, tabular value right, « dont … » rows indented 10 px); a row is omitted when its source does not apply, but a value the reader expects (the radiators in a home that has them, a cost) reads « — » with its reason under it in 12 px muted. A 12 px muted « est. » follows an estimate, then the notes, and a footnote linking « est. » to Qualité des données; an optional `.btn-sm` action (« Voir la courbe du 13/10 »). Esc inside closes it and gives focus back to what opened it.
- **Motion:** the card fades in over `dur(T.state)` (160 ms) and the sheet slides open over `dur(T.enter)` (220 ms), both `|global` transitions: the host mounts the inspector inside its own `{#if}`, and a local transition would not play there. Under reduced motion `dur()` is 0: it appears and leaves at once.

#### Linky status wording
One status, three places (Énergie's source line and callout, the Réglages Linky card and the Linky page), from `#lib/linky.ts`. On Énergie progress is the source line's words and dashed ring, never a callout. Progress is neutral and offers no link, because there is nothing to fix: never synced (« première synchronisation en attente »), quota (« historique en cours, la suite demain ») and throttled (« Enedis limite les requêtes, nouvel essai à 14:30 ») read as plain or muted text. Only `auth` (« MyElectricalData refuse le secret d’API. » with « Coller le secret d’API ») and `error` (with « Ouvrir Linky ») use the bad colour and an alert role. Not connected at all is a neutral invitation (« Reliez votre compteur Linky », « Relier le Linky »). In the panel the good state reads « Relié · données jusqu’au 13/10 · synchro il y a 5 min ».

#### Form fields
A field is a label wrapping its control: a 12 px muted caption, 4 px, then a 36 px well (`--ctl-h`; in, field-line edge, 8 px, 0 × 10 px padding; owner ruling: fields were « gros ») set in 15 px body with tabular figures, 16 px below 1024 px so iOS never zooms on focus (`--fs-field`). The base style is global in `app.css`; components add only layout. Selects share the input's exact geometry. Placeholders are muted (never the browser grey) and never carry the only instruction: a hint is a 12 px muted caption under the field, linked with `aria-describedby` (Linky: « Enregistré », then « Laissez vide pour garder le secret. »). An invalid field is `aria-invalid`, edged in bad (its focus ring too), linked to its error and focused. Units live in the caption, never in the field: « Abonnement (€/mois) », « Prix heures creuses (€/kWh) ». Decimal fields accept a comma or a point. **Width is intrinsic**, never a stretched column for a short value: time fields `--w-time` (6.5 rem), dates `--w-date` (10 rem), prices `.w-price` (7.5 rem), kVA `.w-kva` (8 rem), text fields `.w-text` (`min(100 %, 22 rem)`), the PDL 14 digits; groups wrap (`flex-wrap`, 12 px × 16 px gaps) instead of grid columns. The caption wraps the field, so the tap area is caption plus field. A repeated group (Heures creuses slots) sits in a hairline-topped fieldset whose legend is a section label, with each slot on one line « [22:00] → [06:00] [Retirer] » (the captions « Début / Fin de la plage n » stay as the fields' hidden names) and a ghost « Ajouter une plage ». Errors follow in 13 px bad (alert), success in 13 px ok (status), then one primary button, left-aligned.


#### Tariff form
« Applicable à partir du » heads the form (focused when the editor opens with a keyboard or a mouse; a finger leaves focus on the form's heading; in a correction, read-only at the row's own date with « Corrige les coûts passés depuis le … » as its description, and the off-peak hours' date read-only at the schedule's own date, described the same way), then the option Segmented (Base · HC/HP · Tempo); the fields follow the option at their intrinsic widths: one price, two (each caption starting with its 8 px tariff-blue swatch, HC hatched), or six in a two-column grid (each colour's off-peak then peak; the caption carries the TempoDot for the day colour **and** the swatch for the hour type). HC/HP has its own « Applicable à partir du » and an optional season split: each season is a hairline-topped block with twelve 36 px month chips (copy-chip style, 44 px hit, 8 px apart) and up to three slots. Tempo has its two hour fields and the note on the 06:00 day; « Préremplir avec les prix Tempo publiés » is a ghost button whose result states its source and date (the Paris day) and saves nothing. Enedis' new off-peak hours appear as a calm callout inside the HC section with a date and « Ajouter ces heures creuses à partir du … ». Both time fields stay whole at 320 px.

