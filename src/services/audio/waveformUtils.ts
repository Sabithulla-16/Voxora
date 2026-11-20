/**
 * Waveform utility functions for normalizing, resampling, and rendering voice waveforms.
 */

export const WAVEFORM_BARS_COUNT = 48;

/**
 * Normalizes a decibel metering reading into an integer between 0 and 255.
 * Typically metering is in [-60, 0] dB or [-160, 0] dB.
 */
export function normalizeMetering(db?: number | null): number {
  if (db === undefined || db === null || isNaN(db)) return 15;
  // Floor at -60 dB, ceiling at 0 dB
  const minDb = -60;
  const clamped = Math.max(minDb, Math.min(0, db));
  // Linear scale 0 to 255
  const normalized = Math.round(((clamped - minDb) / -minDb) * 255);
  // Guarantee a slight minimum so quiet segments are still faintly visible
  return Math.max(12, Math.min(255, normalized));
}

/**
 * Resamples an array of amplitude values (0..255) to exactly `targetLength` (default 48).
 * Uses linear interpolation so any recording duration maps cleanly to 48 bars.
 */
export function resampleWaveform(samples: number[], targetLength: number = WAVEFORM_BARS_COUNT): number[] {
  if (!samples || samples.length === 0) {
    // Generate a natural-looking subtle baseline
    return Array.from({ length: targetLength }, (_, i) => 20 + Math.round(Math.sin(i / 3) * 10));
  }

  if (samples.length === targetLength) {
    return samples;
  }

  const result: number[] = [];
  const step = (samples.length - 1) / (targetLength - 1 || 1);

  for (let i = 0; i < targetLength; i++) {
    const pos = i * step;
    const low = Math.floor(pos);
    const high = Math.min(samples.length - 1, Math.ceil(pos));
    const weight = pos - low;
    const interpolated = Math.round((1 - weight) * samples[low] + weight * samples[high]);
    result.push(Math.max(12, Math.min(255, interpolated)));
  }

  return result;
}

/**
 * Formats a duration in seconds or milliseconds to mm:ss format.
 */
export function formatAudioDuration(durationMsOrSec: number, isSeconds = false): string {
  const totalSeconds = Math.max(0, Math.floor(isSeconds ? durationMsOrSec : durationMsOrSec / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
