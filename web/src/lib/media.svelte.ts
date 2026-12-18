export const DESKTOP_QUERY = '(min-width: 1024px)';

/** A tablet-sized screen in either orientation: on « Écran maison » the room sheet is the bounded panel there, so a
 * rotation never swaps it for the phone sheet (TABLET §2 « Room detail »). */
export const WALL_PANEL_QUERY = '(min-width: 700px) and (min-height: 600px)';

/** Whether the desktop layout (sidebar, list + inspector) is active; false where matchMedia is missing. */
class Desktop {
  matches = $state(false);
  constructor(query = DESKTOP_QUERY) {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(query);
    this.matches = mq.matches;
    mq.addEventListener('change', () => (this.matches = mq.matches));
  }
}

export const desktop = new Desktop();
export const wallPanel = new Desktop(WALL_PANEL_QUERY);
