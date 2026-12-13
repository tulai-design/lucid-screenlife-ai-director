/** Fractions of the stage. Live dialogue and offscreen captures use the same anchors. */
export function pose(slot: string, portrait: boolean, dialogue: boolean) {
  const right = portrait ? (dialogue ? .5 : .51) : (dialogue ? .63 : .72);
  const x = slot === 'left' ? .24 : slot === 'center' ? .5 : right;
  return { x, y: portrait ? .08 : .048, height: portrait ? .92 : 1.06 };
}
