const MINUS = '\u2212';

/** Fixed-point number with a true minus sign. */
export function num(v: number, digits = 1): string {
  const s = Math.abs(v).toFixed(digits);
  return v < 0 && Number(s) !== 0 ? MINUS + s : s;
}

export function signed(v: number, digits = 1): string {
  const s = num(v, digits);
  return v > 0 && Number(s) !== 0 ? `+${s}` : s;
}

export function thousands(v: number): string {
  return v.toLocaleString('en-US');
}

/** How a playback speed compares with real time. */
export function pace(speed: number): string {
  const f = 1000 / speed;
  if (f < 1.05) return 'real time';
  return `${f >= 10 ? Math.round(f) : f.toFixed(1)} times slower than life`;
}
