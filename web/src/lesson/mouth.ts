/** Mouth level: 0 to 1 loudness of Glowy's voice (see GLOSSARY.md). */

/** Loudness of one audio frame. `samples` are unsigned bytes centred on 128, as AnalyserNode gives. */
export function mouthLevel(samples: Uint8Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const s of samples) {
    const v = (s - 128) / 128;
    sum += v * v;
  }
  // Speech RMS is usually 0.02 to 0.3; stretch so normal speech opens the mouth well.
  return Math.min(1, Math.sqrt(sum / samples.length) * 4);
}

/** Open quickly, close a bit slower, so the mouth does not flutter. */
export function smoothLevel(previous: number, raw: number): number {
  const rate = raw > previous ? 0.6 : 0.25;
  return previous + (raw - previous) * rate;
}

/** Is she speaking? Starts above 0.12 and stays on until the level falls under 0.06. */
export function hearsHer(wasHearing: boolean, level: number): boolean {
  return wasHearing ? level > 0.06 : level > 0.12;
}

const CLOSED = 0.15;
const WIDE = 1.35;

/** Vertical stretch for the mouth shape: a small line when quiet, wide open when loud. */
export function mouthScale(level: number): number {
  const clamped = Math.min(1, Math.max(0, level));
  return CLOSED + (WIDE - CLOSED) * clamped;
}
