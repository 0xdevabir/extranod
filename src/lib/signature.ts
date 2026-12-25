/** A drawn signature is points from 0 to 1000 both ways on a pad five wide and two high, so it looks the same at any size. */
export type Stroke = [number, number][];
export type Signature = { kind: "drawn"; strokes: Stroke[] } | { kind: "typed" };

export const MAX_STROKES = 200;
export const MAX_POINTS = 5_000;
const MIN_POINTS = 10;
const MIN_WIDTH = 50;

export const countPoints = (strokes: Stroke[]) => strokes.reduce((n, stroke) => n + stroke.length, 0);

/** What to tell someone whose signature is only a dot or a tick of the pen. */
export function signatureProblem(strokes: Stroke[]): string | null {
  const points = strokes.flat();
  if (!points.length) return "Sign in the box first.";
  const xs = points.map(([x]) => x);
  const width = xs.reduce((a, b) => Math.max(a, b), 0) - xs.reduce((a, b) => Math.min(a, b), 1000);
  if (points.length < MIN_POINTS || width < MIN_WIDTH) return "That is too small to read as a signature. Sign across the box.";
  if (strokes.length > MAX_STROKES || points.length > MAX_POINTS) return "That is too much ink. Clear the box and sign again.";
  return null;
}

/** SVG path data on a 1000 by 400 view. Built from checked whole numbers only, never from text. */
export function strokePath(stroke: Stroke): string {
  const at = ([x, y]: [number, number]) => `${Math.trunc(x)} ${Math.trunc(y * 0.4)}`;
  const [first, ...rest] = stroke;
  if (!first) return "";
  return `M${at(first)}${rest.length ? rest.map((p) => `L${at(p)}`).join("") : `L${at(first)}`}`;
}
