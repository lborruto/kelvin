/** When a setpoint control sends (owner decision 2026-10-29): every −/+ tap, arrow key or slider move shows the new
 * value at once, dashed (« pas encore envoyé »); nothing is sent while the owner keeps going; one command with the
 * final value goes out `SEND_IDLE_MS` after the last interaction (a press held or a slider dragged: after its
 * release). Closing the sheet, leaving the page or hiding it (a locked phone, another app) sends a waiting value at once. */
export const SEND_IDLE_MS = 1500;
/** Press and hold −/+: the first repeat after `HOLD_DELAY_MS`, then one step every `HOLD_REPEAT_MS`. */
export const HOLD_DELAY_MS = 500;
export const HOLD_REPEAT_MS = 150;

/** A setpoint control's own draft: a value shown and not sent yet (`unsent`), sent and not answered yet (`sent`). */
export type DraftPhase = 'unsent' | 'sent' | null;

/** The stage of a command as a room (or a control) tells it, one cue at a time (audit 2026-12-18 §2.1):
 * `unsent` « Envoi dans un instant » while the idle wait runs, `waiting` « En attente du radiateur » from the send to
 * the answer (sending and pending read the same, so the cue never blinks), `confirmed` (a setpoint: « Consigne
 * confirmée », which says nothing about warmth), `partial` (« 1 radiateur sur 2 a répondu », only from the server's
 * exact `offline` list), `offline` (none of the room's radiators took it), `unconfirmed`, `failed`. A value still
 * waiting to be sent supersedes what an older command says. */
export type CommandStage = 'unsent' | 'waiting' | 'confirmed' | 'partial' | 'offline' | 'unconfirmed' | 'failed';

export interface StagePending {
  status: string;
  radiator_ids: string[];
  offline?: string[];
}

export interface Stage {
  stage: CommandStage;
  /** Radiators of the scope the command reached (partial: the room's radiators in the command). */
  total: number;
  /** Of them, those that did not take it (offline when it settled). */
  missed: number;
}

export function commandStage(pending: StagePending | undefined, radiators?: string[], local: DraftPhase = null): Stage | null {
  const inScope = (ids: string[]) => (radiators ? ids.filter((i) => radiators.includes(i)) : ids);
  const total = pending ? inScope(pending.radiator_ids).length : (radiators?.length ?? 0);
  if (local === 'unsent') return { stage: 'unsent', total, missed: 0 };
  const active = pending?.status === 'sending' || pending?.status === 'pending';
  // `sent`: on its way and not answered yet, so any settled command shown is an older one.
  if (active || local === 'sent') return { stage: 'waiting', total, missed: 0 };
  if (!pending) return null;
  switch (pending.status) {
    case 'confirmed': {
      const missed = pending.offline ? inScope(pending.offline).length : 0;
      if (!missed) return { stage: 'confirmed', total, missed };
      // The room's own radiators: some answered (an exact count), or none did. A house-wide tag counts the offline.
      return { stage: radiators && missed < total ? 'partial' : 'offline', total, missed };
    }
    case 'unconfirmed':
    case 'failed':
      return { stage: pending.status, total, missed: 0 };
    default:
      return null;
  }
}
