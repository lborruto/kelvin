/**
 * Stable keys for a day's periods, so a block keeps its element while it is dragged, resized or replaced by
 * another day's (it travels to its new times) and only a period really added or removed arrives or leaves.
 * Periods are plain `{ start, end }` kept in time order, so the keys are worked out from one render to the next:
 * same count → same keys; one more or one fewer with the others untouched → that one is new or gone; anything
 * else → by position, the tail arriving or leaving.
 */
import type { Seg } from '#lib/program.js';

const same = (a: Seg, b: Seg) => a.start === b.start && a.end === b.end;

export function slotKeys(): (segs: Seg[]) => number[] {
  let prev: Seg[] = [];
  let keys: number[] = [];
  let seq = 0;
  return (segs) => {
    if (segs === prev) return keys;
    let next: number[] | null = null;
    if (segs.length === prev.length) next = keys;
    else if (segs.length === prev.length + 1) {
      // One added: the rest are the same periods, in order.
      const at = segs.findIndex((s, i) => !prev[i] || !same(s, prev[i]));
      if (at >= 0 && prev.slice(at).every((p, i) => same(p, segs[at + 1 + i]))) next = [...keys.slice(0, at), ++seq, ...keys.slice(at)];
    } else if (segs.length === prev.length - 1) {
      const at = prev.findIndex((p, i) => !segs[i] || !same(p, segs[i]));
      if (at >= 0 && segs.slice(at).every((s, i) => same(s, prev[at + 1 + i]))) next = keys.filter((_, i) => i !== at);
    }
    next ??= segs.map((_, i) => keys[i] ?? ++seq);
    prev = segs;
    keys = next;
    return keys;
  };
}
