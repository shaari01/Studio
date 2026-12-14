// Fingers held still on the glass act as modifier keys: one = Shift (constrain / keep proportions / add to the
// selection), two = Shift+Alt (also from the centre). Tracked for the whole page, whatever they rest on.
interface F { x0: number; y0: number; x: number; y: number; t0: number }
const fingers = new Map<number, F>();
const used = new Set<number>();
const STILL = 26;

addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch') return;
  fingers.set(e.pointerId, { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: e.timeStamp });
  used.delete(e.pointerId);
}, true);
addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId);
  if (f) { f.x = e.clientX; f.y = e.clientY; }
}, true);
const gone = (e: PointerEvent) => { fingers.delete(e.pointerId); setTimeout(() => used.delete(e.pointerId), 0); };
addEventListener('pointerup', gone, true);
addEventListener('pointercancel', gone, true);

/** Ids of fingers resting still, other than `except`. */
export function heldIds(except: number[] = []): number[] {
  const out: number[] = [];
  for (const [id, f] of fingers) if (!except.includes(id) && Math.hypot(f.x - f.x0, f.y - f.y0) < STILL) out.push(id);
  return out;
}
/** How many modifier fingers rest on the glass; the fingers counted are remembered as used. */
export function modifiers(except: number[] = []): { shift: boolean; alt: boolean; n: number } {
  const ids = heldIds(except);
  ids.forEach((i) => used.add(i));
  return { shift: ids.length >= 1, alt: ids.length >= 2, n: ids.length };
}
/** True if this finger served as a modifier: its lifting must not count as a tap or a dab. */
export const wasModifier = (id: number) => used.has(id);
export const markModifier = (id: number) => used.add(id);
