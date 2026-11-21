import { AppState, AppStateStatus, Linking, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { showDialog } from '../../components/feedback';
import {
  type AudioRecorder,
  AudioModule,
  RecordingOptions,
  IOSOutputFormat,
  AudioQuality,
  requestRecordingPermissionsAsync,
  getRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import { normalizeMetering, resampleWaveform, WAVEFORM_BARS_COUNT } from './waveformUtils';

export const MAX_VOICE_DURATION_SEC = 300; // 5 minutes hard cap
export const MIN_VOICE_DURATION_MS = 1000; // Under 1 second discarded
export const COUNTDOWN_THRESHOLD_SEC = 30; // Visible countdown in last 30s

export interface VoiceRecordingResult {
  uri: string;
  durationMs: number;
  waveform: number[];
  sizeBytes: number;
}

export type RecorderState = 'idle' | 'recording' | 'locked' | 'paused';

export interface RecorderProgress {
  state: RecorderState;
  durationMs: number;
  currentMetering: number; // 0..255 normalized for live soundwave
  isNearCap: boolean;
  remainingSeconds: number;
}

// 22.05 kHz mono AAC at ~32 kbps (approx 240 KB per minute, well under 2 MB limit)
export const VOICE_RECORDING_OPTIONS: RecordingOptions = {
  isMeteringEnabled: true,
  extension: '.m4a',
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 32000,
  android: {
    extension: '.m4a',
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
    sampleRate: 22050,
  },
  ios: {
    extension: '.m4a',
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
    sampleRate: 22050,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 32000,
  },
};

class VoiceRecorderService {
  private recorder: AudioRecorder | null = null;
  private state: RecorderState = 'idle';
  private startTime = 0;
  private pausedDuration = 0;
  private lastPauseStart = 0;
  private meteringSamples: number[] = [];
  private progressInterval: any = null;
  private progressListener: ((progress: RecorderProgress) => void) | null = null;
  private appStateSubscription: { remove: () => void } | null = null;
  private onHardCapReached: (() => void) | null = null;

  constructor() {
    this.appStateSubscription = AppState.addEventListener(
      'change',
      this.handleAppStateChange
    );
  }

  public getState(): RecorderState {
    return this.state;
  }

  public setProgressListener(listener: ((progress: RecorderProgress) => void) | null) {
    this.progressListener = listener;
  }

  public setHardCapListener(listener: (() => void) | null) {
    this.onHardCapReached = listener;
  }

  private handleAppStateChange = async (nextAppState: AppStateStatus) => {
    // If backgrounded while recording, lock into draft mode so user does not lose voice note
    if (nextAppState === 'background' || nextAppState === 'inactive') {
      if (this.state === 'recording') {
        this.pauseRecording();
        this.state = 'locked';
        this.notifyProgress();
      }
    }
  };

  /**
   * Checks or requests recording permission with graceful alert to settings.
   */
  public async ensurePermission(): Promise<boolean> {
    try {
      const current = await getRecordingPermissionsAsync();
      if (current.granted) {
        return true;
      }
      const requested = await requestRecordingPermissionsAsync();
      if (requested.granted) {
        return true;
      }

      if (!requested.canAskAgain) {
        showDialog({
          title: 'Microphone Permission Required',
          message: 'Voxora needs microphone access to record voice messages. Please enable it in system settings.',
          primaryAction: {
            label: 'Open Settings',
            onPress: () => {
              void Linking.openSettings();
            },
          },
          secondaryAction: {
            label: 'Cancel',
          },
        });
      }
      return false;
    } catch (e) {
      console.warn('[VoiceRecorder] Permission check error:', e);
      return false;
    }
  }

  /**
   * Starts a fresh recording.
   */
  public async startRecording(): Promise<boolean> {
    const hasPermission = await this.ensurePermission();
    if (!hasPermission) {
      return false;
    }

    // Cancel any previous session
    await this.cancelRecording();

    try {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      const platformOptions: any = Platform.OS === 'android'
        ? {
            extension: '.m4a',
            sampleRate: 22050,
            numberOfChannels: 1,
            bitRate: 32000,
            isMeteringEnabled: true,
            outputFormat: 'mpeg4',
            audioEncoder: 'aac',
          }
        : Platform.OS === 'ios'
        ? {
            extension: '.m4a',
            sampleRate: 22050,
            numberOfChannels: 1,
            bitRate: 32000,
            isMeteringEnabled: true,
            outputFormat: IOSOutputFormat.MPEG4AAC,
            audioQuality: AudioQuality.MEDIUM,
            linearPCMBitDepth: 16,
            linearPCMIsBigEndian: false,
            linearPCMIsFloat: false,
          }
        : VOICE_RECORDING_OPTIONS;

      this.recorder = new AudioModule.AudioRecorder(platformOptions);
      await this.recorder.prepareToRecordAsync(platformOptions);
      this.recorder.record();

      this.state = 'recording';
      this.startTime = Date.now();
      this.pausedDuration = 0;
      this.lastPauseStart = 0;
      this.meteringSamples = [];

      // Poll recorder status & metering every 100ms
      this.startPolling();
      return true;
    } catch (err) {
      console.error('[VoiceRecorder] Failed to start recording:', err);
      this.cleanup();
      return false;
    }
  }

  /**
   * Locks current recording into hands-free mode.
   */
  public lockHandsFree() {
    if (this.state === 'recording') {
      this.state = 'locked';
      this.notifyProgress();
    }
  }

  /**
   * Pauses the active recording (allows user to review or pause before sending).
   */
  public pauseRecording() {
    if (this.state === 'recording' || this.state === 'locked') {
      try {
        this.recorder?.pause();
      } catch {}
      this.lastPauseStart = Date.now();
      this.state = 'paused';
      this.notifyProgress();
    }
  }

  /**
   * Resumes paused recording.
   */
  public resumeRecording() {
    if (this.state === 'paused' && this.recorder) {
      if (this.lastPauseStart > 0) {
        this.pausedDuration += Date.now() - this.lastPauseStart;
        this.lastPauseStart = 0;
      }
      try {
        this.recorder.record();
      } catch {}
      this.state = 'locked'; // Continue in hands-free mode
      this.notifyProgress();
    }
  }

  /**
   * Stops recording and returns finalized VoiceRecordingResult if >= 1 sec.
   * If under 1 second, discards silently and returns null.
   */
  public async stopAndFinalize(): Promise<VoiceRecordingResult | null> {
    if (!this.recorder || this.state === 'idle') {
      this.cleanup();
      return null;
    }

    const totalDurationMs = this.calculateDurationMs();
    this.stopPolling();

    let rawUri: string | null = null;
    try {
      rawUri = this.recorder.uri;
      await this.recorder.stop();
    } catch (e) {
      console.warn('[VoiceRecorder] Error stopping recorder:', e);
    }

    const stateBeforeCleanup = this.state;
    this.cleanup();

    if (totalDurationMs < MIN_VOICE_DURATION_MS || !rawUri) {
      // Discard under 1 second
      if (rawUri) {
        FileSystem.deleteAsync(rawUri, { idempotent: true }).catch(() => {});
      }
      return null;
    }

    try {
      // Move recording file to permanent cache path with proper name
      const fileName = `VOICE_${Date.now()}.m4a`;
      const targetUri = `${FileSystem.cacheDirectory}${fileName}`;
      await FileSystem.copyAsync({
        from: rawUri,
        to: targetUri,
      });

      const info = await FileSystem.getInfoAsync(targetUri);
      const sizeBytes = (info as any).size ?? 0;

      // Resample recorded metering samples into 48-bar waveform
      const waveform = resampleWaveform(this.meteringSamples, WAVEFORM_BARS_COUNT);

      return {
        uri: targetUri,
        durationMs: totalDurationMs,
        waveform,
        sizeBytes,
      };
    } catch (copyErr) {
      console.error('[VoiceRecorder] Error finalizing voice file:', copyErr);
      return null;
    }
  }

  /**
   * Cancels and discards current recording.
   */
  public async cancelRecording() {
    this.stopPolling();
    if (this.recorder) {
      const uri = this.recorder.uri;
      try {
        await this.recorder.stop();
      } catch {}
      if (uri) {
        FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      }
    }
    this.cleanup();
  }

  private calculateDurationMs(): number {
    if (this.startTime === 0) return 0;
    const now = this.state === 'paused' ? this.lastPauseStart : Date.now();
    return Math.max(0, now - this.startTime - this.pausedDuration);
  }

  private startPolling() {
    this.stopPolling();
    this.progressInterval = setInterval(() => {
      if (this.state === 'recording' || this.state === 'locked') {
        const durationMs = this.calculateDurationMs();
        const durationSec = durationMs / 1000;

        let currentMetering = 20;
        try {
          const status = this.recorder?.getStatus();
          if (status && status.metering !== undefined) {
            currentMetering = normalizeMetering(status.metering);
            this.meteringSamples.push(currentMetering);
          }
        } catch {}

        // Check 5-minute hard cap
        if (durationSec >= MAX_VOICE_DURATION_SEC) {
          if (this.onHardCapReached) {
            this.onHardCapReached();
          }
          return;
        }

        const remainingSeconds = Math.max(0, Math.ceil(MAX_VOICE_DURATION_SEC - durationSec));
        const isNearCap = remainingSeconds <= COUNTDOWN_THRESHOLD_SEC;

        if (this.progressListener) {
          this.progressListener({
            state: this.state,
            durationMs,
            currentMetering,
            isNearCap,
            remainingSeconds,
          });
        }
      }
    }, 100);
  }

  private stopPolling() {
    if (this.progressInterval) {
      clearInterval(this.progressInterval);
      this.progressInterval = null;
    }
  }

  private notifyProgress() {
    if (this.progressListener) {
      const durationMs = this.calculateDurationMs();
      const durationSec = durationMs / 1000;
      const remainingSeconds = Math.max(0, Math.ceil(MAX_VOICE_DURATION_SEC - durationSec));
      this.progressListener({
        state: this.state,
        durationMs,
        currentMetering: 15,
        isNearCap: remainingSeconds <= COUNTDOWN_THRESHOLD_SEC,
        remainingSeconds,
      });
    }
  }

  private cleanup() {
    this.stopPolling();
    this.state = 'idle';
    this.recorder = null;
    this.startTime = 0;
    this.pausedDuration = 0;
    this.lastPauseStart = 0;
    this.meteringSamples = [];
    this.notifyProgress();
  }
}

export const voiceRecorder = new VoiceRecorderService();
