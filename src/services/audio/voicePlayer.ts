import { AppState, AppStateStatus } from 'react-native';
import { createAudioPlayer, AudioPlayer, setAudioModeAsync } from 'expo-audio';
import { attachmentsRepository } from '../../database/repositories/attachmentsRepository';

export type PlaybackSpeed = 1.0 | 1.5 | 2.0;

export interface VoicePlayerState {
  currentAttachmentId: string | null;
  isPlaying: boolean;
  isPaused: boolean;
  currentTimeSec: number;
  durationSec: number;
  progress: number; // 0..1
  speed: PlaybackSpeed;
}

type PlayerStateListener = (state: VoicePlayerState) => void;

class VoicePlayerService {
  private player: AudioPlayer | null = null;
  private currentAttachmentId: string | null = null;
  private currentLocalUri: string | null = null;
  private currentSpeed: PlaybackSpeed = 1.0;
  private listeners = new Set<PlayerStateListener>();
  private appStateSubscription: { remove: () => void } | null = null;
  private statusSubscription: { remove: () => void } | null = null;
  private pollInterval: any = null;

  constructor() {
    this.appStateSubscription = AppState.addEventListener(
      'change',
      this.handleAppStateChange
    );
  }

  private handleAppStateChange = (nextAppState: AppStateStatus) => {
    if (nextAppState === 'background' || nextAppState === 'inactive') {
      this.pause();
    }
  };

  public subscribe(listener: PlayerStateListener): () => void {
    this.listeners.add(listener);
    // Send immediate initial state
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getState(): VoicePlayerState {
    const isPlaying = this.player?.playing ?? false;
    const isPaused = this.player?.paused ?? false;
    const currentTimeSec = this.player?.currentTime ?? 0;
    const durationSec = this.player?.duration ?? 0;
    const progress = durationSec > 0 ? Math.min(1, Math.max(0, currentTimeSec / durationSec)) : 0;

    return {
      currentAttachmentId: this.currentAttachmentId,
      isPlaying,
      isPaused,
      currentTimeSec,
      durationSec,
      progress,
      speed: this.currentSpeed,
    };
  }

  private notify() {
    const state = this.getState();
    this.listeners.forEach((listener) => {
      try {
        listener(state);
      } catch {}
    });
  }

  /**
   * Plays or pauses a given voice attachment by its local file URI.
   * If another voice note is already playing, it stops that one and plays this one.
   */
  public async togglePlay(attachmentId: string, localUri: string): Promise<void> {
    if (this.currentAttachmentId === attachmentId && this.player) {
      if (this.player.playing) {
        this.pause();
      } else {
        await this.resume();
      }
      return;
    }

    // Play new attachment
    await this.play(attachmentId, localUri);
  }

  public async play(attachmentId: string, localUri: string): Promise<void> {
    await this.stop();

    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: false,
      });

      this.currentAttachmentId = attachmentId;
      this.currentLocalUri = localUri;

      this.player = createAudioPlayer(localUri, {
        updateInterval: 100,
      });

      try {
        this.player.setPlaybackRate(this.currentSpeed);
      } catch {}
      this.player.shouldCorrectPitch = true;

      // Subscribe to player status updates
      this.statusSubscription = (this.player as any).addListener(
        'playbackStatusUpdate',
        (status: any) => {
          if (status.isLoaded && status.didJustFinish) {
            this.handlePlaybackFinished();
          } else {
            this.notify();
          }
        }
      );

      // Start playback polling as a solid fallback
      this.startPolling();

      this.player.play();
      this.notify();

      // Mark listened in SQLite
      attachmentsRepository.updateAttachment(attachmentId, { isListened: true }).catch(() => {});
    } catch (err) {
      console.error('[VoicePlayer] Failed to start playback:', err);
      await this.stop();
    }
  }

  public pause(): void {
    if (this.player && this.player.playing) {
      this.player.pause();
      this.notify();
    }
  }

  public async resume(): Promise<void> {
    if (this.player) {
      this.player.play();
      this.notify();
    }
  }

  public async seekToRatio(ratio: number): Promise<void> {
    if (this.player) {
      const dur = this.player.duration || 0;
      const targetSec = Math.max(0, Math.min(dur, dur * ratio));
      await this.player.seekTo(targetSec);
      this.notify();
    }
  }

  public cycleSpeed(): PlaybackSpeed {
    if (this.currentSpeed === 1.0) {
      this.currentSpeed = 1.5;
    } else if (this.currentSpeed === 1.5) {
      this.currentSpeed = 2.0;
    } else {
      this.currentSpeed = 1.0;
    }

    if (this.player) {
      try {
        this.player.setPlaybackRate(this.currentSpeed);
      } catch {}
    }
    this.notify();
    return this.currentSpeed;
  }

  public async stop(): Promise<void> {
    this.stopPolling();
    if (this.statusSubscription) {
      try {
        this.statusSubscription.remove();
      } catch {}
      this.statusSubscription = null;
    }

    if (this.player) {
      try {
        this.player.pause();
        (this.player as any).release?.();
      } catch {}
      this.player = null;
    }

    this.currentAttachmentId = null;
    this.currentLocalUri = null;
    this.notify();
  }

  private handlePlaybackFinished() {
    this.stopPolling();
    if (this.player) {
      try {
        this.player.pause();
        this.player.seekTo(0);
      } catch {}
    }
    this.notify();
  }

  private startPolling() {
    this.stopPolling();
    this.pollInterval = setInterval(() => {
      if (this.player?.playing) {
        this.notify();
      }
    }, 100);
  }

  private stopPolling() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }
}

export const voicePlayer = new VoicePlayerService();
