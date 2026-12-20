import 'dart:math' as math;

const int waveformBarsCount = 48;

/// Normalizes a decibel metering reading (typically [-60, 0] dB) into [12, 255].
int normalizeMetering(double? db) {
  if (db == null || db.isNaN || db.isInfinite) {
    return 15;
  }
  const minDb = -60.0;
  final clamped = db.clamp(minDb, 0.0);
  final normalized = (((clamped - minDb) / -minDb) * 255).round();
  return normalized.clamp(12, 255);
}

/// Resamples amplitude samples into [targetLength] bars in [12, 255].
List<double> resampleWaveform(
  List<num> samples, {
  int targetLength = waveformBarsCount,
}) {
  if (targetLength <= 0) {
    return const [];
  }
  if (samples.isEmpty) {
    return List<double>.generate(
      targetLength,
      (i) => (20 + (math.sin(i / 3) * 10).round()).toDouble(),
      growable: false,
    );
  }
  if (samples.length == targetLength) {
    return samples
        .map((sample) => sample.round().clamp(12, 255).toDouble())
        .toList(growable: false);
  }

  final step =
      (samples.length - 1) / (targetLength - 1 == 0 ? 1 : targetLength - 1);
  return List<double>.generate(targetLength, (i) {
    final pos = i * step;
    final low = pos.floor();
    final high = math.min(samples.length - 1, pos.ceil());
    final weight = pos - low;
    final interpolated = ((1 - weight) * samples[low] + weight * samples[high])
        .round();
    return interpolated.clamp(12, 255).toDouble();
  }, growable: false);
}

/// Formats a duration in milliseconds as `m:ss`.
String formatAudioDurationMs(int durationMs) {
  final totalSeconds = math.max(0, durationMs ~/ 1000);
  return formatAudioDurationSeconds(totalSeconds);
}

/// Formats a duration in seconds as `m:ss`.
String formatAudioDurationSeconds(int totalSeconds) {
  final safeSeconds = math.max(0, totalSeconds);
  final minutes = safeSeconds ~/ 60;
  final seconds = safeSeconds % 60;
  return '$minutes:${seconds.toString().padLeft(2, '0')}';
}
